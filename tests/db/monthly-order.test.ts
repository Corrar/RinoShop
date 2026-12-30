/** Serviço por mês no pedido de verdade: um só, preço do período, duração gravada, recusas, promoção por quantidade e conferente. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { optionsText, parseOptionGroups, resolveLines, type CartProduct } from "@/lib/cart";
import { db } from "@/lib/db";
import { getDealItems } from "@/lib/deal-items";
import { buildMonthly, orderedMonths, parseMonthly } from "@/lib/monthly";
import { getStoreMenu } from "@/lib/queries/store-page";

vi.mock("next/cache", async (orig) => ({ ...(await orig<object>()), revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void Promise.resolve().then(fn).catch(() => undefined) }));
const { createAppOrder, readOrderItems } = await import("@/lib/orders");

const TAG = `pmes-${randomUUID().slice(0, 8)}`;
const allDay = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["00:00", "23:59"]]])));
let ownerId = "";
let storeId = "";
let id = "";
let phone = 18990300000;
const place = (picked: string[], qty = 1) =>
  createAppOrder(
    { idemKey: randomUUID(), storeId, lines: [{ productId: id, qty, note: "", options: picked }], mode: "PICKUP", coupon: null, customer: { name: TAG, phone: String(phone), address: "", reference: "" }, payment: "PIX", changeFor: null },
    null,
  );
const saved = (orderId: string) => db.order.findUniqueOrThrow({ where: { id: orderId }, select: { subtotal: true, discount: true, items: true } });

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona Exemplo", passwordHash: "x", role: "MERCHANT" } })).id;
  const c = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: c.id, name: "Nutricionista Lia Prado", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE", openingHours: allDay, offersServices: true, acceptingOrders: true, pickupAvailable: true } })).id;
});
beforeEach(async () => {
  phone++;
  await db.order.deleteMany({ where: { storeId } });
  await db.storeDeal.deleteMany({ where: { storeId } });
  await db.product.deleteMany({ where: { storeId } });
  const { price, options, monthly } = buildMonthly({ prices: { 1: 25_000, 3: 60_000 }, visits: 1, rest: [] })!;
  id = (await db.product.create({ data: { storeId, name: "Acompanhamento", section: "Consultas", price, options: options as object[], monthly: monthly as object } })).id;
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId } });
  await db.storeEvent.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("pedido", () => {
  it("vai um, pelo preço do período, com a duração que a ficha do cliente lê depois", async () => {
    const o = await place(["mes_3"], 5);
    const order = await saved(o.id);
    expect(order.subtotal).toBe(60_000);
    const [item] = readOrderItems(order.items);
    expect(item).toMatchObject({ qty: 1, unitPrice: 60_000 });
    expect(optionsText(item.options)).toBe("3 meses");
    expect(orderedMonths(item)).toBe(3);
  });
  it("sem duração, ou com uma que a loja não vende, não vira pedido", async () => {
    await expect(place([])).rejects.toThrow();
    await expect(place(["mes_12"])).rejects.toThrow();
    expect(await db.order.count({ where: { storeId } })).toBe(0);
  });
  it("“pedir de novo” leva a mesma duração; se a loja tirou, não troca por outra", async () => {
    const [item] = readOrderItems((await saved((await place(["mes_3"])).id)).items);
    const again = async () => {
      const p = await db.product.findUniqueOrThrow({ where: { id } });
      const product = { id, name: p.name, price: p.price, promoPrice: null, available: true, options: parseOptionGroups(p.options), monthly: parseMonthly(p.monthly) } as CartProduct;
      return resolveLines([{ key: "k", productId: id, qty: item.qty, note: "", options: item.options.map((x) => x.id) }], new Map([[id, product]]));
    };
    expect(await again()).toMatchObject([{ qty: 1, unitPrice: 60_000 }]);
    const one = buildMonthly({ prices: { 1: 25_000 }, visits: 1, rest: [] })!;
    await db.product.update({ where: { id }, data: { price: one.price, options: one.options as object[] } });
    expect(await again()).toEqual([]);
  });
  it("promoção que conta itens não desconta; a simples, sim", async () => {
    const deal = { storeId, title: "Promo", days: [0, 1, 2, 3, 4, 5, 6], active: true };
    await db.storeDeal.create({ data: { ...deal, discountType: "PRICE", discountValue: 1_000, minQty: 1 } });
    expect((await saved((await place(["mes_3"])).id)).discount).toBe(0);
    await db.storeDeal.deleteMany({ where: { storeId } });
    await db.storeDeal.create({ data: { ...deal, discountType: "PERCENT", discountValue: 10, minQty: 1 } });
    phone++;
    expect((await saved((await place(["mes_3"])).id)).discount).toBe(6_000);
  });
});

describe("quem lê o item", () => {
  it("a página da loja e as promoções sabem que é por mês", async () => {
    const [p] = await getStoreMenu(storeId);
    expect(parseMonthly(p.monthly)).toEqual({ visits: 1 });
    expect((await getDealItems(storeId))[0]).toMatchObject({ id, monthly: true, price: 25_000, top: 60_000 });
  });
});
