import { describe, expect, it } from "vitest";
import {
  isUsedCoupon,
  addLine,
  serviceInCart,
  buildOrderMessage,
  checkoutNeighborhood,
  clampQty,
  computeTotals,
  couponAfterSend,
  couponToSend,
  deliveryFeePending,
  deliveryFeeRange,
  deliveryQuote,
  evaluateCoupon,
  findCoupon,
  lineKey,
  MAX_LINES,
  nothingPriced,
  orderDiscounts,
  parseOptionGroups,
  parseZones,
  removeSent,
  resolveOptions,
  rewardRival,
  resolveLines,
  setLineQty,
  parsePayments,
  paymentsText,
  validateCheckout,
  type CartCoupon,
  type OptionGroup,
  type CartProduct,
} from "@/lib/cart";
import { pendingFeeText } from "@/components/site/cart/checkout-texts";
import { DEAL_PLAIN, type Deal } from "@/lib/deal";
import { answerText } from "@/lib/service-questions";
import type { LoyaltyRules, RewardProduct } from "@/lib/loyalty";

const loyalty = (over: Partial<LoyaltyRules> = {}): LoyaltyRules => ({
  enabled: true,
  goal: 10,
  rewardPercent: 40,
  maxDiscount: null,
  minOrder: null,
  rewardType: "PERCENT",
  rewardAmount: null,
  rewardProductId: null,
  reviewStamp: true,
  ...over,
});
const smashPrize: RewardProduct = { id: "smash", name: "Smash Duplo", price: 2490, usable: true };

const products = new Map<string, CartProduct>(
  [
    { id: "smash", name: "Smash Duplo", price: 2890, promoPrice: 2490, available: true },
    { id: "xtudo", name: "X-Tudo", price: 3290, promoPrice: null, available: true },
    { id: "off", name: "Fora do ar", price: 1000, promoPrice: null, available: false },
    { id: "weird", name: "Promo maior que o preço", price: 1000, promoPrice: 1500, available: true },
  ].map((p) => [p.id, p]),
);

const coupon = (c: Partial<CartCoupon>): CartCoupon => ({
  id: "c1",
  code: "PROMO",
  title: "Promo",
  discountType: "PERCENT",
  discountValue: 10,
  minOrder: null,
  ...c,
});

function cart() {
  let lines = addLine([], "smash", 2);
  lines = addLine(lines, "xtudo", 1, "sem cebola");
  return resolveLines(lines, products);
}

describe("sacola", () => {
  it("usa o preço promocional e ignora promo maior que o preço", () => {
    const lines = resolveLines(addLine(addLine([], "smash", 1), "weird", 1), products);
    expect(lines.map((l) => l.unitPrice)).toEqual([2490, 1000]);
  });

  it("descarta remédio com receita (só por consulta, fora da sacola)", () => {
    const rx = new Map(products);
    rx.set("losartana", { id: "losartana", name: "Losartana", price: 990, promoPrice: null, available: true, requiresPrescription: true });
    const lines = resolveLines(addLine(addLine([], "losartana", 1), "smash", 1), rx);
    expect(lines.map((l) => l.productId)).toEqual(["smash"]);
  });

  it("descarta produto indisponível ou que sumiu do catálogo", () => {
    const lines = resolveLines(addLine(addLine([], "off", 1), "ghost", 1), products);
    expect(lines).toEqual([]);
  });

  it("soma a mesma linha (produto + observação) e separa observações diferentes", () => {
    let lines = addLine([], "smash", 1);
    lines = addLine(lines, "smash", 2);
    lines = addLine(lines, "smash", 1, "bem passado");
    expect(lines).toHaveLength(2);
    expect(lines.find((l) => l.key === lineKey("smash", ""))?.qty).toBe(3);
  });

  it("limita a quantidade e remove a linha zerada", () => {
    expect(clampQty(500)).toBe(99);
    expect(clampQty(Number.NaN)).toBe(0);
    const lines = setLineQty(addLine([], "smash", 2), lineKey("smash", ""), 0);
    expect(lines).toEqual([]);
  });
});

describe("pedido chegou: tira da sacola só o que foi enviado", () => {
  const sent = addLine(addLine([], "smash", 2), "xtudo", 1, "sem cebola");

  it("nada mudou: a sacola fica vazia", () => {
    expect(removeSent(sent, sent)).toEqual([]);
  });

  it("o que entrou durante o envio fica: outro item, outra observação e unidades a mais", () => {
    let now = addLine(sent, "weird", 1);
    now = addLine(now, "xtudo", 1);
    now = addLine(now, "smash", 3);
    expect(removeSent(now, sent).map((l) => [l.productId, l.note, l.qty])).toEqual([
      ["smash", "", 3],
      ["weird", "", 1],
      ["xtudo", "", 1],
    ]);
  });

  it("item que a pessoa já tinha diminuído ou tirado não volta", () => {
    expect(removeSent(setLineQty(sent, lineKey("smash", ""), 1), sent)).toEqual([]);
    expect(removeSent([], sent)).toEqual([]);
  });
});

