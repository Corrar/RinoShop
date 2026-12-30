/** Painel › Peças: a lista da loja de roupa. Pouco texto, um aviso por vez e "Vendi" em cada linha. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
let max: number | null = null;
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
vi.mock("@/lib/billing", () => ({ getStoreLimits: async () => ({ maxProducts: max, maxCoupons: null }) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));
const reading = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/product-photo/enabled", () => ({ productPhotoEnabled: () => reading.on }));
const facts = vi.hoisted(() => ({ load: null as null | (() => Promise<never>) }));
vi.mock("@/lib/piece-agent/facts-server", async (original) => {
  const real = await original<typeof import("@/lib/piece-agent/facts-server")>();
  return { ...real, loadFacts: (...a: Parameters<typeof real.loadFacts>) => (facts.load ? facts.load() : real.loadFacts(...a)) };
});
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
}));

import ProdutosPage from "@/app/painel/produtos/page";
import type { Variant } from "@/lib/variants";
import { setVariants } from "@/lib/variants-server";

const TAG = `pecaslista-${randomUUID().slice(0, 8)}`;
let ownerId = "";
let storeId = "";
const choice = (id: string) => ({ id, name: id.toUpperCase(), price: 0 });
const SIZE = { id: "eixo_tam", name: "Tamanho", min: 1, max: 1, axis: "size", choices: ["p", "m"].map(choice) };
const v = (s: string, q: number): Variant => ({ s, c: "", q });
type Props = { params: Promise<Record<string, never>>; searchParams: Promise<Record<string, string>> };
const list = async (sp: Record<string, string> = {}) => renderToStaticMarkup(await (ProdutosPage as (p: Props) => Promise<React.ReactElement>)({ params: Promise.resolve({}), searchParams: Promise.resolve(sp) }));
const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replaceAll("\u00a0", " ");
async function as(slug: string, data: Record<string, unknown> = {}) {
  const cat = await db.category.upsert({ where: { slug }, update: {}, create: { slug, name: slug }, select: { id: true } });
  await db.store.update({ where: { id: storeId }, data: { categoryId: cat.id, catalogOnRequest: false, ...data } });
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })) as unknown as Record<string, unknown> };
}
async function piece(name: string, grid: Variant[] | null, more: Record<string, unknown> = {}) {
  const { id } = await db.product.create({ data: { storeId, name, price: 9900, section: "Vestidos", imageUrl: "/x.jpg", options: grid ? [SIZE] : [], ...more } });
  if (grid) await db.$transaction((tx) => setVariants(tx, id, grid));
  return id;
}

beforeAll(async () => {
  const cat = await db.category.upsert({ where: { slug: "moda" }, update: {}, create: { slug: "moda", name: "Moda" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Teste", email: `${TAG}@teste.vitraa`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: cat.id, name: "Boutique da Praça", offersServices: false } })).id;
});
beforeEach(async () => {
  await db.product.deleteMany({ where: { storeId } });
  await db.storeDeal.deleteMany({ where: { storeId } });
  max = null;
  reading.on = true;
  facts.load = null;
  await as("moda", { pieceAgent: {} });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
});

describe("lista de peças", () => {
  it("abas com o número, quantidade por tamanho e Vendi; sem resumo nem avisos empilhados", async () => {
    await piece("Vestido Floral", [v("p", 1), v("m", 2)]);
    await piece("Camisa Lisa", [v("p", 0), v("m", 1)]);
    await piece("Bolsa", null, { stock: 0, available: false });
    const html = await list();
    const t = text(html);
    expect(t).toMatch(/\|Peças\|/);
    expect(t).toMatch(/À venda\|2\|/);
    expect(t).toMatch(/Acabando\|1\|/);
    expect(t).toMatch(/Vendidas\|1\|/);
    expect(t.replaceAll("|", "")).toContain("P · M (2)");
    expect(html.match(/>Vendi</g)).toHaveLength(2);
    expect(html).toContain('href="/painel/produtos/pecas"');
    for (const x of ["No catálogo", "Adicionais", "Bolsa", "Produtos"]) expect(t, x).not.toContain(x);
    // a mais nova primeiro
    expect(t.indexOf("Camisa Lisa")).toBeLessThan(t.indexOf("Vestido Floral"));
  });
  it("peças que entraram juntas ficam na ordem das fotos", async () => {
    const createdAt = new Date();
    for (const [i, name] of ["Primeira", "Segunda", "Terceira"].entries()) await piece(name, null, { createdAt, sortOrder: i });
    const t = text(await list());
    expect([t.indexOf("Primeira"), t.indexOf("Segunda"), t.indexOf("Terceira")]).toEqual([...[t.indexOf("Primeira"), t.indexOf("Segunda"), t.indexOf("Terceira")]].sort((a, b) => a - b));
  });
  it("Vendidas abre pelo endereço antigo e oferece Repor", async () => {
    await piece("Bolsa", null, { stock: 0, available: false });
    await piece("Cinto", null, { stock: 3, available: false });
    const t = text(await list({ filtro: "repor" }));
    expect(t).toContain("Bolsa");
    expect(t).toMatch(/\|Repor\|/);
    expect(t).toMatch(/\|Voltar à venda\|/);
    expect(t).not.toMatch(/\|Vendi\|/);
  });
  it("um aviso por vez: o que trava a venda vem antes de foto e de limite", async () => {
    max = 2;
    await piece("Sem foto", null, { stock: 1, imageUrl: null });
    await piece("Travada", null, { options: [{ id: "g", name: "Embalagem", min: 1, max: 1, choices: [{ ...choice("a"), off: true }] }] });
    let t = text(await list());
    expect(t).toContain("Ninguém consegue pedir");
    expect(t).not.toMatch(/sem foto\|/);
    expect(t).not.toContain("do plano");
    await db.product.deleteMany({ where: { storeId, name: "Travada" } });
    t = text(await list());
    expect(t).not.toMatch(/sem foto/);
    // a foto que falta se põe na própria linha
    expect(t).toContain("|Pôr foto|");
  });
  it("a sugestão sai dos números da loja: cliente esperando a peça esgotada", async () => {
    const id = await piece("Vestido Floral", [v("p", 0), v("m", 0)], { stock: 0, available: false });
    await piece("Bolsa", null, { stock: 2 });
    await db.stockAlert.create({ data: { productId: id, endpoint: "https://aviso.teste/1", p256dh: "chave-falsa", auth: "chave-falsa" } });
    const html = await list();
    expect(text(html)).toContain("|1 cliente pediu para avisar quando voltar.|Repor|");
    expect(html.match(/aria-label="Agora não"/g)).toHaveLength(1);
  });
  it("parada há muito tempo: um botão para baixar o preço", async () => {
    await piece("Bolsa", null, { stock: 2, createdAt: new Date(Date.now() - 90 * 86_400_000) });
    expect(text(await list())).toContain("|Baixar o preço|");
  });
  it("parada que já está numa promoção do dia não entra na folha de baixar o preço", async () => {
    const createdAt = new Date(Date.now() - 90 * 86_400_000);
    await piece("Bolsa", null, { stock: 2, createdAt, section: "Bolsas" });
    await piece("Vestido Floral", null, { stock: 2, createdAt });
    await db.storeDeal.create({ data: { storeId, title: "Vestidos 30% off", days: [0, 1, 2, 3, 4, 5, 6], discountType: "PERCENT", discountValue: 30, sections: ["Vestidos"] } });
    expect(text(await list())).toContain("Baixar o preço de 1 peça?");
  });
  it("cliente esperando a peça sob encomenda: o cartão não manda repor", async () => {
    const id = await piece("Vestido sob medida", null, { stock: null, available: false, leadTimeDays: 7 });
    await db.stockAlert.create({ data: { productId: id, endpoint: "https://aviso.teste/2", p256dh: "chave-falsa", auth: "chave-falsa" } });
    expect(text(await list())).not.toMatch(/quando voltar\.\|Repor\|/);
  });
  it("Entender só aparece com a leitura ligada e a loja que pode usar", async () => {
    await piece("Blusa preta", null, { stock: 2 });
    await piece("Bolsa preta", null, { stock: 2 });
    const ask = { q: "vendi a pretinha M" };
    expect(text(await list(ask))).toContain("|Entender|");
    reading.on = false;
    expect(text(await list(ask))).not.toContain("|Entender|");
    reading.on = true;
    await as("moda", { status: "SUSPENDED" });
    expect(text(await list(ask))).not.toContain("|Entender|");
    await as("moda", { status: "ACTIVE" });
  });
  it("os fatos falharam ou demoram: a lista abre sem a sugestão", async () => {
    await piece("Bolsa", null, { stock: 2, createdAt: new Date(Date.now() - 90 * 86_400_000) });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    facts.load = () => Promise.reject(new Error("banco fora"));
    const t = text(await list());
    expect(t).toContain("|Bolsa|");
    expect(t).not.toContain("Baixar o preço");
    expect(log).toHaveBeenCalled();
    log.mockRestore();
    facts.load = () => new Promise(() => {});
    const from = Date.now();
    expect(text(await list())).toContain("|Bolsa|");
    expect(Date.now() - from).toBeLessThan(4_000);
  });
  it("loja sem peças: um começo, com uma ação", async () => {
    const html = await list();
    expect(text(html)).toContain("Coloque suas peças na loja");
    expect(html.match(/href="\/painel\/produtos\/pecas"/g)).toHaveLength(1);
    expect(html).not.toContain('role="search"');
  });
  it("as outras lojas continuam com a lista de sempre", async () => {
    await as("outros");
    await piece("Caneca", null);
    const t = text(await list());
    expect(t).toMatch(/\|Produtos\|/);
    expect(t).toContain("Novo produto");
    expect(t).not.toContain("Vendi|");
  });
});
