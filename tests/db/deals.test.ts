/**
 * Promoção do dia de ponta a ponta no servidor: o desconto entra sozinho no dia certo, nunca soma com cupom nem com o
 * prêmio do cartão, e fica gravado no pedido mesmo que a loja apague a promoção. O relógio dos testes é fixo.
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { db } from "@/lib/db";
import { orderDeliveryText, orderDiscounts } from "@/lib/cart";
import { dealValue } from "@/lib/deal";
import { TERMS_VERSION } from "@/lib/legal";
import { clearPublicCache } from "@/lib/public-cache";
import { getDealsToday, hasDealsToday } from "@/lib/queries/deals";
import { getAllStoreCards } from "@/lib/queries/public";
import { servedCityBySlug } from "@/lib/served-cities";

const jobs: Promise<unknown>[] = [];
let city = "rinopolis";
let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void jobs.push(Promise.resolve().then(fn)) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (n === "vitraa_cidade" ? { value: city } : undefined) }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/painel/pedidos/relatorio", useRouter: () => ({ replace() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me, getCurrentUser: async () => null }));

const { advanceOrder, cancelOrderByStore, createAppOrder, getBoardOrder, getTrackedOrder, OrderError, weighOrder } = await import("@/lib/orders");
const { getOrderInsights } = await import("@/lib/queries/merchant");
type Input = import("@/lib/orders").CheckoutInput;

const TAG = `promo-${randomUUID().slice(0, 8)}`;
const week = (from: string, to: string) => JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [[from, to]]])));
/** segunda-feira; hora de Brasília */
const MON = "2027-06-14";
const at = (hhmm: string, day = MON) => vi.setSystemTime(new Date(`${day}T${hhmm}:00-03:00`));

let owner = "", customer = "", other = "", categoryId = "";
let shop = "", rival = "", ms = "", late = "", service = "";
let soda = "", pizza = "", pizza2 = "", cake = "", rivalPizza = "", msPizza = "", latePizza = "", cut = "";

const store = (slug: string, extra: object = {}) =>
  db.store
    .create({
      data: {
        slug: `${TAG}-${slug}`, ownerId: owner, categoryId, name: `${TAG} ${slug}`, status: "ACTIVE", city: "Rinópolis", state: "SP",
        openingHours: week("08:00", "23:00"), pickupAvailable: true, deliveryAvailable: true, deliveryFee: 700, acceptsScheduled: true, ...extra,
      },
      select: { id: true },
    })
    .then((s) => s.id);
const product = (storeId: string, name: string, price: number, section: string, extra: object = {}) =>
  db.product.create({ data: { storeId, name, price, section, ...extra }, select: { id: true } }).then((p) => p.id);
/** "Leve dois": toda segunda, leve 2 de Pizzas e ganhe R$ 5 OFF */
const deal = (over: object = {}, storeId = shop) =>
  db.storeDeal.create({ data: { storeId, title: "Leve dois", days: [1], sections: ["Pizzas"], minQty: 2, discountType: "FIXED", discountValue: 500, ...over }, select: { id: true } }).then((d) => d.id);
const coupon = (code: string, discountType: string, discountValue: number, extra: object = {}) =>
  db.coupon.create({ data: { storeId: shop, code, title: code, discountType, discountValue, oncePerCustomer: false, startsAt: new Date("2026-01-01"), ...extra }, select: { id: true } }).then((c) => c.id);

let phone = 18993100000;
const place = (over: Partial<Input> = {}, userId: string | null = null) =>
  createAppOrder(
    { idemKey: randomUUID(), storeId: shop, lines: [{ productId: pizza, qty: 2, note: "" }], mode: "PICKUP", coupon: null, customer: { name: "Cliente", phone: String(phone++), address: "", reference: "" }, payment: "PIX", changeFor: null, ...over } as Input,
    userId,
  );
const row = (id: string) => db.order.findUniqueOrThrow({ where: { id } });
const uses = async (id: string) => (await db.coupon.findUniqueOrThrow({ where: { id } })).uses;

beforeAll(async () => {
  const user = (name: string, role: "MERCHANT" | "CUSTOMER") =>
    db.user.create({ data: { name, email: `${TAG}-${name}@teste.vitraa`, passwordHash: "x", role, termsVersion: TERMS_VERSION }, select: { id: true } }).then((u) => u.id);
  owner = await user("dona", "MERCHANT");
  other = await user("outra", "MERCHANT");
  customer = await user("cliente", "CUSTOMER");
  categoryId = (await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } })).id;
  const beauty = (await db.category.findUniqueOrThrow({ where: { slug: "beleza" }, select: { id: true } })).id;
  shop = await store("cantina");
  rival = await store("vizinha", { ownerId: other });
  ms = await store("ms", { city: "Três Lagoas", state: "MS" });
  late = await store("noite", { openingHours: week("18:00", "00:30") });
  service = await store("salao", { categoryId: beauty, offersServices: true });
  pizza = await product(shop, "Pizza de queijo", 4000, "Pizzas");
  pizza2 = await product(shop, "Pizza de milho", 3000, "Pizzas");
  soda = await product(shop, "Suco", 1000, "Bebidas");
  cake = await product(shop, "Bolo de festa", 5000, "Bolos", { measure: { unit: "kg", min: 1000, step: 500, weigh: true } });
  rivalPizza = await product(rival, "Pizza", 4000, "Pizzas");
  msPizza = await product(ms, "Pizza", 4000, "Pizzas");
  latePizza = await product(late, "Pizza", 4000, "Pizzas");
  cut = await product(service, "Corte", 4000, "Pizzas");
});
beforeEach(() => {
  city = "rinopolis";
  vi.useFakeTimers({ toFake: ["Date"] });
  at("12:00");
  clearPublicCache();
});
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(jobs.splice(0));
  const mine = { storeId: { in: [shop, rival, ms, late, service] } };
  await db.order.deleteMany({ where: mine });
  await db.storeDeal.deleteMany({ where: mine });
  await db.coupon.deleteMany({ where: mine });
  await db.loyaltyCard.deleteMany({ where: mine });
});
afterAll(async () => {
  const mine = { ownerId: { in: [owner, other] } };
  await db.storeEvent.deleteMany({ where: { store: mine } });
  await db.product.deleteMany({ where: { store: mine } });
  await db.store.deleteMany({ where: mine });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  clearPublicCache();
  await db.$disconnect();
});

