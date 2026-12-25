/** Pedido de orçamento: quem oferece, como o preço aparece e o que vai no WhatsApp. */
import { describe, expect, it } from "vitest";
import { acceptsQuotes, quoteAcceptedMessage, quotePanelUrl, quotePriceText, quoteReplyMessage, quoteRequestMessage } from "@/lib/quote";

const base = { kind: "service", categorySlug: "servicos", extraCategorySlug: null, serviceKind: "install", catalogOnRequest: false, sellsVehicles: false, priceTypes: ["FIXED"] } as const;

describe("quem recebe pedido de orçamento", () => {
  it("prestador de serviço, com ou sem lista", () => {
    expect(acceptsQuotes(base)).toBe(true);
    expect(acceptsQuotes({ ...base, priceTypes: [] })).toBe(true);
    expect(acceptsQuotes({ ...base, serviceKind: "project" })).toBe(true);
    expect(acceptsQuotes({ ...base, serviceKind: null })).toBe(true);
  });
  it("qualquer loja sem nada cadastrado", () => {
    expect(acceptsQuotes({ ...base, kind: "retail", categorySlug: "papelaria", serviceKind: null, priceTypes: [] })).toBe(true);
    expect(acceptsQuotes({ ...base, kind: "service", categorySlug: "beleza", serviceKind: "beauty", priceTypes: [] })).toBe(true);
  });
  it("loja de produto com catálogo não oferece", () => {
    expect(acceptsQuotes({ ...base, kind: "retail", categorySlug: "moda", serviceKind: null })).toBe(false);
    expect(acceptsQuotes({ ...base, kind: "food", categorySlug: "lanches", serviceKind: null })).toBe(false);
  });
  it("salão e banho e tosa com preço fechado marcam horário; com preço aberto, também dão orçamento", () => {
    for (const serviceKind of ["beauty", "pet"]) {
      expect(acceptsQuotes({ ...base, serviceKind })).toBe(false);
      expect(acceptsQuotes({ ...base, serviceKind, priceTypes: ["FIXED", "FROM"] })).toBe(true);
      expect(acceptsQuotes({ ...base, serviceKind, priceTypes: ["QUOTE"] })).toBe(true);
    }
  });
  it("saúde e farmácia nunca, mesmo como categoria extra ou sem catálogo", () => {
    for (const priceTypes of [[], ["QUOTE"]]) {
      expect(acceptsQuotes({ ...base, categorySlug: "farmacias", priceTypes })).toBe(false);
      expect(acceptsQuotes({ ...base, categorySlug: "saude", priceTypes })).toBe(false);
      expect(acceptsQuotes({ ...base, extraCategorySlug: "farmacias", priceTypes })).toBe(false);
      expect(acceptsQuotes({ ...base, serviceKind: "health", priceTypes })).toBe(false);
    }
  });
  it("sob consulta já tem a lista, e garagem sem produtos negocia por veículo", () => {
    expect(acceptsQuotes({ ...base, catalogOnRequest: true })).toBe(false);
    expect(acceptsQuotes({ ...base, sellsVehicles: true, priceTypes: [] })).toBe(false);
    expect(acceptsQuotes({ ...base, sellsVehicles: true })).toBe(true);
  });
});

describe("preço da resposta", () => {
  const nb = (s: string) => s.replace(/\u00a0/g, " ");
  it("valor, faixa e a combinar", () => {
    expect(nb(quotePriceText({ priceMin: 15000, priceMax: null }))).toBe("R$ 150,00");
    expect(nb(quotePriceText({ priceMin: 15000, priceMax: 20000 }))).toBe("R$ 150,00 a R$ 200,00");
    expect(nb(quotePriceText({ priceMin: 15000, priceMax: 15000 }))).toBe("R$ 150,00");
    expect(quotePriceText({ priceMin: null, priceMax: null })).toBe("A combinar");
  });
});

describe("mensagens do WhatsApp", () => {
  const q = { id: "abc", storeName: "MF Projetos", customerName: "Ana *Lima*", text: "Pintar a _sala_", wishDate: "até sexta", photos: 2, origin: "https://vitraa.com.br" };
  it("o pedido leva o resumo e o link do painel, nunca o link do cliente", () => {
    const m = quoteRequestMessage(q);
    expect(m).toContain("Pedido de orçamento");
    expect(m).toContain("até sexta");
    expect(m).toContain("2 fotos");
    expect(m).toContain("https://vitraa.com.br/painel/pedidos/orcamentos?orcamento=abc");
    expect(m).not.toContain("?t=");
    // o texto digitado não vira negrito nem itálico
    expect(m).not.toContain("*Lima*");
    expect(m).not.toContain("_sala_");
  });
  it("o robô do WhatsApp não confunde com um pedido", () => {
    expect(quoteRequestMessage({ ...q, text: "Pedido #12" })).not.toMatch(/pedido\s*#\s*0*(\d{1,7})/i);
    expect(quoteAcceptedMessage({ ...q, price: "R$ 150,00", term: "sexta" })).not.toMatch(/pedido\s*#/i);
  });
  it("texto comprido é cortado: o link do WhatsApp tem limite", () => {
    expect(quoteRequestMessage({ ...q, text: "a".repeat(1200) }).length).toBeLessThan(900);
  });
  it("o aceite repete o valor e o prazo", () => {
    const m = quoteAcceptedMessage({ ...q, price: "R$ 150,00", term: "sexta" });
    expect(m).toContain("R$ 150,00");
    expect(m).toContain("sexta");
  });
  it("a loja avisa o cliente sem o segredo dele", () => {
    const m = quoteReplyMessage({ ...q, price: "R$ 150,00", term: "" });
    expect(m).toContain("https://vitraa.com.br/pedidos");
    expect(m).not.toContain("?t=");
    expect(m).not.toMatch(/Prazo/);
  });
  it("o link do painel começa em /painel/pedidos, que o aviso do atendente sabe trocar", () => {
    expect(quotePanelUrl("a b")).toBe("/painel/pedidos/orcamentos?orcamento=a%20b");
  });
});
