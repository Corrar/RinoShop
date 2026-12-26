import { describe, expect, it } from "vitest";
import { COUPON_IDLE, COUPON_TEMPLATES, couponIsIdle, couponPlace, couponTitle, followDescription, followTitle, freeDeliveryIdle, titleWarning } from "@/components/painel/coupon-utils";
import { deliveryQuote, evaluateCoupon, parseZones } from "@/lib/cart";

/* Caso real: "Entrega grátis acima de R$ 30" com mínimo de R$ 50 e "5% off" num cupom de entrega grátis */

type Base = Parameters<typeof couponTitle>[0];
const c = (over: Partial<Base>): Base => ({ discountType: "PERCENT", discountValue: 10, minOrder: null, firstOrderOnly: false, ...over });

describe("título que acompanha os valores", () => {
  it("escreve o benefício, o mínimo e a primeira compra", () => {
    expect(couponTitle(c({ firstOrderOnly: true }))).toBe("10% OFF na primeira compra");
    expect(couponTitle(c({ minOrder: 4000 }))).toBe("10% OFF acima de R$ 40");
    expect(couponTitle(c({ discountType: "FIXED", discountValue: 550, minOrder: 4050 }))).toBe("R$ 5,50 OFF acima de R$ 40,50");
    expect(couponTitle(c({ discountType: "FREE_DELIVERY", discountValue: 0, minOrder: 3000 }))).toBe("Entrega grátis acima de R$ 30");
    expect(couponTitle(c({ discountType: "GIFT", discountValue: 0 }))).toBe("Ganhe um brinde na sua compra");
  });

  it("apagou o valor para digitar outro: nada de '0% OFF', e o título volta a seguir", () => {
    const ten = c({ firstOrderOnly: true });
    const blank = { ...ten, discountValue: 0 };
    const half = followTitle("10% OFF na primeira compra", ten, blank);
    expect(half).toBe("Desconto na primeira compra");
    expect(followTitle(half, blank, { ...ten, discountValue: 15 })).toBe("15% OFF na primeira compra");
    expect(titleWarning("10% OFF na primeira compra", blank)).toBeNull();
  });

  it("mudou o mínimo do modelo sem mexer no título: o título muda junto", () => {
    const t = COUPON_TEMPLATES.find((x) => x.key === "entrega-gratis")!.coupon;
    const before = c({ ...t, firstOrderOnly: false });
    expect(followTitle(t.title, before, { ...before, minOrder: 5000 })).toBe("Entrega grátis acima de R$ 50");
  });

  it("todos os modelos acompanham a primeira mudança", () => {
    for (const t of COUPON_TEMPLATES) {
      const before = c({ ...t.coupon, firstOrderOnly: Boolean(t.coupon.firstOrderOnly) });
      const after = { ...before, minOrder: 9900 };
      expect(followTitle(t.coupon.title, before, after)).toBe(couponTitle(after));
    }
  });

  it("a regra do modelo não repete valor que o lojista pode mudar, e some se ele desliga a primeira compra", () => {
    for (const t of COUPON_TEMPLATES) expect(t.coupon.description).not.toMatch(/R\$|\d/);
    const welcome = COUPON_TEMPLATES.find((t) => t.key === "boas-vindas")!.coupon.description;
    expect(followDescription(welcome, true)).toBe(welcome);
    expect(followDescription(welcome, false)).toBe("");
    expect(followDescription("Só às terças", false)).toBe("Só às terças");
  });

  it("título que o lojista escreveu não é trocado", () => {
    expect(followTitle("Natal com desconto", c({}), c({ discountValue: 15 }))).toBe("Natal com desconto");
    expect(followTitle("", c({}), c({ discountValue: 15 }))).toBe("");
  });
});

describe("título que promete outra coisa", () => {
  it("mínimo diferente do escrito", () => {
    expect(titleWarning("Entrega grátis acima de R$ 30", c({ discountType: "FREE_DELIVERY", minOrder: 5000 }))).toContain("R$ 50");
    expect(titleWarning("Entrega grátis acima de R$ 30", c({ discountType: "FREE_DELIVERY", minOrder: null }))).toContain("não tem pedido mínimo");
    expect(titleWarning("Entrega grátis acima de R$ 30", c({ discountType: "FREE_DELIVERY", minOrder: 3000 }))).toBeNull();
    expect(titleWarning("10% OFF a partir de R$ 1.200,50", c({ minOrder: 120050 }))).toBeNull();
  });

  it("porcentagem diferente, ou num cupom que não é de porcentagem", () => {
    expect(titleWarning("5% off na primeira compra", c({ discountType: "FREE_DELIVERY", discountValue: 0, firstOrderOnly: true }))).toContain("5%");
    expect(titleWarning("15% OFF", c({ discountValue: 10 }))).toContain("10%");
    expect(titleWarning("10 % OFF", c({ discountValue: 10 }))).toBeNull();
  });

  it("promete entrega grátis ou primeira compra sem a regra ligada", () => {
    expect(titleWarning("Frete grátis no fim de semana", c({}))).toContain("Entrega grátis");
    expect(titleWarning("10% OFF na primeira compra", c({}))).toContain("Só no primeiro pedido");
    expect(titleWarning("10% OFF no primeiro pedido", c({ firstOrderOnly: true }))).toBeNull();
  });

  it("título comum não ganha aviso", () => {
    for (const t of ["Natal com desconto", "", "R$ 5 OFF no seu próximo pedido", "Ganhe um brinde na sua compra"]) {
      expect(titleWarning(t, c({ discountType: t.startsWith("R$") ? "FIXED" : "GIFT", discountValue: 500 }))).toBeNull();
    }
  });

  it("os modelos prontos não ganham aviso", () => {
    for (const t of COUPON_TEMPLATES) expect(titleWarning(t.coupon.title, c({ ...t.coupon, firstOrderOnly: Boolean(t.coupon.firstOrderOnly) }))).toBeNull();
  });
});

