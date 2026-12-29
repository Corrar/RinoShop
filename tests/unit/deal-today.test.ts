import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { parseDeal, type Deal } from "@/lib/deal";
import { dealBadge, dealEnds, dealsOfToday, dealsOfTomorrow, dealToday, todayDealText } from "@/lib/deal-today";
import { toStoreCard, type StoreCardRow } from "@/lib/queries/public";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, refresh() {} }), useSearchParams: () => new URLSearchParams() }));
const { OfferPill, StoreCard } = await import("@/components/site/store-card");

/* Segunda-feira, 14/06/2027, 12:00 em Brasília */
const NOON = new Date("2027-06-14T12:00:00-03:00");
const at = (hhmm: string, day = "2027-06-14") => new Date(`${day}T${hhmm}:00-03:00`);
const hours = (from: string, to: string) => JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [[from, to]]])));
const clock = { openingHours: hours("08:00", "22:00"), tz: "America/Sao_Paulo" as const };

const raw = {
  id: "d1", title: "Leve dois", description: "", imageUrl: null, days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00",
  sections: [], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500, payQty: null, minTotal: 0,
};
const deal = (over: object = {}): Deal => parseDeal({ ...raw, ...over } as Parameters<typeof parseDeal>[0]);

describe("promoção de amanhã", () => {
  const ids = (list: Deal[], now = NOON, s = clock) => dealsOfTomorrow(list, s, now).map((d) => d.id);
  it("só a que começa amanhã; a que vale hoje já está na de hoje", () => {
    expect(ids([deal({ id: "ter", days: [2] }), deal({ id: "seg" }), deal({ id: "qua", days: [3] }), deal({ id: "todo", days: [], startDay: "2027-06-01" })])).toEqual(["ter"]);
    expect(ids([deal({ days: [], startDay: "2027-06-15", endDay: "2027-06-15" })])).toHaveLength(1);
    expect(ids([deal({ days: [2], endDay: "2027-06-14" })])).toEqual([]);
  });
  it("a de todo dia vira a de amanhã quando a de hoje acaba ou a loja fecha", () => {
    const all = { days: [0, 1, 2, 3, 4, 5, 6] };
    expect(ids([deal({ ...all, from: "11:00", to: "14:00" })], at("13:00"))).toEqual([]);
    expect(ids([deal({ ...all, from: "11:00", to: "14:00" })], at("15:00"))).toHaveLength(1);
    expect(ids([deal(all)], at("22:30"))).toHaveLength(1);
  });
  it("loja que não abre amanhã não promete; sem horário informado, mostra", () => {
    const tue = deal({ days: [2] });
    const shut = JSON.stringify({ ...JSON.parse(clock.openingHours), "2": [] });
    expect(ids([tue], NOON, { ...clock, openingHours: shut })).toEqual([]);
    expect(ids([tue], NOON, { ...clock, openingHours: "" })).toHaveLength(1);
  });
});

describe("promoção de hoje", () => {
  it("vale agora, ou ainda começa hoje; outro dia e depois da hora não", () => {
    expect(dealToday(deal(), clock, NOON)).toBe("NOW");
    expect(dealToday(deal({ from: "18:00", to: "20:00" }), clock, NOON)).toBe("LATER");
    expect(dealToday(deal({ from: "18:00", to: "20:00" }), clock, at("20:30"))).toBeNull();
    expect(dealToday(deal(), clock, at("12:00", "2027-06-15"))).toBeNull();
  });

  it("antes de abrir aparece (a loja abre hoje); depois que fechou, não", () => {
    expect(dealToday(deal(), clock, at("07:00"))).not.toBeNull();
    expect(dealToday(deal(), clock, at("22:30"))).toBeNull();
  });

  it("a que já vale vem antes; entre elas, % e valor maior", () => {
    const list = [deal({ id: "a" }), deal({ id: "b", discountValue: 900 }), deal({ id: "c", from: "18:00", to: "20:00", discountType: "PERCENT", discountValue: 50 }), deal({ id: "d", discountType: "PERCENT", discountValue: 10 })];
    expect(dealsOfToday(list, clock, NOON).map((d) => d.deal.id)).toEqual(["d", "b", "a", "c"]);
  });

  it("em poucas letras", () => {
    expect(todayDealText([deal()], clock, NOON)).toBe("Hoje: R$ 5 OFF");
    expect(todayDealText([deal({ from: "18:00", to: "20:00", discountType: "PERCENT", discountValue: 20 })], clock, NOON)).toBe("Hoje às 18:00: 20% OFF");
    expect(todayDealText([deal({ days: [2] })], clock, NOON)).toBeNull();
    expect(todayDealText([], clock, NOON)).toBeNull();
  });
});

