import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { applyStoreFilters, sortStores, toStoreCard, type StoreCardRow } from "@/lib/queries/public";
import { DeliveryLine, StoreCard } from "@/components/site/store-card";
import { StoreShowcase } from "@/components/site/home/store-showcase";

// o coração usa a navegação do navegador, que não existe aqui
vi.mock("@/components/site/favorite-button", () => ({ FavoriteButton: () => null }));

/* O cartão da loja diz a mesma taxa que o cliente vê na página e paga na sacola */

// sábado, 26/12/2026, 14:00 em Brasília
const NOW = new Date("2026-12-26T17:00:00.000Z");
const ALL_DAY = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "22:00"]]])));

const card = (over: Partial<StoreCardRow> = {}) =>
  toStoreCard(
    {
      id: "l1",
      slug: "loja",
      name: "Loja",
      tagline: "",
      logoUrl: null,
      coverUrl: null,
      brandColor: "#000000",
      verified: false,
      ratingAvg: 0,
      ratingCount: 0,
      neighborhood: "Centro",
      deliveryAvailable: true,
      deliveryFee: 500,
      deliveryZones: [],
      deliveryZonesOnly: false,
      deliveryTimeMin: 30,
      deliveryTimeMax: 40,
      priceLevel: 2,
      openingHours: ALL_DAY,
      state: "SP",
      createdAt: new Date("2026-01-01T00:00:00Z"),
      category: { slug: "lanches", name: "Lanches", color: "#000000", icon: "x" },
      extraCategory: null,
      pickupAvailable: true,
      sellsVehicles: false,
      offersServices: false,
      address: "",
      latitude: null,
      longitude: null,
      acceptingOrders: true,
      pausedUntil: null,
      _count: { coupons: 0, products: 5 },
      ...over,
    } as StoreCardRow,
    NOW,
  );

const text = (el: Parameters<typeof renderToStaticMarkup>[0]) =>
  renderToStaticMarkup(el)
    .replace(/<[^>]+>/g, "")
    .replace(/\u00a0/g, " ");
/** a linha como a pessoa lê: "30–40 min•R$ 5,00" */
const line = (over?: Partial<StoreCardRow>) => text(createElement(DeliveryLine, { store: card(over) }));

const zones = [
  { neighborhood: "Centro", fee: 400 },
  { neighborhood: "Vila Nova", fee: 700 },
];
/** só entrega em dois bairros pagos; a taxa padrão ficou em 0,00 no cadastro */
const onlyPaid = { deliveryFee: 0, deliveryZones: zones, deliveryZonesOnly: true };
/** R$ 5,00, e grátis no Centro */
const freeCenter = { deliveryFee: 500, deliveryZones: [{ neighborhood: "Centro", fee: 0 }], deliveryZonesOnly: false };

describe("taxa por bairro no cartão", () => {
  it("bairros pagos nunca aparecem como grátis", () => {
    expect(line(onlyPaid)).toBe("30–40 min•R$ 4,00 a R$ 7,00");
  });

  it("um bairro grátis aparece, junto com o que os outros pagam", () => {
    expect(line(freeCenter)).toBe("30–40 min•Grátis a R$ 5,00");
  });

  it("taxa única e entrega grátis seguem curtas", () => {
    expect(line()).toBe("30–40 min•R$ 5,00");
    expect(line({ deliveryFee: 0 })).toBe("30–40 min•Grátis");
  });

  it("taxa a combinar: só o tempo", () => {
    expect(line({ deliveryFee: null })).toBe("30–40 min");
  });

  it("só o tempo máximo preenchido aparece", () => {
    expect(line({ deliveryTimeMin: null, deliveryTimeMax: 50 })).toBe("até 50 min•R$ 5,00");
  });
});

