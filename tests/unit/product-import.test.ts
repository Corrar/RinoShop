import { describe, expect, it } from "vitest";
import { parseProductSheet } from "@/lib/product-import";

describe("parseProductSheet: coluna de promoção", () => {
  it("sem a coluna, marca que a promoção não veio", () => {
    const { rows } = parseProductSheet("Nome\tPreço\nSuco Natural\t9,00");
    expect(rows[0]).toMatchObject({ price: 900, promoPrice: null, promoGiven: false });
  });
  it("com a coluna vazia, a promoção veio (e é para tirar)", () => {
    const { rows } = parseProductSheet("Nome\tPreço\tPromoção\nSuco Natural\t9,00\t");
    expect(rows[0]).toMatchObject({ promoPrice: null, promoGiven: true });
  });
  it("com a coluna preenchida", () => {
    const { rows } = parseProductSheet("Nome\tPreço\tPromoção\nSuco Natural\t9,00\t7,00");
    expect(rows[0]).toMatchObject({ promoPrice: 700, promoGiven: true });
  });
});