describe("o desconto entra sozinho", () => {
  it("2 itens da seção na segunda: R$ 5 a menos, com o nome da promoção no pedido", async () => {
    const id = await deal();
    const o = await place({ lines: [{ productId: pizza, qty: 1, note: "" }, { productId: pizza2, qty: 1, note: "" }, { productId: soda, qty: 1, note: "" }], expectedTotal: 7500 });
    expect(await row(o.id)).toMatchObject({ subtotal: 8000, discount: 500, loyaltyDiscount: 0, total: 7500, dealId: id, dealTitle: "Leve dois", couponId: null, couponCode: null });
    expect(await getTrackedOrder(o.id, o.token, null)).toMatchObject({ dealTitle: "Leve dois", discount: 500 });
    expect(await getBoardOrder(shop, o.id)).toMatchObject({ dealTitle: "Leve dois", discount: 500 });
  });

  it("não desconta com 1 item, com item de outra seção, fora do dia ou pausada", async () => {
    const id = await deal();
    const none = { discount: 0, dealId: null, dealTitle: null };
    expect(await row((await place({ lines: [{ productId: pizza, qty: 1, note: "" }] })).id)).toMatchObject(none);
    expect(await row((await place({ lines: [{ productId: pizza, qty: 1, note: "" }, { productId: soda, qty: 3, note: "" }] })).id)).toMatchObject(none);
    at("12:00", "2027-06-15");
    expect(await row((await place()).id)).toMatchObject(none);
    at("12:00");
    await db.storeDeal.update({ where: { id }, data: { active: false } });
    expect(await row((await place()).id)).toMatchObject(none);
  });

  it("com duas no mesmo dia entra a que desconta mais; a cada 2 itens, repete", async () => {
    await deal();
    const best = await deal({ title: "Segunda da pizza", each: true, discountValue: 700 });
    expect(await row((await place({ lines: [{ productId: pizza, qty: 5, note: "" }] })).id)).toMatchObject({ discount: 1400, total: 18600, dealId: best });
  });

  it("promoção de outra loja nunca entra, nem apontando para um produto desta", async () => {
    await deal({ sections: [], productIds: [pizza], minQty: 1 }, rival);
    expect(await row((await place()).id)).toMatchObject({ discount: 0, dealId: null });
    expect(await row((await place({ storeId: rival, lines: [{ productId: rivalPizza, qty: 2, note: "" }] })).id)).toMatchObject({ discount: 0 });
  });

  it("entrega: a taxa continua inteira", async () => {
    await deal();
    const o = await place({ mode: "DELIVERY", customer: { name: "Cliente", phone: String(phone++), address: "Rua A, 10", reference: "" }, expectedTotal: 8200 });
    expect(await row(o.id)).toMatchObject({ discount: 500, deliveryCharged: 700, total: 8200 });
  });
});