describe("loja de serviço usa as palavras da página dela", () => {
  const salon = { category: { slug: "beleza", name: "Beleza", color: "#000000", icon: "x" }, deliveryAvailable: false, deliveryFee: null };
  /** eletricista cadastrado em "Outros", com a chave de serviços ligada */
  const atHome = { category: { slug: "outros", name: "Outros", color: "#000000", icon: "x" }, offersServices: true, deliveryFee: 1000, deliveryTimeMin: null, deliveryTimeMax: null };

  it("salão atende no local; a lanchonete continua com 'Pra retirar'", () => {
    expect(line(salon)).toBe("No local•aberta até 22:00");
    expect(line({ ...salon, openingHours: "{}" })).toBe("No local•horário não informado");
    expect(line({ deliveryAvailable: false })).toBe("Pra retirar•aberta até 22:00");
  });

  it("quem vai até o cliente atende 'No seu endereço'; a lanchonete 'Faz entrega'", () => {
    expect(line(atHome)).toBe("No seu endereço•R$ 10,00");
    expect(line({ ...atHome, deliveryFee: 0 })).toBe("No seu endereço•Grátis");
    expect(line({ ...atHome, deliveryFee: null })).toBe("No seu endereço");
    expect(line({ ...atHome, openingHours: "{}" })).toBe("No seu endereço•horário não informado");
    expect(line({ deliveryTimeMin: null, deliveryTimeMax: null })).toBe("Faz entrega•R$ 5,00");
  });

  it("o cartão das vitrines e a lista do Início dizem o mesmo", () => {
    const tile = (over: Partial<StoreCardRow>) => text(createElement(StoreCard, { store: card(over), from: "HOME" }));
    expect(tile(salon)).toContain("No local");
    expect(tile(atHome)).toContain("No seu endereço•R$ 10,00");
    const home = (over: Partial<StoreCardRow>) =>
      text(createElement(StoreShowcase, { stores: [card(over)], benefits: new Map(), favoriteIds: [], limit: 12, moreHref: "/" }));
    expect(home(atHome)).toContain("No seu endereço · R$ 10,00");
    expect(home({ deliveryTimeMin: null, deliveryTimeMax: null })).toContain("Faz entrega · R$ 5,00");
  });

  it("garagem sem produto à venda não tem nem uma coisa nem outra", () => {
    expect(line({ sellsVehicles: true, deliveryAvailable: false, _count: { coupons: 0, products: 0 } })).toBe("Vende veículos•aberta até 22:00");
  });
});

describe("filtro e ordem pela taxa", () => {
  const list = [
    { ...card(onlyPaid), id: "bairros-pagos" },
    { ...card(freeCenter), id: "centro-gratis" },
    { ...card({ deliveryFee: 0 }), id: "gratis" },
    { ...card({ deliveryFee: null }), id: "a-combinar" },
    { ...card({ deliveryAvailable: false, deliveryFee: 0 }), id: "nao-entrega" },
  ];

  it("'entrega grátis' só traz quem não cobra de ninguém", () => {
    expect(applyStoreFilters(list, { freeDelivery: true }).map((s) => s.id)).toEqual(["gratis"]);
  });

  it("“Pra retirar” não traz prestador de serviço que atende no local: não há o que retirar", () => {
    const list = [card({ id: "loja" }), card({ id: "salao", offersServices: true }), card({ id: "sem", pickupAvailable: false })];
    expect(applyStoreFilters(list, { pickup: true }).map((s) => s.id)).toEqual(["loja"]);
  });

  it("'menor taxa' segue a taxa de verdade, e a grátis para todos vem antes da grátis em um bairro", () => {
    expect(sortStores(list, "taxa").map((s) => s.id)).toEqual(["gratis", "centro-gratis", "bairros-pagos", "a-combinar", "nao-entrega"]);
  });
});

describe("Lojas do Início: uma linha por loja", () => {
  const closed = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "09:00"]]])));
  const list = (stores: ReturnType<typeof card>[], limit = 12) =>
    text(createElement(StoreShowcase, { stores, benefits: new Map([["l1", "10% OFF"]]), favoriteIds: [], limit, moreHref: "/" }));

  // a primeira letra é a logo de quem não enviou uma
  it("nota com quantas avaliações, ramo, prazo com taxa e o benefício", () => {
    expect(list([card({ ratingAvg: 4.8, ratingCount: 23 })])).toBe("LLoja4,8(23)•Lanches30–40 min · R$ 5,0010% OFF");
  });

  it("sem avaliação não mostra nota nem ponto solto", () => {
    expect(list([card({ id: "l2" })])).toBe("LLojaLanches30–40 min · R$ 5,00");
  });

  it("abertas antes das fechadas, também em 'Ver mais lojas'", () => {
    const shut = card({ id: "l2", name: "Fechada", openingHours: closed });
    const both = list([shut, card({ name: "Aberta" })]);
    expect(both.indexOf("Aberta")).toBeLessThan(both.indexOf("Fechada"));
    expect(list([shut, card({ name: "Aberta" })], 1)).toMatch(/^AAberta.*Ver mais lojas \(1\)$/);
  });
});
