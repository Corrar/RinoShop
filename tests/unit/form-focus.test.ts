import { describe, expect, it } from "vitest";
import { firstErrorName } from "@/lib/form-focus";

describe("firstErrorName", () => {
  it("escolhe o primeiro campo com erro na ordem da tela, não na ordem da resposta", () => {
    expect(firstErrorName(["images", "kind", "brand", "model", "price"], { price: ["x"], brand: ["y"] })).toBe("brand");
  });
  it("ignora erros sem campo na tela e listas vazias", () => {
    expect(firstErrorName(["name"], { outro: ["x"] })).toBeNull();
    expect(firstErrorName(["name", "phone"], { name: [], phone: ["x"] })).toBe("phone");
    expect(firstErrorName(["name"], undefined)).toBeNull();
  });
  it("erro de um item de lista (options.0.name) leva ao campo da lista", () => {
    expect(firstErrorName(["name", "options"], { "options.0.name": ["x"] })).toBe("options");
  });
});
