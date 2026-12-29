/** Loja começando: o item novo segue o último cadastrado, e quem vende por trabalhos não perde o passo a passo. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/painel", useSearchParams: () => new URLSearchParams(), redirect: () => {}, notFound: () => {} }));

import NovoProdutoPage from "@/app/painel/produtos/novo/page";
import PortfolioPage from "@/app/painel/trabalhos/page";

let storeId = "";
let ownerId = "";
const load = async (data: object = {}) => {
  if (Object.keys(data).length) await db.store.update({ where: { id: storeId }, data });
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true, extraCategory: true } })) as unknown as Record<string, unknown> };
};
const novo = async (query: Record<string, string> = {}) => renderToStaticMarkup(await NovoProdutoPage({ params: Promise.resolve({}), searchParams: Promise.resolve(query) } as never));
const works = async () => renderToStaticMarkup(await PortfolioPage());

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "acai-e-doces" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Começo Vitest", email: `comeco-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: `comeco-vitest-${randomUUID().slice(0, 8)}`, ownerId, categoryId: category.id, name: "Começo Vitest" } })).id;
  await load();
});
afterAll(async () => {
  if (storeId) {
    await db.portfolioItem.deleteMany({ where: { storeId } });
    await db.product.deleteMany({ where: { storeId } });
    await db.store.delete({ where: { id: storeId } });
  }
  if (ownerId) await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("trabalhos realizados, com a loja ainda sem itens", () => {
  const add = (title: string) => db.portfolioItem.create({ data: { storeId, kind: "GALLERY", title, details: "", description: "", images: [], sortOrder: 0 } });
  it("sem nenhum trabalho, dá para pedir ideias ao Assistente; com o primeiro, a porta some", async () => {
    await load({ tagline: "Decoração de festas" });
    const html = await works();
    expect(html).toContain("Peça ideias ao Assistente");
    expect(html).toContain('href="/painel/assistente"');
    const one = await add("Festa zero");
    expect(await works()).not.toContain("/painel/assistente");
    await db.portfolioItem.delete({ where: { id: one.id } });
  });
  it("diz quantos faltam e, depois, o próximo passo", async () => {
    await load({ tagline: "Decoração de festas" });
    await add("Festa um");
    expect(await works()).toContain("Faltam 2 trabalhos");
    await add("Festa dois");
    expect(await works()).toContain("Falta 1 trabalho");
    await add("Festa três");
    const html = await works();
    expect(html).toContain("Agora diga o que você faz");
    expect(html).toContain('href="/painel/produtos/comecar"');
  });
  it("não aparece para quem já tem item, vende sob consulta ou começa pela lista", async () => {
    await load({ catalogOnRequest: true });
    expect(await works()).not.toContain("Agora diga o que você faz");
    await load({ catalogOnRequest: false, tagline: "" });
    expect(await works()).not.toContain("Agora diga o que você faz");
    await load({ tagline: "Decoração de festas" });
    const p = await db.product.create({ data: { storeId, name: "Mesa", price: 0, priceType: "QUOTE", section: "Festas" } });
    expect(await works()).not.toContain("Agora diga o que você faz");
    await db.product.delete({ where: { id: p.id } });
  });
});

describe("item novo", () => {
  it("nasce na seção do último item, não na primeira da lista", async () => {
    await db.product.create({ data: { storeId, name: "Coxinha", price: 500, section: "Aaa salgados", createdAt: new Date("2026-01-01") } });
    await db.product.create({ data: { storeId, name: "Bolo", price: 6000, section: "Bolos", createdAt: new Date("2026-01-02") } });
    expect(await novo()).toContain("Seção: Bolos");
    expect(await novo({ secao: "Tortas" })).toContain("Seção: Tortas");
  });
});
