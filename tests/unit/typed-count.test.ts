import { describe, expect, it } from "vitest";
import { typedCount } from "@/lib/typed-count";

describe("número pequeno digitado (mínimo e máximo de um grupo de opções)", () => {
  it("campo vazio ou abaixo do mínimo: ainda não é um número, o valor de antes fica", () => {
    for (const t of ["", " ", "0", "-2", "abc"]) expect(typedCount(t, 1, 6), t).toBeNull();
  });

  it("dentro do limite vale o que foi digitado", () => {
    expect(typedCount("2", 1, 6)).toBe(2);
    expect(typedCount("0", 0, 6)).toBe(0);
    expect(typedCount("02", 0, 6)).toBe(2);
    expect(typedCount("12", 1, 20)).toBe(12);
  });

  it("acima do limite vale o limite (grupo sem opção conta como 1)", () => {
    expect(typedCount("12", 1, 6)).toBe(6);
    expect(typedCount("3", 1, 0)).toBe(1);
  });
});