describe("computeTotals", () => {
  it("retirada: sem taxa", () => {
    const t = computeTotals({ lines: cart(), mode: "PICKUP", deliveryFee: 500, coupon: null });
    expect(t).toMatchObject({ count: 3, subtotal: 2490 * 2 + 3290, deliveryFee: 0, deliveryCharged: 0, total: 8270 });
  });

  it("entrega soma a taxa; taxa a combinar fica null e fora do total", () => {
    expect(computeTotals({ lines: cart(), mode: "DELIVERY", deliveryFee: 500, coupon: null }).total).toBe(8770);
    const t = computeTotals({ lines: cart(), mode: "DELIVERY", deliveryFee: null, coupon: null });
    expect(t.deliveryCharged).toBeNull();
    expect(t.total).toBe(8270);
  });

  it("prêmio do cartão fidelidade: desconta dos itens, tira o cupom e entra na mensagem", () => {
    const t = computeTotals({
      lines: cart(),
      mode: "DELIVERY",
      deliveryFee: 500,
      coupon: coupon({ discountValue: 15 }),
      reward: { rules: loyalty(), product: null },
    });
    expect(t.rewardStatus).toBe("OK");
    expect(t.coupon).toBeNull();
    expect(t.discount).toBe(0);
    expect(t.loyaltyDiscount).toBe(Math.round(8270 * 0.4));
    expect(t.total).toBe(8270 - 3308 + 500);
    const msg = buildOrderMessage({ storeName: "Loja", lines: cart(), totals: t, mode: "DELIVERY", customer: { name: "Ana" }, payment: "PIX" });
    expect(msg).toContain("Prêmio do cartão fidelidade: -R$ 33,08");
  });

  it("prêmio de produto com o produto na sacola: desconta 1 unidade e tira o cupom", () => {
    const t = computeTotals({
      lines: cart(),
      mode: "PICKUP",
      deliveryFee: 0,
      coupon: coupon({ discountValue: 15 }),
      reward: { rules: loyalty({ rewardType: "PRODUCT", rewardProductId: "smash" }), product: smashPrize },
    });
    expect(t.rewardStatus).toBe("OK");
    expect(t.loyaltyDiscount).toBe(2490);
    expect(t.coupon).toBeNull();
    expect(t.total).toBe(8270 - 2490);
  });

  it("prêmio de produto sem o produto na sacola: nada de desconto e o cupom continua valendo", () => {
    const lines = resolveLines(addLine([], "xtudo", 2), products);
    const t = computeTotals({
      lines,
      mode: "PICKUP",
      deliveryFee: 0,
      coupon: coupon({ discountValue: 10 }),
      reward: { rules: loyalty({ rewardType: "PRODUCT", rewardProductId: "smash" }), product: smashPrize },
    });
    expect(t.rewardStatus).toBe("NEEDS_PRODUCT");
    expect(t.loyaltyDiscount).toBe(0);
    expect(t.coupon?.valid).toBe(true);
    expect(t.discount).toBe(658);
  });

  it("prêmio de produto indisponível: status UNAVAILABLE e sem desconto", () => {
    const t = computeTotals({
      lines: cart(),
      mode: "PICKUP",
      deliveryFee: 0,
      coupon: null,
      reward: { rules: loyalty({ rewardType: "PRODUCT", rewardProductId: "smash" }), product: { ...smashPrize, usable: false } },
    });
    expect(t.rewardStatus).toBe("UNAVAILABLE");
    expect(t.loyaltyDiscount).toBe(0);
  });

  it("prêmio em R$ maior que os itens: desconta os itens inteiros e sobra só a entrega", () => {
    const lines = resolveLines(addLine([], "xtudo", 1), products);
    const t = computeTotals({
      lines,
      mode: "DELIVERY",
      deliveryFee: 500,
      coupon: null,
      reward: { rules: loyalty({ rewardType: "FIXED", rewardAmount: 50_00 }), product: null },
    });
    expect(t.loyaltyDiscount).toBe(3290);
    expect(t.total).toBe(500);
  });

  it("sem prêmio: rewardStatus null", () => {
    expect(computeTotals({ lines: cart(), mode: "PICKUP", deliveryFee: 0, coupon: null }).rewardStatus).toBeNull();
  });

  it("pedido gravado: mensagem leva o acompanhamento e pede o aceite no painel", () => {
    const t = computeTotals({ lines: cart(), mode: "PICKUP", deliveryFee: 0, coupon: null });
    const msg = buildOrderMessage({
      storeName: "Loja",
      lines: cart(),
      totals: t,
      mode: "PICKUP",
      customer: { name: "Ana" },
      payment: "PIX",
      placed: { number: "#0042", url: "https://vitraa.com.br/pedido/x?t=y", panelUrl: "https://vitraa.com.br/painel/pedidos" },
    });
    expect(msg).toContain("Acompanhe: https://vitraa.com.br/pedido/x?t=y");
    expect(msg).toContain("aceite o pedido no painel do Vitraa para eu acompanhar o andamento: https://vitraa.com.br/painel/pedidos");
  });

  it("cupom de % arredonda ao centavo e só desconta dos itens", () => {
    const t = computeTotals({ lines: cart(), mode: "DELIVERY", deliveryFee: 500, coupon: coupon({ discountValue: 15 }) });
    expect(t.discount).toBe(Math.round(8270 * 0.15));
    expect(t.total).toBe(8270 - 1241 + 500);
  });

  it("cupom fixo nunca passa do subtotal", () => {
    const t = computeTotals({ lines: cart(), mode: "PICKUP", deliveryFee: 0, coupon: coupon({ discountType: "FIXED", discountValue: 999_999 }) });
    expect(t.discount).toBe(8270);
    expect(t.total).toBe(0);
  });

  it("entrega grátis zera só a taxa e só vale na entrega", () => {
    const free = coupon({ discountType: "FREE_DELIVERY", discountValue: 0 });
    const d = computeTotals({ lines: cart(), mode: "DELIVERY", deliveryFee: 700, coupon: free });
    expect(d).toMatchObject({ deliveryDiscount: 700, deliveryCharged: 0, total: 8270 });
    const p = computeTotals({ lines: cart(), mode: "PICKUP", deliveryFee: 700, coupon: free });
    expect(p.coupon?.valid).toBe(false);
    // entrega já grátis: o cupom não vale (não gasta o uso do cliente à toa)
    const z = computeTotals({ lines: cart(), mode: "DELIVERY", deliveryFee: 0, coupon: free });
    expect(z.coupon).toMatchObject({ valid: false, reason: expect.stringMatching(/já é grátis/) });
  });

  it("entrega grátis com taxa a combinar não vale (não gasta o uso sem dar desconto)", () => {
    const free = coupon({ discountType: "FREE_DELIVERY", discountValue: 0 });
    const t = computeTotals({ lines: cart(), mode: "DELIVERY", deliveryFee: null, coupon: free });
    expect(t.coupon).toMatchObject({ valid: false, reason: expect.stringMatching(/combinada/) });
    expect(t.deliveryCharged).toBeNull();
  });

  it("pedido mínimo: cupom não vale e diz quanto falta", () => {
    const t = computeTotals({ lines: cart(), mode: "PICKUP", deliveryFee: 0, coupon: coupon({ minOrder: 10_000 }) });
    expect(t.discount).toBe(0);
    expect(t.coupon).toMatchObject({ valid: false, missing: 10_000 - 8270 });
  });

  it("brinde não muda valores", () => {
    const r = evaluateCoupon(coupon({ discountType: "GIFT", title: "Refri grátis" }), { subtotal: 1000, mode: "PICKUP", deliveryFee: 0 });
    expect(r).toMatchObject({ valid: true, discount: 0, gift: "Refri grátis" });
  });

  it("acha o cupom ignorando maiúsculas e espaços", () => {
    expect(findCoupon([coupon({ code: "FLOR15" })], " flor 15 ")?.code).toBe("FLOR15");
    expect(findCoupon([coupon({ code: "FLOR15" })], "OUTRO")).toBeNull();
  });
});

