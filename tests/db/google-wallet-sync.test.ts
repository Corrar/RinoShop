/**
 * Cartão fidelidade na Carteira do Google: a API do Google é simulada.
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { exportPKCS8, generateKeyPair } from "jose";
import { db } from "@/lib/db";
import { resetWalletToken, WalletError, walletObjectId } from "@/lib/google-wallet";
import { addCardToGoogleWallet, deactivateWalletCards, syncWalletCard, syncWalletStore, walletCardSaved } from "@/lib/google-wallet-sync";
import { awardStamp } from "@/lib/loyalty-server";
import { advanceOrder } from "@/lib/orders";
import { rateLimitStoreKey } from "@/lib/rate-limit";

const NAME = "Teste Vitest wallet";
const ISSUER = "3388000000012345678";
let pem = "";
let store: Record<string, unknown> & { id: string; ownerId: string };
let user: { id: string };

type Call = { url: string; method: string; body: string };
let calls: Call[] = [];
let respond: (c: Call) => { status: number; json?: unknown };
const google = () => calls.filter((c) => c.url.includes("walletobjects"));

let seq = 1_000_000 + Math.floor(Math.random() * 1_000_000) * 100;
async function completedOrder(status: "READY" | "COMPLETED" = "COMPLETED") {
  return db.order.create({
    data: {
      storeId: store.id,
      userId: user.id,
      channel: "APP",
      status,
      completedAt: status === "COMPLETED" ? new Date() : null,
      number: ++seq,
      idemKey: randomUUID(),
      items: [{ productId: "p1", name: "Bolo", qty: 1, unitPrice: 4000, note: "", options: [] }],
      itemCount: 1,
      subtotal: 4000,
      total: 4000,
      customerName: NAME,
      customerPhone: "18990001122",
      mode: "PICKUP",
    },
    select: { id: true },
  });
}
const card = () => db.loyaltyCard.findUnique({ where: { storeId_userId: { storeId: store.id, userId: user.id } } });

beforeAll(async () => {
  const s = await db.store.findUniqueOrThrow({ where: { slug: "cantina-da-nonna" } });
  store = s as unknown as typeof store;
  await db.store.update({ where: { id: s.id }, data: { loyaltyEnabled: true, loyaltyGoal: 8, loyaltyRewardType: "PERCENT", loyaltyRewardPercent: 40, loyaltyMinOrder: null } });
  user = await db.user.create({ data: { name: "Marina Souza", email: `vitest-${randomUUID().slice(0, 8)}@exemplo.test`, passwordHash: "x" }, select: { id: true } });
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  pem = (await exportPKCS8(privateKey)).replace(/\n/g, "\\n");
});
beforeEach(() => {
  calls = [];
  resetWalletToken();
  vi.stubEnv("GOOGLE_WALLET_ISSUER_ID", ISSUER);
  vi.stubEnv("GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL", "wallet@vitraa-teste.iam.gserviceaccount.com");
  vi.stubEnv("GOOGLE_WALLET_PRIVATE_KEY", pem);
  vi.stubEnv("AUTH_SECRET", "segredo-de-teste-com-32-caracteres!!");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://vitraa.com.br");
  // classe e objeto ainda não existem no Google: GET → 404, o resto dá certo
  respond = (c) =>
    c.url.includes("oauth2.googleapis.com/token")
      ? { status: 200, json: { access_token: "at", expires_in: 3600 } }
      : c.method === "GET"
        ? { status: 404, json: { error: { code: 404 } } }
        : { status: 200, json: {} };
  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    const c = { url: String(url), method: init?.method ?? "GET", body: init?.body ? String(init.body) : "" };
    calls.push(c);
    const r = respond(c);
    return new Response(r.json === undefined ? null : JSON.stringify(r.json), { status: r.status, headers: { "Content-Type": "application/json" } });
  });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await db.order.deleteMany({ where: { customerName: NAME } });
  await db.loyaltyCard.deleteMany({ where: { userId: user.id } });
});
afterAll(async () => {
  const keep = Object.fromEntries(
    ["loyaltyEnabled", "loyaltyGoal", "loyaltyRewardType", "loyaltyRewardPercent", "loyaltyMinOrder"].map((k) => [k, store[k]]),
  );
  await db.store.update({ where: { id: store.id }, data: keep });
  await db.errorLog.deleteMany({ where: { message: { startsWith: "Google Wallet:" }, routePath: "google-wallet", firstAt: { gte: new Date(Date.now() - 10 * 60_000) } } });
  await db.user.delete({ where: { id: user.id } });
  await db.$disconnect();
});

describe("addCardToGoogleWallet", () => {
  it("sem cartão: cria com 0 selos, grava a data e devolve o link de salvar", async () => {
    const { url } = await addCardToGoogleWallet(user.id, store.id);
    expect(url.startsWith("https://pay.google.com/gp/v/save/")).toBe(true);
    const c = await card();
    expect(c?.stamps).toBe(0);
    expect(c?.walletGoogleAt).toBeInstanceOf(Date);
    // classe e objeto criados (GET 404 → POST)
    expect(google().some((x) => x.method === "POST" && x.url.endsWith("/loyaltyClass"))).toBe(true);
    const obj = google().find((x) => x.method === "POST" && x.url.endsWith("/loyaltyObject"));
    expect(obj).toBeTruthy();
    const body = JSON.parse(obj!.body);
    expect(body.id).toBe(walletObjectId(c!.id));
    // só o primeiro nome vai para o Google
    expect(body.accountName).toBe("Marina");
    expect(obj!.body).not.toContain("Souza");
  });

  it("dono da loja, programa desligado e recurso desligado são recusados", async () => {
    await expect(addCardToGoogleWallet(store.ownerId, store.id)).rejects.toThrow(new WalletError("O cartão da sua própria loja não vai para a Carteira."));
    await db.store.update({ where: { id: store.id }, data: { loyaltyEnabled: false } });
    await expect(addCardToGoogleWallet(user.id, store.id)).rejects.toThrow("Esta loja não tem cartão fidelidade ligado.");
    await db.store.update({ where: { id: store.id }, data: { loyaltyEnabled: true } });
    vi.stubEnv("GOOGLE_WALLET_PRIVATE_KEY", "");
    await expect(addCardToGoogleWallet(user.id, store.id)).rejects.toThrow("A Carteira do Google ainda não está disponível.");
    expect(google()).toHaveLength(0);
  });
});

describe("walletCardSaved (o Google diz se o cliente salvou mesmo)", () => {
  const objectGet = (json: (sent: Record<string, unknown>) => unknown, status = 200) => {
    const sent = JSON.parse(google().find((x) => x.method === "POST" && x.url.endsWith("/loyaltyObject"))!.body);
    respond = (c) =>
      c.url.includes("oauth2.googleapis.com/token")
        ? { status: 200, json: { access_token: "at", expires_in: 3600 } }
        : c.method === "GET" && c.url.includes("/loyaltyObject/")
          ? { status, json: json(sent) }
          : { status: 200, json: {} };
    calls = [];
  };

  it("nunca pediu para salvar: não está, e nem pergunta ao Google", async () => {
    expect(await walletCardSaved(user.id, store.id)).toBe(false);
    expect(google()).toHaveLength(0);
  });

  it("abriu a página do Google e desistiu: não está", async () => {
    await addCardToGoogleWallet(user.id, store.id);
    expect((await card())?.walletSavedAt).toBeNull();
    objectGet((o) => ({ ...o, hasUsers: false }));
    expect(await walletCardSaved(user.id, store.id)).toBe(false);
  });

  it("salvou → guarda a data; tirou → apaga; Google fora do ar → vale o que estava guardado", async () => {
    await addCardToGoogleWallet(user.id, store.id);
    objectGet((o) => ({ ...o, hasUsers: true }));
    expect(await walletCardSaved(user.id, store.id)).toBe(true);
    expect((await card())?.walletSavedAt).toBeInstanceOf(Date);
    const on = respond;
    respond = (c) => (c.url.includes("oauth2") ? on(c) : { status: 503, json: {} });
    expect(await walletCardSaved(user.id, store.id)).toBe(true);
    respond = (c) => (c.method === "GET" ? { status: 200, json: { hasUsers: false } } : on(c));
    expect(await walletCardSaved(user.id, store.id)).toBe(false);
    expect((await card())?.walletSavedAt).toBeNull();
  });

  it("cartão salvo com o desenho antigo: reenvia a classe e o cartão; de novo na mesma hora, só o cartão; com o atual, não mexe", async () => {
    await addCardToGoogleWallet(user.id, store.id);
    await db.rateLimit.deleteMany({ where: { key: rateLimitStoreKey(`wallet-resync:${store.id}`) } });
    objectGet((o) => ({ ...o, hasUsers: true }));
    await walletCardSaved(user.id, store.id);
    await new Promise((r) => setTimeout(r, 200));
    expect(google().some((x) => x.method !== "GET")).toBe(false);
    respond = ((prev) => (c: Call) => (c.method === "GET" && c.url.includes("/loyaltyObject/") ? { status: 200, json: { hasUsers: true, heroImage: { sourceUri: { uri: "https://vitraa.com.br/velha.png" } } } } : prev(c)))(respond);
    await walletCardSaved(user.id, store.id);
    await vi.waitFor(() => {
      expect(google().some((x) => x.method === "PUT" && x.url.includes("/loyaltyClass/"))).toBe(true);
      expect(google().some((x) => x.method === "PATCH" && x.url.includes("/loyaltyObject/"))).toBe(true);
    });
    calls = [];
    await walletCardSaved(user.id, store.id);
    await vi.waitFor(() => expect(google().some((x) => x.method === "PATCH")).toBe(true));
    expect(google().some((x) => x.url.includes("/loyaltyClass/"))).toBe(false);
    // e o mesmo cartão não fica tentando a cada visita
    calls = [];
    await walletCardSaved(user.id, store.id);
    await new Promise((r) => setTimeout(r, 200));
    expect(google().some((x) => x.method === "PATCH")).toBe(false);
  });
});

describe("classe recusada", () => {
  it("o Google recusou os detalhes (400): salva sem eles, e o erro fica registrado", async () => {
    const normal = respond;
    respond = (c) => (c.url.endsWith("/loyaltyClass") && c.body.includes("detailsTemplateOverride") ? { status: 400, json: {} } : normal(c));
    const { url } = await addCardToGoogleWallet(user.id, store.id);
    expect(url).toContain("pay.google.com");
    const sent = google().filter((x) => x.method === "POST" && x.url.endsWith("/loyaltyClass"));
    expect(sent).toHaveLength(2);
    expect(sent[1].body).toContain("cardTemplateOverride");
    expect(sent[1].body).not.toContain("detailsTemplateOverride");
  });
});

describe("syncWalletCard", () => {
  it("selo novo: atualiza o objeto (selos e faixa nova) e manda o aviso", async () => {
    await addCardToGoogleWallet(user.id, store.id);
    const o = await completedOrder();
    const r = await awardStamp(o.id);
    expect(r?.stamped).toBe(true);
    calls = [];
    await syncWalletCard(r!.cardId, "STAMP");
    const patch = google().find((x) => x.method === "PATCH" && x.url.includes("/loyaltyObject/"));
    expect(patch).toBeTruthy();
    const body = JSON.parse(patch!.body);
    expect(body.loyaltyPoints.balance.string).toBe("1 de 8");
    expect(body.heroImage.sourceUri.uri).toMatch(/^https:\/\/vitraa\.com\.br\/api\/wallet\/stamps\/.+\.png$/);
    const msg = google().find((x) => x.url.endsWith("/addMessage"));
    expect(msg).toBeTruthy();
    expect(JSON.parse(msg!.body).message.body).toBe("Novo selo! Faltam 7 pedidos para ganhar 40% off.");
    expect(JSON.parse(msg!.body).message.messageType).toBe("TEXT_AND_NOTIFY");
  });

  it("cartão cheio (3 prêmios guardados): atualiza, mas não avisa \"Faltam 0 pedidos\"", async () => {
    await addCardToGoogleWallet(user.id, store.id);
    await db.loyaltyCard.update({ where: { storeId_userId: { storeId: store.id, userId: user.id } }, data: { rewards: 3, stamps: 7 } });
    const o = await completedOrder();
    const r = await awardStamp(o.id);
    expect(r).toMatchObject({ stamped: true, earned: false, stamps: 8 });
    calls = [];
    await syncWalletCard(r!.cardId, "STAMP");
    expect(google().some((x) => x.method === "PATCH")).toBe(true);
    expect(google().some((x) => x.url.endsWith("/addMessage"))).toBe(false);
  });

  it("prêmio de produto que sumiu: o aviso não fala em \"prêmio indisponível\"", async () => {
    await addCardToGoogleWallet(user.id, store.id);
    await db.store.update({ where: { id: store.id }, data: { loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: null } });
    try {
      await db.loyaltyCard.update({ where: { storeId_userId: { storeId: store.id, userId: user.id } }, data: { rewards: 1, stamps: 0 } });
      const c = await card();
      calls = [];
      await syncWalletCard(c!.id, "REWARD");
      const msg = google().find((x) => x.url.endsWith("/addMessage"));
      expect(msg).toBeTruthy();
      expect(JSON.parse(msg!.body).message.body).toBe("Prêmio liberado! Use no próximo pedido.");
    } finally {
      await db.store.update({ where: { id: store.id }, data: { loyaltyRewardType: "PERCENT" } });
    }
  });

  it("cartão que não está na Carteira: nenhuma chamada ao Google", async () => {
    const o = await completedOrder();
    const r = await awardStamp(o.id);
    calls = [];
    await syncWalletCard(r!.cardId, "STAMP");
    expect(google()).toHaveLength(0);
  });

  it("Google fora do ar (500) na conclusão do pedido: o selo sai do mesmo jeito e o erro vai para o ErrorLog", async () => {
    await addCardToGoogleWallet(user.id, store.id);
    respond = (c) => (c.url.includes("oauth2.googleapis.com/token") ? { status: 200, json: { access_token: "at", expires_in: 3600 } } : { status: 500, json: { error: "boom" } });
    const before = new Date(Date.now() - 1000);
    const o = await completedOrder("READY");
    await expect(advanceOrder(store.id, o.id, "READY")).resolves.toBe("COMPLETED");
    expect((await card())?.stamps).toBe(1);
    await vi.waitFor(
      async () => {
        const log = await db.errorLog.findFirst({ where: { routePath: "google-wallet", lastAt: { gte: before } } });
        expect(log?.message).toMatch(/^Google Wallet:/);
      },
      { timeout: 5000, interval: 100 },
    );
  });
});

describe("loja e conta", () => {
  it("programa pausado: a classe vai com o aviso de pausa", async () => {
    await addCardToGoogleWallet(user.id, store.id);
    await db.store.update({ where: { id: store.id }, data: { loyaltyEnabled: false } });
    respond = (c) =>
      c.url.includes("oauth2.googleapis.com/token") ? { status: 200, json: { access_token: "at", expires_in: 3600 } } : { status: 200, json: {} };
    calls = [];
    await syncWalletStore(store.id);
    const cls = google().find((x) => x.method === "PUT" && x.url.includes("/loyaltyClass/"));
    expect(cls).toBeTruthy();
    expect(cls!.body).toContain("Programa pausado pela loja");
    expect(google().some((x) => x.method === "PATCH" && x.url.includes("/loyaltyObject/"))).toBe(true);
    await db.store.update({ where: { id: store.id }, data: { loyaltyEnabled: true } });
  });

  it("aviso perto da loja: o ponto vai na classe só com endereço público", async () => {
    const classBody = () => JSON.parse(google().find((x) => x.method === "POST" && x.url.endsWith("/loyaltyClass"))!.body);
    const keep = { address: store.address as string, latitude: store.latitude as number | null, longitude: store.longitude as number | null };
    try {
      await db.store.update({ where: { id: store.id }, data: { address: "Rua das Flores, 10", latitude: -21.7241, longitude: -50.71986 } });
      await addCardToGoogleWallet(user.id, store.id);
      expect(classBody().merchantLocations).toEqual([{ latitude: -21.7241, longitude: -50.71986 }]);
      calls = [];
      // atende em casa e não mostra o endereço: o ponto não sai do Vitraa
      await db.store.update({ where: { id: store.id }, data: { address: "" } });
      await addCardToGoogleWallet(user.id, store.id);
      expect(classBody().merchantLocations).toEqual([]);
    } finally {
      await db.store.update({ where: { id: store.id }, data: keep });
    }
  });

  it("excluir a conta: os cartões do cliente ficam inativos no Google", async () => {
    await addCardToGoogleWallet(user.id, store.id);
    calls = [];
    await deactivateWalletCards({ userId: user.id });
    const patches = google().filter((x) => x.method === "PATCH" && x.url.includes("/loyaltyObject/"));
    expect(patches).toHaveLength(1);
    expect(JSON.parse(patches[0].body).state).toBe("INACTIVE");
  });
});