describe("tipos novos", () => {
  const home = (extra: object = {}) => ({ mode: "DELIVERY" as const, customer: { name: "Cliente", phone: String(phone++), address: "Rua A, 10", reference: "" }, ...extra });

  it("leve 3, pague 2: a mais barata sai de graça", async () => {
    const id = await deal({ discountType: "PAY", minQty: 3, payQty: 2, discountValue: 0 });
    const lines = [{ productId: pizza, qty: 2, note: "" }, { productId: pizza2, qty: 1, note: "" }];
    expect(await row((await place({ lines, expectedTotal: 8000 })).id)).toMatchObject({ subtotal: 11000, discount: 3000, total: 8000, dealId: id });
    expect(await row((await place({ expectedTotal: 8000 })).id)).toMatchObject({ discount: 0, dealId: null });
  });

  it("2 por R$ 60, com o adicional opcional cobrado à parte", async () => {
    await deal({ discountType: "PRICE", discountValue: 6000 });
    const extra = await product(shop, "Pizza com borda", 4000, "Pizzas", { options: [{ id: "borda", name: "Borda", min: 0, max: 1, choices: [{ id: "queijo", name: "Queijo", price: 800 }] }] });
    const o = await place({ lines: [{ productId: extra, qty: 1, note: "", options: ["queijo"] }, { productId: pizza, qty: 1, note: "" }], expectedTotal: 6800 });
    expect(await row(o.id)).toMatchObject({ subtotal: 8800, discount: 2000, total: 6800 });
  });

  it("entrega grátis: a taxa zera, o nome fica no pedido e na etiqueta, e na retirada não vale", async () => {
    const id = await deal({ title: "Segunda sem taxa", discountType: "DELIVERY", discountValue: 0, minQty: 1, sections: [], minTotal: 8000 });
    const o = await place(home({ expectedTotal: 8000 }));
    const saved = await row(o.id);
    expect(saved).toMatchObject({ subtotal: 8000, discount: 700, deliveryCharged: 0, total: 8000, dealId: id, dealTitle: "Segunda sem taxa", couponCode: null });
    expect(orderDiscounts(saved)).toEqual({ items: 0, loyalty: 0, delivery: 700 });
    const board = (await getBoardOrder(shop, o.id))!;
    expect(orderDeliveryText(board, orderDiscounts(board).delivery, board.couponCode)).toBe("grátis (promoção Segunda sem taxa)");
    expect(await row((await place({ expectedTotal: 8000 })).id)).toMatchObject({ discount: 0, dealId: null });
    // abaixo do mínimo a taxa continua
    expect(await row((await place(home({ lines: [{ productId: pizza, qty: 1, note: "" }], expectedTotal: 4700 }))).id)).toMatchObject({ discount: 0, deliveryCharged: 700 });
  });

  it("entrega grátis contra cupom: vale o que economiza mais", async () => {
    await deal({ discountType: "DELIVERY", discountValue: 0, minQty: 1, sections: [] });
    const small = await coupon("TRES", "FIXED", 300);
    await coupon("NOVE", "FIXED", 900);
    expect(await row((await place(home({ coupon: "TRES", expectedTotal: 8000 }))).id)).toMatchObject({ discount: 700, deliveryCharged: 0, couponId: null, dealTitle: "Leve dois" });
    expect(await uses(small)).toBe(0);
    expect(await row((await place(home({ coupon: "NOVE", expectedTotal: 7800 }))).id)).toMatchObject({ discount: 900, deliveryCharged: 700, dealId: null });
  });

  it("a promoção de entrega acabou com a sacola aberta: a recusa diz o nome dela e o total com a taxa", async () => {
    const id = await deal({ title: "Segunda sem taxa", discountType: "DELIVERY", discountValue: 0, minQty: 1, sections: [] });
    await db.storeDeal.update({ where: { id }, data: { active: false } });
    await expect(place(home({ expectedTotal: 8000 }))).rejects.toThrow(/Segunda sem taxa não está mais valendo: agora o total é R\$\s87,00/);
  });

  it("pesar depois: a entrega continua grátis e nada sai dos itens; o leve e pague continua o combinado", async () => {
    const id = await deal({ discountType: "DELIVERY", discountValue: 0, minQty: 1, sections: [] });
    const lines = [{ productId: cake, qty: 1, amount: 2000, note: "" }, { productId: pizza, qty: 3, note: "" }];
    const weigh = async (o: string) => {
      await advanceOrder(shop, o, "NEW");
      return weighOrder(shop, o, [{ index: 0, amount: 2200 }]);
    };
    const a = await place(home({ lines, expectedTotal: 22000 }));
    expect(await weigh(a.id)).toMatchObject({ ok: true, total: 23000 });
    expect(await row(a.id)).toMatchObject({ subtotal: 23000, discount: 700, deliveryCharged: 0, total: 23000 });
    await db.storeDeal.update({ where: { id }, data: { active: false } });
    // o bolo por quilo não completa os 3 nem sai de graça
    await deal({ discountType: "PAY", minQty: 3, payQty: 2, discountValue: 0, sections: [] });
    const b = await place({ lines, expectedTotal: 18000 });
    expect(await row(b.id)).toMatchObject({ subtotal: 22000, discount: 4000 });
    expect(await weigh(b.id)).toMatchObject({ ok: true, total: 19000 });
  });

  it("leve 3, pague 2: o suco a mais não troca a pizza grátis pelo suco", async () => {
    await deal({ discountType: "PAY", minQty: 3, payQty: 2, discountValue: 0, sections: [] });
    const lines = [{ productId: pizza, qty: 3, note: "" }, { productId: soda, qty: 1, note: "" }];
    expect(await row((await place({ lines, expectedTotal: 9000 })).id)).toMatchObject({ subtotal: 13000, discount: 4000, total: 9000 });
  });

  it("pedido mínimo: vale no valor exato, conta só os itens (sem a taxa) e não vale com 1 centavo a menos", async () => {
    const id = await deal({ discountType: "PRICE", minQty: 2, discountValue: 6000, minTotal: 8000 });
    expect(await row((await place(home({ expectedTotal: 6700 }))).id)).toMatchObject({ discount: 2000, total: 6700, dealId: id });
    await db.storeDeal.update({ where: { id }, data: { minTotal: 8001 } });
    expect(await row((await place(home({ expectedTotal: 8700 }))).id)).toMatchObject({ discount: 0, total: 8700, dealId: null });
    // a sacola do navegador dizendo que ainda vale não é aceita
    await expect(place(home({ expectedTotal: 6700 }))).rejects.toThrow(OrderError);
  });

  it("taxa por bairro: sai a do bairro do pedido; bairro com entrega a combinar não ganha nada nem quebra", async () => {
    await deal({ discountType: "DELIVERY", discountValue: 0, minQty: 1, sections: [] });
    const lines = [{ productId: pizza, qty: 1, note: "" }];
    const send = (neighborhood: string, expectedTotal: number) => place(home({ lines, neighborhood, expectedTotal }) as Partial<Input>);
    try {
      await db.store.update({ where: { id: shop }, data: { deliveryFee: null, deliveryZones: [{ neighborhood: "Centro", fee: 400 }] } });
      expect(await row((await send("Centro", 4000)).id)).toMatchObject({ discount: 400, deliveryCharged: 0, total: 4000 });
      expect(await row((await send("Vila Nova", 4000)).id)).toMatchObject({ discount: 0, total: 4000, dealId: null });
    } finally {
      await db.store.update({ where: { id: shop }, data: { deliveryFee: 700, deliveryZones: [] } });
    }
  });

  it("agendado: a entrega grátis vale pelo dia marcado", async () => {
    await deal({ title: "Terça sem taxa", days: [2], discountType: "DELIVERY", discountValue: 0, minQty: 1, sections: [] });
    expect(await row((await place(home({ expectedTotal: 8700 }))).id)).toMatchObject({ deliveryCharged: 700, dealId: null });
    expect(await row((await place(home({ preferredSlot: "2027-06-15|19:00", expectedTotal: 8000 }))).id)).toMatchObject({ deliveryCharged: 0, discount: 700, dealTitle: "Terça sem taxa" });
  });

  it("entrega grátis não é anunciada por loja sem taxa para tirar", async () => {
    await deal({ discountType: "DELIVERY", discountValue: 0, minQty: 1, sections: [] });
    const where = servedCityBySlug("rinopolis")!;
    const listed = async () => {
      clearPublicCache();
      return (await getDealsToday(where)).some((d) => d.store.id === shop);
    };
    expect(await listed()).toBe(true);
    try {
      await db.store.update({ where: { id: shop }, data: { deliveryFee: 0 } });
      expect(await listed()).toBe(false);
      await db.store.update({ where: { id: shop }, data: { deliveryFee: 700, deliveryAvailable: false } });
      expect(await listed()).toBe(false);
    } finally {
      await db.store.update({ where: { id: shop }, data: { deliveryFee: 700, deliveryAvailable: true } });
    }
  });
});

