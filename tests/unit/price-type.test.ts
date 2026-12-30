import { describe, expect, it } from "vitest";
import { addLine, buildOrderMessage, computeTotals, resolveLines, type CartProduct } from "@/lib/cart";
import { cleanLineType, cleanPriceType, dearestPrice, estimateText, itemPriceText, orderTotalText, priceEstimate, priceText, promoLabel, promoOf, productShareText, referenceText, requiredExtra, shownPrice, showsSubtotal } from "@/lib/price-type";
import { deliveryFeeLabel, deliveryLabel, notePlaceholder, storeKindOf } from "@/lib/verticals";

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

  it("de graça não sai como R$ 0,00", () => {
    expect(priceText({ price: 0 })).toBe("Grátis");
    expect(priceText({ price: 2000, promoPrice: 0 })).toBe("Grátis");
    // "a partir de" zero não é de graça: o valor a loja combina
    expect(nbsp(priceText({ price: 0, priceType: "FROM" }))).toBe("a partir de R$ 0,00");
  });

  it("preço zero com tamanho pago é 'a partir de' o tamanho mais barato", () => {
    const sizes = [{ min: 1, choices: [{ price: 3500 }, { price: 2500 }, { price: 4500 }] }];
    expect(requiredExtra(sizes)).toBe(2500);
    const p = shownPrice({ price: 0, promoPrice: null, priceType: "FIXED", options: sizes });
    expect(p).toEqual({ price: 2500, promoPrice: null, priceType: "FROM" });
    expect(nbsp(priceText(p))).toBe("a partir de R$ 25,00");
    // promoção que zera o preço cai na mesma regra
    expect(shownPrice({ price: 1000, promoPrice: 0, options: sizes })).toEqual({ price: 2500, promoPrice: null, priceType: "FROM" });
  });

  it("escolha obrigatória: soma o mínimo de cada grupo; opcional e item fixo do combo não contam", () => {
    const two = { min: 2, choices: [{ price: 300 }, { price: 100 }, { price: 200 }] };
    expect(requiredExtra([two])).toBe(300);
    expect(requiredExtra([two, { min: 1, choices: [{ price: 500 }] }])).toBe(800);
    expect(requiredExtra([{ min: 0, choices: [{ price: 500 }] }, { min: 1, fixed: true, choices: [{ price: 900 }] }])).toBe(0);
    expect(requiredExtra([])).toBe(0);
  });

  it("preço normal, sabor sem custo e sob orçamento continuam como estavam", () => {
    const sizes = [{ min: 1, choices: [{ price: 2500 }] }];
    const flavor = [{ min: 1, choices: [{ price: 0 }, { price: 200 }] }];
    expect(shownPrice({ price: 3000, promoPrice: 2000, priceType: "FIXED", options: sizes })).toEqual({ price: 3000, promoPrice: 2000, priceType: "FIXED" });
    expect(priceText(shownPrice({ price: 0, promoPrice: null, options: flavor }))).toBe("Grátis");
    expect(priceText(shownPrice({ price: 0, promoPrice: null, priceType: "QUOTE", options: sizes }))).toBe("Sob orçamento");
  });

  it("texto de compartilhar lê como frase em cada tipo de preço", () => {
    const text = (p: Partial<Parameters<typeof productShareText>[0]>) => nbsp(productShareText({ name: "Pizza", price: 0, options: [], ...p }, "Bella"));
    expect(text({ price: 5000 })).toBe("Pizza por R$ 50,00 · Bella, no Vitraa");
    expect(text({})).toBe("Pizza grátis · Bella, no Vitraa");
    expect(text({ options: [{ min: 1, choices: [{ price: 2500 }] }] })).toBe("Pizza a partir de R$ 25,00 · Bella, no Vitraa");
    expect(text({ priceType: "QUOTE" })).toBe("Pizza (sob orçamento) · Bella, no Vitraa");
  });

  it("sob orçamento com valor de referência: o preço segue 'Sob orçamento' e a referência sai à parte", () => {
    const p = { price: 400, promoPrice: null, priceType: "QUOTE", options: [] };
    expect(priceText(shownPrice(p))).toBe("Sob orçamento");
    expect(nbsp(referenceText(p)!)).toBe("a partir de R$ 4,00");
    expect(referenceText({ price: 0, priceType: "QUOTE" })).toBeNull();
    expect(referenceText({ price: 400, priceType: "FROM" })).toBeNull();
  });

  it("valor aproximado: ≈ no total e na linha, e nunca é tipo de produto", () => {
    expect(cleanPriceType("ABOUT")).toBe("FIXED");
    expect(cleanLineType("ABOUT")).toBe("ABOUT");
    expect(priceEstimate([undefined, "ABOUT"])).toBe("ABOUT");
    expect(priceEstimate(["ABOUT", "FROM"])).toBe("FROM");
    expect(priceEstimate(["ABOUT", "QUOTE"])).toBe("QUOTE");
    expect(nbsp(estimateText(20_500, "ABOUT"))).toBe("≈ R$ 205,00");
    expect(nbsp(estimateText(20_500, "ABOUT", true))).toBe("≈ R$ 205,00");
    expect(nbsp(itemPriceText({ qty: 1, unitPrice: 20_500, priceType: "ABOUT" }))).toBe("≈ R$ 205,00");
    expect(nbsp(orderTotalText({ total: 20_500, items: [{ priceType: "ABOUT" }] }))).toBe("≈ R$ 205,00");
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
    // "Subtotal: R$ 0,00" pareceria serviço de graça
    expect(msg).not.toContain("Subtotal");
    expect(msg).toContain("*Total: a combinar (orçamento)*");
  });

  it("misturado com item de preço fechado: a mensagem mantém o subtotal", () => {
    const lines = cartOf("ar", "corte");
    const t = computeTotals({ lines, mode: "PICKUP", deliveryFee: 0, coupon: null });
    expect(buildOrderMessage({ storeName: "Studio", lines, totals: t, mode: "PICKUP", customer: { name: "Ana" }, payment: "PIX", kind: "service" })).toContain(`Subtotal: `);
  });

  it("showsSubtotal: só some o zero de quem pediu orçamento", () => {
    expect(showsSubtotal(0, "QUOTE")).toBe(false);
    expect(showsSubtotal(5000, "QUOTE")).toBe(true);
    expect(showsSubtotal(0, null)).toBe(true);
    expect(showsSubtotal(0, "FROM")).toBe(true);
  });
});

