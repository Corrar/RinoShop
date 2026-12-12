import { describe, expect, it } from "vitest";
import {
  addLine,
  clampQty,
  computeTotals,
  deliveryFeeRange,
  deliveryQuote,
  evaluateCoupon,
  findCoupon,
  lineKey,
  parseZones,
  resolveLines,
  setLineQty,
  validateCheckout,
  type CartCoupon,
  type CartProduct,
} from "@/lib/cart";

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
    expect(deliveryQuote(rules, "")).toEqual({ fee: null, served: true });
    expect(deliveryFeeRange(rules)).toEqual({ min: 0, max: 500 });
  });

  it("checkout pede o bairro quando a cidade tem lista", () => {
    const base = { lines: [], modes: ["DELIVERY" as const], mode: "DELIVERY" as const, name: "Ana", address: "Rua A, 1", payment: "PIX" as const, changeFor: null, total: 0 };
    expect(validateCheckout({ ...base, neighborhood: "", neighborhoods: ["Centro"] }).neighborhood).toMatch(/bairro/);
    expect(validateCheckout({ ...base, neighborhood: "Centro", neighborhoods: ["Centro"] }).neighborhood).toBeUndefined();
    expect(validateCheckout({ ...base, neighborhood: "Centro", neighborhoods: ["Centro"], served: false }).neighborhood).toMatch(/não entrega/);
  });
});