describe("compre e leve, faixas, teto e condições", () => {
  const buy = (over: object = {}) => deal({ title: "Pizza com suco", discountType: "BUY", minQty: 1, each: true, discountValue: 299, getSections: ["Bebidas"], ...over });
  const lines = (pizzas = 1, sodas = 1) => [{ productId: pizza, qty: pizzas, note: "" }, { productId: soda, qty: sodas, note: "" }];
  const home = (extra: object = {}) => ({ mode: "DELIVERY" as const, customer: { name: "Cliente", phone: String(phone++), address: "Rua A, 10", reference: "" }, ...extra });

  it("o suco sai por R$ 2,99, com o nome da promoção no pedido, no acompanhamento e no quadro", async () => {
    const id = await buy();
    const o = await place({ lines: lines(), expectedTotal: 4299 });
    expect(await row(o.id)).toMatchObject({ subtotal: 5000, discount: 701, total: 4299, dealId: id, dealTitle: "Pizza com suco" });
    expect(await getTrackedOrder(o.id, o.token, null)).toMatchObject({ dealTitle: "Pizza com suco", discount: 701 });
    expect(await getBoardOrder(shop, o.id)).toMatchObject({ dealTitle: "Pizza com suco", discount: 701 });
    expect(await row((await place({ lines: lines(2, 3), expectedTotal: 9598 })).id)).toMatchObject({ discount: 1402 });
    expect(await row((await place({ lines: lines(1, 0).slice(0, 1), expectedTotal: 4000 })).id)).toMatchObject({ discount: 0, dealId: null });
  });

  it("uma vez por pedido, item escolhido um a um, e o que está em promoção própria sai do preço dela", async () => {
    const cheap = await product(shop, "Suco do dia", 1000, "Outros", { promoPrice: 800 });
    const water = await product(shop, "Água", 250, "Outros");
    await buy({ each: false, getSections: [], getProductIds: [cheap, water] });
    const send = (productId: string, qty: number, expectedTotal: number) => place({ lines: [{ productId: pizza, qty: 2, note: "" }, { productId, qty, note: "" }], expectedTotal });
    expect(await row((await send(cheap, 2, 9099)).id)).toMatchObject({ subtotal: 9600, discount: 501 });
    expect(await row((await send(water, 1, 8250)).id)).toMatchObject({ discount: 0, dealId: null });
  });

  it("adicional opcional do suco é cobrado à parte", async () => {
    await buy();
    const juice = await product(shop, "Suco com leite", 1000, "Bebidas", { options: [{ id: "ex", name: "Extra", min: 0, max: 1, choices: [{ id: "leite", name: "Leite", price: 200 }] }] });
    const o = await place({ lines: [{ productId: pizza, qty: 1, note: "" }, { productId: juice, qty: 1, note: "", options: ["leite"] }], expectedTotal: 4499 });
    expect(await row(o.id)).toMatchObject({ subtotal: 5200, discount: 701, total: 4499 });
  });

  it("2º com 50%, com teto; brinde", async () => {
    const id = await deal({ discountType: "BUY", minQty: 1, each: true, discountValue: 50, getKind: "PERCENT", maxOff: 1200 });
    const two = [{ productId: pizza, qty: 1, note: "" }, { productId: pizza2, qty: 1, note: "" }];
    expect(await row((await place({ lines: two, expectedTotal: 5800 })).id)).toMatchObject({ discount: 1200 });
    await db.storeDeal.update({ where: { id }, data: { maxOff: 0 } });
    expect(await row((await place({ lines: two, expectedTotal: 5500 })).id)).toMatchObject({ discount: 1500 });
    await db.storeDeal.update({ where: { id }, data: { minQty: 2, getKind: "FREE", discountValue: 0, getSections: ["Bebidas"] } });
    expect(await row((await place({ lines: lines(2, 2), expectedTotal: 9000 })).id)).toMatchObject({ discount: 1000 });
  });

  it("faixas por valor e % com teto", async () => {
    const id = await deal({ discountType: "TIERS", minQty: 1, discountValue: 0, sections: [], tiers: [{ by: "MONEY", from: 5000, kind: "FIXED", value: 500 }, { by: "MONEY", from: 10000, kind: "FIXED", value: 1500 }] });
    expect(await row((await place({ lines: lines(1, 1), expectedTotal: 4500 })).id)).toMatchObject({ discount: 500 });
    expect(await row((await place({ lines: lines(2, 2), expectedTotal: 8500 })).id)).toMatchObject({ subtotal: 10000, discount: 1500 });
    await db.storeDeal.update({ where: { id }, data: { discountType: "PERCENT", discountValue: 20, maxOff: 1500 } });
    expect(await row((await place({ lines: lines(2, 2), expectedTotal: 8500 })).id)).toMatchObject({ discount: 1500 });
  });

  it("só no Pix: o servidor confere a forma enviada, e não o total que a sacola mandou", async () => {
    await deal({ title: "Pix da segunda", sections: [], minQty: 1, discountType: "PERCENT", discountValue: 5, payWith: ["PIX"] });
    expect(await row((await place({ expectedTotal: 7600 })).id)).toMatchObject({ discount: 400, dealTitle: "Pix da segunda", payment: "PIX" });
    expect(await row((await place({ payment: "CARD", expectedTotal: 8000 })).id)).toMatchObject({ discount: 0, dealId: null });
    await expect(place({ payment: "CARD", expectedTotal: 7600 })).rejects.toThrow(/A promoção Pix da segunda só vale no Pix: agora o total é R\$\s80,00/);
    await expect(place({ payment: null, expectedTotal: 7600 })).rejects.toThrow(OrderError);
    // a loja parou de aceitar Pix
    await db.store.update({ where: { id: shop }, data: { payments: "CARD" } });
    try {
      await expect(place({ expectedTotal: 7600 })).rejects.toThrow(OrderError);
      clearPublicCache();
      expect((await getDealsToday(servedCityBySlug("rinopolis")!)).some((d) => d.store.id === shop)).toBe(false);
    } finally {
      await db.store.update({ where: { id: shop }, data: { payments: "PIX,CARD,CASH" } });
    }
  });

  it("só na retirada", async () => {
    await deal({ title: "Retire e ganhe", sections: [], minQty: 1, discountType: "PERCENT", discountValue: 10, receive: "PICKUP" });
    expect(await row((await place({ expectedTotal: 7200 })).id)).toMatchObject({ discount: 800 });
    expect(await row((await place(home({ expectedTotal: 8700 }))).id)).toMatchObject({ discount: 0 });
    await expect(place(home({ expectedTotal: 7900 }))).rejects.toThrow(/Retire e ganhe só vale na retirada/);
  });

  it("cupom maior ganha, menor não é gasto", async () => {
    await buy();
    const small = await coupon("TRES", "FIXED", 300);
    await coupon("NOVE", "FIXED", 900);
    expect(await row((await place({ lines: lines(), coupon: "TRES", expectedTotal: 4299 })).id)).toMatchObject({ discount: 701, couponId: null });
    expect(await uses(small)).toBe(0);
    expect(await row((await place({ lines: lines(), coupon: "NOVE", expectedTotal: 4100 })).id)).toMatchObject({ discount: 900, dealId: null });
  });

  it("pesar: o que saiu no compre e leve não muda; % com teto para no teto; a faixa em % acompanha o peso", async () => {
    const kg = { productId: cake, qty: 1, amount: 2000, note: "" };
    const weigh = async (o: string) => {
      await advanceOrder(shop, o, "NEW");
      return weighOrder(shop, o, [{ index: 0, amount: 2200 }]);
    };
    const id = await buy();
    const a = await place({ lines: [kg, ...lines()], expectedTotal: 14299 });
    expect(await weigh(a.id)).toMatchObject({ ok: true, total: 15299 });
    await db.storeDeal.update({ where: { id }, data: { discountType: "PERCENT", discountValue: 10, sections: [], maxOff: 1050 } });
    const b = await place({ lines: [kg], expectedTotal: 9000 });
    expect(await weigh(b.id)).toMatchObject({ ok: true, total: 9950 });
    await db.storeDeal.update({ where: { id }, data: { discountType: "TIERS", discountValue: 0, maxOff: 0, tiers: [{ by: "MONEY", from: 5000, kind: "PERCENT", value: 5 }, { by: "MONEY", from: 10000, kind: "PERCENT", value: 10 }] } });
    const c = await place({ lines: [kg], expectedTotal: 9000 });
    expect(await weigh(c.id)).toMatchObject({ ok: true, total: 9900 });
  });

  it("a sacola aberta e a loja mexeu: esgotou o suco, mudou o preço, trocou o que se leva ou pôs condição; nada é cobrado diferente do que se via", async () => {
    const id = await buy();
    const send = (over: Partial<Input> = {}) => place({ lines: lines(), expectedTotal: 4299, ...over });
    const change = (data: object) => db.storeDeal.update({ where: { id }, data });
    await db.product.update({ where: { id: soda }, data: { available: false } });
    try {
      await expect(send()).rejects.toThrow(OrderError);
    } finally {
      await db.product.update({ where: { id: soda }, data: { available: true } });
    }
    await change({ discountValue: 499 });
    await expect(send()).rejects.toThrow(/R\$\s44,99/);
    await change({ discountValue: 299, getSections: ["Bolos"] });
    await expect(send()).rejects.toThrow(/R\$\s50,00/);
    await change({ getSections: ["Bebidas"], payWith: ["CASH"], receive: "DELIVERY" });
    await expect(send()).rejects.toThrow(/Pizza com suco só vale no dinheiro e na entrega/);
    await change({ payWith: [], receive: "", active: false });
    await expect(send()).rejects.toThrow(/Pizza com suco não está mais valendo/);
    expect(await db.order.count({ where: { storeId: shop } })).toBe(0);
  });

  it("linha estragada no banco: o pedido sai pelo preço cheio, nunca com a promoção na loja toda ou no item errado", async () => {
    const id = await buy({ getKind: "FREE", discountValue: 0 });
    const cheat = async (data: object) => {
      await db.storeDeal.update({ where: { id }, data });
      return row((await place({ lines: lines(), expectedTotal: 5000 })).id);
    };
    for (const data of [{ getSections: "Bebidas" }, { getSections: [], getProductIds: [1] }, { getProductIds: [], getSections: ["Bebidas"], sections: { a: 1 } }, { sections: ["Pizzas"], payWith: ["BOLETO"] }, { payWith: [], receive: "MOTO" }, { receive: "", getKind: "SORTEIO" }])
      expect(await cheat(data)).toMatchObject({ discount: 0, dealId: null, total: 5000 });
  });

  it("item de outra loja no que se leva não desconta nada desta", async () => {
    await buy({ getSections: [], getProductIds: [rivalPizza] });
    expect(await row((await place({ lines: lines(2, 1), expectedTotal: 9000 })).id)).toMatchObject({ discount: 0 });
    await expect(place({ lines: [{ productId: pizza, qty: 1, note: "" }, { productId: rivalPizza, qty: 1, note: "" }], expectedTotal: 4299 })).rejects.toThrow(OrderError);
  });

  it("por peso e sob orçamento não saem com vantagem, mas o por peso completa a compra", async () => {
    const quote = await product(shop, "Bolo decorado", 0, "Bolos", { priceType: "QUOTE" });
    await buy({ getSections: ["Bolos"], getKind: "FREE", discountValue: 0 });
    const kg = { productId: cake, qty: 1, amount: 1000, note: "" };
    expect(await row((await place({ lines: [{ productId: pizza, qty: 1, note: "" }, kg, { productId: quote, qty: 1, note: "" }] })).id)).toMatchObject({ discount: 0, subtotal: 9000 });
    await db.storeDeal.updateMany({ where: { storeId: shop }, data: { sections: ["Bolos"], getSections: ["Bebidas"] } });
    expect(await row((await place({ lines: [kg, { productId: soda, qty: 1, note: "" }], expectedTotal: 5000 })).id)).toMatchObject({ discount: 1000 });
  });

  it("de madrugada vale até a loja fechar; serviço (corte + barba) no local", async () => {
    const juice = await product(late, "Suco", 1000, "Bebidas");
    await buy({ storeId: late });
    const night = (expectedTotal: number) => place({ storeId: late, lines: [{ productId: latePizza, qty: 1, note: "" }, { productId: juice, qty: 1, note: "" }], expectedTotal });
    at("00:15", "2027-06-15");
    expect(await row((await night(4299)).id)).toMatchObject({ discount: 701 });
    at("20:00", "2027-06-15");
    await expect(night(4299)).rejects.toThrow(/não está mais valendo/);
    at("12:00");
    const beard = await product(service, "Barba", 3000, "Barba");
    await buy({ storeId: service, title: "Corte e barba", getSections: ["Barba"], discountValue: 1500, receive: "PICKUP" });
    const o = await place({ storeId: service, lines: [{ productId: cut, qty: 1, note: "" }, { productId: beard, qty: 1, note: "" }], expectedTotal: 5500 });
    expect(await row(o.id)).toMatchObject({ discount: 1500, dealTitle: "Corte e barba" });
  });

  it("combo: conta como 1 item na compra e no que se leva, e os itens de dentro não valem sozinhos", async () => {
    const box = await product(shop, "Combo da casa", 3000, "Combos", { comboItems: [{ productId: pizza, qty: 1 }, { productId: soda, qty: 1 }] });
    const id = await buy();
    const only = [{ productId: box, qty: 1, note: "" }];
    // tem pizza e suco dentro, mas é um item de outra seção
    expect(await row((await place({ lines: only, expectedTotal: 3000 })).id)).toMatchObject({ discount: 0, dealId: null });
    await db.storeDeal.update({ where: { id }, data: { sections: ["Combos"] } });
    expect(await row((await place({ lines: [...only, { productId: soda, qty: 1, note: "" }], expectedTotal: 3299 })).id)).toMatchObject({ discount: 701 });
    await db.storeDeal.update({ where: { id }, data: { sections: ["Pizzas"], getSections: [], getProductIds: [box], getKind: "PERCENT", discountValue: 50 } });
    expect(await row((await place({ lines: [...only, { productId: pizza, qty: 1, note: "" }], expectedTotal: 5500 })).id)).toMatchObject({ subtotal: 7000, discount: 1500 });
  });

  it("prêmio do cartão no lugar do compre e leve: um só entra", async () => {
    await buy();
    await db.store.update({ where: { id: shop }, data: { loyaltyEnabled: true, loyaltyRewardType: "FIXED", loyaltyRewardAmount: 300 } });
    await db.loyaltyCard.deleteMany({ where: { storeId: shop, userId: customer } });
    await db.loyaltyCard.create({ data: { storeId: shop, userId: customer, rewards: 1 } });
    try {
      expect(await row((await place({ lines: lines(), useReward: true, expectedTotal: 4700 }, customer)).id)).toMatchObject({ discount: 300, loyaltyDiscount: 300, dealId: null });
      expect(await row((await place({ lines: lines(), expectedTotal: 4299 }, customer)).id)).toMatchObject({ discount: 701, loyaltyDiscount: 0 });
    } finally {
      await db.store.update({ where: { id: shop }, data: { loyaltyEnabled: false } });
      await db.loyaltyCard.deleteMany({ where: { storeId: shop, userId: customer } });
    }
  });

  it("cupom só da pessoa (indicação): fica guardado quando a promoção vale mais", async () => {
    await buy();
    const mine = await coupon("AMIGO", "FIXED", 500, { userId: customer, oncePerCustomer: true });
    expect(await row((await place({ lines: lines(), coupon: "AMIGO", expectedTotal: 4299 }, customer)).id)).toMatchObject({ discount: 701, couponId: null });
    expect(await uses(mine)).toBe(0);
    // sem a promoção na conta, o cupom continua servindo
    expect(await row((await place({ lines: lines(1, 0).slice(0, 1), coupon: "AMIGO", expectedTotal: 3500 }, customer)).id)).toMatchObject({ discount: 500, dealId: null });
    expect(await uses(mine)).toBe(1);
  });

  it("aparece na cidade só enquanto há o que levar", async () => {
    await buy();
    const listed = async () => {
      clearPublicCache();
      return (await getDealsToday(servedCityBySlug("rinopolis")!)).some((d) => d.store.id === shop);
    };
    expect(await listed()).toBe(true);
    await db.product.updateMany({ where: { storeId: shop, section: "Bebidas" }, data: { available: false } });
    try {
      expect(await listed()).toBe(false);
    } finally {
      await db.product.updateMany({ where: { storeId: shop, section: "Bebidas" }, data: { available: true } });
    }
  });
});

