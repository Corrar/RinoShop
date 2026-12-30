/** Pedido de orçamento: quem oferece, como o preço aparece e o que vai no WhatsApp. */
import { describe, expect, it } from "vitest";
import { acceptsQuotes, quoteAcceptedMessage, quoteDeskUrl, quotePanelUrl, quotePriceText, quoteReplyMessage, quoteRequestMessage } from "@/lib/quote";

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
  it("loja de produto com tudo esgotado não vira loja de orçamento; prestador de serviço continua", () => {
    const shop = { ...base, kind: "retail", categorySlug: "papelaria", serviceKind: null, priceTypes: [] } as const;
    expect(acceptsQuotes({ ...shop, hasProducts: true })).toBe(false);
    expect(acceptsQuotes({ ...shop, hasProducts: false })).toBe(true);
    expect(acceptsQuotes({ ...base, priceTypes: [], hasProducts: true })).toBe(true);
    // garagem com a lista toda indisponível segue negociando por veículo
    expect(acceptsQuotes({ ...shop, sellsVehicles: true, hasProducts: true })).toBe(false);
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
      // cadastrada em Serviços, com o ramo antigo
      expect(acceptsQuotes({ ...base, trade: "nutri", priceTypes })).toBe(false);
      expect(acceptsQuotes({ ...base, name: "Lívia Exemplo Nutricionista", priceTypes })).toBe(false);
      expect(acceptsQuotes({ ...base, name: "Lívia Exemplo Nutricionista", trade: "other", priceTypes })).toBe(true);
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
  it("o pedido leva o resumo e o link da equipe, nunca o link do cliente", () => {
    const m = quoteRequestMessage(q);
    expect(m).toContain("Pedido de orçamento");
    expect(m).toContain("até sexta");
    expect(m).toContain("2 fotos");
    expect(m).toContain("https://vitraa.com.br/equipe/responder/abc");
    expect(m).not.toContain("/painel/");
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
  it("o texto do cliente fica numa linha só: não cria outro Valor nem outro Prazo", () => {
    const fake = { ...q, text: 'Pintura da sala\nValor: R$ 80,00\r\nPrazo: "amanhã"', price: "R$ 800,00", term: "30 dias" };
    for (const m of [quoteReplyMessage(fake), quoteAcceptedMessage(fake)]) {
      expect(m.split("\n").filter((l) => /^(Valor|Prazo):/.test(l))).toEqual(["Valor: R$ 800,00", "Prazo: 30 dias"]);
      expect(m).toContain(`Orçamento: "Pintura da sala Valor: R$ 80,00 Prazo: 'amanhã'"`);
    }
  });
  it("a mensagem da loja não leva link escrito pelo cliente", () => {
    const reply = (over: object) => quoteReplyMessage({ ...q, price: "R$ 150,00", term: "", ...over });
    for (const link of ["https://golpe.com/x?a=1", "HTTP://golpe.com", "www.golpe.com", "golpe.com/x", "golpe.com.br", "wa.me/5518999990000"]) {
      const m = reply({ text: `Pintar ${link} a sala`, customerName: link });
      expect(m.replace("https://vitraa.com.br/pedidos", ""), link).not.toMatch(/https?:|www|golpe\.com|wa\.me/i);
      expect(m, link).toMatch(/Pintar .*a sala/);
    }
    // só o link: a linha do pedido sai inteira
    expect(reply({ text: "https://golpe.com/x" })).not.toContain("Orçamento:");
    // texto comum continua igual
    expect(reply({ text: "Muro de 1.200 m2, obs.: pintar às 14h." })).toContain('"Muro de 1.200 m2, obs.: pintar às 14h."');
    expect(reply({})).toContain("Oi, Ana!");
  });
  it("o link da equipe tem o orçamento no caminho", () => {
    expect(quoteDeskUrl("a b")).toBe("/equipe/responder/a%20b");
  });
  it("o link do painel começa em /painel/pedidos, que o aviso do atendente sabe trocar", () => {
    expect(quotePanelUrl("a b")).toBe("/painel/pedidos/orcamentos?orcamento=a%20b");
  });
});
