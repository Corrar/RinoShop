/** Painel › Promoção do dia: ligada, mas que nenhum cliente vê, a lista diz o motivo e não oferece Divulgar. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let storeId = "";
let ownerId = "";
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => ({ user: { id: ownerId }, store: await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } }) }) }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  usePathname: () => "/painel/promocoes",
  useSearchParams: () => new URLSearchParams(),
}));

const { default: PromocoesPage } = await import("@/app/painel/promocoes/page");
const { usableDeals, usefulDeal, dealSelect } = await import("@/lib/queries/deals");

const TAG = `promo-lista-${randomUUID().slice(0, 8)}`;
const everyDay = [0, 1, 2, 3, 4, 5, 6];
const ITEMS_OUT = "Os itens desta promoção estão esgotados ou fora de venda. Ela volta a aparecer quando voltarem.";
const list = async () => renderToStaticMarkup(await PromocoesPage({ params: Promise.resolve({}), searchParams: Promise.resolve({}) })).replace(/<!-- -->|<[^>]+>/g, " ");
/** quantas o cliente vê */
const seen = async () => usableDeals(await db.storeDeal.findMany({ where: { storeId, ...usefulDeal }, select: dealSelect })).length;
const deal = (data: object) => db.storeDeal.create({ data: { storeId, title: "Todo dia", days: everyDay, discountValue: 500, ...data } });
const item = (name: string, data: object = {}) => db.product.create({ data: { storeId, name, section: "Lanches", price: 2000, ...data }, select: { id: true } });

beforeAll(async () => {
  const category = await db.category.findFirstOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.local`, name: "Dona", passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: category.id, name: "Lista Vitest", state: "SP", status: "ACTIVE" } })).id;
});
beforeEach(async () => {
  await db.storeDeal.deleteMany({ where: { storeId } });
  await db.product.deleteMany({ where: { storeId } });
  await db.store.update({ where: { id: storeId }, data: { deliveryAvailable: true, deliveryFee: 500 } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("promoção ligada que o cliente não vê", () => {
  it("com item à venda: no ar, com Divulgar", async () => {
    await item("X-Salada");
    await deal({});
    expect(await seen()).toBe(1);
    const text = await list();
    expect(text).toContain("No ar hoje");
    expect(text).toContain("Divulgar");
    expect(text).not.toContain(ITEMS_OUT);
  });

  it("entrega grátis numa loja que parou de entregar, ou que já não cobra", async () => {
    await item("X-Salada");
    await deal({ discountType: "DELIVERY", discountValue: 0 });
    expect(await list()).toContain("Divulgar");
    for (const [data, why] of [[{ deliveryAvailable: false }, "Sua loja não faz entrega."], [{ deliveryAvailable: true, deliveryFee: 0 }, "Sua entrega já é grátis."]] as const) {
      await db.store.update({ where: { id: storeId }, data });
      expect(await seen()).toBe(0);
      const text = await list();
      expect(text).toContain(why);
      expect(text).toContain("Não aparece agora");
      expect(text).not.toContain("No ar hoje");
      expect(text).not.toContain("Divulgar");
    }
  });

  it("único item esgotado; com ele de volta, volta sozinha", async () => {
    const { id } = await item("X-Salada", { stock: 0, available: false });
    await item("Suco");
    await deal({ productIds: [id] });
    expect(await seen()).toBe(0);
    const text = await list();
    expect(text).toContain(ITEMS_OUT);
    expect(text).not.toContain("Divulgar");
    await db.product.update({ where: { id }, data: { stock: 3, available: true } });
    expect(await list()).toContain("Divulgar");
  });

  it("compre e leve com o brinde esgotado", async () => {
    const a = await item("X-Salada");
    const b = await item("Suco", { available: false });
    await deal({ discountType: "BUY", discountValue: 0, getKind: "FREE", productIds: [a.id], getProductIds: [b.id] });
    expect(await seen()).toBe(0);
    expect(await list()).toContain(ITEMS_OUT);
  });

  it("pausada não reclama de item esgotado: quem está desligada não aparece mesmo", async () => {
    await item("X-Salada", { available: false });
    await deal({ active: false });
    expect(await list()).not.toContain(ITEMS_OUT);
  });
});