describe("cupom de uso único que o cliente já usou", () => {
  it("isUsedCoupon compara sem espaço nem caixa", () => {
    expect(isUsedCoupon(["acai 15"], "ACAI15")).toBe(true);
    expect(isUsedCoupon(["OUTRO"], "ACAI15")).toBe(false);
    expect(isUsedCoupon(undefined, "ACAI15")).toBe(false);
  });
  const once = coupon({ code: "ACAI15", discountType: "PERCENT", discountValue: 15, oncePerCustomer: true });
  it("não aparece aplicado: a sacola já diz que foi usado (antes, só o envio recusava)", () => {
    const r = evaluateCoupon(once, { subtotal: 3000, mode: "PICKUP", deliveryFee: 0, usedCoupons: ["acai15"] });
    expect(r).toMatchObject({ valid: false, discount: 0, used: true });
    expect(r.reason).toMatch(/já usou/);
  });
  it("o total não leva o desconto", () => {
    const t = computeTotals({ lines: cart(), mode: "PICKUP", deliveryFee: 0, coupon: once, usedCoupons: ["ACAI15"] });
    expect(t.discount).toBe(0);
  });
  it("cupom para todos (sem limite por cliente) continua valendo", () => {
    const all = coupon({ code: "ACAI15", discountType: "PERCENT", discountValue: 15, oncePerCustomer: false });
    expect(evaluateCoupon(all, { subtotal: 3000, mode: "PICKUP", deliveryFee: 0, usedCoupons: ["ACAI15"] }).valid).toBe(true);
  });
});

describe("cupom de uso único sem conta", () => {
  const once = coupon({ discountType: "FIXED", discountValue: 500, oncePerCustomer: true });
  it("sem conta não vale e pede para entrar", () => {
    const r = evaluateCoupon(once, { subtotal: 3000, mode: "PICKUP", deliveryFee: 0, guest: true });
    expect(r).toMatchObject({ valid: false, needsLogin: true, discount: 0 });
    expect(r.reason).toMatch(/Entre na sua conta/);
  });
  it("com conta vale normal; cupom para todos vale sem conta", () => {
    expect(evaluateCoupon(once, { subtotal: 3000, mode: "PICKUP", deliveryFee: 0 })).toMatchObject({ valid: true, discount: 500 });
    const all = coupon({ discountType: "FIXED", discountValue: 500, oncePerCustomer: false });
    expect(evaluateCoupon(all, { subtotal: 3000, mode: "PICKUP", deliveryFee: 0, guest: true })).toMatchObject({ valid: true });
  });
  it("o total sem conta não leva o desconto", () => {
    expect(computeTotals({ lines: cart(), mode: "PICKUP", deliveryFee: 0, coupon: once }).discount).toBe(500);
    const t = computeTotals({ lines: cart(), mode: "PICKUP", deliveryFee: 0, coupon: once, guest: true });
    expect(t).toMatchObject({ discount: 0, total: 8270 });
  });
});

describe("validateCheckout", () => {
  const base = {
    lines: cart(),
    modes: ["DELIVERY", "PICKUP"] as ("DELIVERY" | "PICKUP")[],
    mode: "DELIVERY" as const,
    name: "Ana",
    phone: "(18) 99123-4567",
    address: "Rua 7 de Setembro, 100",
    payment: "PIX" as const,
    changeFor: null,
    total: 8770,
  };

  it("pedido completo passa", () => {
    expect(validateCheckout(base)).toEqual({});
  });

  it("acusa sacola vazia, nome, WhatsApp, endereço e pagamento", () => {
    const e = validateCheckout({ ...base, lines: [], name: "A", phone: "1234", address: "", payment: null });
    expect(Object.keys(e).sort()).toEqual(["address", "items", "name", "payment", "phone"]);
  });

  it("aceita WhatsApp com +55", () => {
    expect(validateCheckout({ ...base, phone: "+55 18 99123-4567" }).phone).toBeUndefined();
  });

  it("troco menor que o total é recusado", () => {
    expect(validateCheckout({ ...base, payment: "CASH", changeFor: 5000 }).changeFor).toBeTruthy();
    expect(validateCheckout({ ...base, payment: "CASH", changeFor: 10_000 }).changeFor).toBeUndefined();
  });
});