describe("tipos novos em poucas letras", () => {
  const of = (o: object, kind?: "service") => todayDealText([deal(o)], clock, NOON, kind);
  it("a frase diz o que é, sem OFF e sem esconder a condição", () => {
    expect(of({ discountType: "PAY", minQty: 3, payQty: 2 })).toBe("Hoje: Leve 3, pague 2");
    expect(of({ discountType: "PRICE", discountValue: 7000 })).toBe("Hoje: 2 por R$ 70");
    expect(of({ discountType: "PRICE", minQty: 1, discountValue: 2000 })).toBe("Hoje: itens por R$ 20");
    expect(of({ discountType: "DELIVERY", minQty: 1 })).toBe("Hoje: Entrega grátis");
    expect(of({ discountType: "DELIVERY", minQty: 1, minTotal: 5000 })).toBe("Hoje: Entrega grátis a partir de R$ 50");
    expect(of({ discountType: "DELIVERY", minQty: 1 }, "service")).toBe("Hoje: Deslocamento grátis");
  });
  it("no selo do cartão estreito", () => {
    expect(["Hoje: R$ 5 OFF", "Hoje às 18:00: 20% OFF", "Hoje: Leve 3, pague 2", "Hoje: 2 por R$ 70", "Hoje: itens por R$ 20", "Hoje: Entrega grátis a partir de R$ 50", "Hoje: Deslocamento grátis"].map(dealBadge)).toEqual([
      "R$ 5", "20%", "3 por 2", "2 por R$ 70", "Por R$ 20", "Frete grátis", "Taxa grátis",
    ]);
  });
});

describe("hora de acabar", () => {
  const ends = (o: object, now: Date) => dealEnds(deal(o), now, clock.tz);
  it("só quando tem horário e termina hoje", () => {
    expect(ends({ from: "10:00", to: "22:00" }, NOON)).toBe("22:00");
    expect(ends({}, NOON)).toBeNull();
    // passa da meia-noite: hoje ainda não acaba; depois da virada, acaba
    expect(ends({ from: "10:00", to: "02:00" }, NOON)).toBeNull();
    expect(ends({ from: "18:00", to: "02:00" }, at("01:00", "2027-06-15"))).toBe("02:00");
  });
});

describe("cartão da loja", () => {
  const row = {
    id: "l1", slug: "cantina", name: "Cantina", tagline: "", logoUrl: null, coverUrl: null, brandColor: "#000000", verified: false, ratingAvg: 0, ratingCount: 0,
    neighborhood: "Centro", deliveryAvailable: true, deliveryFee: 500, deliveryTimeMin: 30, deliveryTimeMax: 40, priceLevel: 2, openingHours: clock.openingHours, state: "SP",
    createdAt: new Date("2026-01-01T00:00:00Z"), category: { slug: "lanches", name: "Lanches", color: "#000000", icon: "x" }, extraCategory: null, pickupAvailable: true,
    sellsVehicles: false, address: "", latitude: null, longitude: null, acceptingOrders: true, pausedUntil: null, _count: { coupons: 1, products: 5 },
    coupons: [{ title: "Boas-vindas", discountType: "FIXED", discountValue: 800, maxUses: null, uses: 0 }],
    deals: [{ ...raw, store: { products: [{ id: "p1", section: "Pizzas", priceType: "FIXED" }] } }],
  } as unknown as StoreCardRow;
  const html = (r: StoreCardRow, now = NOON) => renderToStaticMarkup(createElement(OfferPill, { store: toStoreCard(r, now) }));

  it("no dia, a linha verde é a promoção e não o cupom; nos outros dias volta o cupom", () => {
    expect(html(row)).toContain("Hoje: R$ 5 OFF");
    expect(html(row)).not.toMatch(/[Cc]upom/);
    expect(html(row, at("12:00", "2027-06-15"))).toMatch(/Cupom de R\$\s8/);
  });

  it("no cartão estreito aparece só o valor, com a frase inteira para o leitor de tela", () => {
    const out = renderToStaticMarkup(createElement(StoreCard, { store: toStoreCard(row, NOON), from: "HOME" }));
    expect(out).toContain('<span aria-hidden="true">R$ 5</span><span class="sr-only">Hoje: R$ 5 OFF</span>');
  });

  it("com os pedidos pausados, ou sem nenhum item que participa, não promete a promoção", () => {
    expect(toStoreCard({ ...row, acceptingOrders: false }, NOON).todayDeal).toBeNull();
    expect(toStoreCard({ ...row, deals: [{ ...row.deals![0], sections: ["Bolos"] }] }, NOON).todayDeal).toBeNull();
  });
});