describe("promoção", () => {
  const of = (o: Partial<Parameters<typeof promoOf>[0]>) => promoOf({ price: 6000, promoPrice: 5000, priceType: "FIXED", ...o });
  const said = (o: Partial<Parameters<typeof promoOf>[0]>) => [nbsp(of(o)?.was ?? "-"), promoLabel(of(o))];
  it("um preço só: riscado e porcentagem; faixa: a faixa antiga e 'Promoção'", () => {
    expect(said({})).toEqual(["R$ 60,00", "-17%"]);
    expect(said({ max: 8000 })).toEqual(["R$ 60,00 a R$ 90,00", "Promoção"]);
    expect(said({ priceType: "FROM", max: 8000 })).toEqual(["R$ 60,00", "-17%"]);
    for (const o of [{ promoPrice: null }, { promoPrice: 6000 }, { priceType: "QUOTE" }]) expect(said(o)).toEqual(["-", ""]);
  });
});

it("o exemplo da observação fala de doce em açaí e doces", () => {
  expect(notePlaceholder("food", false, true)).toBe("Ex.: sem granola, nome no bolo…");
  expect(notePlaceholder("food", true, true)).toBe("Ex.: sem granola");
  expect(notePlaceholder("food")).toContain("sem cebola");
  // o tamanho é escolhido na peça: a observação não pede de novo
  expect(notePlaceholder("fashion", true, true)).toBe("Ex.: é para presente");
  // loja de comida que também vende doce e bebida: "sem cebola" não serve para eles
  expect(notePlaceholder("food", false, false, "Fatias de bolo")).toBe("Ex.: embalar separado…");
  expect(notePlaceholder("food", false, false, "Suco natural")).toBe("Ex.: sem gelo, sem açúcar…");
  expect(notePlaceholder("food", false, false, "X-Salada artesanal")).toContain("sem cebola");
  expect(notePlaceholder("food", false, false, "Torta de frango")).toContain("sem cebola");
});

it("o preço mais alto do item: tamanho e sabor obrigatórios mais caros, sem os adicionais", () => {
  const size = { min: 1, choices: [{ id: "m", price: 0 }, { id: "g", price: 2200 }] };
  const extra = { min: 0, choices: [{ price: 900 }] };
  expect(dearestPrice({ price: 3000, promoPrice: null, options: [] })).toBe(3000);
  expect(dearestPrice({ price: 3000, promoPrice: 2500, options: [size, extra] })).toBe(4700);
  // sabor cujo preço muda com a quantidade
  const flavor = { min: 1, role: "flavor", choices: [{ price: 100, by: { g: 700 } }, { price: 0 }] };
  expect(dearestPrice({ price: 1000, promoPrice: null, options: [{ ...size, role: "pack" }, flavor] })).toBe(1000 + 2200 + 700);
});
