import { describe, expect, it } from "vitest";
import { addLine, buildOrderMessage, computeTotals, resolveLines, type CartProduct } from "@/lib/cart";
import { cleanPriceType, estimateText, itemPriceText, orderTotalText, priceEstimate, priceText, showQuoteAction } from "@/lib/price-type";
import { deliveryFeeLabel, deliveryLabel, storeKindOf } from "@/lib/verticals";

const nbsp = (s: string) => s.replace(/ /g, " ");

const products = new Map<string, CartProduct>(
  [
    { id: "corte", name: "Corte", price: 4000, promoPrice: null, available: true },
    { id: "lavagem", name: "Lavagem completa", price: 5000, promoPrice: null, available: true, priceType: "FROM" },
    { id: "ar", name: "Instalação de ar", price: 0, promoPrice: null, available: true, priceType: "QUOTE" },
    // gravado errado no banco: sob orçamento com preço. O preço não pode entrar na conta
    { id: "torto", name: "Conserto", price: 9900, promoPrice: 5000, available: true, priceType: "QUOTE" },
  ].map((p) => [p.id, p]),
);
const cartOf = (...ids: string[]) => resolveLines(ids.reduce((l, id) => addLine(l, id, 1), [] as ReturnType<typeof addLine>), products);

describe("tipo de preço", () => {
  it("valor desconhecido vira preço fechado", () => {
    expect(cleanPriceType("FROM")).toBe("FROM");
    expect(cleanPriceType("QUOTE")).toBe("QUOTE");
    expect(cleanPriceType("gratis")).toBe("FIXED");
    expect(cleanPriceType(null)).toBe("FIXED");
  });

  it("escreve o preço como o cliente lê", () => {
    expect(nbsp(priceText({ price: 5000 }))).toBe("R$ 50,00");
    expect(nbsp(priceText({ price: 5000, priceType: "FROM" }))).toBe("a partir de R$ 50,00");
    expect(nbsp(priceText({ price: 5000, promoPrice: 4000, priceType: "FROM" }))).toBe("a partir de R$ 40,00");
    expect(priceText({ price: 0, priceType: "QUOTE" })).toBe("Sob orçamento");
    // sob orçamento nunca mostra número, mesmo com preço gravado
    expect(priceText({ price: 9900, priceType: "QUOTE" })).toBe("Sob orçamento");
  });

  it("um item sob orçamento deixa o pedido inteiro em aberto", () => {
    expect(priceEstimate([undefined, "FIXED"])).toBeNull();
    expect(priceEstimate(["FIXED", "FROM"])).toBe("FROM");
    expect(priceEstimate(["FROM", "QUOTE"])).toBe("QUOTE");
  });

  it("total: fechado, a partir de, com orçamento e só orçamento", () => {
    expect(nbsp(estimateText(5000, null))).toBe("R$ 50,00");
    expect(nbsp(estimateText(5000, "FROM"))).toBe("a partir de R$ 50,00");
    expect(nbsp(estimateText(5000, "QUOTE"))).toBe("R$ 50,00 + orçamento");
    expect(estimateText(0, "QUOTE")).toBe("A combinar");
    // colunas estreitas do painel
    expect(nbsp(estimateText(5000, "FROM", true))).toBe("R$ 50,00+");
    expect(estimateText(0, "QUOTE", true)).toBe("Orçamento");
  });

  it("pedido gravado: lê o tipo de preço dos itens", () => {
    expect(nbsp(orderTotalText({ total: 4000, items: [{}] }))).toBe("R$ 40,00");
    expect(orderTotalText({ total: 0, items: [{ priceType: "QUOTE" }] })).toBe("A combinar");
    expect(nbsp(itemPriceText({ qty: 2, unitPrice: 2500, priceType: "FROM" }))).toBe("a partir de R$ 50,00");
    expect(itemPriceText({ qty: 1, unitPrice: 0, priceType: "QUOTE" })).toBe("Sob orçamento");
    expect(nbsp(itemPriceText({ qty: 1, unitPrice: 500, priceType: "QUOTE" }))).toBe("R$ 5,00 + orçamento");
  });
});

