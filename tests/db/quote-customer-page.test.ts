/** Orçamento do lado do cliente: página com segredo, ações do navegador e /pedidos. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const ctx = vi.hoisted(() => ({ user: null as { id: string } | null, ip: "vt", after: [] as (() => unknown)[], paths: [] as unknown[][], notified: [] as string[] }));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: (fn: () => unknown) => void ctx.after.push(fn) }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": ctx.ip }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/cache", async (original) => ({ ...(await original<object>()), revalidatePath: (...a: unknown[]) => void ctx.paths.push(a) }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), useRouter: () => ({ refresh() {}, push() {} }), usePathname: () => "/pedidos" }));
// a foto do mascote só ganha tamanho no build do Next
vi.mock("@/components/brand/mascot", () => ({ Mascot: () => null }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => ctx.user }));
vi.mock("@/lib/quote-notify", () => ({ notifyQuoteDecision: async (id: string) => void ctx.notified.push(id) }));

const Q = await import("@/lib/quotes");
const A = await import("@/app/(site)/orcamento/[id]/actions");
const { default: QuotePage, metadata } = await import("@/app/(site)/orcamento/[id]/page");
const { default: OrdersPage } = await import("@/app/(site)/pedidos/page");
const { rateLimitStoreKey } = await import("@/lib/rate-limit");

const TAG = `orcp-${randomUUID().slice(0, 8)}`;
const NAME = `Pinturas ${TAG}`;
let owner = "", ana = "", bia = "", store = "";
const user = async (n: string, role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") =>
  (await db.user.create({ data: { name: n, email: `${TAG}-${n}@teste.vitraa`, passwordHash: "x", role }, select: { id: true } })).id;
const ask = async (userId: string | null = null, text = "Preciso pintar a sala") => {
  const input = Q.quoteInputSchema.parse({ storeId: store, idemKey: `k-${randomUUID()}`, text, wishDate: "", name: "Ana Lima", phone: `189${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}` });
  return Q.createQuote(input, [], userId, `teste:${randomUUID()}`);
};
const reply = async (id: string, priceMin: number) => {
  const seen = (await db.quote.findUniqueOrThrow({ where: { id } })).answeredAt?.toISOString() ?? null;
  await Q.answerQuote(store, id, { priceMin, priceMax: null, term: "2 dias", answer: "" }, seen);
  return (await db.quote.findUniqueOrThrow({ where: { id } })).answeredAt!.toISOString();
};
const statusOf = async (id: string) => (await db.quote.findUniqueOrThrow({ where: { id } })).status;
const page = async (id: string, t?: string) =>
  renderToStaticMarkup(await QuotePage({ params: Promise.resolve({ id }), searchParams: Promise.resolve(t ? { t } : {}) })).replace(/\u00a0/g, " ");
const orders = async () => renderToStaticMarkup(await OrdersPage()).replace(/\u00a0/g, " ");
const flush = async () => {
  for (const fn of ctx.after.splice(0)) await fn();
};

beforeAll(async () => {
  [owner, ana, bia] = [await user("dono", "MERCHANT"), await user("ana"), await user("bia")];
  const c = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  store = (await db.store.create({ data: { slug: TAG, ownerId: owner, categoryId: c.id, name: NAME, whatsapp: "18990000000", city: "Rinópolis", state: "SP", status: "ACTIVE" }, select: { id: true } })).id;
});
beforeEach(() => {
  ctx.user = null;
  ctx.ip = `vt-${randomUUID()}`;
  ctx.after.length = ctx.paths.length = ctx.notified.length = 0;
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: store } });
  await db.user.deleteMany({ where: { id: { in: [owner, ana, bia] } } });
  await db.$disconnect();
});

describe("página do orçamento", () => {
  it("abre com o segredo ou pela conta que pediu; para o resto não existe", async () => {
    const guest = await ask();
    expect(await page(guest.id, guest.token)).toContain("Preciso pintar a sala");
    await expect(page(guest.id)).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
    await expect(page(guest.id, "errado")).rejects.toThrow("404");
    const mine = await ask(ana);
    ctx.user = { id: ana };
    expect(await page(mine.id)).toContain(NAME);
    ctx.user = { id: bia };
    await expect(page(mine.id)).rejects.toThrow("404");
  });

  it("prévia do link não conta a loja nem o pedido, e não vai para a busca", () => {
    expect(metadata).toEqual({ title: "Acompanhar orçamento", robots: { index: false, follow: false } });
  });

  it("loja suspensa: sem link para ela; loja que saiu: também sem WhatsApp", async () => {
    const q = await ask();
    expect(await page(q.id, q.token)).toContain(`href="/loja/${TAG}"`);
    try {
      await db.store.update({ where: { id: store }, data: { status: "SUSPENDED" } });
      const suspended = await page(q.id, q.token);
      expect(suspended).not.toContain("/loja/");
      expect(suspended).toContain("wa.me");
      await db.store.update({ where: { id: store }, data: { deletedAt: new Date() } });
      const gone = await page(q.id, q.token);
      expect(gone).toContain(NAME);
      expect(gone).not.toMatch(/\/loja\/|wa\.me/);
    } finally {
      await db.store.update({ where: { id: store }, data: { status: "ACTIVE", deletedAt: null } });
    }
  });
});

describe("ações", () => {
  it("aceita a resposta da tela, avisa a loja uma vez e atualiza as telas dela", async () => {
    const q = await ask();
    const at = await reply(q.id, 15000);
    expect((await A.decideMyQuote(q.id, q.token, "ACCEPTED", at)).ok).toBe(true);
    expect(await statusOf(q.id)).toBe("ACCEPTED");
    expect(ctx.paths).toEqual([["/painel", "layout"], ["/equipe", "layout"], ["/pedidos"]]);
    // o segundo toque dá certo, mas não avisa de novo
    expect((await A.decideMyQuote(q.id, q.token, "ACCEPTED", at)).ok).toBe(true);
    await flush();
    expect(ctx.notified).toEqual([q.id]);
  });

  it("preço corrigido depois: não aceita, explica, e não avisa a loja", async () => {
    const q = await ask();
    const at = await reply(q.id, 15000);
    await new Promise((r) => setTimeout(r, 5));
    await reply(q.id, 30000);
    expect(await A.decideMyQuote(q.id, q.token, "ACCEPTED", at)).toEqual({ ok: false, message: "A resposta da loja mudou. Confira o novo valor e escolha de novo." });
    expect(await statusOf(q.id)).toBe("ANSWERED");
    expect(ctx.after).toHaveLength(0);
    expect(ctx.paths).toHaveLength(0);
  });

  it("desiste só antes da resposta e só com o segredo", async () => {
    const q = await ask();
    expect((await A.cancelMyQuote(q.id, "errado")).ok).toBe(false);
    expect((await A.cancelMyQuote(q.id, q.token)).ok).toBe(true);
    await flush();
    expect(ctx.notified).toEqual([q.id]);
    const late = await ask();
    await reply(late.id, 100);
    expect((await A.cancelMyQuote(late.id, late.token)).message).toContain("acabou de responder");
    expect(await statusOf(late.id)).toBe("ANSWERED");
  });

  it("entrada estranha não chega ao banco, e erro interno vira texto comum", async () => {
    const q = await ask();
    const at = await reply(q.id, 100);
    const bad = "Orçamento inválido. Atualize a página.";
    expect((await A.decideMyQuote(q.id, q.token, "REFUSED" as never, at)).message).toBe(bad);
    expect((await A.decideMyQuote(q.id, q.token, "ACCEPTED", "ontem")).message).toBe(bad);
    expect((await A.decideMyQuote({ contains: "" } as never, q.token, "ACCEPTED", at)).message).toBe(bad);
    expect((await A.cancelMyQuote("a\u0000b", "x".repeat(65))).message).toBe(bad);
    expect(await statusOf(q.id)).toBe("ANSWERED");
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const broken = vi.spyOn(db.quote, "findUnique").mockRejectedValueOnce(new Error("senha do banco: 123") as never);
    const r = await A.decideMyQuote(q.id, q.token, "ACCEPTED", at);
    broken.mockRestore();
    log.mockRestore();
    expect(r.ok).toBe(false);
    expect(r.message).not.toContain("senha");
  });

  it("limita as tentativas de um mesmo aparelho", async () => {
    ctx.ip = `vt-limite-${randomUUID()}`;
    for (let i = 0; i < 30; i++) await A.cancelMyQuote("naoexiste", "errado");
    expect((await A.cancelMyQuote("naoexiste", "errado")).message).toContain("Muitas tentativas");
    await db.rateLimit.deleteMany({ where: { key: rateLimitStoreKey(`quote-decide:${ctx.ip}`) } });
  });

  it("aviso no celular: só serviço de push conhecido e só quem pediu", async () => {
    const q = await ask();
    const sub = (endpoint: string) => ({ endpoint, keys: { p256dh: "p".repeat(30), auth: "a".repeat(12) } });
    const good = `https://fcm.googleapis.com/fcm/send/${TAG}`;
    expect((await A.watchMyQuote(q.id, q.token, sub("https://interno.local/x"))).ok).toBe(false);
    expect((await A.watchMyQuote(q.id, "errado", sub(good))).ok).toBe(false);
    expect(await A.amIWatchingQuote(q.id, good)).toBe(false);
    expect((await A.watchMyQuote(q.id, q.token, sub(good))).ok).toBe(true);
    expect(await A.amIWatchingQuote(q.id, good)).toBe(true);
    await A.unwatchMyQuote(q.id, good);
    expect(await A.amIWatchingQuote(q.id, good)).toBe(false);
  });
});

describe("/pedidos", () => {
  it("conta só com orçamento: mostra a lista, com o respondido em destaque, e nada de lista vazia", async () => {
    ctx.user = { id: bia };
    expect(await orders()).toContain("Nenhum pedido ainda");
    const waiting = await ask(bia, "Trocar a fechadura");
    const answered = await ask(bia, "Pintar o muro");
    await reply(answered.id, 12345);
    const html = await orders();
    expect(html).toContain("Orçamentos");
    expect(html).not.toContain("Nenhum pedido ainda");
    expect(html).toContain("Ver e escolher");
    expect(html).toContain("R$ 123,45");
    expect(html).toContain("Esperando a loja");
    expect(html.indexOf(`/orcamento/${answered.id}"`)).toBeLessThan(html.indexOf(`/orcamento/${waiting.id}"`));
    // a conta abre sem o segredo
    expect(html).not.toContain("?t=");
    ctx.user = { id: ana };
    expect(await orders()).not.toContain(answered.id);
  });
});
