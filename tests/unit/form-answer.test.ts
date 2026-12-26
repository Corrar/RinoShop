import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/* O motivo de não ter salvo aparece uma vez só, ao lado do botão tocado: no alto da página ficava fora da tela */

const LIMIT = "Você chegou ao limite de 40 veículos.";
vi.mock("@/app/painel/trabalhos/actions", () => ({ savePortfolioItem: async () => null }));
vi.mock("@/app/painel/veiculos/actions", () => ({ saveVehicle: async () => null }));
vi.mock("@/components/painel/fields", async (orig) => ({
  ...(await orig<typeof import("@/components/painel/fields")>()),
  useActionForm: () => ({ state: { ok: false, message: LIMIT }, pending: false, onSubmit: () => {}, err: () => undefined }),
}));

const { PortfolioForm } = await import("@/components/painel/portfolio-form");
const { VehicleForm } = await import("@/components/painel/vehicle-form");

const vehicle = {
  kind: "CAR" as const, brand: "", model: "", version: "", yearMade: "", yearModel: "", km: "", price: "", fuel: "", gearbox: "", color: "", features: [],
  description: "", images: [], payments: [], paymentNote: "", acceptsTrade: false, tradeNote: "", contactName: "", contactPhone: "",
};

describe("resposta do salvar", () => {
  const pages: [string, string][] = [
    ["trabalho", renderToStaticMarkup(createElement(PortfolioForm, { products: [], health: false, isService: true, storeSlug: "x" }))],
    ["veículo", renderToStaticMarkup(createElement(VehicleForm, { item: vehicle, storePhone: "", storeSlug: "x" }))],
  ];
  it.each(pages)("%s: o motivo fica junto do botão, sem falar de campo vermelho que não existe", (_, html) => {
    expect(html.split(LIMIT)).toHaveLength(2);
    expect(html).not.toContain("em vermelho");
    expect(html.match(/role="alert"/g)).toHaveLength(1);
    // depois do último campo
    expect(html.indexOf(LIMIT)).toBeGreaterThan(html.lastIndexOf("</section>"));
  });
});
