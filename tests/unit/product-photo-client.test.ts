import { describe, expect, it } from "vitest";
import { fitSize, rowIssue } from "@/lib/product-photo/client";
import type { PhotoRow } from "@/lib/product-photo/rows";

const row = (over: Partial<PhotoRow> = {}): PhotoRow => ({
  key: "r0",
  name: "X-Burger",
  price: "18,90",
  priceType: "FIXED",
  description: "",
  section: "Lanches",
  unsure: false,
  ...over,
});

describe("fitSize", () => {
  it("reduz o lado maior a 1568 px mantendo a proporção e nunca aumenta", () => {
    expect(fitSize(4000, 3000)).toEqual({ w: 1568, h: 1176 });
    expect(fitSize(3000, 4000)).toEqual({ w: 1176, h: 1568 });
    expect(fitSize(800, 600)).toEqual({ w: 800, h: 600 });
  });
});

describe("rowIssue", () => {
  it("aponta o que falta em cada linha", () => {
    expect(rowIssue(row({ price: "" }))).toBe("Falta o preço");
    expect(rowIssue(row({ price: "abc" }))).toBe("Preço inválido");
    expect(rowIssue(row({ price: "0" }))).toBe("Preço inválido");
    expect(rowIssue(row({ price: "2.000.000,00" }))).toBe("Preço inválido");
    expect(rowIssue(row({ name: " A " }))).toBe("Nome curto");
    expect(rowIssue(row())).toBeNull();
  });
});
