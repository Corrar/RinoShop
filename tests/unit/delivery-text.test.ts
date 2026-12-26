import { describe, expect, it } from "vitest";
import { deliveryShareText, deliveryTimeText, feeRangeText, storeFeeRange } from "@/lib/delivery-text";

/* Taxa e tempo da entrega: um texto só para os cartões, a página da loja, a prévia do link e o painel */

// money() usa espaço duro depois do R$
const text = (s: string | null) => s?.replace(/\u00a0/g, " ") ?? null;
const zone = (neighborhood: string, fee: number) => ({ neighborhood, fee });

describe("taxa da loja, com as taxas por bairro", () => {
  it("sem bairros: vale a taxa padrão", () => {
    expect(storeFeeRange({ deliveryFee: 500, deliveryZones: [], deliveryZonesOnly: false })).toEqual({ min: 500, max: 500 });
    expect(storeFeeRange({ deliveryFee: 0 })).toEqual({ min: 0, max: 0 });
    expect(storeFeeRange({ deliveryFee: null })).toEqual({ min: null, max: null });
  });

  it("só entrega nos bairros com taxa: a taxa padrão que sobrou no cadastro não conta", () => {
    const s = { deliveryFee: 0, deliveryZones: [zone("Centro", 400), zone("Vila Nova", 700)], deliveryZonesOnly: true };
    expect(storeFeeRange(s)).toEqual({ min: 400, max: 700 });
    expect(text(feeRangeText(storeFeeRange(s)))).toBe("R$ 4,00 a R$ 7,00");
  });

  it("entrega em todos os bairros, com o Centro grátis", () => {
    const s = { deliveryFee: 500, deliveryZones: [zone("Centro", 0)], deliveryZonesOnly: false };
    expect(storeFeeRange(s)).toEqual({ min: 0, max: 500 });
    expect(text(feeRangeText(storeFeeRange(s)))).toBe("Grátis a R$ 5,00");
  });

  it("bairro grátis e o resto a combinar: não é entrega grátis para todos", () => {
    expect(storeFeeRange({ deliveryFee: null, deliveryZones: [zone("Centro", 0)], deliveryZonesOnly: false })).toEqual({ min: null, max: null });
    // só o Centro é atendido, e é grátis: aí é grátis para todos
    expect(storeFeeRange({ deliveryFee: null, deliveryZones: [zone("Centro", 0)], deliveryZonesOnly: true })).toEqual({ min: 0, max: 0 });
  });

  it("só entrega em bairros da lista, mas a lista está vazia: sem taxa para dizer", () => {
    expect(storeFeeRange({ deliveryFee: 0, deliveryZones: [], deliveryZonesOnly: true })).toEqual({ min: null, max: null });
    expect(feeRangeText({ min: null, max: null })).toBe("Taxa conforme o bairro");
  });

  it("uma taxa só não vira faixa", () => {
    expect(text(feeRangeText({ min: 500, max: 500 }))).toBe("R$ 5,00");
    expect(feeRangeText({ min: 0, max: 0 })).toBe("Entrega grátis");
  });
});

describe("tempo de entrega", () => {
  it("vale com os dois campos ou com um só", () => {
    expect(deliveryTimeText(30, 50)).toBe("30–50 min");
    expect(deliveryTimeText(30, null)).toBe("30 min");
    expect(deliveryTimeText(null, 50)).toBe("até 50 min");
    expect(deliveryTimeText(null, null)).toBeNull();
  });
});

describe("prévia do link da loja", () => {
  const share = (over: object) =>
    text(deliveryShareText({ deliveryFee: 500, deliveryZones: [], deliveryZonesOnly: false, deliveryTimeMin: 30, deliveryTimeMax: 50, ...over }));

  it("taxa e tempo, sem os centavos zerados", () => {
    expect(share({})).toBe("Entrega R$ 5 · 30–50 min");
    expect(share({ deliveryFee: 750, deliveryTimeMin: null })).toBe("Entrega R$ 7,50 · até 50 min");
    expect(share({ deliveryFee: null, deliveryTimeMin: null, deliveryTimeMax: null })).toBe("Entrega");
  });

  it("com taxas por bairro mostra a faixa, e só diz grátis quando é para todos", () => {
    expect(share({ deliveryFee: 0, deliveryZones: [zone("Centro", 400), zone("Vila Nova", 700)], deliveryZonesOnly: true })).toBe("Entrega R$ 4 a R$ 7 · 30–50 min");
    expect(share({ deliveryZones: [zone("Centro", 0)] })).toBe("Entrega grátis a R$ 5 · 30–50 min");
    expect(share({ deliveryFee: 0 })).toBe("Entrega grátis");
  });

  it("serviço não entrega nada: diz onde atende", () => {
    const service = { kind: "service", deliveryFee: 0, deliveryTimeMin: 30, deliveryTimeMax: 50 } as const;
    expect(deliveryShareText(service)).toBe("Atende no seu endereço");
  });
});