describe("a sacola mostrou o desconto e ele não vale mais", () => {
  it("a recusa diz o nome da promoção e o total novo, e nada é gravado", async () => {
    const id = await deal();
    at("00:05", "2027-06-15");
    await db.store.update({ where: { id: shop }, data: { openingHours: week("00:00", "00:00") } });
    try {
      await expect(place({ expectedTotal: 7500 })).rejects.toThrow(/A promoção Leve dois não está mais valendo: agora o total é R\$\s80,00\. Confira a sacola/);
      at("12:00");
      await db.storeDeal.update({ where: { id }, data: { active: false } });
      await expect(place({ expectedTotal: 7500 })).rejects.toThrow(/Leve dois não está mais valendo/);
      // o preço do item mudou de verdade: continua o aviso de preço
      await expect(place({ expectedTotal: 7300 })).rejects.toThrow(/Os preços da loja mudaram/);
    } finally {
      await db.store.update({ where: { id: shop }, data: { openingHours: week("08:00", "23:00") } });
    }
    expect(await db.order.count({ where: { storeId: shop } })).toBe(0);
  });

  it("agendado: vale o dia marcado, e não o dia do envio", async () => {
    await deal();
    await expect(place({ preferredSlot: "2027-06-15|19:00", expectedTotal: 7500 })).rejects.toThrow(/Leve dois não vale no dia ou horário escolhido/);
    expect(await row((await place({ preferredSlot: "2027-06-15|19:00", expectedTotal: 8000 })).id)).toMatchObject({ discount: 0, dealId: null });
    at("12:00", "2027-06-13");
    expect(await row((await place({ preferredSlot: `${MON}|19:00`, expectedTotal: 7500 })).id)).toMatchObject({ discount: 500, preferredSlot: `${MON}|19:00` });
  });

  it("dia que o pedido não guarda não serve para pegar a promoção de outro dia", async () => {
    await deal();
    await deal({}, service);
    at("12:00", "2027-06-15");
    // segunda-feira fora do prazo de agendamento, e período (que só serviço tem) numa loja de comida
    for (const preferredSlot of ["2027-08-02|19:00", "2027-06-21|MORNING"]) expect(await row((await place({ preferredSlot })).id)).toMatchObject({ discount: 0 });
    // no serviço o dia preferido é o do atendimento: vale
    const lines = [{ productId: cut, qty: 2, note: "" }];
    expect(await row((await place({ storeId: service, lines, preferredSlot: "2027-06-21|MORNING" })).id)).toMatchObject({ discount: 500, preferredSlot: "2027-06-21|MORNING" });
    expect(await row((await place({ storeId: service, lines })).id)).toMatchObject({ discount: 0 });
  });

  it("serviço por período e promoção com horário: vale o período escolhido", async () => {
    await deal({ from: "08:00", to: "11:00" }, service);
    at("12:00", "2027-06-15");
    const lines = [{ productId: cut, qty: 2, note: "" }];
    for (const [period, discount] of [["MORNING", 500], ["ANY", 500], ["EVENING", 0]] as const)
      expect(await row((await place({ storeId: service, lines, preferredSlot: `2027-06-21|${period}` })).id)).toMatchObject({ discount });
  });
});