describe("formas de pagamento da loja", () => {
  it("lê o que a loja aceita, na ordem fixa; vazio ou estragado vale tudo", () => {
    expect(parsePayments("CASH,PIX")).toEqual(["PIX", "CASH"]);
    expect(parsePayments("CARD,CARD,xyz")).toEqual(["CARD"]);
    for (const v of ["", null, undefined, "xyz"]) expect(parsePayments(v)).toEqual(["PIX", "CARD", "CASH"]);
  });

  it("texto para o cliente", () => {
    expect(paymentsText(["PIX", "CARD", "CASH"])).toBe("Pix, cartão ou dinheiro");
    expect(paymentsText(["PIX", "CASH"])).toBe("Pix ou dinheiro");
    expect(paymentsText(["CARD"])).toBe("Cartão");
  });

  it("a sacola recusa a forma que a loja não aceita", () => {
    const o = { lines: cart(), modes: ["PICKUP"] as ("DELIVERY" | "PICKUP")[], mode: "PICKUP" as const, name: "Ana", address: "", changeFor: null, total: 8770 };
    expect(validateCheckout({ ...o, payment: "CARD", payments: ["PIX", "CASH"] }).payment).toBe("Esta loja aceita Pix ou dinheiro. Escolha de novo.");
    expect(validateCheckout({ ...o, payment: "PIX", payments: ["PIX", "CASH"] }).payment).toBeUndefined();
  });
});

describe("taxa por bairro", () => {
  const zones = parseZones([
    { neighborhood: "Vila Nova", fee: 500 },
    { neighborhood: "vila  nova", fee: 900 }, // repetido: fica o primeiro
    { neighborhood: "Centro", fee: 0 },
    { neighborhood: "", fee: 300 },
    { neighborhood: "Longe", fee: -1 },
    { neighborhood: "Caro", fee: 999_999 },
  ]);

  it("limpa a lista (sem repetidos, sem taxa inválida)", () => {
    expect(zones).toEqual([
      { neighborhood: "Vila Nova", fee: 500 },
      { neighborhood: "Centro", fee: 0 },
    ]);
  });

  it("bairro da lista usa a taxa dele; acento e maiúscula não importam", () => {
    const rules = { deliveryFee: 700, deliveryZones: zones, deliveryZonesOnly: false };
    expect(deliveryQuote(rules, "VILA NOVA")).toEqual({ fee: 500, served: true });
    expect(deliveryQuote(rules, "Jardim São José")).toEqual({ fee: 700, served: true });
    expect(deliveryFeeRange(rules)).toEqual({ min: 0, max: 700 });
  });

  it("só nos bairros da lista: outro bairro não é atendido", () => {
    const rules = { deliveryFee: 700, deliveryZones: zones, deliveryZonesOnly: true };
    expect(deliveryQuote(rules, "Jardim São José")).toEqual({ fee: null, served: false });
    expect(deliveryQuote(rules, "")).toEqual({ fee: null, served: false });
    expect(deliveryFeeRange(rules)).toEqual({ min: 0, max: 500 });
  });

  it("checkout pede o bairro quando a cidade tem lista", () => {
    const base = { lines: [], modes: ["DELIVERY" as const], mode: "DELIVERY" as const, name: "Ana", address: "Rua A, 1", payment: "PIX" as const, changeFor: null, total: 0 };
    expect(validateCheckout({ ...base, neighborhood: "", neighborhoods: ["Centro"] }).neighborhood).toMatch(/bairro/);
    expect(validateCheckout({ ...base, neighborhood: "Centro", neighborhoods: ["Centro"] }).neighborhood).toBeUndefined();
    expect(validateCheckout({ ...base, neighborhood: "Centro", neighborhoods: ["Centro"], served: false }).neighborhood).toMatch(/não entrega/);
    // loja só entrega em alguns bairros e a cidade não tem lista: bairro vazio pede o bairro
    expect(validateCheckout({ ...base, neighborhood: "", neighborhoods: [], served: false }).neighborhood).toBe("Escolha o bairro.");
  });

  it("'Outro bairro (digitar)' vale; só a loja que entrega só nos bairros dela exige a lista", () => {
    const base = { lines: [], modes: ["DELIVERY" as const], mode: "DELIVERY" as const, name: "Ana", address: "Rua A, 1", payment: "PIX" as const, changeFor: null, total: 0 };
    const list = ["Centro", "Vila Nova"];
    const typed = checkoutNeighborhood("Chácara Boa Vista", list, false);
    expect(typed).toBe("Chácara Boa Vista");
    expect(validateCheckout({ ...base, neighborhood: typed, neighborhoods: list }).neighborhood).toBeUndefined();
    // grafia diferente da lista continua valendo
    expect(checkoutNeighborhood("vila nova", list, true)).toBe("vila nova");
    // só nos bairros da lista: fora dela conta como "não escolhido"
    expect(checkoutNeighborhood("Chácara Boa Vista", list, true)).toBe("");
    expect(checkoutNeighborhood("Chácara Boa Vista", [], true)).toBe("Chácara Boa Vista");
  });
});

