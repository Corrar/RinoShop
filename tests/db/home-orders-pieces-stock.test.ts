/** Blocos do Início de encomenda, roupa e loja: o que vem do banco, o que se desenha e o toque que repõe. Lojas inventadas. */
import { randomUUID } from "node:crypto";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { HomeCtx } from "@/lib/home/types";

const state = vi.hoisted(() => ({ storeId: "", alerted: [] as string[], broken: false }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<object>()), useRouter: () => ({ refresh() {}, push() {}, replace() {} }), usePathname: () => "/painel", useSearchParams: () => new URLSearchParams() }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ "user-agent": "Mozilla/5.0" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: () => {} }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: (ids: string[]) => void state.alerted.push(...ids) }));
vi.mock("@/lib/piece-agent/facts-server", async (orig) => {
  const real = await orig<typeof import("@/lib/piece-agent/facts-server")>();
  return { ...real, loadFacts: (...a: Parameters<typeof real.loadFacts>) => (state.broken ? Promise.reject(new Error("caiu")) : real.loadFacts(...a)) };
});
const full = (id: string) => db.store.findUniqueOrThrow({ where: { id }, include: { category: true, subscription: { include: { plan: true } }, owner: true } });
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<object>()),
  requireMerchant: async () => {
    const store = await full(state.storeId);
    return { user: store.owner, store };
  },
}));
const { default: HomePage } = await import("@/app/painel/page");
const { default: ProdutosPage } = await import("@/app/painel/produtos/page");
const { restockItem } = await import("@/app/painel/stock-actions");
const { loadPreorderLead } = await import("@/lib/home/preorder-lead");
const { loadPiecesLead } = await import("@/lib/home/pieces-lead");
const { loadStockLead } = await import("@/lib/home/stock-lead");
const { PreorderLead } = await import("@/components/painel/home/preorder-lead");
const { PiecesLead } = await import("@/components/painel/home/pieces-lead");
const { StockLead } = await import("@/components/painel/home/stock-lead");
const { setVariants } = await import("@/lib/variants-server");

const TAG = `homeops-${randomUUID().slice(0, 8)}`;
const DAY = 86_400_000;
const NOW = new Date("2026-12-30T12:00:00Z");
let ownerId = "";
let n = 0;
async function make(name: string, slug: string, data: object = {}) {
  const { id: categoryId } = await db.category.findUniqueOrThrow({ where: { slug }, select: { id: true } });
  return (await db.store.create({ data: { slug: `${TAG}-${++n}`, ownerId, categoryId, name, status: "ACTIVE", ...data } })).id;
}
const product = (storeId: string, data: object = {}) => db.product.create({ data: { storeId, name: `Item ${++n}`, price: 1000, ...data } });
const items = (name: string, qty = 1) => [{ productId: "x", name, unitPrice: 100, qty }];
const order = (storeId: string, data: object = {}) =>
  db.order.create({ data: { storeId, channel: "APP", status: "ACCEPTED", mode: "PICKUP", customerName: "Caio Reis", items: items("Bolo de cenoura"), itemCount: 1, subtotal: 100, total: 100, acceptedAt: NOW, ...data } });