describe("a loja mexe na promoção bem na hora do envio", () => {
  /** segura a loja travada para o pedido parar entre a conta e a gravação, e então mexe na promoção */
  async function during(change: () => Promise<unknown>) {
    let sent: Promise<unknown> = Promise.resolve();
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${shop} FOR UPDATE`;
      sent = place({ expectedTotal: 7500 }).catch((e: Error) => e);
      const waiting = async () => Number((await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`)[0].n);
      for (let i = 0; i < 200 && !(await waiting()); i++) await new Promise((r) => setTimeout(r, 10));
      expect(await waiting()).toBeGreaterThan(0);
      await change();
    });
    return sent;
  }
  it("apagada ou pausada: diz o nome dela, em vez de um erro sem explicação, e nada é gravado", async () => {
    const id = await deal();
    const changes = [() => db.storeDeal.update({ where: { id }, data: { active: false } }), () => db.storeDeal.delete({ where: { id } })];
    for (const change of changes) {
      await db.storeDeal.updateMany({ where: { id }, data: { active: true } });
      const e = await during(change);
      expect(e).toBeInstanceOf(OrderError);
      expect((e as Error).message).toContain("Leve dois");
    }
    expect(await db.order.count({ where: { storeId: shop } })).toBe(0);
  });
});

describe("não soma com cupom nem com o prêmio", () => {
  it("cupom menor fica de fora e não é gasto; o maior vale e é gasto", async () => {
    const id = await deal();
    const small = await coupon("TRES", "FIXED", 300);
    const big = await coupon("NOVE", "FIXED", 900, { maxUses: 5 });
    expect(await row((await place({ coupon: "TRES", expectedTotal: 7500 })).id)).toMatchObject({ discount: 500, dealId: id, couponId: null, couponCode: null });
    expect(await uses(small)).toBe(0);
    expect(await row((await place({ coupon: "NOVE", expectedTotal: 7100 })).id)).toMatchObject({ discount: 900, dealId: null, dealTitle: null, couponId: big, couponCode: "NOVE" });
    expect(await uses(big)).toBe(1);
  });

  it("cupom que não vale para a pessoa não atrapalha: a promoção entra", async () => {
    await deal();
    const once = await coupon("UMAVEZ", "FIXED", 900, { oncePerCustomer: true });
    // sem conta
    expect(await row((await place({ coupon: "UMAVEZ", expectedTotal: 7500 })).id)).toMatchObject({ discount: 500, couponId: null });
    // com conta: usa, e no pedido seguinte a sacola já conta só com a promoção
    expect(await row((await place({ coupon: "UMAVEZ" }, customer)).id)).toMatchObject({ discount: 900, couponId: once });
    expect(await row((await place({ coupon: "UMAVEZ", expectedTotal: 7500 }, customer)).id)).toMatchObject({ discount: 500, couponId: null, dealTitle: "Leve dois" });
    expect(await uses(once)).toBe(1);
    // esgotado também
    expect(await row((await place({ coupon: "NAOEXISTE", expectedTotal: 7500 })).id)).toMatchObject({ discount: 500 });
    // sem promoção no dia, a recusa de sempre
    at("12:00", "2027-06-15");
    await expect(place({ coupon: "UMAVEZ" }, customer)).rejects.toThrow(/Você já usou este cupom/);
  });

  it("prêmio do cartão ganha da promoção, mesmo valendo menos", async () => {
    await deal({ discountValue: 2000 });
    await db.store.update({ where: { id: shop }, data: { loyaltyEnabled: true, loyaltyRewardType: "FIXED", loyaltyRewardAmount: 1000 } });
    await db.loyaltyCard.create({ data: { storeId: shop, userId: customer, rewards: 1 } });
    try {
      expect(await row((await place({ useReward: true, expectedTotal: 7000 }, customer)).id)).toMatchObject({ discount: 1000, loyaltyDiscount: 1000, dealId: null, dealTitle: null });
      expect(await row((await place({ expectedTotal: 6000 }, customer)).id)).toMatchObject({ discount: 2000, loyaltyDiscount: 0, dealTitle: "Leve dois" });
    } finally {
      await db.store.update({ where: { id: shop }, data: { loyaltyEnabled: false } });
    }
  });
});

