/** Cupom que não serve para ninguém (entrega grátis onde nada é cobrado, loja sem nada para pôr na sacola): não aparece em lugar nenhum do app. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { deliveryQuote, evaluateCoupon, parseZones } from "@/lib/cart";
import { db } from "@/lib/db";
import { SERVED_CITIES } from "@/lib/served-cities";

const city = SERVED_CITIES.find((c) => c.slug === "martinopolis") ?? SERVED_CITIES[1];
vi.mock("@/lib/city", async (orig) => ({ ...(await orig<typeof import("@/lib/city")>()), currentCity: async () => city }));

const { getActiveCoupons, getCouponsForStores, getStorePage, storeCardSelectFull, toStoreCard, activeCouponWhere } = await import("@/lib/queries/public");
const { readinessCounts } = await import("@/lib/queries/readiness");

const TAG = `sem-entrega-${randomUUID().slice(0, 8)}`;
let userId = "";
const store: Record<"semEntrega" | "comEntrega", { id: string; slug: string }> = {} as never;

beforeAll(async () => {
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  userId = (await db.user.create({ data: { email: `${TAG}@teste.local`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  for (const [key, deliveryAvailable] of [["semEntrega", false], ["comEntrega", true]] as const) {
    store[key] = await db.store.create({
      data: { slug: `${TAG}-${key.toLowerCase()}`, ownerId: userId, categoryId: category.id, name: key, city: city.name, state: city.uf, status: "ACTIVE", deliveryAvailable, deliveryFee: 500, products: { create: { name: "Bolo", price: 1000 } } },
      select: { id: true, slug: true },
    });
    await db.coupon.createMany({
      data: [
        { storeId: store[key].id, code: "FRETE", title: "Entrega grátis", discountType: "FREE_DELIVERY", discountValue: 0, startsAt: new Date(Date.now() - 1000) },
        { storeId: store[key].id, code: "DEZ", title: "10% OFF", discountType: "PERCENT", discountValue: 10, startsAt: new Date(Date.now() - 1000) },
      ],
    });
  }
});
afterAll(async () => {
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

const codes = (l: { code: string }[]) => l.map((c) => c.code).sort();

describe("entrega grátis em loja sem entrega", () => {
  it("some da aba Cupons e das favoritas; a loja que entrega continua com os dois", async () => {
    const all = await getActiveCoupons(500, undefined, city);
    expect(codes(all.filter((c) => c.store.id === store.semEntrega.id))).toEqual(["DEZ"]);
    expect(codes(all.filter((c) => c.store.id === store.comEntrega.id))).toEqual(["DEZ", "FRETE"]);
    expect(codes(await getCouponsForStores([store.semEntrega.id]))).toEqual(["DEZ"]);
  });

  it("não conta no selo do cartão nem aparece na página da loja", async () => {
    const row = await db.store.findUniqueOrThrow({ where: { id: store.semEntrega.id }, select: storeCardSelectFull() });
    expect(toStoreCard(row)).toMatchObject({ couponCount: 1, topCoupon: { discountType: "PERCENT" } });
    expect(codes((await getStorePage(store.semEntrega.slug))!.coupons)).toEqual(["DEZ"]);
    expect(codes((await getStorePage(store.comEntrega.slug))!.coupons)).toEqual(["DEZ", "FRETE"]);
  });

  it("não vale no pedido nem no passo 'Crie um cupom' do painel", async () => {
    const usable = await db.coupon.findMany({ where: { storeId: store.semEntrega.id, ...activeCouponWhere(new Date(), userId) } });
    expect(codes(usable)).toEqual(["DEZ"]);
    expect((await readinessCounts([store.semEntrega.id])).get(store.semEntrega.id)?.coupons).toBe(1);
  });
});

describe("loja sem nada para pôr na sacola", () => {
  const id = () => store.comEntrega.id;
  const shown = async () => ({
    cupons: codes((await getActiveCoupons(500, undefined, city)).filter((c) => c.store.id === id())),
    cartao: toStoreCard(await db.store.findUniqueOrThrow({ where: { id: id() }, select: storeCardSelectFull() })).couponCount,
    pagina: codes((await getStorePage(store.comEntrega.slug))!.coupons),
  });
  const none = { cupons: [], cartao: 0, pagina: [] };

  it.each([
    ["só produto indisponível", { available: false }],
    ["só remédio com receita, que o app não vende", { requiresPrescription: true }],
  ])("%s: o cupom não é prometido, mas conta como criado no painel", async (_name, product) => {
    await db.product.updateMany({ where: { storeId: id() }, data: product });
    expect(await shown()).toEqual(none);
    expect((await readinessCounts([id()])).get(id())?.coupons).toBe(2);
    await db.product.updateMany({ where: { storeId: id() }, data: { available: true, requiresPrescription: false } });
    expect((await shown()).cupons).toEqual(["DEZ", "FRETE"]);
  });
});

describe("entrega grátis conforme a taxa da loja", () => {
  const centro = [{ neighborhood: "Centro", fee: 400 }];
  /** [situação, entrega da loja, o cupom serve para alguém?] */
  const cases: [string, { deliveryFee: number | null; deliveryZones?: typeof centro; deliveryZonesOnly?: boolean }, boolean][] = [
    ["taxa de R$ 5,00", { deliveryFee: 500 }, true],
    ["entrega já grátis", { deliveryFee: 0 }, false],
    ["taxa a combinar", { deliveryFee: null }, false],
    ["a combinar, com um bairro de R$ 4,00", { deliveryFee: null, deliveryZones: centro }, true],
    ["grátis, com um bairro de R$ 4,00", { deliveryFee: 0, deliveryZones: centro }, true],
    ["só nos bairros com taxa", { deliveryFee: 0, deliveryZones: centro, deliveryZonesOnly: true }, true],
    ["só nos bairros da lista, e a lista vazia", { deliveryFee: 500, deliveryZones: [], deliveryZonesOnly: true }, false],
  ];

  it.each(cases)("%s", async (_name, delivery, works) => {
    const id = store.comEntrega.id;
    await db.store.update({ where: { id }, data: { deliveryZones: [], deliveryZonesOnly: false, ...delivery } });
    // a sacola é quem decide: o app só mostra o cupom que ela aceita em algum bairro
    const rules = { deliveryFee: delivery.deliveryFee, deliveryZones: parseZones(delivery.deliveryZones), deliveryZonesOnly: Boolean(delivery.deliveryZonesOnly) };
    const coupon = { id: "x", code: "FRETE", title: "Entrega grátis", discountType: "FREE_DELIVERY", discountValue: 0, minOrder: null, oncePerCustomer: false, firstOrderOnly: false };
    const valid = (hood: string) => evaluateCoupon(coupon, { subtotal: 5000, mode: "DELIVERY", deliveryFee: deliveryQuote(rules, hood).fee }).valid;
    expect(valid("Centro") || valid("Vila Nova")).toBe(works);

    const shown = works ? ["DEZ", "FRETE"] : ["DEZ"];
    expect(codes((await getActiveCoupons(500, undefined, city)).filter((c) => c.store.id === id))).toEqual(shown);
    expect(codes(await getCouponsForStores([id]))).toEqual(shown);
    expect(toStoreCard(await db.store.findUniqueOrThrow({ where: { id }, select: storeCardSelectFull() })).couponCount).toBe(shown.length);
    expect((await readinessCounts([id])).get(id)?.coupons).toBe(shown.length);
  });
});
