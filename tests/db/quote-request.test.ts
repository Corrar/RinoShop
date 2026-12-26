/** "Pedir orçamento" na página da loja: quando o botão aparece, e o envio pela ação do servidor. */
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const IP = `vitest-orcamento-${randomUUID().slice(0, 8)}`;
const h = vi.hoisted(() => ({ later: [] as (() => unknown)[], user: null as { id: string } | null, notified: [] as string[], paths: [] as string[] }));
vi.mock("next/server", async (original) => ({ ...(await original<object>()), after: (fn: () => unknown) => void h.later.push(fn) }));
vi.mock("next/cache", async (original) => ({ ...(await original<object>()), revalidatePath: (p: string) => void h.paths.push(p) }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": IP, "user-agent": "Mozilla/5.0" }),
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/navigation", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
  usePathname: () => "/loja/x",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/auth", async (original) => ({ ...(await original<object>()), getCurrentUser: async () => h.user }));
vi.mock("@/lib/quote-notify", () => ({ notifyNewQuote: async (id: string) => void h.notified.push(id) }));

const { default: StorePage } = await import("@/app/(site)/loja/[slug]/page");
const { sendQuote } = await import("@/app/(site)/loja/[slug]/quote-actions");
const { rateLimitStoreKey } = await import("@/lib/rate-limit");

const TAG = `vt-orc-${randomUUID().slice(0, 8)}`;
let base: { ownerId: string };
let user: { id: string };
const newStore = async (name: string, category = "servicos", data: Record<string, unknown> = {}, prices: string[] = []) => {
  const c = await db.category.findUniqueOrThrow({ where: { slug: category }, select: { id: true } });
  return db.store.create({
    data: {
      ...base, slug: `${TAG}-${name}`, categoryId: c.id, name: `Loja ${name}`, city: "Rinópolis", state: "SP", status: "ACTIVE",
      products: { create: prices.map((priceType, i) => ({ name: `Item ${i}`, price: priceType === "QUOTE" ? 0 : 1000, priceType })) },
      ...data,
    },
    select: { id: true, slug: true },
  });
};
const page = async (slug: string) => renderToStaticMarkup(await StorePage({ params: Promise.resolve({ slug }), searchParams: Promise.resolve({}) }));
const buttons = (html: string) => (html.match(/<button[^>]*aria-haspopup="dialog"[^>]*>(?:(?!<\/button>).)*Pedir orçamento<\/button>/g) ?? []).length;

const form = (storeId: string, over: Record<string, string> = {}, photos: Blob[] = []) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ storeId, idemKey: `k-${randomUUID()}`, text: "Pintar a sala", wishDate: "", name: "Ana Lima", phone: "(18) 99876-5432", ...over })) fd.set(k, v);
  for (const p of photos) fd.append("photo", p, "foto");
  return fd;
};

beforeAll(async () => {
  base = await db.store.findFirstOrThrow({ where: { status: "ACTIVE", deletedAt: null }, select: { ownerId: true } });
  user = await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Bia", passwordHash: "x" }, select: { id: true } });
});
beforeEach(() => {
  h.later.length = h.notified.length = h.paths.length = 0;
  h.user = null;
});
afterAll(async () => {
  const stores = await db.store.findMany({ where: { slug: { startsWith: TAG } }, select: { id: true } });
  await db.store.deleteMany({ where: { id: { in: stores.map((s) => s.id) } } });
  await db.user.deleteMany({ where: { id: user.id } });
  const keys = [`quote:ip:${IP}`, `quote:net:${IP}`, `quote:u:${user.id}`, ...stores.flatMap((s) => [`quote:store:${s.id}`, `quote:phone:${s.id}:18998765432`])];
  await db.rateLimit.deleteMany({ where: { key: { in: keys.map(rateLimitStoreKey) } } });
  await db.$disconnect();
});

describe("página da loja", () => {
  it("serviço com itens: botão no topo (celular e computador), que abre a folha em vez de descer a página", async () => {
    const html = await page((await newStore("servico", "servicos", {}, ["FIXED"])).slug);
    expect(buttons(html)).toBe(2);
    expect(html).not.toContain('href="#catalogo"');
  });
  it("loja vazia sem contato nenhum: dá para pedir por ali também", async () => {
    const html = await page((await newStore("vazia", "lanches")).slug);
    expect(buttons(html)).toBe(3);
    expect(html).toContain("Diga o que você quer pedir");
  });
  it("saúde, pausada, sob consulta e varejo com produtos: sem o botão", async () => {
    const stores = await Promise.all([
      newStore("saude", "saude"),
      newStore("pausada", "servicos", { acceptingOrders: false }),
      newStore("consulta", "servicos", { catalogOnRequest: true }),
      newStore("varejo", "moda", {}, ["FIXED"]),
    ]);
    for (const s of stores) expect(buttons(await page(s.slug)), s.slug).toBe(0);
  });
});