describe("o dia é o da loja", () => {
  it("loja que fecha 00:30: a promoção de segunda vale até fechar, e a de terça não começa à meia-noite para quem fechou", async () => {
    await deal({}, late);
    const lines = [{ productId: latePizza, qty: 2, note: "" }];
    at("00:20", "2027-06-15");
    expect(await row((await place({ storeId: late, lines })).id)).toMatchObject({ discount: 500 });
    at("19:00", "2027-06-15");
    expect(await row((await place({ storeId: late, lines })).id)).toMatchObject({ discount: 0 });
  });

  it("Mato Grosso do Sul: à 00:30 de terça em Brasília ainda é segunda lá", async () => {
    await db.store.update({ where: { id: ms }, data: { openingHours: week("08:00", "23:59") } });
    await deal({}, ms);
    const lines = [{ productId: msPizza, qty: 2, note: "" }];
    at("00:30", "2027-06-15");
    expect(await row((await place({ storeId: ms, lines })).id)).toMatchObject({ discount: 500 });
    at("09:30", "2027-06-15");
    expect(await row((await place({ storeId: ms, lines })).id)).toMatchObject({ discount: 0 });
  });
});

describe("pesar o pedido", () => {
  const kg = (amount: number) => ({ productId: cake, qty: 1, amount, note: "" });
  const weigh = async (id: string, amount: number) => {
    await advanceOrder(shop, id, "NEW");
    return weighOrder(shop, id, [{ index: 0, amount }]);
  };

  it("em %, o desconto acompanha o peso, só na parte que participa", async () => {
    await deal({ title: "Segunda do bolo", sections: ["Bolos"], minQty: 1, discountType: "PERCENT", discountValue: 10 });
    const o = await place({ lines: [kg(2000), { productId: soda, qty: 1, note: "" }], expectedTotal: 10000 });
    expect(await row(o.id)).toMatchObject({ subtotal: 11000, discount: 1000 });
    expect(await weigh(o.id, 2200)).toMatchObject({ ok: true, total: 10900 });
    expect(await row(o.id)).toMatchObject({ subtotal: 12000, discount: 1100, dealTitle: "Segunda do bolo" });
  });

  it("em %, na loja toda, tudo entra na conta", async () => {
    await deal({ sections: [], minQty: 1, discountType: "PERCENT", discountValue: 10 });
    const o = await place({ lines: [kg(2000), { productId: soda, qty: 1, note: "" }] });
    expect(await weigh(o.id, 2200)).toMatchObject({ ok: true, total: 10800 });
  });

  it("em %, se o que pesa não participa, o desconto não muda", async () => {
    await deal({ minQty: 1, discountType: "PERCENT", discountValue: 10 });
    const o = await place({ lines: [kg(2000), { productId: pizza, qty: 1, note: "" }] });
    expect(await row(o.id)).toMatchObject({ subtotal: 14000, discount: 400 });
    expect(await weigh(o.id, 2200)).toMatchObject({ ok: true, total: 14600 });
  });

  it("em R$, o valor combinado continua", async () => {
    await deal({ sections: ["Bolos"], minQty: 1 });
    const o = await place({ lines: [kg(2000)] });
    expect(await weigh(o.id, 2200)).toMatchObject({ ok: true, total: 10500 });
    expect(await row(o.id)).toMatchObject({ discount: 500 });
  });
});