describe("cupom de entrega grátis que não serve para ninguém", () => {
  const zone = (fee: number) => [{ neighborhood: "Centro", fee }];
  /** [situação da loja, entrega, motivo] — os mesmos casos de tests/db/coupon-no-delivery.test.ts */
  const cases: [string, Parameters<typeof freeDeliveryIdle>[0], string | null][] = [
    ["não faz entrega", { deliveryAvailable: false, deliveryFee: 500 }, "sem-entrega"],
    ["taxa de R$ 5,00", { deliveryAvailable: true, deliveryFee: 500 }, null],
    ["entrega já grátis", { deliveryAvailable: true, deliveryFee: 0 }, "gratis"],
    ["taxa a combinar", { deliveryAvailable: true, deliveryFee: null }, "a-combinar"],
    ["a combinar, com um bairro de R$ 4,00", { deliveryAvailable: true, deliveryFee: null, deliveryZones: zone(400) }, null],
    ["grátis, com um bairro de R$ 4,00", { deliveryAvailable: true, deliveryFee: 0, deliveryZones: zone(400) }, null],
    ["só nos bairros com taxa", { deliveryAvailable: true, deliveryFee: 0, deliveryZones: zone(400), deliveryZonesOnly: true }, null],
    ["só nos bairros da lista, todos grátis", { deliveryAvailable: true, deliveryFee: 500, deliveryZones: zone(0), deliveryZonesOnly: true }, "gratis"],
    ["grátis num bairro e a combinar nos outros", { deliveryAvailable: true, deliveryFee: null, deliveryZones: zone(0) }, "a-combinar"],
  ];

  it.each(cases)("%s", (_name, delivery, reason) => {
    expect(freeDeliveryIdle(delivery)).toBe(reason);
    // a sacola é quem decide: sem motivo aqui, algum bairro tem de conseguir usar o cupom
    const rules = { deliveryFee: delivery.deliveryFee, deliveryZones: parseZones(delivery.deliveryZones), deliveryZonesOnly: Boolean(delivery.deliveryZonesOnly) };
    const coupon = { id: "x", code: "FRETE", title: "Entrega grátis", discountType: "FREE_DELIVERY", discountValue: 0, minOrder: null };
    const mode = delivery.deliveryAvailable ? ("DELIVERY" as const) : ("PICKUP" as const);
    const valid = (hood: string) => evaluateCoupon(coupon, { subtotal: 5000, mode, deliveryFee: deliveryQuote(rules, hood).fee }).valid;
    expect(valid("Centro") || valid("Vila Nova")).toBe(reason === null);
  });

  it("só o cupom de entrega grátis é barrado", () => {
    for (const idle of ["sem-entrega", "gratis", "a-combinar"] as const) {
      expect(couponIsIdle("FREE_DELIVERY", idle)).toBe(idle);
      for (const type of ["PERCENT", "FIXED", "GIFT"]) expect(couponIsIdle(type, idle)).toBeNull();
    }
    expect(couponIsIdle("FREE_DELIVERY", null)).toBeNull();
  });

  it("cupom ligado que ninguém vê não está no ar", () => {
    expect(couponPlace("ATIVO", true)).toBe("ATIVO");
    expect(couponPlace("ATIVO", false)).toBe("FORA");
    // o que já não estava no ar continua dizendo por quê
    for (const s of ["AGENDADO", "PAUSADO", "ESGOTADO", "EXPIRADO"] as const) expect(couponPlace(s, false)).toBe(s);
  });

  it("o aviso diz o motivo certo, na lista e no formulário", () => {
    const words = { "sem-entrega": /não faz entrega/, gratis: /entrega já é grátis/, "a-combinar": /taxa de entrega é a combinar/ } as const;
    for (const [reason, text] of Object.entries(words) as [keyof typeof words, RegExp][]) {
      expect(COUPON_IDLE[reason].row).toMatch(text);
      expect(COUPON_IDLE[reason].form).toMatch(text);
    }
  });
});