describe("adicionais e variações", () => {
  const groups: OptionGroup[] = parseOptionGroups([
    { id: "ponto", name: "Ponto da carne", min: 1, max: 1, choices: [
      { id: "mal", name: "Mal passado", price: 0 },
      { id: "bem", name: "Bem passado", price: 0 },
    ] },
    { id: "adic", name: "Adicionais", min: 0, max: 2, choices: [
      { id: "bacon", name: "Bacon", price: 400 },
      { id: "cheddar", name: "Cheddar", price: 300 },
      { id: "ovo", name: "Ovo", price: 200 },
    ] },
  ]);
  const withOpts = new Map<string, CartProduct>([
    ["burger", { id: "burger", name: "Burger", price: 2000, promoPrice: null, available: true, options: groups }],
  ]);

  it("limpa grupos: sem nome, sem opções, ids repetidos, preço inválido e limites fora do lugar", () => {
    const g = parseOptionGroups([
      { id: "a", name: "  Tamanho  ", min: 5, max: 9, choices: [
        { id: "p", name: "P", price: 0 },
        { id: "p", name: "P de novo", price: 0 },
        { id: "g", name: "G", price: -1 },
        { id: "m", name: "M", price: 150 },
      ] },
      { id: "b", name: "", choices: [{ id: "x", name: "X", price: 0 }] },
      { id: "c", name: "Vazio", choices: [] },
      { id: "bad id!", name: "Id ruim", choices: [{ id: "y", name: "Y", price: 0 }] },
      "lixo",
    ]);
    expect(g).toEqual([{ id: "a", name: "Tamanho", min: 2, max: 2, choices: [{ id: "p", name: "P", price: 0 }, { id: "m", name: "M", price: 150 }] }]);
    expect(parseOptionGroups("nada")).toEqual([]);
  });

  it("confere mínimo, máximo e opção que não existe", () => {
    expect(resolveOptions(groups, ["mal"]).ok).toBe(true);
    expect(resolveOptions(groups, []).ok).toBe(false); // falta o ponto
    expect(resolveOptions(groups, ["mal", "bem"]).ok).toBe(false); // passou do máximo
    expect(resolveOptions(groups, ["mal", "bacon", "cheddar", "ovo"]).ok).toBe(false);
    expect(resolveOptions(groups, ["mal", "sumiu"]).ok).toBe(false);
    const r = resolveOptions(groups, ["cheddar", "mal", "bacon"]);
    expect(r).toMatchObject({ ok: true, extra: 700, ids: ["mal", "bacon", "cheddar"] });
    expect(r.chosen[0]).toEqual({ id: "mal", group: "Ponto da carne", name: "Mal passado", price: 0 });
  });

  it("opções diferentes viram linhas diferentes e o preço soma os adicionais", () => {
    let lines = addLine([], "burger", 1, "", ["mal", "bacon"]);
    lines = addLine(lines, "burger", 1, "", ["bacon", "mal"]); // mesma escolha, outra ordem
    lines = addLine(lines, "burger", 1, "", ["bem"]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ key: lineKey("burger", "", ["mal", "bacon"]), qty: 2 });
    const resolved = resolveLines(lines, withOpts);
    expect(resolved.map((l) => l.unitPrice)).toEqual([2400, 2000]);
    expect(resolved[0].chosen.map((c) => c.name)).toEqual(["Mal passado", "Bacon"]);
  });

  it("linha com escolha que deixou de valer sai da sacola", () => {
    const lines = addLine(addLine([], "burger", 1, "", []), "burger", 1, "", ["mal", "sumiu"]);
    expect(resolveLines(lines, withOpts)).toEqual([]);
  });
});

describe("orderDiscounts", () => {
  it("separa frete grátis do desconto nos itens", () => {
    // subtotal 33,90, frete 7,50 pago pelo cupom: discount gravado 7,50, total 33,90
    expect(orderDiscounts({ subtotal: 3390, discount: 750, deliveryCharged: 0, total: 3390 })).toEqual({ items: 0, loyalty: 0, delivery: 750 });
  });
  it("desconto só nos itens", () => {
    expect(orderDiscounts({ subtotal: 5000, discount: 500, deliveryCharged: 300, total: 4800 })).toEqual({ items: 500, loyalty: 0, delivery: 0 });
  });
  it("retirada sem entrega", () => {
    expect(orderDiscounts({ subtotal: 2000, discount: 200, deliveryCharged: null, total: 1800 })).toEqual({ items: 200, loyalty: 0, delivery: 0 });
  });
  it("separa o prêmio do cartão fidelidade", () => {
    // 40% de 50,00 = 20,00 de prêmio, entrega 5,00
    expect(
      orderDiscounts({ subtotal: 5000, discount: 2000, deliveryCharged: 500, total: 3500, loyaltyDiscount: 2000 }),
    ).toEqual({ items: 0, loyalty: 2000, delivery: 0 });
  });
});

describe("buildOrderMessage em loja de serviço", () => {
  const line = { key: "s1", productId: "s1", qty: 1, note: "", options: [], name: "Corte", unitPrice: 3000, listPrice: 3000, lineTotal: 3000, chosen: [] };
  const base = {
    storeName: "Salão",
    lines: [line],
    totals: computeTotals({ lines: [line], mode: "PICKUP", deliveryFee: null, coupon: null }),
    mode: "PICKUP" as const,
    customer: { name: "Ana" },
    payment: "CARD" as const,
  };
  it("fala de atendimento no local, não de retirada", () => {
    const msg = buildOrderMessage({ ...base, kind: "service" });
    expect(msg).toContain("*Atendimento no local*");
    expect(msg).toContain("Cartão no local");
    expect(msg).not.toContain("Retirada");
  });
  it("a cidade vem embaixo do endereço (a mesma rua existe em duas cidades), e não na retirada", () => {
    const customer = { name: "Ana", address: "Rua Tiradentes, 88 — Centro", city: "Rinópolis, SP", reference: "casa azul" };
    expect(buildOrderMessage({ ...base, customer, kind: "food", mode: "DELIVERY" })).toContain("*Entrega*\nRua Tiradentes, 88 — Centro\nRinópolis, SP\nRef.: casa azul");
    expect(buildOrderMessage({ ...base, customer, kind: "food" })).not.toContain("Rinópolis");
    expect(buildOrderMessage({ ...base, customer: { ...customer, city: "" }, kind: "food", mode: "DELIVERY" })).toContain("Centro\nRef.: casa azul");
  });
  it("mantém a retirada nas outras lojas", () => {
    const msg = buildOrderMessage({ ...base, kind: "food" });
    expect(msg).toContain("*Retirada no local*");
    expect(msg).toContain("Cartão na retirada");
  });
  it("no endereço do cliente não existe entrega: o cartão é no atendimento", () => {
    const home = buildOrderMessage({ ...base, kind: "service", mode: "DELIVERY" });
    expect(home).toContain("*Atendimento no seu endereço*");
    expect(home).toContain("Cartão no atendimento");
    expect(home).not.toContain("na entrega");
    // produto continua igual
    expect(buildOrderMessage({ ...base, kind: "food", mode: "DELIVERY" })).toContain("Cartão na entrega");
  });
});

