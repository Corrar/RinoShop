/** Painel › Produtos: o começo certo na loja vazia e o preço na lista em todos os jeitos de cobrar. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/app-mode-server", () => ({ isAndroidApp: async () => false }));
vi.mock("@/lib/billing", () => ({ getStoreLimits: async () => ({ maxProducts: null, maxCoupons: null }) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, refresh: () => {} }),
  redirect: (to: string) => {
    throw new Error(`para ${to}`);
  },
}));

import ProdutosPage from "@/app/painel/produtos/page";
import ComecarPage from "@/app/painel/produtos/comecar/page";
import { readyProduct } from "@/lib/ready-items";

let storeId = "";
let ownerId = "";
const cats: Record<string, string> = {};

async function as(category: string, data: Record<string, unknown> = {}) {
  await db.store.update({ where: { id: storeId }, data: { categoryId: cats[category], name: "Lista Vitest", tagline: "", serviceKind: null, offersServices: false, catalogOnRequest: false, sellsVehicles: false, ...data } });
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })) as unknown as Record<string, unknown> };
}
const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|").replaceAll("\u00a0", " ").replaceAll("&amp;", "&");
type Props = { params: Promise<Record<string, never>>; searchParams: Promise<Record<string, string>> };
const list = async (sp: Record<string, string> = {}) => renderToStaticMarkup(await (ProdutosPage as (p: Props) => Promise<React.ReactElement>)({ params: Promise.resolve({}), searchParams: Promise.resolve(sp) }));
const start = async (sp: Record<string, string> = {}) => renderToStaticMarkup(await (ComecarPage as (p: Props) => Promise<React.ReactElement>)({ params: Promise.resolve({}), searchParams: Promise.resolve(sp) }));

beforeAll(async () => {
  for (const c of await db.category.findMany({ select: { id: true, slug: true } })) cats[c.slug] = c.id;
  ownerId = (await db.user.create({ data: { name: "Lista Vitest", email: `lista-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: `lista-vitest-${randomUUID().slice(0, 8)}`, ownerId, categoryId: cats.beleza, name: "Lista Vitest" } })).id;
});
beforeEach(async () => {
  await db.product.deleteMany({ where: { storeId } });
  await db.portfolioItem.deleteMany({ where: { storeId } });
});
afterAll(async () => {
  if (storeId) await db.store.delete({ where: { id: storeId } });
  if (ownerId) await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("loja vazia", () => {
  it("barbearia: a lista pronta já aberta, com o preço de cada marcado", async () => {
    await as("beleza", { name: "Barbearia Vitest" });
    const html = await list();
    expect(text(html)).toContain("Comece pelos serviços da barbearia");
    expect(text(html)).toContain("Colocar 3 serviços na loja");
    for (const v of ["35,00", "25,00", "55,00"]) expect(html).toContain(`value="${v}"`);
    expect(html).not.toContain('value="15,00"');
    // Beleza já é de serviço: nada para ligar
    expect(html).not.toContain("turnOnServices");
  });

  it("doces: modelos sem nada marcado; pet: as duas listas", async () => {
    await as("acai-e-doces");
    const sweets = text(await list());
    expect(sweets).toContain("Comece pelos doces mais pedidos");
    expect(sweets).toContain("Marque o que você vende");
    expect(sweets).not.toContain("Presto serviços");
    await as("pet");
    expect(text(await list())).toContain("Presto serviços");
  });

  it("projetos e personalizados começam pelos trabalhos, e o passo anda com as fotos", async () => {
    await as("servicos", { serviceKind: "project" });
    expect(text(await list())).toContain("Seu trabalho vende por foto");
    expect(text(await list())).toContain("Adicionar o primeiro trabalho");
    await db.portfolioItem.createMany({ data: ["A", "B", "C"].map((title) => ({ storeId, title })) });
    const html = await list();
    expect(text(html)).toContain("Dizer o que eu faço");
    expect(html).toContain('href="/painel/produtos/comecar"');
    await as("presentes", { tagline: "Convites e lembrancinhas" });
    expect(text(await list())).toContain("Seu trabalho vende por foto");
  });

  it("sem lista do ramo, ou só de serviço com a chave desligada: o começo comum com o botão", async () => {
    await as("farmacias");
    expect(text(await list())).toContain("Cadastrar o primeiro");
    await as("outros");
    const html = text(await list());
    expect(html).toContain("Cadastrar o primeiro");
    expect(html).toContain("Presto serviços: ver lista pronta");
    await as("mercados", { catalogOnRequest: true });
    expect(text(await list())).not.toContain("Comece pelos");
  });

  it("o convite do Assistente vem antes dos começos; com itens vira uma linha; sob consulta e vazia não mostra", async () => {
    for (const [cat, next] of [["beleza", "Comece pel"], ["presentes", "Outros jeitos de começar"], ["farmacias", "Cadastrar o primeiro"]] as const) {
      await as(cat);
      const html = await list();
      expect(html.match(/href="\/painel\/assistente"/g), cat).toHaveLength(1);
      expect(text(html)).toContain("Não sabe como cadastrar?|Conte o que você faz ou tire uma dúvida.");
      expect(text(html).indexOf("Não sabe como cadastrar?"), cat).toBeLessThan(text(html).indexOf(next));
    }
    await as("mercados", { catalogOnRequest: true });
    expect(await list()).not.toContain("/painel/assistente");
    // o aviso de sob consulta diz o que o cliente vê de verdade: até 9 itens, ofertas depois da lista; com 10, o cardápio primeiro
    await db.product.createMany({ data: Array.from({ length: 9 }, (_, i) => ({ storeId, name: `Item ${i}`, price: 500 })) });
    expect(text(await list())).toContain("abaixo de “Mande sua lista”");
    await db.product.create({ data: { storeId, name: "Item 9", price: 500 } });
    expect(text(await list())).toContain("aparecem primeiro na sua página");
    expect(text(await list())).not.toContain("Mande sua lista");
    await as("farmacias", { catalogOnRequest: true });
    expect(text(await list())).toContain("abaixo de “Mande sua lista”");
    await db.product.deleteMany({ where: { storeId } });
    await as("beleza");
    await db.product.create({ data: { storeId, name: "Corte", price: 4000 } });
    const html = await list();
    expect(html.match(/href="\/painel\/assistente"/g)).toHaveLength(1);
    expect(text(html)).toContain("Não sabe como cadastrar? Fale com o Assistente");
    expect(text(html)).not.toContain("Conte o que você faz");
  });

  it("página própria: a lista, os trabalhos, e o cadastro comum quando não há lista", async () => {
    await as("moda");
    expect(text(await start())).toContain("Comece pelas peças que mais saem");
    expect(text(await start({ por: "trabalhos" }))).toContain("Seu trabalho vende por foto");
    await as("farmacias");
    await expect(start()).rejects.toThrow("para /painel/produtos/novo");
  });
});

describe("preço na lista", () => {
  it("quantidade, kg com sabores, a partir de, orçamento com referência e promoção por kg", async () => {
    await as("acai-e-doces");
    const ready = (id: string, prices: number[]) => {
      const p = readyProduct({ categorySlug: "acai-e-doces" }, "items", id, prices);
      if (typeof p === "string") throw new Error(p);
      return { ...p, measure: p.measure ?? Prisma.DbNull, storeId };
    };
    await db.product.createMany({
      data: [
        ready("brigadeiro", [7500, 13_000, 9000, 15_500]),
        ready("bolo-por-kg", [6000, 9000]),
        { storeId, name: "Bolo decorado", price: 9000, priceType: "FROM" },
        { storeId, name: "Lembrancinha", price: 400, priceType: "QUOTE" },
        { storeId, name: "Torta", price: 6000, promoPrice: 4500, measure: { unit: "kg", min: 1000, step: 500, weigh: true } },
        { storeId, name: "Pudim", price: 1200 },
      ],
    });
    const html = text(await list());
    for (const t of ["a partir de R$ 75,00 o meio cento", "R$ 60,00 a R$ 90,00 o kg", "|a partir de R$ 90,00|", "|Sob orçamento|a partir de R$ 4,00|", "|R$ 45,00 o kg|R$ 60,00|-25%", "|R$ 12,00|"]) expect(html).toContain(t);
    // o que já entrou some da lista pronta, que continua à mão
    expect(html).toContain("Ver mais itens da lista pronta");
    const more = text(await start());
    expect(more).toContain("Bolo de pote");
    expect(more).not.toContain("|Brigadeiro|");
  });
});

describe("aviso de itens a conferir", () => {
  it("aparece com a conta e some quando não há nada", async () => {
    await as("lanches");
    await db.product.create({ data: { storeId, name: "Coxinha", price: 800 } });
    expect(await list()).not.toContain("/painel/produtos/conferir");
    await db.product.create({ data: { storeId, name: "Fatias de bolo", description: "Bolos de vários sabores", price: 2300, priceType: "QUOTE" } });
    const html = await list();
    expect(html).toContain('href="/painel/produtos/conferir"');
    expect(text(html)).toContain("1 item pode ficar melhor");
  });
});