describe("sendQuote", () => {
  it("visitante: grava, avisa a loja depois de responder e devolve o link com segredo", async () => {
    const s = await newStore("envio");
    const jpg = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#a33" } }).jpeg().toBuffer();
    // campo de foto vazio não conta como foto
    const r = await sendQuote(form(s.id, { wishDate: "Sem pressa" }, [new Blob([new Uint8Array(jpg)], { type: "image/jpeg" }), new Blob([])]));
    if (!r.ok) throw new Error(r.message);
    expect(r).toEqual({ ok: true, id: r.id, token: expect.stringMatching(/^[\w-]{24}$/), created: true, linked: false });
    expect(await db.quote.findUniqueOrThrow({ where: { id: r.id }, include: { _count: { select: { photos: true } } } })).toMatchObject({ userId: null, wishDate: "Sem pressa", customerPhone: "18998765432", _count: { photos: 1 } });
    expect(h.notified).toEqual([]);
    for (const fn of h.later) await fn();
    expect(h.notified).toEqual([r.id]);
    expect(h.paths).toEqual(["/pedidos", "/painel", "/equipe"]);
  });
  it("reenvio com a mesma chave: não avisa de novo, e diz quando o que chegou era outro texto", async () => {
    const s = await newStore("reenvio");
    h.user = user;
    const idemKey = `k-${randomUUID()}`;
    const a = await sendQuote(form(s.id, { idemKey }));
    if (!a.ok) throw new Error(a.message);
    expect((await db.quote.findUniqueOrThrow({ where: { id: a.id } })).userId).toBe(user.id);
    expect(a).toMatchObject({ created: true, linked: true });
    expect(await sendQuote(form(s.id, { idemKey }))).toEqual({ ...a, created: false });
    expect(await sendQuote(form(s.id, { idemKey, text: "Pintar a sala e o corredor" }))).toEqual({ ...a, created: false, before: { text: "Pintar a sala", photos: 0 } });
    expect(await sendQuote(form(s.id, { idemKey, phone: "18 99111-2222" }))).toMatchObject({ before: { text: "Pintar a sala" } });
    expect(await db.quote.count({ where: { storeId: s.id } })).toBe(1);
    expect(h.later).toHaveLength(1);
    // saiu da conta com a chave ainda guardada: pede uma nova em vez de travar
    h.user = null;
    expect(await sendQuote(form(s.id, { idemKey }))).toMatchObject({ ok: false, newKey: true });
  });
  it("enviou sem conta, entrou e enviou de novo: fica na conta", async () => {
    const s = await newStore("entrou");
    const idemKey = `k-${randomUUID()}`;
    const a = await sendQuote(form(s.id, { idemKey }));
    if (!a.ok) throw new Error(a.message);
    h.user = user;
    h.paths.length = 0;
    expect(await sendQuote(form(s.id, { idemKey }))).toEqual({ ...a, created: false, linked: true });
    expect(h.paths).toEqual(["/pedidos"]);
    expect((await db.quote.findUniqueOrThrow({ where: { id: a.id } })).userId).toBe(user.id);
    expect(h.later).toHaveLength(1);
  });
  it("com conta, o IP também conta", async () => {
    const s = await newStore("ip");
    h.user = user;
    expect(await sendQuote(form(s.id))).toMatchObject({ ok: true });
    expect(await db.rateLimit.count({ where: { key: rateLimitStoreKey(`quote:net:${IP}`) } })).toBe(1);
  });
  it("erro por campo em português; quebra de linha do navegador não estoura o limite", async () => {
    const s = await newStore("campos");
    const bad = await sendQuote(form(s.id, { text: "oi", name: "", phone: "123", wishDate: "x".repeat(81) }));
    expect(bad).toEqual({ ok: false, message: "Conte o que você precisa.", errors: { text: "Conte o que você precisa.", name: "Informe seu nome.", phone: "Informe seu WhatsApp com DDD.", wishDate: "Confira este campo." } });
    const lines = "linha 1234\n".repeat(109).trim();
    expect(lines.length).toBeLessThanOrEqual(1200);
    const r = await sendQuote(form(s.id, { text: lines.replace(/\n/g, "\r\n") }));
    if (!r.ok) throw new Error(r.message);
    expect((await db.quote.findUniqueOrThrow({ where: { id: r.id } })).text).toBe(lines);
  });
  it("loja de produtos: envio direto é recusado, mesmo com tudo esgotado", async () => {
    const message = "Esta loja não recebe pedido de orçamento pelo app. Atualize a página.";
    const s = await newStore("produtos", "moda", {}, ["FIXED"]);
    expect(await sendQuote(form(s.id))).toEqual({ ok: false, message });
    await db.product.updateMany({ where: { storeId: s.id }, data: { available: false } });
    expect(await sendQuote(form(s.id))).toEqual({ ok: false, message });
    expect(await db.quote.count({ where: { storeId: s.id } })).toBe(0);
  });
  it("loja que pausou com a página aberta: recusa com o motivo, sem trocar a chave", async () => {
    const s = await newStore("fechou", "servicos", { acceptingOrders: false });
    expect(await sendQuote(form(s.id))).toEqual({ ok: false, message: "A loja pausou os pedidos pelo app agora. Tente daqui a pouco." });
    expect(h.later).toHaveLength(0);
    expect(await sendQuote("x" as unknown as FormData)).toMatchObject({ ok: false });
  });
});