describe("serviço: respostas às perguntas", () => {
  const svc = {
    id: "svc",
    name: "Lavagem",
    price: 4000,
    promoPrice: null,
    available: true,
    durationMin: 60,
    questions: [{ id: "car", label: "Modelo do carro", kind: "text" as const, required: true }],
  };
  it("respostas diferentes são linhas diferentes; iguais somam", () => {
    let lines = addLine([], "svc", 1, "", [], { car: "Gol" });
    lines = addLine(lines, "svc", 1, "", [], { car: "Uno" });
    expect(lines).toHaveLength(2);
    lines = addLine(lines, "svc", 1, "", [], { car: " gol " });
    expect(lines).toHaveLength(2);
    expect(lines[0].qty).toBe(2);
    expect(lineKey("svc", "", [], "car=gol")).not.toBe(lineKey("svc", ""));
  });
  it("resolve as respostas e marca a linha que precisa de resposta", () => {
    const map = new Map([["svc", svc]]);
    const [ok] = resolveLines(addLine([], "svc", 1, "", [], { car: "Gol" }), map);
    expect(ok.answered).toEqual([{ q: "Modelo do carro", a: "Gol" }]);
    expect(ok.needsAnswers).toBeFalsy();
    expect(ok.durationMin).toBe(60);
    const [missing] = resolveLines(addLine([], "svc", 1), map);
    expect(missing.needsAnswers).toBe(true);
    expect(missing.answered).toEqual([]);
  });
  it("a mensagem do pedido traz as respostas", () => {
    const lines = resolveLines(addLine([], "svc", 1, "", [], { car: "Gol" }), new Map([["svc", svc]]));
    const t = computeTotals({ lines, mode: "PICKUP", deliveryFee: null, coupon: null });
    const msg = buildOrderMessage({ storeName: "Lava", lines, totals: t, mode: "PICKUP", customer: { name: "Ana" }, payment: "PIX" });
    expect(msg).toContain("_Modelo do carro:_ Gol");
  });
});

describe("serviço: mesmo serviço duas vezes e texto das respostas", () => {
  it("só bloqueia o serviço repetido quando as respostas também são iguais", () => {
    const lines = addLine([], "svc", 1, "", [], { car: "Gol" });
    expect(serviceInCart(lines, "svc", "", [], { car: "Gol" })).toBe(true);
    expect(serviceInCart(lines, "svc", "", [], { car: " gol " })).toBe(true);
    expect(serviceInCart(lines, "svc", "", [], { car: "Uno" })).toBe(false);
    expect(serviceInCart(lines, "outro", "", [], { car: "Gol" })).toBe(false);
  });
  it("pergunta que termina em ? não ganha dois-pontos", () => {
    expect(answerText({ q: "Já tem o suporte instalado?", a: "Sim" })).toBe("Já tem o suporte instalado? Sim");
    expect(answerText({ q: "Modelo do carro", a: "Gol" })).toBe("Modelo do carro: Gol");
  });
  it("a mensagem usa o mesmo texto e não deixa a resposta virar negrito", () => {
    const svc = { id: "svc", name: "Instalação", price: 100, promoPrice: null, available: true, questions: [{ id: "s", label: "Já tem o suporte?", kind: "text" as const, required: true }] };
    const lines = resolveLines(addLine([], "svc", 1, "", [], { s: "*sim* _ok_" }), new Map([["svc", svc]]));
    const msg = buildOrderMessage({ storeName: "X", lines, totals: computeTotals({ lines, mode: "PICKUP", deliveryFee: null, coupon: null }), mode: "PICKUP", customer: { name: "Ana" }, payment: "PIX" });
    expect(msg).toContain("_Já tem o suporte?_ ");
    expect(msg).not.toContain("*sim*");
    expect(msg).not.toContain("?:");
  });
});

describe("cupom de boas-vindas (só no primeiro pedido na loja)", () => {
  const welcome = coupon({ discountType: "PERCENT", discountValue: 10, firstOrderOnly: true, oncePerCustomer: true });
  const ctx = { subtotal: 5000, mode: "PICKUP" as const, deliveryFee: 0 };
  it("cliente novo com conta ganha o desconto", () => {
    const r = evaluateCoupon(welcome, { ...ctx, guest: false, returning: false });
    expect(r.valid).toBe(true);
    expect(r.discount).toBe(500);
  });
  it("sem conta: pede para entrar (não dá para saber se é o primeiro pedido)", () => {
    const r = evaluateCoupon(welcome, { ...ctx, guest: true });
    expect(r.valid).toBe(false);
    expect(r.needsLogin).toBe(true);
    expect(r.reason).toMatch(/primeiro pedido/i);
  });
  it("quem já comprou na loja não usa, e a sacola diz por quê", () => {
    const r = evaluateCoupon(welcome, { ...ctx, guest: false, returning: true });
    expect(r.valid).toBe(false);
    expect(r.notFirst).toBe(true);
    expect(r.needsLogin).toBe(false);
    expect(r.reason).toBe("Este cupom é só para o primeiro pedido nesta loja.");
  });
  it("cupom comum não muda para quem já comprou", () => {
    const r = evaluateCoupon(coupon({ discountType: "FIXED", discountValue: 300 }), { ...ctx, guest: false, returning: true });
    expect(r.valid).toBe(true);
  });
  it("o total da sacola segue a mesma regra", () => {
    const lines = cart();
    const novo = computeTotals({ lines, mode: "PICKUP", deliveryFee: null, coupon: welcome, guest: false, returning: false });
    const antigo = computeTotals({ lines, mode: "PICKUP", deliveryFee: null, coupon: welcome, guest: false, returning: true });
    expect(novo.discount).toBeGreaterThan(0);
    expect(antigo.discount).toBe(0);
    expect(antigo.total).toBe(antigo.subtotal);
  });
});

