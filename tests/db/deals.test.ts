/**
 * Promoção do dia de ponta a ponta no servidor: o desconto entra sozinho no dia certo, nunca soma com cupom nem com o
 * prêmio do cartão, e fica gravado no pedido mesmo que a loja apague a promoção. O relógio dos testes é fixo.
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { db } from "@/lib/db";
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
