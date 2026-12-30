/** Pedido de orçamento: criar (com foto privada), responder, aceitar, recusar, avisos, exclusão de conta e prazo de guarda. */
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const sent: { endpoint: string; data: { title: string; body: string; url: string; tag: string } }[] = [];
const push = vi.hoisted(() => ({ down: false }));
vi.mock("web-push", () => {
  class WebPushError extends Error {
    statusCode = 503;
    body = "";
  }
  const sendNotification = async (sub: { endpoint: string }, body: string) => {
    if (push.down) throw new WebPushError();
    sent.push({ endpoint: sub.endpoint, data: JSON.parse(body) });
  };
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});
/** `sent` guarda cada tentativa, com a hora e se o provedor aceitou */
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text: string; html: string; at: number; ok: boolean }[], ok: true, enabled: true, refuseNext: 0 }));
vi.mock("@/lib/email", async (original) => ({
  ...(await original<typeof import("@/lib/email")>()),
  emailEnabled: () => mail.enabled,
  sendEmail: async (to: string, subject: string, html: string, text: string) => {
    const ok = mail.refuseNext > 0 ? (mail.refuseNext--, false) : mail.ok;
    mail.sent.push({ to, subject, html, text, at: Date.now(), ok });
    return ok;
  },
}));
/** o provedor aceita poucos envios por segundo: os seguidos precisam de folga */
const mailGap = () => Math.min(...mail.sent.slice(1).map((m, i) => m.at - mail.sent[i].at));

// o limite de verdade, com a lista do que foi contado
const spent: string[] = [];
const caps = new Map<string, number>();
vi.mock("@/lib/rate-limit", async (original) => {
  const real = await original<typeof import("@/lib/rate-limit")>();
  return { ...real, rateLimit: (...a: Parameters<typeof real.rateLimit>) => (spent.push(a[0]), caps.set(a[0], a[1]), real.rateLimit(...a)) };
});

const Q = await import("@/lib/quotes");
const N = await import("@/lib/quote-notify");
const { eraseAccount } = await import("@/lib/account-deletion");
const { purgeOldData } = await import("@/lib/retention");
const { finishStoreRemoval, closeStore } = await import("@/lib/store-removal");
const { revokeAllSessions } = await import("@/lib/revoke");
const { readUpload } = await import("@/lib/storage");
const { rateLimit, resetRateLimit } = await import("@/lib/rate-limit");
/** deixa um limite já gasto */
const spend = (key: string, times: number, windowSec: number) => rateLimit(key, 1, windowSec, times);