describe("cupom depois do envio", () => {
  it("com o prêmio do cartão o cupom não vai no pedido e continua na sacola", () => {
    const sent = couponToSend("PRACA10", { rewardApplied: true, unpriced: false });
    expect(sent).toBeNull();
    expect(couponAfterSend("PRACA10", sent)).toBe("PRACA10");
  });
  it("cupom que foi no pedido sai da sacola", () => {
    const sent = couponToSend("PRACA10", { rewardApplied: false, unpriced: false });
    expect(sent).toBe("PRACA10");
    expect(couponAfterSend("PRACA10", sent)).toBeNull();
  });
  it("cupom trocado durante o envio fica", () => {
    expect(couponAfterSend("OUTRO", "PRACA10")).toBe("OUTRO");
    expect(couponAfterSend(null, "PRACA10")).toBeNull();
    expect(couponAfterSend(null, null)).toBeNull();
  });
});

describe("cupom de entrega grátis sem o bairro escolhido", () => {
  const free = coupon({ discountType: "FREE_DELIVERY", discountValue: 0 });
  const zones = [{ neighborhood: "Centro", fee: 400 }];
  const onlyListed = { deliveryFee: null, deliveryZones: zones, deliveryZonesOnly: true };
  const listed = { deliveryFee: null, deliveryZones: zones, deliveryZonesOnly: false };
  const reason = (rules: typeof onlyListed, hood: string) =>
    computeTotals({ lines: cart(), mode: "DELIVERY", deliveryFee: deliveryQuote(rules, hood).fee, feePending: deliveryFeePending(rules, hood), coupon: free }).coupon;

  it("pede o bairro, sem dizer que o cupom não vale", () => {
    expect(reason(onlyListed, "")).toMatchObject({ valid: false, reason: "Escolha o bairro da entrega para usar este cupom." });
    expect(reason(listed, "")?.reason).toBe("Escolha o bairro da entrega para usar este cupom.");
    // bairro que a loja não atende: também é preciso escolher outro
    expect(reason(onlyListed, "Longe")?.reason).toBe("Escolha o bairro da entrega para usar este cupom.");
  });
  it("com o bairro da lista, o cupom vale", () => {
    expect(reason(onlyListed, "centro")).toMatchObject({ valid: true, deliveryDiscount: 400 });
  });
  it("taxa a combinar de verdade continua com o texto dela", () => {
    expect(reason(listed, "Chácara Boa Vista")?.reason).toMatch(/combinada com a loja/);
    expect(reason({ deliveryFee: null, deliveryZones: [], deliveryZonesOnly: false }, "")?.reason).toMatch(/combinada com a loja/);
    expect(deliveryFeePending({ deliveryFee: 500, deliveryZones: zones, deliveryZonesOnly: false }, "")).toBe(false);
  });
});

describe("taxa por bairro antes de escolher o bairro", () => {
  const rules = { deliveryFee: 500, deliveryZones: [{ neighborhood: "Centro", fee: 0 }, { neighborhood: "Vila Nova", fee: 700 }], deliveryZonesOnly: false };
  /** o resumo da sacola: a taxa e o total com o bairro digitado até aqui */
  const summary = (r: typeof rules, hood: string, hoodRequired = true) => {
    const feePending = deliveryFeePending(r, hood, hoodRequired);
    const t = computeTotals({ lines: cart(), mode: "DELIVERY", deliveryFee: feePending ? null : deliveryQuote(r, hood).fee, feePending, coupon: null });
    return { fee: feePending ? pendingFeeText(deliveryFeeRange(r)).replace(/\u00a0/g, " ") : t.deliveryFee, extra: t.total - t.subtotal };
  };

  it("mostra a faixa e não soma a taxa padrão, que não é a de nenhum bairro escolhido", () => {
    expect(summary(rules, "")).toEqual({ fee: "Grátis a R$ 7,00", extra: 0 });
  });
  it("bairro escolhido (na lista ou digitado): a taxa certa entra no total", () => {
    expect(summary(rules, "Centro")).toEqual({ fee: 0, extra: 0 });
    expect(summary(rules, "Vila Nova")).toEqual({ fee: 700, extra: 700 });
    expect(summary(rules, "Chácara Boa Vista")).toEqual({ fee: 500, extra: 500 });
  });
  it("cidade sem lista de bairros: o pedido pode ir sem bairro, com a taxa padrão que o servidor cobra", () => {
    expect(summary(rules, "", false)).toEqual({ fee: 500, extra: 500 });
  });
  it("a mesma taxa em todo bairro, ou loja sem lista: já é certa", () => {
    const same = { ...rules, deliveryZones: [{ neighborhood: "Centro", fee: 500 }] };
    expect(summary(same, "")).toEqual({ fee: 500, extra: 500 });
    expect(summary({ ...rules, deliveryZones: [] }, "")).toEqual({ fee: 500, extra: 500 });
  });
  it("entrega só nos bairros da lista", () => {
    const only = { ...rules, deliveryZonesOnly: true };
    expect(summary(only, "")).toEqual({ fee: "Grátis a R$ 7,00", extra: 0 });
    expect(summary(only, "centro")).toEqual({ fee: 0, extra: 0 });
    expect(pendingFeeText({ min: null, max: null })).toBe("conforme o bairro");
    expect(pendingFeeText({ min: 0, max: 0 })).toBe("Grátis");
  });
});