describe("sacola com preço em aberto", () => {
  it("sob orçamento entra sem preço, mesmo com preço gravado no produto", () => {
    const lines = cartOf("ar", "torto");
    expect(lines.map((l) => l.lineTotal)).toEqual([0, 0]);
    expect(lines.map((l) => l.priceType)).toEqual(["QUOTE", "QUOTE"]);
    const t = computeTotals({ lines, mode: "PICKUP", deliveryFee: 0, coupon: null });
    expect(t.total).toBe(0);
    expect(t.estimate).toBe("QUOTE");
  });

  it("'a partir de' soma o mínimo e marca o total como em aberto", () => {
    const lines = cartOf("corte", "lavagem");
    const t = computeTotals({ lines, mode: "PICKUP", deliveryFee: 0, coupon: null });
    expect(t.total).toBe(9000);
    expect(t.estimate).toBe("FROM");
    // preço fechado não carrega a marca
    expect(lines[0].priceType).toBeUndefined();
    expect(computeTotals({ lines: cartOf("corte"), mode: "PICKUP", deliveryFee: 0, coupon: null }).estimate).toBeNull();
  });

  it("mensagem do WhatsApp avisa que o valor final a loja confirma", () => {
    const lines = cartOf("lavagem", "ar");
    const t = computeTotals({ lines, mode: "DELIVERY", deliveryFee: 1000, coupon: null });
    const msg = nbsp(
      buildOrderMessage({
        storeName: "Lava-jato do Zé",
        lines,
        totals: t,
        mode: "DELIVERY",
        customer: { name: "Ana", address: "Rua A, 10" },
        payment: "PIX",
        kind: "service",
        preferredSlot: "2099-01-02|AFTERNOON",
      }),
    );
    expect(msg).toContain("1x Lavagem completa — a partir de R$ 50,00");
    expect(msg).toContain("1x Instalação de ar — sob orçamento");
    expect(msg).toContain("Taxa de deslocamento: R$ 10,00");
    expect(msg).toContain("*Total: R$ 60,00 + orçamento*");
    expect(msg).toContain("_O valor final a loja confirma com você._");
    expect(msg).toContain("*Atendimento no seu endereço*");
    expect(msg).toMatch(/\*Prefiro ser atendido:\* \S+, 02\/01, à tarde/);
  });

  it("horário marcado vai com hora, profissional e duração", () => {
    const lines = cartOf("corte");
    const t = computeTotals({ lines, mode: "PICKUP", deliveryFee: 0, coupon: null });
    const msg = buildOrderMessage({
      storeName: "Loja",
      lines,
      totals: t,
      mode: "PICKUP",
      customer: { name: "Ana" },
      payment: "PIX",
      kind: "service",
      preferredSlot: "2099-01-03|14:00",
      slotExtra: { minutes: 60, professional: "Bia" },
    });
    expect(msg).toMatch(/\*Horário marcado:\* \S+, 03\/01, às 14:00 · com Bia · 1h/);
    expect(msg).not.toContain("Prefiro ser atendido");
  });

  it("pedido de preço fechado não ganha aviso nem linha de preferência", () => {
    const lines = cartOf("corte");
    const t = computeTotals({ lines, mode: "PICKUP", deliveryFee: 0, coupon: null });
    const msg = buildOrderMessage({ storeName: "Loja", lines, totals: t, mode: "PICKUP", customer: { name: "Ana" }, payment: "PIX" });
    expect(msg).not.toContain("valor final");
    expect(msg).not.toContain("Prefiro ser atendido");
    expect(msg).toContain("*Retirada no local*");
  });
});

describe("loja que presta serviços", () => {
  it("a chave do painel vale para qualquer categoria", () => {
    expect(storeKindOf({ categorySlug: "restaurantes", offersServices: true })).toBe("service");
    expect(storeKindOf({ categorySlug: "restaurantes", offersServices: false })).not.toBe("service");
    expect(storeKindOf({ categorySlug: null })).not.toBe("service");
  });

  it("troca entrega por atendimento no endereço", () => {
    expect(deliveryLabel("service")).toBe("No seu endereço");
    expect(deliveryLabel("food")).toBe("Entrega");
    expect(deliveryFeeLabel("service")).toBe("Taxa de deslocamento");
    expect(deliveryFeeLabel("retail")).toBe("Taxa de entrega");
  });
});

describe("pedido só de orçamento", () => {
  it("quoteOnly: toda linha sob orçamento", async () => {
    const { quoteOnly } = await import("@/lib/cart");
    expect(quoteOnly(cartOf("ar", "torto"))).toBe(true);
    expect(quoteOnly(cartOf("ar", "lavagem"))).toBe(false);
    expect(quoteOnly([])).toBe(false);
  });

  it("não exige pagamento e a mensagem diz 'a combinar'", async () => {
    const { validateCheckout } = await import("@/lib/cart");
    const lines = cartOf("ar");
    const base = { lines, modes: ["PICKUP" as const], mode: "PICKUP" as const, name: "Ana", address: "", payment: null, changeFor: null, total: 0 };
    expect(validateCheckout(base).payment).toBeUndefined();
    expect(validateCheckout({ ...base, lines: cartOf("ar", "corte") }).payment).toBe("Escolha a forma de pagamento.");
    const t = computeTotals({ lines, mode: "PICKUP", deliveryFee: 0, coupon: null });
    const msg = buildOrderMessage({ storeName: "Studio", lines, totals: t, mode: "PICKUP", customer: { name: "Ana" }, payment: null, kind: "service" });
    expect(msg).toContain("*Pagamento:* a combinar");
  });
});

describe("botão Pedir orçamento no topo da loja", () => {
  const base = { isService: true, serviceKind: "project", catalogOnRequest: false, acceptingOrders: true, priceTypes: ["QUOTE", "FIXED"] };
  it("loja de projetos com serviço sob orçamento", () => {
    expect(showQuoteAction(base)).toBe(true);
  });
  it("sem nenhum serviço sob orçamento, não aparece", () => {
    expect(showQuoteAction({ ...base, priceTypes: ["FIXED", "FROM"] })).toBe(false);
  });
  it("loja pausada, não aparece", () => {
    expect(showQuoteAction({ ...base, acceptingOrders: false })).toBe(false);
  });
  it("outro ramo ou catálogo sob consulta, não aparece", () => {
    expect(showQuoteAction({ ...base, serviceKind: "pet" })).toBe(false);
    expect(showQuoteAction({ ...base, catalogOnRequest: true })).toBe(false);
    expect(showQuoteAction({ ...base, isService: false })).toBe(false);
  });
});