describe("depois do pedido", () => {
  it("apagar a promoção não muda o pedido; cancelar também funciona", async () => {
    const id = await deal();
    const o = await place();
    await db.storeDeal.delete({ where: { id } });
    expect(await row(o.id)).toMatchObject({ dealId: null, dealTitle: "Leve dois", discount: 500, total: 7500 });
    await cancelOrderByStore(shop, o.id, "Teste");
    expect(await row(o.id)).toMatchObject({ status: "CANCELLED", dealTitle: "Leve dois", discount: 500 });
  });

  it("reenviar o mesmo pedido depois que a promoção acabou devolve o pedido já feito", async () => {
    await deal();
    const same = { idemKey: randomUUID(), expectedTotal: 7500, customer: { name: "Cliente", phone: "18993199999", address: "", reference: "" } };
    const o = await place(same);
    at("12:00", "2027-06-15");
    const again = await place(same);
    expect(again).toMatchObject({ id: o.id, resent: true });
    expect(again.changed).toBeUndefined();
  });

  it("relatório: conta os pedidos com promoção separados dos com cupom", async () => {
    await deal();
    await coupon("NOVE", "FIXED", 900);
    await place();
    await place();
    await place({ coupon: "NOVE" });
    await place({ lines: [{ productId: soda, qty: 1, note: "" }] });
    // a hora do pedido é a do banco, e não a do relógio de teste
    const data = await getOrderInsights(shop, null);
    expect(data).toMatchObject({ withCoupon: 1, withDeal: 2, deals: [{ title: "Leve dois", count: 2 }] });
    expect(data.recent.filter((r) => r.dealTitle === "Leve dois")).toHaveLength(2);
    me = { store: (await db.store.findUniqueOrThrow({ where: { id: shop }, include: { category: true } })) as unknown as Record<string, unknown> };
    const { default: ReportPage } = await import("@/app/painel/pedidos/relatorio/page");
    const html = renderToStaticMarkup(await ReportPage({ params: Promise.resolve({}), searchParams: Promise.resolve({ periodo: "tudo" }) }));
    expect(html).toContain("dos pedidos usaram promoção");
    expect(html).toContain("Leve dois");
  });
});

describe("descoberta: cartão da loja e página de cupons", () => {
  const card = async (id = shop) => (await getAllStoreCards()).find((c) => c.id === id);
  const today = async () => (await getDealsToday()).filter((d) => d.store.name.startsWith(TAG));

  it("o cartão mostra a promoção só no dia, e vira à meia-noite sem esperar o cache", async () => {
    await db.store.update({ where: { id: shop }, data: { openingHours: week("00:00", "00:00") } });
    try {
      await deal();
      await deal({ days: [2], discountType: "PERCENT", discountValue: 20 });
      clearPublicCache();
      // o cache dura 20 s: a primeira leitura guarda, a segunda usa o guardado
      vi.setSystemTime(new Date(`${MON}T23:59:55-03:00`));
      expect((await card())?.todayDeal).toBe("Hoje: R$ 5 OFF");
      expect((await today()).map((d) => dealValue(d.deal))).toEqual(["R$ 5 OFF"]);
      vi.setSystemTime(new Date("2027-06-15T00:00:05-03:00"));
      expect((await card())?.todayDeal).toBe("Hoje: 20% OFF");
      expect((await today()).map((d) => dealValue(d.deal))).toEqual(["20% OFF"]);
      clearPublicCache();
      at("12:00", "2027-06-16");
      expect((await card())?.todayDeal).toBeNull();
      expect(await today()).toEqual([]);
    } finally {
      await db.store.update({ where: { id: shop }, data: { openingHours: week("08:00", "23:00") } });
    }
  });

  it("com hora para começar, diz a hora; depois que a loja fechou, some", async () => {
    await deal({ from: "18:00", to: "20:00" });
    expect((await card())?.todayDeal).toBe("Hoje às 18:00: R$ 5 OFF");
    clearPublicCache();
    at("20:30");
    expect((await card())?.todayDeal).toBeNull();
    await db.storeDeal.updateMany({ where: { storeId: shop }, data: { from: "00:00", to: "00:00" } });
    clearPublicCache();
    at("23:30");
    expect((await card())?.todayDeal).toBeNull();
    expect(await today()).toEqual([]);
  });

  it("loja suspensa, de teste, de outra cidade, sem item para a sacola ou pausada não aparece", async () => {
    await deal();
    await deal({ title: "Em MS" }, ms);
    const shown = async () => {
      clearPublicCache();
      return (await today()).map((d) => d.deal.title);
    };
    expect(await shown()).toEqual(["Leve dois"]);
    for (const [off, on] of [
      [{ status: "SUSPENDED" }, { status: "ACTIVE" }],
      [{ isTest: true }, { isTest: false }],
      [{ acceptingOrders: false }, { acceptingOrders: true }],
    ] as const) {
      await db.store.update({ where: { id: shop }, data: off });
      expect(await shown()).toEqual([]);
      expect((await card())?.todayDeal ?? null).toBeNull();
      await db.store.update({ where: { id: shop }, data: on });
    }
    await db.product.updateMany({ where: { storeId: shop }, data: { requiresPrescription: true } });
    expect(await shown()).toEqual([]);
    expect((await card())?.todayDeal).toBeNull();
    await db.product.updateMany({ where: { storeId: shop }, data: { requiresPrescription: false } });
    // a seção da promoção acabou: na página da loja ela também some
    await db.product.updateMany({ where: { storeId: shop, section: "Pizzas" }, data: { available: false } });
    expect(await shown()).toEqual([]);
    expect((await card())?.todayDeal).toBeNull();
    await db.product.updateMany({ where: { storeId: shop, section: "Pizzas" }, data: { available: true } });
    city = "tres-lagoas";
    expect(await shown()).toEqual(["Em MS"]);
    // o ponto do menu acende também sem nenhum cupom na cidade
    expect(await hasDealsToday(servedCityBySlug("tres-lagoas")!)).toBe(true);
  });

  it("página de cupons: com promoção e sem nenhum cupom, não diz que está vazia; sem nenhuma das duas, diz", async () => {
    city = "tres-lagoas";
    const { default: CouponsPage } = await import("@/app/(site)/cupons/page");
    const html = async (sp: Record<string, string> = {}) => {
      clearPublicCache();
      return renderToStaticMarkup(await CouponsPage({ params: Promise.resolve({}), searchParams: Promise.resolve(sp) }));
    };
    expect(await html()).toContain("Nenhum cupom");
    expect(await html()).not.toContain("Promoções de hoje");
    await deal({ title: "Em MS" }, ms);
    expect(await html()).toContain("Promoções de hoje");
    expect(await html()).toContain(`href="/loja/${TAG}-ms?`);
    expect(await html()).not.toContain("Nenhum cupom");
    // o filtro de tipo é só de cupom
    expect(await html({ tipo: "frete" })).not.toContain("Promoções de hoje");
  });

  it("lojas abertas primeiro", async () => {
    await deal({ title: "Fechada agora" }, late);
    await deal({ title: "Aberta" });
    clearPublicCache();
    expect((await today()).map((d) => [d.deal.title, d.store.open])).toEqual([["Aberta", true], ["Fechada agora", false]]);
  });
});