describe("sacola só com itens sob orçamento", () => {
  const quote = { id: "noiva", name: "Dia da noiva", price: 0, promoPrice: null, available: true, priceType: "QUOTE", options: parseOptionGroups([{ id: "ex", name: "Extras", min: 0, max: 1, choices: [{ id: "make", name: "Maquiagem", price: 8000 }] }]) };
  const bag = (options: string[] = []) => resolveLines(addLine([], "noiva", 1, "", options), new Map<string, CartProduct>([["noiva", quote]]));

  it("sem nenhum preço: não há o que descontar, e o cupom não vai no pedido", () => {
    expect(nothingPriced(bag())).toBe(true);
    expect(couponToSend("PROMO", { rewardApplied: false, unpriced: nothingPriced(bag()) })).toBeNull();
  });
  it("orçamento com adicional pago tem preço: o cupom vale", () => {
    expect(nothingPriced(bag(["make"]))).toBe(false);
    expect(computeTotals({ lines: bag(["make"]), mode: "PICKUP", deliveryFee: 0, coupon: coupon({}) }).coupon?.valid).toBe(true);
  });
  it("a sacola tem item: não pede para adicionar itens", () => {
    const t = computeTotals({ lines: bag(), mode: "PICKUP", deliveryFee: 0, coupon: coupon({}) });
    expect(t.coupon).toMatchObject({ valid: false, reason: "Este cupom precisa de um item com preço na sacola." });
    expect(computeTotals({ lines: [], mode: "PICKUP", deliveryFee: 0, coupon: coupon({}) }).coupon?.reason).toBe("Adicione itens à sacola para usar o cupom.");
    expect(nothingPriced([])).toBe(false);
  });
});

describe("limite de itens diferentes", () => {
  const many = (n: number) => {
    const list = new Map<string, CartProduct>(Array.from({ length: n }, (_, i) => [`p${i}`, { id: `p${i}`, name: `Item ${i}`, price: 100, promoPrice: null, available: true }]));
    return resolveLines([...list.keys()].reduce((acc, id) => addLine(acc, id, 1), [] as ReturnType<typeof addLine>), list);
  };
  const base = { modes: ["PICKUP" as const], mode: "PICKUP" as const, name: "Ana", address: "", payment: "PIX" as const, changeFor: null, total: 100 };
  it("a sacola diz o limite antes do envio", () => {
    expect(MAX_LINES).toBe(50);
    expect(validateCheckout({ ...base, lines: many(50) }).items).toBeUndefined();
    expect(validateCheckout({ ...base, lines: many(51) }).items).toBe("Um pedido aceita até 50 itens diferentes. Tire alguns e envie o restante em outro pedido.");
  });
  it("troco alto demais: pede para conferir (o servidor recusa acima de R$ 10.000)", () => {
    expect(validateCheckout({ ...base, lines: many(1), payment: "CASH", changeFor: 10_000_00 }).changeFor).toBeUndefined();
    expect(validateCheckout({ ...base, lines: many(1), payment: "CASH", changeFor: 10_000_01 }).changeFor).toBe("Confira o valor do troco.");
  });
});

describe("prêmio do cartão: a chave nasce ligada só quando ele é o melhor", () => {
  const two = resolveLines(addLine([], "p1", 2), new Map<string, CartProduct>([["p1", { id: "p1", name: "Pizza", price: 4000, promoPrice: null, available: true }]]));
  const rules = loyalty({ rewardType: "FIXED", rewardAmount: 1000 });
  const deal = (o: Partial<Deal>): Deal => ({ id: "d", title: "Promo", description: "", imageUrl: null, days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00", sections: [], productIds: [], minQty: 1, each: false, discountType: "FIXED", discountValue: 0, payQty: null, minTotal: 0, ...DEAL_PLAIN, ...o });
  const base = { lines: two, mode: "PICKUP" as const, deliveryFee: 0, coupon: null, reward: { rules, product: null } };
  const twoForOne = deal({ minQty: 2, discountType: "PAY", payQty: 1 });
  it("a promoção desconta mais: nasce desligada, e a tela sabe dizer por quê", () => {
    expect(computeTotals({ ...base, deals: [twoForOne] }).total).toBe(7000);
    expect(computeTotals({ ...base, deals: [twoForOne], reward: null }).total).toBe(4000);
    expect(rewardRival({ ...base, deals: [twoForOne] })).toBe("DEAL");
  });
  it("sem promoção, com uma menor ou no empate: nasce ligada", () => {
    expect(rewardRival(base)).toBeNull();
    expect(rewardRival({ ...base, deals: [deal({ discountValue: 500 })] })).toBeNull();
    expect(rewardRival({ ...base, deals: [deal({ discountValue: 1000 })] })).toBeNull();
  });
  it("promoção só no Pix: conta quando a forma foi escolhida", () => {
    const pix = { ...twoForOne, payWith: ["PIX" as const] };
    expect(rewardRival({ ...base, deals: [pix], payment: null })).toBeNull();
    expect(rewardRival({ ...base, deals: [pix], payment: "PIX" })).toBe("DEAL");
  });
  it("o cupom aplicado desconta mais", () => {
    const c: CartCoupon = { id: "c", code: "VINTE", title: "", discountType: "FIXED", discountValue: 2000, minOrder: null };
    expect(rewardRival({ ...base, coupon: c })).toBe("COUPON");
    expect(rewardRival({ ...base, coupon: { ...c, discountValue: 500 } })).toBeNull();
  });
});
