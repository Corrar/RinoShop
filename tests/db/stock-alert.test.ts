/** "Avise-me quando voltar": o aparelho espera um produto esgotado e recebe um aviso, uma vez, quando ele volta. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const sent: { endpoint: string; body: string; opts: { TTL?: number; urgency?: string } }[] = [];
vi.mock("web-push", () => {
  class WebPushError extends Error {
    statusCode = 0;
    body = "";
    constructor(status: number) {
      super(`push ${status}`);
      this.statusCode = status;
    }
  }
  const sendNotification = async (sub: { endpoint: string }, body: string, opts: { TTL?: number; urgency?: string }) => {
    if (sub.endpoint.endsWith("-gone")) throw new WebPushError(410);
    if (sub.endpoint.endsWith("-down")) throw new WebPushError(500);
    await new Promise((r) => setTimeout(r, 20));
    sent.push({ endpoint: sub.endpoint, body, opts });
  };
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});

const { watchProduct, unwatchProduct, isWatchingProduct, sendBackInStockAlerts, alertBackInStockLater } = await import("@/lib/stock-alert");
const { STOCK_ALERTS_PER_DEVICE, STOCK_ALERT_MAX_AGE_MS } = await import("@/lib/stock-alert-rules");

const TAG = `volta-${randomUUID().slice(0, 8)}`;
const NOW = new Date("2026-12-21T13:41:00Z");
const ids: { users: string[]; stores: string[]; categories: string[] } = { users: [], stores: [], categories: [] };
const endpoints: string[] = [];

function endpoint(suffix = "") {
  const e = `https://fcm.googleapis.com/fcm/send/${TAG}-${endpoints.length}${suffix}`;
  endpoints.push(e);
  return e;
}
const sub = (e: string) => ({ endpoint: e, p256dh: "k".repeat(30), auth: "a".repeat(10) });

async function makeStore(name: string, opts: { status?: "ACTIVE" | "PENDING"; categoryId?: string; deleted?: boolean } = {}) {
  const owner = await db.user.create({
    data: { email: `${TAG}-${ids.users.length}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" },
    select: { id: true },
  });
  ids.users.push(owner.id);
  const categoryId = opts.categoryId ?? (await db.category.findFirstOrThrow({ where: { slug: { not: "farmacias" } }, select: { id: true } })).id;
  const store = await db.store.create({
    data: {
      slug: `${TAG}-${ids.stores.length}`,
      ownerId: owner.id,
      categoryId,
      name,
      status: opts.status ?? "ACTIVE",
      deletedAt: opts.deleted ? NOW : null,
      whatsapp: "18990000000",
      city: "Rinópolis",
      state: "SP",
      address: "Rua A, 1",
      neighborhood: "Centro",
    },
    select: { id: true, slug: true },
  });
  ids.stores.push(store.id);
  return store;
}

const product = (storeId: string, name: string, available = false) =>
  db.product.create({ data: { storeId, name, price: 1000, available }, select: { id: true } });
const setAvailable = (id: string, available: boolean) => db.product.update({ where: { id }, data: { available } });
const run = (productIds?: string[]) => sendBackInStockAlerts({ now: NOW, endpoints, productIds });
const alerts = (e: string) => db.stockAlert.findMany({ where: { endpoint: e }, select: { productId: true } });

let loja: { id: string; slug: string };
let farmacia: { id: string; slug: string };

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  loja = await makeStore("Doces Teste");
  let farm = await db.category.findUnique({ where: { slug: "farmacias" }, select: { id: true } });
  if (!farm) {
    farm = await db.category.create({ data: { slug: "farmacias", name: "Farmácias" }, select: { id: true } });
    ids.categories.push(farm.id);
  }
  farmacia = await makeStore("Drogaria Teste", { categoryId: farm.id });
});

beforeEach(async () => {
  sent.length = 0;
  await db.stockAlert.deleteMany({ where: { endpoint: { in: endpoints } } });
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await db.stockAlert.deleteMany({ where: { endpoint: { in: endpoints } } });
  await db.store.deleteMany({ where: { id: { in: ids.stores } } });
  await db.user.deleteMany({ where: { id: { in: ids.users } } });
  if (ids.categories.length) await db.category.deleteMany({ where: { id: { in: ids.categories } } });
});

describe("watchProduct", () => {
  it("grava a espera uma vez por aparelho e produto", async () => {
    const p = await product(loja.id, "Bolo de pote");
    const e = endpoint();
    expect(await watchProduct(sub(e), p.id)).toBe("watching");
    expect(await watchProduct(sub(e), p.id)).toBe("watching");
    expect(await alerts(e)).toEqual([{ productId: p.id }]);
    expect(await isWatchingProduct(e, p.id)).toBe(true);
  });

  it("produto que já está à venda não precisa de aviso", async () => {
    const p = await product(loja.id, "Brigadeiro", true);
    const e = endpoint();
    expect(await watchProduct(sub(e), p.id)).toBe("available");
    expect(await alerts(e)).toEqual([]);
  });

  it("produto inexistente ou de loja em análise ou apagada não grava", async () => {
    const pending = await makeStore("Loja Em Análise", { status: "PENDING" });
    const gone = await makeStore("Loja Apagada", { deleted: true });
    const a = await product(pending.id, "X");
    const b = await product(gone.id, "Y");
    const e = endpoint();
    expect(await watchProduct(sub(e), a.id)).toBe("missing");
    expect(await watchProduct(sub(e), b.id)).toBe("missing");
    expect(await watchProduct(sub(e), "nao-existe")).toBe("missing");
    expect(await alerts(e)).toEqual([]);
  });

  it("um aparelho espera no máximo alguns produtos: o mais antigo sai", async () => {
    const e = endpoint();
    const made: string[] = [];
    for (let i = 0; i <= STOCK_ALERTS_PER_DEVICE; i++) {
      const p = await product(loja.id, `Item ${i}`);
      made.push(p.id);
      await watchProduct(sub(e), p.id);
    }
    const left = (await alerts(e)).map((a) => a.productId);
    expect(left).toHaveLength(STOCK_ALERTS_PER_DEVICE);
    expect(left).not.toContain(made[0]);
    expect(left).toContain(made[made.length - 1]);
  });

  it("cancelar tira só aquele produto", async () => {
    const p = await product(loja.id, "Pudim");
    const q = await product(loja.id, "Torta");
    const e = endpoint();
    await watchProduct(sub(e), p.id);
    await watchProduct(sub(e), q.id);
    await unwatchProduct(e, p.id);
    expect(await alerts(e)).toEqual([{ productId: q.id }]);
    expect(await isWatchingProduct(e, p.id)).toBe(false);
  });
});

describe("sendBackInStockAlerts", () => {
  it("avisa quando o produto volta e apaga a espera: o aviso vai uma vez só", async () => {
    const p = await product(loja.id, "Bolo de cenoura");
    const e = endpoint();
    await watchProduct(sub(e), p.id);

    expect(await run([p.id])).toMatchObject({ sent: 0 });
    expect(sent).toHaveLength(0);

    await setAvailable(p.id, true);
    expect(await run([p.id])).toMatchObject({ sent: 1 });
    expect(sent).toHaveLength(1);
    const body = JSON.parse(sent[0].body);
    expect(body).toMatchObject({ title: "Bolo de cenoura voltou!", url: `/loja/${loja.slug}?produto=${p.id}` });
    expect(sent[0].opts).toMatchObject({ urgency: "normal" });
    expect(await alerts(e)).toEqual([]);

    expect(await run([p.id])).toMatchObject({ sent: 0 });
    expect(sent).toHaveLength(1);
  });

  it("duas rodadas ao mesmo tempo não mandam o aviso duas vezes", async () => {
    const p = await product(loja.id, "Cocada");
    const e = endpoint();
    await watchProduct(sub(e), p.id);
    await setAvailable(p.id, true);
    const [a, b] = await Promise.all([run([p.id]), run()]);
    expect(a.sent + b.sent).toBe(1);
    expect(sent).toHaveLength(1);
  });

  it("farmácia: a tela bloqueada não mostra o nome do produto", async () => {
    const p = await product(farmacia.id, "Remédio Teste");
    const e = endpoint();
    await watchProduct(sub(e), p.id);
    await setAvailable(p.id, true);
    await run([p.id]);
    expect(sent[0].body).not.toMatch(/Remédio Teste|Drogaria Teste/);
  });

  it("nutricionista cadastrada em Serviços: nem o nome dela nem o do produto", async () => {
    const nutri = await makeStore("Lívia Exemplo Nutricionista", { categoryId: (await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } })).id });
    const p = await product(nutri.id, "Plano Teste");
    const e = endpoint();
    await watchProduct(sub(e), p.id);
    await setAvailable(p.id, true);
    await run([p.id]);
    expect(sent[0].body).not.toMatch(/Plano Teste|Lívia/);
  });

  it("serviço de push fora do ar: a espera fica para a próxima rodada", async () => {
    const p = await product(loja.id, "Quindim");
    const e = endpoint("-down");
    await watchProduct(sub(e), p.id);
    await setAvailable(p.id, true);
    expect(await run([p.id])).toMatchObject({ sent: 0, failed: 1 });
    expect(await alerts(e)).toEqual([{ productId: p.id }]);
  });

  it("aparelho que cancelou as notificações sai da lista", async () => {
    const p = await product(loja.id, "Pé de moleque");
    const e = endpoint("-gone");
    await watchProduct(sub(e), p.id);
    await setAvailable(p.id, true);
    expect(await run([p.id])).toMatchObject({ sent: 0, removed: 1 });
    expect(await alerts(e)).toEqual([]);
  });

  it("o lojista reabriu o produto: o aviso sai em segundo plano, sem prender quem chamou", async () => {
    const p = await product(loja.id, "Bombom");
    const e = endpoint();
    await watchProduct(sub(e), p.id);
    await setAvailable(p.id, true);
    alertBackInStockLater([p.id, p.id]);
    await vi.waitFor(() => expect(sent.map((x) => x.endpoint)).toEqual([e]));
    expect(await alerts(e)).toEqual([]);
  });

  it("espera muito antiga é descartada sem aviso", async () => {
    const p = await product(loja.id, "Paçoca");
    const e = endpoint();
    await watchProduct(sub(e), p.id);
    await db.stockAlert.updateMany({ where: { endpoint: e }, data: { createdAt: new Date(NOW.getTime() - STOCK_ALERT_MAX_AGE_MS - 1000) } });
    await setAvailable(p.id, true);
    expect(await run()).toMatchObject({ sent: 0, pruned: 1 });
    expect(await alerts(e)).toEqual([]);
    expect(sent).toHaveLength(0);
  });
});
