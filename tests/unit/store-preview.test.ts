import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StoreHeaderPreview, StoreListingPreview, type PreviewStore } from "@/components/painel/store-preview";

/* A prévia do painel mostra a taxa e o tempo como o cliente vai ver na lista */

const store: PreviewStore = {
  name: "Loja",
  kind: "retail",
  tagline: "",
  brandColor: "#000000",
  categoryName: "Lanches",
  categoryIcon: "x",
  neighborhood: "Centro",
  openingHours: "{}",
  ratingAvg: 0,
  ratingCount: 0,
  priceLevel: 2,
  deliveryAvailable: true,
  pickupAvailable: true,
  deliveryFee: 500,
  deliveryTimeMin: 30,
  deliveryTimeMax: 50,
  tags: [],
};
const preview = (over: Partial<PreviewStore> = {}) =>
  renderToStaticMarkup(createElement(StoreListingPreview, { store: { ...store, ...over } }))
    .replace(/<[^>]+>/g, "")
    .replace(/\u00a0/g, " ");

describe("prévia da loja no painel", () => {
  it("taxa única e entrega grátis", () => {
    expect(preview()).toContain("30–50 min•R$ 5,00");
    expect(preview({ deliveryFee: 0 })).toContain("30–50 min•Grátis");
  });

  it("taxas por bairro: a faixa, e não o R$ 0,00 que sobrou na taxa padrão", () => {
    const zones = [
      { neighborhood: "Centro", fee: 400 },
      { neighborhood: "Vila Nova", fee: 700 },
    ];
    expect(preview({ deliveryFee: 0, deliveryZones: zones, deliveryZonesOnly: true })).toContain("30–50 min•R$ 4,00 a R$ 7,00");
  });

  it("serviço usa as palavras da página da loja", () => {
    const header = (over: Partial<PreviewStore>) =>
      renderToStaticMarkup(createElement(StoreHeaderPreview, { store: { ...store, ...over } })).replace(/<[^>]+>/g, " ");
    expect(header({ kind: "service" })).toContain("No seu endereço");
    expect(header({ kind: "service", deliveryAvailable: false })).not.toMatch(/retirada/i);
    expect(preview({ kind: "service", deliveryAvailable: false })).toContain("No local");
    expect(header({})).toContain("Entrega");
    expect(preview({ deliveryAvailable: false })).toContain("Só retirada");
  });

  it("só o tempo máximo preenchido", () => {
    expect(preview({ deliveryTimeMin: null })).toContain("até 50 min•R$ 5,00");
  });
});

describe("prévia: aberta, fechada ou sem horário informado", () => {
  const everyDay = (a: string, b: string) => JSON.stringify(Object.fromEntries(["0", "1", "2", "3", "4", "5", "6"].map((d) => [d, [[a, b]]])));
  const html = (view: typeof StoreListingPreview, openingHours: string) => renderToStaticMarkup(createElement(view, { store: { ...store, openingHours } }));
  /** o véu claro por cima do logo da loja fechada */
  const VEIL = "bg-white/50";

  it("sem horário informado a loja recebe pedidos: não aparece como fechada", () => {
    expect(html(StoreHeaderPreview, "{}").replace(/<[^>]+>/g, " ")).toMatch(/Horário\s+Não informado/);
    expect(html(StoreHeaderPreview, "{}")).not.toContain("Fechado");
    expect(html(StoreListingPreview, "{}")).not.toContain(VEIL);
  });

  it("com horário, aberta e fechada continuam como eram", () => {
    const open = everyDay("00:00", "00:00");
    expect(html(StoreHeaderPreview, open)).toContain("Aberto");
    expect(html(StoreListingPreview, open)).not.toContain(VEIL);
    // um turno longe da hora de agora, seja qual for ela
    const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
    const closed = hour < 12 ? everyDay("20:00", "21:00") : everyDay("05:00", "06:00");
    expect(html(StoreHeaderPreview, closed)).toContain("Fechado");
    expect(html(StoreListingPreview, closed)).toContain(VEIL);
  });
});