const TAG = `orc-${randomUUID().slice(0, 8)}`;
const users: string[] = [];
const stores: string[] = [];
const newUser = async (name: string, role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") => {
  const u = await db.user.create({ data: { email: `${TAG}-${name}@teste.vitraa`, name, passwordHash: "x", role }, select: { id: true, email: true } });
  users.push(u.id);
  return u;
};
const newStore = async (name: string, ownerId: string, data: Record<string, unknown> = {}, category = "servicos") => {
  const c = await db.category.findUniqueOrThrow({ where: { slug: category }, select: { id: true } });
  const s = await db.store.create({
    data: { slug: `${TAG}-${name}`, ownerId, categoryId: c.id, name: `Loja ${name}`, whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE", ...data },
    select: { id: true, slug: true },
  });
  stores.push(s.id);
  return s;
};
const input = (storeId: string, extra: Record<string, unknown> = {}) =>
  Q.quoteInputSchema.parse({ storeId, idemKey: `k-${randomUUID()}`, text: "Preciso pintar a sala", wishDate: "até sexta", name: "Ana Lima", phone: `189${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`, ...extra });
const who = () => `teste:${randomUUID()}`;
const photo = async (exif = false) => {
  let img = sharp({ create: { width: 60, height: 40, channels: 3, background: "#a33" } }).jpeg();
  if (exif) img = img.withExif({ IFD0: { Copyright: "segredo-exif" } });
  return new File([new Uint8Array(await img.toBuffer())], "casa.jpg", { type: "image/jpeg" });
};

const answeredAt = async (id: string) => (await db.quote.findUniqueOrThrow({ where: { id } })).answeredAt!.toISOString();

let owner: { id: string; email: string | null };
let store: { id: string; slug: string };

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  owner = await newUser("dono", "MERCHANT");
  store = await newStore("a", owner.id);
});
beforeEach(() => {
  sent.length = 0;
  spent.length = 0;
  mail.sent.length = 0;
  mail.ok = mail.enabled = true;
  mail.refuseNext = 0;
  push.down = false;
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.store.deleteMany({ where: { id: { in: stores } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

describe("criar", () => {
  it("guarda o pedido, o telefone só com dígitos e devolve o link com segredo", async () => {
    const r = await Q.createQuote(input(store.id, { phone: "(18) 99876-5432" }), [], null, who());
    const row = await db.quote.findUniqueOrThrow({ where: { id: r.id } });
    expect(row).toMatchObject({ status: "NEW", customerPhone: "18998765432", userId: null, text: "Preciso pintar a sala" });
    expect(row.tokenHash).not.toContain(r.token);
    expect(await Q.getTrackedQuote(r.id, r.token, null)).toMatchObject({ status: "NEW", customerName: "Ana Lima", store: { state: "SP" } });
  });
  it("o mesmo envio repetido, mesmo junto, não cria dois nem duplica foto", async () => {
    const i = input(store.id);
    const f = await photo();
    const w = who();
    const [a, b] = await Promise.all([Q.createQuote(i, [f], null, w), Q.createQuote(i, [f], null, w)]);
    const c = await Q.createQuote(i, [f], null, w);
    expect(new Set([a.id, b.id, c.id]).size).toBe(1);
    expect([a, b, c].filter((x) => x.created)).toHaveLength(1);
    expect(await db.quotePhoto.count({ where: { quoteId: a.id } })).toBe(1);
  });
  it("a chave de outra conta não abre o orçamento dela", async () => {
    const ana = await newUser("ana");
    const i = input(store.id);
    await Q.createQuote(i, [], ana.id, who());
    await expect(Q.createQuote(i, [], null, who())).rejects.toThrow(Q.QuoteError);
  });
  it("recusa loja de saúde, farmácia, fora do ar, pausada e de produto com catálogo", async () => {
    const o = await newUser("dono-varios", "MERCHANT");
    const bad = [
      await newStore("saude", o.id, {}, "saude"),
      await newStore("farmacia", o.id, { offersServices: true }, "farmacias"),
      await newStore("ramo-saude", o.id, { serviceKind: "health" }),
      await newStore("nutri", o.id, { name: "Lívia Exemplo Nutricionista", serviceKind: "install" }),
      await newStore("analise", o.id, { status: "PENDING" }),
      await newStore("pausada", o.id, { acceptingOrders: false }),
    ];
    const extra = await db.category.findUniqueOrThrow({ where: { slug: "farmacias" }, select: { id: true } });
    bad.push(await newStore("extra", o.id, { extraCategoryId: extra.id }));
    const shop = await newStore("moda", o.id, {}, "moda");
    await db.product.create({ data: { storeId: shop.id, name: "Camiseta", price: 3000 } });
    bad.push(shop);
    for (const s of bad) await expect(Q.createQuote(input(s.id), [], null, who()), s.slug).rejects.toThrow(Q.QuoteError);
  });
  it("vale com a loja fechada", async () => {
    const s = await newStore("fechada", owner.id, { openingHours: JSON.stringify({ mon: [] }) });
    expect((await Q.createQuote(input(s.id), [], null, who())).created).toBe(true);
  });
  it("limita por pessoa e por telefone", async () => {
    const w = who();
    let blocked = false;
    for (let n = 0; n < 12 && !blocked; n++) blocked = await Q.createQuote(input(store.id, { phone: `1899${String(n).padStart(7, "0")}` }), [], null, w).then(() => false, () => true);
    expect(blocked).toBe(true);
    const phone = "18997776655";
    blocked = false;
    for (let n = 0; n < 8 && !blocked; n++) blocked = await Q.createQuote(input(store.id, { phone }), [], null, who()).then(() => false, () => true);
    expect(blocked).toBe(true);
  });
  it("contas novas no mesmo IP não multiplicam o limite; repetir o mesmo envio não gasta", async () => {
    const u = await newUser("muitas");
    const ip = `ip-${randomUUID()}`;
    const first = input(store.id);
    await Q.createQuote(first, [], u.id, who(), ip);
    spent.length = 0;
    expect((await Q.createQuote(first, [], u.id, who(), ip)).created).toBe(false);
    expect(spent).toEqual([]);
    let made = 1;
    for (; made < 40; made++) if (!(await Q.createQuote(input(store.id), [], u.id, who(), ip).then(() => true, () => false))) break;
    expect(made).toBe(30);
    // o teto da loja não é gasto por quem já passou do limite
    expect(spent.at(-1)).toContain(ip);
    // sem conta, vale só o limite por aparelho
    expect((await Q.createQuote(input(store.id), [], null, who(), ip)).created).toBe(true);
  });
  it("IP desconhecido é de todos: teto maior", async () => {
    const u = await newUser("sem-ip");
    await Q.createQuote(input(store.id), [], u.id, who(), "local");
    expect(caps.get(spent.find((k) => k.endsWith(":local"))!)).toBe(60);
  });
  it("quem envia de novo já com a conta aberta fica com o orçamento na conta", async () => {
    const u = await newUser("entrou");
    const i = input(store.id);
    const a = await Q.createQuote(i, [], null, who());
    expect(a.linked).toBe(false);
    expect((await Q.createQuote(i, [], null, who())).linked).toBe(false);
    expect(await Q.createQuote(i, [], u.id, who())).toEqual({ ...a, created: false, linked: true });
    // a UF decide o fuso das datas na tela do cliente
    expect((await Q.listMyQuotes(u.id)).map((q) => [q.id, q.store.state])).toEqual([[a.id, "SP"]]);
    // já ligado: outra conta não leva, nem quem saiu
    const other = await newUser("intruso");
    await expect(Q.createQuote(i, [], other.id, who())).rejects.toThrow(Q.QuoteError);
    expect((await Q.createQuote(input(store.id), [], u.id, who())).linked).toBe(true);
  });
  it("a tela do cliente sabe se o orçamento é de uma conta, sem saber de quem", async () => {
    const u = await newUser("dona-do-orc");
    const a = await Q.createQuote(input(store.id), [], u.id, who());
    const seenByLink = await Q.getTrackedQuote(a.id, a.token, null);
    expect(seenByLink).toMatchObject({ hasAccount: true });
    expect(JSON.stringify(seenByLink)).not.toContain(u.id);
    const b = await Q.createQuote(input(store.id), [], null, who());
    expect(await Q.getTrackedQuote(b.id, b.token, null)).toMatchObject({ hasAccount: false });
  });
  it("confere o texto, o nome e o telefone", () => {
    const raw = { storeId: "x", idemKey: `k-${randomUUID()}`, text: "Pintar a casa", wishDate: "", name: "Ana", phone: "18998765432" };
    for (const bad of [{ text: "  a " }, { name: "A" }, { phone: "123" }, { text: "x".repeat(1201) }, { idemKey: "curta" }])
      expect(Q.quoteInputSchema.safeParse({ ...raw, ...bad }).success, JSON.stringify(bad).slice(0, 30)).toBe(false);
  });
});

describe("fotos", () => {
  it("ficam sem os dados da câmera e só abrem para o cliente e a loja", async () => {
    const r = await Q.createQuote(input(store.id), [await photo(true)], null, who());
    const other = await Q.createQuote(input(store.id), [await photo()], null, who());
    const [p] = (await Q.getTrackedQuote(r.id, r.token, null))!.photos;
    const [p2] = (await Q.getTrackedQuote(other.id, other.token, null))!.photos;
    const ok = await Q.readQuotePhoto(r.id, p.id, r.token, null);
    expect(ok?.type).toBe("image/webp");
    expect((await sharp(Buffer.from(ok!.data)).metadata()).exif).toBeUndefined();
    expect(await Q.readQuotePhoto(r.id, p.id, null, owner.id)).not.toBeNull();
    const stranger = await newUser("curioso");
    const neighbour = await newUser("vizinho", "MERCHANT");
    await newStore("vizinha", neighbour.id);
    expect(await Q.readQuotePhoto(r.id, p.id, null, null)).toBeNull();
    expect(await Q.readQuotePhoto(r.id, p.id, other.token, stranger.id)).toBeNull();
    expect(await Q.readQuotePhoto(r.id, p.id, null, neighbour.id)).toBeNull();
    // foto de um orçamento pedida pelo endereço de outro
    expect(await Q.readQuotePhoto(r.id, p2.id, r.token, null)).toBeNull();
    expect(await readUpload(`${p.id}.webp`)).toBeNull();
  });
  it("recusa a quarta foto, arquivo que não é imagem e foto grande demais", async () => {
    const f = await photo();
    await expect(Q.createQuote(input(store.id), [f, f, f, f], null, who())).rejects.toThrow(/3 fotos/);
    const svg = new File(["<svg onload=alert(1)>"], "x.jpg", { type: "image/jpeg" });
    await expect(Q.createQuote(input(store.id), [svg], null, who())).rejects.toThrow(Q.QuoteError);
    const big = new File([new Uint8Array(5 * 1024 * 1024)], "g.jpg", { type: "image/jpeg" });
    await expect(Q.createQuote(input(store.id), [big], null, who())).rejects.toThrow(Q.QuoteError);
    expect(await db.quote.count({ where: { storeId: store.id, photos: { some: { type: { not: "image/webp" } } } } })).toBe(0);
  });
  it("foto inválida não gasta o limite da loja nem o de fotos do app", async () => {
    const bad = new File(["x"], "x.jpg", { type: "image/jpeg" });
    const w = who();
    await expect(Q.createQuote(input(store.id), [bad, bad, bad], null, w)).rejects.toThrow(Q.QuoteError);
    expect(spent).toEqual([`quote:${w}`]);
  });
  it("teto de fotos por loja vem antes do teto do app; sem foto, continua recebendo", async () => {
    const s = await newStore("fotos", owner.id);
    await Q.createQuote(input(s.id), [await photo()], null, who());
    const [perStore, all] = spent.slice(-2);
    expect(perStore).toContain(s.id);
    expect(all).not.toContain(s.id);
    await spend(perStore, 5000, 86_400);
    spent.length = 0;
    await expect(Q.createQuote(input(s.id), [await photo()], null, who())).rejects.toThrow(/sem foto/);
    expect(spent).not.toContain(all);
    expect((await Q.createQuote(input(s.id), [], null, who())).created).toBe(true);
  });
});

describe("responder e decidir", () => {
  const reply = { priceMin: 15000, priceMax: null, term: "sexta", answer: "Inclui a tinta" };
  const make = async () => Q.createQuote(input(store.id), [], null, who());

  it("o cliente aceita a resposta da loja, e repetir o toque não muda nada", async () => {
    const r = await make();
    await Q.answerQuote(store.id, r.id, reply, null);
    const at = await answeredAt(r.id);
    expect(await Q.decideQuote(r.id, r.token, null, "ACCEPTED", at)).toEqual({ changed: true });
    expect(await Q.decideQuote(r.id, r.token, null, "ACCEPTED", at)).toEqual({ changed: false });
    await expect(Q.decideQuote(r.id, r.token, null, "DECLINED", at)).rejects.toThrow(Q.QuoteError);
    await expect(Q.answerQuote(store.id, r.id, reply, at)).rejects.toThrow(Q.QuoteError);
    expect(await Q.getTrackedQuote(r.id, r.token, null)).toMatchObject({ status: "ACCEPTED", priceMin: 15000, term: "sexta" });
  });
  it("preço corrigido no meio do caminho: o cliente não aceita um valor que não viu", async () => {
    const r = await make();
    await Q.answerQuote(store.id, r.id, reply, null);
    const seen = await answeredAt(r.id);
    await new Promise((ok) => setTimeout(ok, 5));
    await Q.answerQuote(store.id, r.id, { ...reply, priceMin: 25000 }, seen);
    await expect(Q.decideQuote(r.id, r.token, null, "ACCEPTED", seen)).rejects.toThrow(/mudou/);
    expect((await db.quote.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("ANSWERED");
  });
  it("aceitar e corrigir juntos: vale um só", async () => {
    const r = await make();
    await Q.answerQuote(store.id, r.id, reply, null);
    const at = await answeredAt(r.id);
    const res = await Promise.allSettled([Q.decideQuote(r.id, r.token, null, "ACCEPTED", at), Q.answerQuote(store.id, r.id, { ...reply, priceMin: 99900 }, at)]);
    expect(res.filter((x) => x.status === "fulfilled")).toHaveLength(1);
  });
  it("só quem pediu decide e só a loja certa responde", async () => {
    const r = await make();
    const o = await newUser("dono-outro", "MERCHANT");
    const s = await newStore("outra", o.id);
    await expect(Q.answerQuote(s.id, r.id, reply, null)).rejects.toThrow(Q.QuoteError);
    await Q.answerQuote(store.id, r.id, reply, null);
    await expect(Q.decideQuote(r.id, "errado", null, "ACCEPTED", await answeredAt(r.id))).rejects.toThrow(Q.QuoteError);
    await expect(Q.decideQuote(r.id, null, owner.id, "ACCEPTED", await answeredAt(r.id))).rejects.toThrow(Q.QuoteError);
  });
  it("a loja recusa com motivo; o cliente desiste só antes da resposta", async () => {
    const a = await make();
    await Q.refuseQuote(store.id, a.id, "Agenda cheia", null);
    expect(await Q.getTrackedQuote(a.id, a.token, null)).toMatchObject({ status: "REFUSED", reason: "Agenda cheia" });
    const b = await make();
    await Q.answerQuote(store.id, b.id, reply, null);
    await expect(Q.cancelQuote(b.id, b.token, null)).rejects.toThrow(Q.QuoteError);
    const c = await make();
    await Q.cancelQuote(c.id, c.token, null);
    await expect(Q.answerQuote(store.id, c.id, reply, null)).rejects.toThrow(Q.QuoteError);
  });
  it("dois da loja ao mesmo tempo: vale um só, e o outro sabe que mudou", async () => {
    const r = await make();
    const both = await Promise.allSettled([Q.answerQuote(store.id, r.id, reply, null), Q.answerQuote(store.id, r.id, { ...reply, priceMin: 20000 }, null)]);
    const lost = both.filter((x) => x.status === "rejected");
    expect(lost).toHaveLength(1);
    const at = await answeredAt(r.id);
    expect(lost[0].reason).toBeInstanceOf(Q.QuoteConflict);
    expect(lost[0].reason).toBeInstanceOf(Q.QuoteError);
    expect(lost[0].reason.answeredAt).toBe(at);
    await expect(Q.refuseQuote(store.id, r.id, "", null)).rejects.toMatchObject({ answeredAt: at });
    await expect(Q.answerQuote(store.id, r.id, reply, "ontem")).rejects.toThrow(Q.QuoteError);
    expect((await db.quote.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("ANSWERED");
    // encerrado: não é conflito
    await Q.refuseQuote(store.id, r.id, "", at);
    const late = await Q.answerQuote(store.id, r.id, reply, at).catch((e) => e);
    expect(late).toBeInstanceOf(Q.QuoteError);
    expect(late).not.toBeInstanceOf(Q.QuoteConflict);
  });
  it("limita respostas e recusas por orçamento e por loja", async () => {
    const s = await newStore("limite", owner.id);
    const r = await Q.createQuote(input(s.id), [], null, who());
    let at: string | null = null;
    for (let n = 0; n < 10; n++) {
      await Q.answerQuote(s.id, r.id, { ...reply, priceMin: 1000 + n }, at);
      at = await answeredAt(r.id);
      await new Promise((ok) => setTimeout(ok, 2));
    }
    await expect(Q.answerQuote(s.id, r.id, reply, at)).rejects.toThrow(/Muitas respostas/);
    await expect(Q.refuseQuote(s.id, r.id, "", at)).rejects.toThrow(/Muitas respostas/);
    expect(await db.quote.findUniqueOrThrow({ where: { id: r.id } })).toMatchObject({ status: "ANSWERED", priceMin: 1009 });
    const other = await Q.createQuote(input(s.id), [], null, who());
    spent.length = 0;
    await Q.answerQuote(s.id, other.id, reply, null);
    const perStore = spent.find((k) => k.includes(s.id))!;
    await spend(perStore, 1000, 3600);
    const third = await Q.createQuote(input(s.id), [], null, who());
    await expect(Q.answerQuote(s.id, third.id, reply, null)).rejects.toThrow(/Muitas respostas/);
  });
  it("a resposta precisa de preço ou recado, e a faixa cresce", () => {
    const ok = (v: object) => Q.quoteAnswerSchema.safeParse({ priceMin: null, priceMax: null, term: "", answer: "", ...v }).success;
    expect(ok({})).toBe(false);
    expect(ok({ answer: "Preciso ver no local" })).toBe(true);
    expect(ok({ priceMin: 5000 })).toBe(true);
    expect(ok({ priceMin: 5000, priceMax: 4000 })).toBe(false);
    expect(ok({ priceMax: 4000, answer: "oi" })).toBe(false);
  });
  it("lista do painel não traz os bytes nem o segredo, e conta os que esperam", async () => {
    const o = await newUser("dono-lista", "MERCHANT");
    const s = await newStore("lista", o.id);
    const a = await Q.createQuote(input(s.id), [await photo()], null, who());
    const b = await Q.createQuote(input(s.id), [], null, who());
    await Q.answerQuote(s.id, b.id, reply, null);
    const list = await Q.getStoreQuotes(s.id);
    expect(list.map((q) => q.id)).toEqual([a.id, b.id]);
    expect(JSON.stringify(list)).not.toMatch(/tokenHash|idemKey|"data"/);
    expect(await Q.countNewQuotes(s.id)).toBe(1);
  });
  it("muitos encerrados não tiram da lista o que ainda espera o cliente ou foi aceito", async () => {
    const s = await newStore("cheia", owner.id);
    const [waiting, taken] = [await Q.createQuote(input(s.id), [], null, who()), await Q.createQuote(input(s.id), [], null, who())];
    for (const q of [waiting, taken]) await Q.answerQuote(s.id, q.id, reply, null);
    await Q.decideQuote(taken.id, taken.token, null, "ACCEPTED", await answeredAt(taken.id));
    await db.quote.createMany({
      data: Array.from({ length: 70 }, (_, i) => ({ storeId: s.id, status: "REFUSED" as const, text: "Antigo", customerName: "Bia", customerPhone: "18999990000", tokenHash: `h${i}`, idemKey: `cheia-${s.id}-${i}` })),
    });
    const ids = (await Q.getStoreQuotes(s.id)).map((q) => q.id);
    expect(ids).toEqual(expect.arrayContaining([waiting.id, taken.id]));
  });
  it("a loja apaga só o encerrado", async () => {
    const a = await make();
    await expect(Q.deleteQuoteByStore(store.id, a.id)).rejects.toThrow(Q.QuoteError);
    await Q.refuseQuote(store.id, a.id, "", null);
    await Q.deleteQuoteByStore(store.id, a.id);
    expect(await db.quote.count({ where: { id: a.id } })).toBe(0);
  });
});

describe("avisos", () => {
  it("pedido novo vai ao aparelho da loja; sem aparelho, e-mail sem telefone nem texto", async () => {
    const r = await Q.createQuote(input(store.id, { phone: "(18) 99876-5432" }), [], null, who());
    await N.notifyNewQuote(r.id);
    expect(sent).toHaveLength(0);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].to).toBe(owner.email);
    expect(mail.sent[0].text).toContain("Ana");
    expect(mail.sent[0].text).toContain(`/painel/pedidos/orcamentos?orcamento=${r.id}`);
    expect(mail.sent[0].text + mail.sent[0].html).not.toMatch(/Lima|99876|pintar/i);
    await N.notifyNewQuote(r.id);
    expect(mail.sent).toHaveLength(1);

    const staff = await newUser("atendente");
    await db.storeStaff.create({ data: { storeId: store.id, userId: staff.id, role: "ATTENDANT", name: "Bia" } });
    await db.pushSubscription.create({ data: { userId: staff.id, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-bia`, p256dh: "k", auth: "a" } });
    await N.notifyNewQuote(r.id);
    expect(sent).toHaveLength(1);
    expect(sent[0].data.url).toBe(`/equipe/${store.slug}/orcamentos?orcamento=${r.id}`);
    expect(sent[0].data.tag).not.toBe("rinoshop-order");
    expect(mail.sent).toHaveLength(1);
    await db.storeStaff.deleteMany({ where: { storeId: store.id } });
  });
  it("a resposta chega ao aparelho que pediu aviso, com o link que abre sem conta", async () => {
    const r = await Q.createQuote(input(store.id), [], null, who());
    const endpoint = `https://fcm.googleapis.com/fcm/send/${TAG}-cliente`;
    await expect(Q.watchQuote(r.id, "errado", null, { endpoint, p256dh: "k", auth: "a" })).rejects.toThrow(Q.QuoteError);
    await Q.watchQuote(r.id, r.token, null, { endpoint, p256dh: "k", auth: "a" });
    await Q.answerQuote(store.id, r.id, { priceMin: 15000, priceMax: null, term: "", answer: "" }, null);
    await N.notifyQuoteCustomer(r.id);
    expect(sent).toHaveLength(1);
    expect(sent[0].data.url).toBe(`/orcamento/${r.id}?t=${encodeURIComponent(r.token)}`);
    await Q.refuseQuote(store.id, r.id, "", await answeredAt(r.id));
    await N.notifyQuoteCustomer(r.id);
    expect(await db.quoteWatch.count({ where: { quoteId: r.id } })).toBe(0);
  });
  it("cliente com conta e sem aviso recebe e-mail", async () => {
    const u = await newUser("com-conta");
    const r = await Q.createQuote(input(store.id), [], u.id, who());
    await Q.answerQuote(store.id, r.id, { priceMin: 15000, priceMax: null, term: "", answer: "" }, null);
    await N.notifyQuoteCustomer(r.id);
    expect(mail.sent.map((m) => m.to)).toEqual([u.email]);
  });
  it("correções seguidas mandam no máximo 3 e-mails por dia; a resposta fica gravada", async () => {
    const u = await newUser("corrigido");
    const r = await Q.createQuote(input(store.id), [], u.id, who());
    let at: string | null = null;
    for (let n = 0; n < 5; n++) {
      await Q.answerQuote(store.id, r.id, { priceMin: 15000 + n, priceMax: null, term: "", answer: "" }, at);
      at = await answeredAt(r.id);
      await N.notifyQuoteCustomer(r.id);
      await new Promise((ok) => setTimeout(ok, 2));
    }
    expect(mail.sent).toHaveLength(3);
    expect((await db.quote.findUniqueOrThrow({ where: { id: r.id } })).priceMin).toBe(15004);
  });
  it("teto de e-mails por loja por hora, menos quando ela sai do app", async () => {
    const u = await newUser("muitos-emails");
    const s = await newStore("emails", owner.id);
    const make = () => Q.createQuote(input(s.id), [], u.id, who());
    const [a, b, c] = [await make(), await make(), await make()];
    await Q.refuseQuote(s.id, a.id, "", null);
    spent.length = 0;
    await N.notifyQuoteCustomer(a.id);
    expect(mail.sent).toHaveLength(1);
    await spend(spent.find((k) => k.includes(s.id))!, 1000, 3600);
    await Q.refuseQuote(s.id, b.id, "", null);
    await N.notifyQuoteCustomer(b.id);
    expect(mail.sent).toHaveLength(1);
    // a loja saiu com pedidos abertos: cada cliente fica sabendo
    await finishStoreRemoval([s.id], await closeStore(s));
    expect(mail.sent).toHaveLength(2);
    expect((await db.quote.findUniqueOrThrow({ where: { id: c.id } })).status).toBe("REFUSED");
  });
  it("a decisão do cliente avisa a loja", async () => {
    const r = await Q.createQuote(input(store.id), [], null, who());
    await Q.answerQuote(store.id, r.id, { priceMin: 15000, priceMax: null, term: "", answer: "" }, null);
    await Q.decideQuote(r.id, r.token, null, "ACCEPTED", (await db.quote.findUniqueOrThrow({ where: { id: r.id } })).answeredAt!.toISOString());
    await N.notifyQuoteDecision(r.id);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].subject).toMatch(/aceit/i);
  });
  it("nutricionista cadastrada em Serviços: o aviso não diz quem pediu nem o quê", async () => {
    const r = await Q.createQuote(input(store.id, { text: "tenho diabetes" }), [], null, who());
    await db.store.update({ where: { id: store.id }, data: { trade: "nutri" } });
    await db.pushSubscription.create({ data: { userId: owner.id, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-dona`, p256dh: "k", auth: "a" } });
    try {
      await N.notifyNewQuote(r.id);
      await db.pushSubscription.deleteMany({ where: { userId: owner.id } });
      await N.notifyNewQuote(r.id);
      expect(sent.map((x) => [x.data.title, x.data.body])).toEqual([["Pedido de orçamento", "Toque para ver e responder."]]);
      expect(mail.sent).toHaveLength(1);
      expect(mail.sent[0].text + mail.sent[0].html).not.toMatch(/Ana|Lima|diabetes/);
    } finally {
      await db.pushSubscription.deleteMany({ where: { userId: owner.id } });
      await db.store.update({ where: { id: store.id }, data: { trade: null } });
    }
  });
  it("sem resposta desde ontem: lembra a loja uma vez só", async () => {
    const o = await newUser("dono-lembra", "MERCHANT");
    const s = await newStore("lembra", o.id);
    const old = await Q.createQuote(input(s.id), [], null, who());
    await Q.createQuote(input(s.id), [], null, who());
    await db.quote.update({ where: { id: old.id }, data: { createdAt: new Date(Date.now() - 20 * 3600_000) } });
    expect(await N.remindUnansweredQuotes({ storeIds: [s.id] })).toBe(1);
    expect(mail.sent).toHaveLength(1);
    expect(await N.remindUnansweredQuotes({ storeIds: [s.id] })).toBe(0);
  });
});

describe("lembrete de orçamento sem resposta que não chegou", () => {
  /** loja com `n` pedidos esperando desde ontem */
  const waiting = async (name: string, n = 1) => {
    const o = await newUser(`dono-${name}`, "MERCHANT");
    const s = await newStore(name, o.id);
    const ids: string[] = [];
    for (let i = 0; i < n; i++) ids.push((await Q.createQuote(input(s.id), [], null, who())).id);
    await db.quote.updateMany({ where: { id: { in: ids } }, data: { createdAt: new Date(Date.now() - 20 * 3600_000) } });
    return { ownerId: o.id, storeId: s.id, run: (extra: { budgetMs?: number } = {}) => N.remindUnansweredQuotes({ storeIds: [s.id], ...extra }) };
  };
  const marked = (storeId: string) => db.quote.count({ where: { storeId, storeRemindedAt: { not: null } } });

  it("e-mail recusado: solta a marca, e a manhã seguinte lembra", async () => {
    const { storeId, run } = await waiting("recusado");
    mail.ok = false;
    expect(await run()).toBe(0);
    expect(mail.sent).toHaveLength(1);
    expect(await marked(storeId)).toBe(0);
    mail.ok = true;
    expect(await run()).toBe(1);
    expect(await marked(storeId)).toBe(1);
    expect(await run()).toBe(0);
  });
  it("teto de e-mails da loja na hora: fica para a próxima", async () => {
    const { storeId, run } = await waiting("teto");
    const cap = `quote-email:${storeId}`;
    await spend(cap, 1000, 3600);
    expect(await run()).toBe(0);
    expect(await marked(storeId)).toBe(0);
    await resetRateLimit(cap);
    expect(await run()).toBe(1);
    expect(mail.sent).toHaveLength(1);
  });
  it("serviço de push fora do ar num servidor sem e-mail: tenta de novo; sem aparelho nenhum, não", async () => {
    mail.enabled = false;
    const { ownerId, storeId, run } = await waiting("push-caiu");
    await db.pushSubscription.create({ data: { userId: ownerId, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-push-caiu`, p256dh: "k", auth: "a" } });
    push.down = true;
    expect(await run()).toBe(0);
    expect(await marked(storeId)).toBe(0);
    push.down = false;
    expect(await run()).toBe(1);
    expect(sent).toHaveLength(1);

    const alone = await waiting("sem-meio");
    expect(await alone.run()).toBe(0);
    expect(await marked(alone.storeId)).toBe(1);
  });
  it("vários na mesma manhã: um e-mail por vez, com folga; sem tempo, ficam para a manhã seguinte", async () => {
    const { storeId, run } = await waiting("fila", 2);
    expect(await run({ budgetMs: 0 })).toBe(0);
    expect(mail.sent).toHaveLength(0);
    expect(await marked(storeId)).toBe(0);
    expect(await run()).toBe(2);
    expect(mailGap()).toBeGreaterThanOrEqual(400);
  });
});

describe("dados pessoais", () => {
  it("excluir a conta apaga os orçamentos e as fotos dela, também quando a pessoa tem loja", async () => {
    for (const role of ["CUSTOMER", "MERCHANT"] as const) {
      const u = await newUser(`sai-${role}`, role);
      if (role === "MERCHANT") await newStore("sai", u.id);
      const r = await Q.createQuote(input(store.id), [await photo()], u.id, who());
      expect((await eraseAccount(u.id)).ok).toBe(true);
      expect(await db.quote.count({ where: { id: r.id } })).toBe(0);
      expect(await db.quotePhoto.count({ where: { quoteId: r.id } })).toBe(0);
    }
  });
  it("loja que sai encerra os abertos e avisa; o cliente ainda abre o link", async () => {
    const o = await newUser("dono-sai", "MERCHANT");
    const s = await newStore("fecha", o.id);
    const r = await Q.createQuote(input(s.id), [], null, who());
    await Q.watchQuote(r.id, r.token, null, { endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-fecha`, p256dh: "k", auth: "a" });
    await finishStoreRemoval([s.id], await closeStore(s));
    expect(sent).toHaveLength(1);
    expect(await Q.getTrackedQuote(r.id, r.token, null)).toMatchObject({ status: "REFUSED", storeGone: true });
  });
  it("loja que sai com vários clientes esperando: um e-mail por vez, com folga, e o recusado vai de novo", async () => {
    const o = await newUser("dono-saida", "MERCHANT");
    const s = await newStore("saida", o.id);
    const people = [await newUser("espera-a"), await newUser("espera-b"), await newUser("espera-c")];
    for (const p of people) await Q.createQuote(input(s.id), [], p.id, who());
    mail.refuseNext = 1;
    await finishStoreRemoval([s.id], await closeStore(s));
    expect(mail.sent.filter((m) => m.ok).map((m) => m.to).sort()).toEqual(people.map((p) => p.email).sort());
    expect(mail.sent).toHaveLength(4);
    expect(mailGap()).toBeGreaterThanOrEqual(400);
  });
  it("sair de todos os aparelhos corta os avisos", async () => {
    const u = await newUser("perdeu");
    const r = await Q.createQuote(input(store.id), [], u.id, who());
    await Q.watchQuote(r.id, null, u.id, { endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-perdido`, p256dh: "k", auth: "a" });
    await revokeAllSessions(u.id);
    expect(await db.quoteWatch.count({ where: { quoteId: r.id } })).toBe(0);
  });
  it("faxina: parado ou encerrado sai em 90 dias; aceito, em um ano", async () => {
    const make = async (status: "NEW" | "ACCEPTED", days: number) => {
      const r = await Q.createQuote(input(store.id), [], null, who());
      const at = new Date(Date.now() - days * 86_400_000);
      await db.$executeRaw`UPDATE "Quote" SET "status" = ${status}::"QuoteStatus", "updatedAt" = ${at} WHERE "id" = ${r.id}`;
      return r.id;
    };
    const gone = [await make("NEW", Q.QUOTE_KEEP_DAYS + 1), await make("ACCEPTED", Q.QUOTE_ACCEPTED_KEEP_DAYS + 1)];
    const kept = [await make("NEW", Q.QUOTE_KEEP_DAYS - 1), await make("ACCEPTED", Q.QUOTE_KEEP_DAYS + 1)];
    expect((await purgeOldData()).quotes).toBeGreaterThanOrEqual(2);
    expect(await db.quote.count({ where: { id: { in: gone } } })).toBe(0);
    expect(await db.quote.count({ where: { id: { in: kept } } })).toBe(2);
  });
});
