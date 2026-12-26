/** WhatsApp do cliente: cadastro, perfil, sacola e servidor aceitam os mesmos números. */
import { describe, expect, it } from "vitest";
import { validateCheckout } from "@/lib/cart";
import { phoneField } from "@/lib/orders";
import { phoneDigits } from "@/lib/utils";

/** o mesmo número, dos jeitos que as pessoas escrevem */
const WAYS = ["(018) 99876-5432", "018998765432", "5518998765432", "+55 (018) 99876-5432", "0055 18 99876-5432", "18998765432"];
const checkout = { lines: [], modes: ["PICKUP" as const], mode: "PICKUP" as const, name: "Ana", address: "", payment: "PIX" as const, changeFor: null, total: 0 };

describe("phoneDigits", () => {
  it("tira o 55 do Brasil e o zero antes do DDD", () => {
    for (const w of WAYS) expect(phoneDigits(w), w).toBe("18998765432");
    expect(phoneDigits("(018) 3582-1234")).toBe("1835821234");
  });
  it("55 também é DDD (RS): só sai quando sobra número", () => {
    for (const w of ["55998765432", "(055) 99876-5432", "+55 (55) 99876-5432"]) expect(phoneDigits(w), w).toBe("55998765432");
  });
  it("vazio fica vazio; número curto não é completado", () => {
    for (const w of ["", " ", null, undefined, "0"]) expect(phoneDigits(w)).toBe("");
    expect(phoneDigits("99876-5432")).toBe("998765432");
  });
});

describe("a sacola e o servidor aceitam o zero antes do DDD", () => {
  it("nenhum dos jeitos vira 'Informe seu WhatsApp com DDD.'", () => {
    for (const w of WAYS) {
      expect(validateCheckout({ ...checkout, phone: w }).phone, w).toBeUndefined();
      expect(phoneField.parse(w), w).toBe("18998765432");
    }
  });
  it("sem DDD continua recusado nos dois", () => {
    for (const w of ["99876-5432", "0998765432", "1899876543210"]) {
      expect(validateCheckout({ ...checkout, phone: w }).phone, w).toBe("Informe seu WhatsApp com DDD.");
      expect(phoneField.safeParse(w).success, w).toBe(false);
    }
  });
});