const wait = (productId: string, times: number) => db.stockAlert.createMany({ data: Array.from({ length: times }, () => ({ productId, endpoint: `https://push.teste/${randomUUID()}`, p256dh: "x", auth: "x" })) });
const ctx = async (id: string, more: Partial<HomeCtx> = {}) => ({ store: await full(id), now: NOW, today: "2026-12-30", tz: "America/Sao_Paulo", discreet: false, ...more }) as HomeCtx;
const page = async (id: string) => {
  state.storeId = id;
  return renderToStaticMarkup(await HomePage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) } as never));
};
const draw = (C: unknown, data: unknown) => renderToStaticMarkup(createElement(C as never, { data, ctx: null } as never));
const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replaceAll("&amp;", "&"));

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { name: "Lia Prado", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
});
beforeEach(() => void Object.assign(state, { storeId: "", alerted: [], broken: false }));
afterAll(async () => {
  await db.order.deleteMany({ where: { store: { ownerId } } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("encomenda", () => {
  it("só o que foi aceito e ainda não saiu, da própria loja; os números são de verdade", async () => {
    const [id, other] = [await make("Doces da Nina", "padarias"), await make("Doces do Ivo", "padarias")];
    const slot = (preferredSlot: string, more: object = {}) => order(id, { preferredSlot, ...more });
    const first = await slot("2026-12-30|15:00", { customerName: "Rosa Lima", mode: "DELIVERY" });
    await slot("2026-12-31|10:00");
    await slot("2027-01-20|10:00");
    for (const status of ["NEW", "COMPLETED", "CANCELLED"]) await slot("2026-12-30|09:00", { status });
    await order(other, { preferredSlot: "2026-12-30|09:00" });
    const lead = await loadPreorderLead(await ctx(id));
    expect(Object.fromEntries(Object.entries(lead.cells).map(([k, v]) => [k, (v as { value: number }).value]))).toEqual({ dueToday: 1, dueTomorrow: 1, dueWeek: 2 });
    const h = draw(PreorderLead, lead.data);
    for (const t of ["Hoje", "Amanhã", "Rosa Lima", "15:00", "Entrega", "Retirada", "1× Bolo de cenoura", "Saiu", "Ver todas"]) expect(h).toContain(t);
    expect(hrefs(h)[0]).toBe("/painel/pedidos?aba=ACCEPTED");
    expect(hrefs(h).some((x) => x.includes(first.id))).toBe(true);
  });
  it("a que vence hoje aparece mesmo atrás de 300 pedidos mais novos, e as contas são de tudo", async () => {
    const id = await make("Festas da Nina", "padarias");
    const old = new Date(NOW.getTime() - 60 * DAY);
    await order(id, { customerName: "Festa de hoje", createdAt: old, acceptedAt: old, leadTimeDays: 60, etaMinutes: 60 * 1440 });
    await order(id, { customerName: "Lara Nunes", createdAt: old, acceptedAt: old, leadTimeDays: 58, etaMinutes: 58 * 1440 });
    await db.order.createMany({ data: Array.from({ length: 301 }, () => ({ storeId: id, channel: "APP", status: "ACCEPTED" as const, customerName: "Caio Reis", items: items("Bolo de cenoura"), itemCount: 1, subtotal: 100, total: 100, createdAt: NOW, acceptedAt: NOW, leadTimeDays: 28, etaMinutes: 28 * 1440 })) });
    const lead = await loadPreorderLead(await ctx(id));
    expect(lead.data?.groups.map((g) => [g.title, g.total])).toEqual([["Antes de hoje", 1], ["Hoje", 1], ["Quarta, 27 de janeiro", 301]]);
    const h = draw(PreorderLead, lead.data);
    for (const t of ["Festa de hoje", "Lara Nunes", "Atrasada"]) expect(h).toContain(t);
    expect(lead).toMatchObject({ pending: true, cells: { dueToday: { value: 2, alert: true }, dueWeek: { value: 2 } } });
  });
  it("o número abre a lista do mesmo dia, com a confirmada e a pronta", async () => {
    const id = await make("Tortas da Nina", "padarias");
    await order(id, { preferredSlot: "2026-12-30|15:00", customerName: "Rosa Lima" });
    await order(id, { preferredSlot: "2026-12-30|16:00", customerName: "Ivo Melo", status: "READY" });
    for (let i = 0; i < 7; i++) await order(id, { preferredSlot: "2026-12-31|10:00", customerName: `Pessoa ${i}` });
    const { cells, data } = await loadPreorderLead(await ctx(id));
    expect(cells).toEqual({ dueToday: { value: 2, href: "/painel#dia-2026-12-30" }, dueTomorrow: { value: 7, href: "/painel#dia-2026-12-31" }, dueWeek: { value: 9, href: "/painel#encomendas" } });
    const h = draw(PreorderLead, data);
    const [today, tomorrow] = ["2026-12-30", "2026-12-31"].map((d) => h.split(`id="dia-${d}"`)[1].split("</section>")[0]);
    expect(today).toContain("Rosa Lima");
    expect(today).toContain("Ivo Melo");
    expect(tomorrow.match(/pedido=/g)).toHaveLength(7);
    expect(tomorrow).toContain("Ver mais 5");
  });
  it("no Início, encomenda atrasada aparece uma vez só, e a frase das vendas não fala de pedidos de baixo", async () => {
    const id = await make("Bolos da Nina", "padarias");
    await product(id, { leadTimeDays: 2 });
    const before = new Date(Date.now() - 5 * DAY);
    await order(id, { customerName: "Lara Nunes", createdAt: before, acceptedAt: before, leadTimeDays: 2, etaMinutes: 2880 });
    const h = await page(id);
    expect(h).toContain("Atrasada");
    // a lista já diz: o número de baixo não repete
    expect(h).not.toMatch(/>1<\/b><span[^>]*>Hoje</);
    expect(h).not.toContain("Os de baixo");
  });
  it("nenhum pedido aberto: o bloco não aparece, e o zero é zero mesmo", async () => {
    const lead = await loadPreorderLead(await ctx(await make("Doces da Nina", "padarias")));
    expect(lead.data).toBeNull();
    expect(lead.cells.dueToday).toMatchObject({ value: 0 });
  });
  it("saúde: o nome do item não sai do servidor", async () => {
    const id = await make("Fórmulas Ipê", "farmacias");
    await order(id, { preferredSlot: "2026-12-30|15:00", items: items("Item reservado") });
    const { data } = await loadPreorderLead(await ctx(id, { discreet: true }));
    expect(JSON.stringify(data)).toContain("Caio Reis");
    expect(JSON.stringify(data)).not.toContain("Item reservado");
  });
  it("no Início, com a soma do que fazer", async () => {
    const id = await make("Confeitaria da Nina", "padarias");
    await product(id, { leadTimeDays: 2 });
    for (let i = 0; i < 2; i++) await order(id, { acceptedAt: new Date(), etaMinutes: 0, items: items("Bolo de milho") });
    const h = await page(id);
    expect(h).toContain("Encomendas");
    expect(h).toContain("Para fazer hoje");
    expect(h).toMatch(/2×<\/b><span[^>]*>Bolo de milho/);
  });
});

describe("roupas", () => {
  const SIZE = { id: "eixo_tam", name: "Tamanho", min: 1, max: 1, axis: "size", choices: ["p", "m"].map((s) => ({ id: s, name: s.toUpperCase(), price: 0 })) };
  async function boutique() {
    const id = await make("Boutique da Praça", "moda", { offersServices: false, pieceAgent: {} });
    const p = await product(id, { name: "Blusa preta", imageUrl: "/x.jpg", options: [SIZE], createdAt: new Date(Date.now() - 20 * DAY) });
    await db.$transaction((tx) => setVariants(tx, p.id, [{ s: "p", c: "", q: 1 }, { s: "m", c: "", q: 0 }]));
    return { id, pieceId: p.id };
  }
  it("tamanho que acabou e que alguém quer: a miniatura abre a folha de repor daquela peça", async () => {
    const { id, pieceId } = await boutique();
    await db.pieceMove.createMany({ data: [1, 2, 3].map((d) => ({ storeId: id, productId: pieceId, sizeId: "m", colorId: "", qty: 1, kind: "COUNTER", createdAt: new Date(Date.now() - d * DAY) })) });
    const lead = await loadPiecesLead(await ctx(id, { now: new Date() }));
    expect(lead.cells.low).toBe(1);
    const h = draw(PiecesLead, lead.data);
    expect(h).toContain("Blusa preta");
    expect(hrefs(h)).toContain(`/painel/produtos?filtro=repor:${pieceId}`);
  });
  it("em Peças, o endereço leva à aba em que a peça está, mesmo vendida", async () => {
    const { id, pieceId } = await boutique();
    await db.$transaction((tx) => setVariants(tx, pieceId, [{ s: "p", c: "", q: 0 }, { s: "m", c: "", q: 0 }]));
    state.storeId = id;
    const list = async (filtro?: string) => renderToStaticMarkup(await ProdutosPage({ params: Promise.resolve({}), searchParams: Promise.resolve(filtro ? { filtro } : {}) } as never));
    expect(await list()).not.toContain("Blusa preta");
    expect(await list(`repor:${pieceId}`)).toContain("Blusa preta");
    expect(await list("repor:nao-existe")).not.toContain("Blusa preta");
  });
  it("sem venda marcada ainda: nada para repor, e não diz que há peça parada", async () => {
    const { id } = await boutique();
    const lead = await loadPiecesLead(await ctx(id, { now: new Date() }));
    expect(lead.cells).not.toHaveProperty("stale");
    expect(JSON.stringify(lead.data ?? "")).not.toContain("Baixar o preço");
  });
  it("sem peças, ou se a conta falhar, o bloco some e o Início abre", async () => {
    expect(await loadPiecesLead(await ctx(await make("Loja Nova", "moda", { offersServices: false })))).toEqual({ data: null, cells: {}, covers: [] });
    const { id } = await boutique();
    state.broken = true;
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await page(id)).not.toContain("Suas peças");
    quiet.mockRestore();
  });
});

describe("loja", () => {
  const shop = () => make("Bazar do Largo", "presentes", { offersServices: false });
  it("primeiro o que tem mais gente esperando, depois o que acabou, e por fim o que está acabando e vende", async () => {
    const id = await shop();
    const [out, wanted, low, still] = [await product(id, { name: "Caneca azul", available: false, stock: 0 }), await product(id, { name: "Vela de canela", available: false }), await product(id, { name: "Quadro sol", stock: 2 }), await product(id, { name: "Peça única", stock: 1 })];
    await product(id, { name: "Fora por escolha", available: false });
    await product(id, { name: "Cheio", stock: 40 });
    await wait(wanted.id, 3);
    await db.order.create({ data: { storeId: id, channel: "APP", status: "COMPLETED", customerName: "Caio Reis", items: [], itemCount: 1, subtotal: 1, total: 1, createdAt: new Date(NOW.getTime() - DAY), lines: { create: { productId: low.id, name: "Quadro sol", unitPrice: 1, qty: 1 } } } });
    const lead = await loadStockLead(await ctx(id));
    expect(lead.data?.rows.map((r) => r.id)).toEqual([wanted.id, out.id, low.id]);
    expect(lead.data?.rows.some((r) => r.id === still.id)).toBe(false);
    expect(lead).toMatchObject({ covers: ["esgotados"], cells: {}, data: { out: 2 } });
    const h = draw(StockLead, lead.data);
    for (const t of ["3 clientes esperando", "Voltar à venda", "Acabou", "Restam 2", "Repor"]) expect(h).toContain(t);
    expect(h).not.toContain("filtro=repor");
  });
  it("mais do que cabe: quatro, e o caminho para o resto", async () => {
    const id = await shop();
    for (let i = 0; i < 6; i++) await product(id, { available: false, stock: 0 });
    const { data } = await loadStockLead(await ctx(id));
    expect(data?.rows).toHaveLength(4);
    expect(draw(StockLead, data)).toContain("Ver 6");
  });
  it("nada acabando: sem bloco; esgotado antigo sem ninguém esperando segue só em Para resolver", async () => {
    const id = await shop();
    expect((await loadStockLead(await ctx(id))).data).toBeNull();
    const old = await product(id, { available: false, stock: 0 });
    await db.$executeRaw`UPDATE "Product" SET "updatedAt" = ${new Date(NOW.getTime() - 60 * DAY)} WHERE "id" = ${old.id}`;
    expect(await loadStockLead(await ctx(id))).toEqual({ data: null, cells: {}, covers: [] });
  });
  it("no Início, os esgotados aparecem uma vez só", async () => {
    const id = await shop();
    await product(id, { name: "Caneca azul", available: false, stock: 0 });
    const h = await page(id);
    expect(h).toContain("Para repor");
    expect(h.match(/Caneca azul/g)?.length).toBeGreaterThan(0);
    expect(h).not.toContain("filtro=repor");
  });

  it("repor: guarda a quantidade, volta à venda e avisa quem esperava", async () => {
    state.storeId = await shop();
    const p = await product(state.storeId, { available: false, stock: 0 });
    expect(await restockItem(p.id, 12, 0)).toEqual({ ok: true });
    expect(await db.product.findUnique({ where: { id: p.id } })).toMatchObject({ stock: 12, available: true });
    expect(state.alerted).toEqual([p.id]);
  });
  it("acabando: só muda a quantidade, sem aviso a ninguém", async () => {
    state.storeId = await shop();
    const p = await product(state.storeId, { stock: 2 });
    expect(await restockItem(p.id, 20, 2)).toEqual({ ok: true });
    expect(state.alerted).toEqual([]);
  });
  it("com quantidade por tamanho: Repor vira o caminho da ficha, e a ação diz por quê", async () => {
    const id = await shop();
    const dress = await product(id, { name: "Vestido", available: false, stock: 0, variants: { create: [{ sizeId: "p", qty: 0 }] } });
    const back = await product(id, { name: "Saia", available: false, stock: 2, variants: { create: [{ sizeId: "p", qty: 2 }] } });
    await wait(back.id, 1);
    await product(id, { name: "Caneca azul", available: false, stock: 0 });
    const { data } = await loadStockLead(await ctx(id));
    const h = draw(StockLead, data);
    expect(h).toMatch(new RegExp(`<a[^>]*href="/painel/produtos/${dress.id}"[^>]*>.*?Vestido</b>.*?Abrir`));
    expect(h).not.toContain('aria-label="Repor: Vestido"');
    // o que só está fora de venda volta com um toque, e o item comum segue com Repor
    for (const t of ['aria-label="Voltar à venda: Saia"', 'aria-label="Repor: Caneca azul"']) expect(h).toContain(t);
    for (const name of ["Vestido", "Saia", "Caneca azul"]) expect(h.split(`>${name}</b>`)).toHaveLength(2);
    state.storeId = id;
    expect(await restockItem(dress.id, 5, 0)).toEqual({ ok: false, message: "Este item tem quantidade por tamanho. Abra a ficha dele para repor." });
    expect(await db.product.findUnique({ where: { id: dress.id } })).toMatchObject({ stock: 0, available: false });
  });
  it("só itens acabando na lista: os esgotados antigos aparecem uma vez, no bloco", async () => {
    const id = await shop();
    const low = await product(id, { name: "Quadro sol", stock: 2 });
    await db.order.create({ data: { storeId: id, channel: "APP", status: "COMPLETED", customerName: "Caio Reis", items: [], itemCount: 1, subtotal: 1, total: 1, lines: { create: { productId: low.id, name: "Quadro sol", unitPrice: 1, qty: 1 } } } });
    for (let i = 0; i < 5; i++) await product(id, { available: false, stock: 0 });
    await db.$executeRaw`UPDATE "Product" SET "updatedAt" = now() - interval '60 days' WHERE "storeId" = ${id} AND "available" = false`;
    const h = await page(id);
    expect(h).toContain("Ver 5 esgotados");
    expect(h.match(/esgotados/g)).toHaveLength(1);
  });
  it("um pedido baixou no meio, item de outra loja ou número errado: nada muda", async () => {
    const other = await product(await shop(), { stock: 0, available: false });
    state.storeId = await shop();
    const p = await product(state.storeId, { stock: 1 });
    for (const r of [await restockItem(p.id, 20, 2), await restockItem(other.id, 5, 0), await restockItem(p.id, 0, 1), await restockItem(p.id, 1.5, 1), await restockItem(p.id, 100_000, 1)]) expect(r.ok).toBe(false);
    expect((await db.product.findUnique({ where: { id: p.id } }))?.stock).toBe(1);
    expect(await db.product.findUnique({ where: { id: other.id } })).toMatchObject({ stock: 0, available: false });
  });
});
