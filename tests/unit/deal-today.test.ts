import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { parseDeal, type Deal } from "@/lib/deal";
import { dealsOfToday, dealToday, todayDealText } from "@/lib/deal-today";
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
  sections: [], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500,
};
const deal = (over: Partial<typeof raw> = {}): Deal => parseDeal({ ...raw, ...over } as Parameters<typeof parseDeal>[0]);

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
