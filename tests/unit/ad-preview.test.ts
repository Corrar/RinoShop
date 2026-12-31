import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PlacementPreview, type AdCreative } from "@/components/painel/ad-preview";
import { CoverArt } from "@/components/site/home/cover-art";
import { heroToBanner } from "@/components/site/promo-banner";
import { toStoreCard, type StoreCardRow } from "@/lib/queries/public";

/* O lojista só paga pelo que vê: a prévia é desenhada com as mesmas peças do app do cliente */

// sábado, 26/12/2026, 14:00 em Brasília
const NOW = new Date("2026-12-26T17:00:00.000Z");
const store = toStoreCard(
  {
    id: "l1",
    slug: "loja-da-ana",
    name: "Loja da Ana",
    tagline: "Lanches da casa",
    logoUrl: null,
    coverUrl: null,
    brandColor: "#2F80ED",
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
    openingHours: JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "22:00"]]]))),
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
  } as StoreCardRow,
  NOW,
);
const creative: AdCreative = {
  title: "Smash Duplo por R$ 24,90",
  subtitle: "Só esta semana",
  bgColor: "#FCBB00",
  imageUrl: null,
  ctaLabel: "Pegar cupom",
  couponCode: "BEMVINDO10",
};
const html = (type: string) => renderToStaticMarkup(createElement(PlacementPreview, { type, creative, store }));
const text = (type: string) => html(type).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("prévia do destaque", () => {
  it.each(["HOME_FEATURED", "CATEGORY_TOP", "SEARCH_TOP"])("%s mostra o cartão normal da loja, sem os textos do banner", (type) => {
    const seen = text(type);
    expect(seen).toContain("Loja da Ana");
    expect(seen).toContain("Patrocinado");
    expect(seen).toContain("30–40 min");
    for (const t of ["Smash", "24,90", "Só esta semana", "Pegar cupom", "BEMVINDO10"]) expect(seen.toLowerCase()).not.toContain(t.toLowerCase());
  });

  it("o banner da prévia é o mesmo do Início, com as medidas do celular", () => {
    const live = heroToBanner({
      id: "x",
      ...creative,
      couponCode: creative.couponCode ?? null,
      store: { id: "l1", slug: "loja-da-ana", name: "Loja da Ana", logoUrl: null, brandColor: "#2F80ED", categoryName: "Lanches", categorySlug: "lanches", categoryIcon: "x" },
    });
    expect(html("HOME_HERO")).toContain(renderToStaticMarkup(createElement(CoverArt, { banner: live, phone: true })));
    expect(html("HOME_HERO")).not.toMatch(/\b(?:sm|md|lg):text-/);
  });

  it("sem título ainda, a prévia do banner diz o que vai ali", () => {
    expect(renderToStaticMarkup(createElement(PlacementPreview, { type: "HOME_HERO", creative: { ...creative, title: "" }, store }))).toContain("Título do seu destaque");
  });
});
