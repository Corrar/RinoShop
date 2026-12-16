import { describe, expect, it } from "vitest";
import { checkoutAddressParts, EMPTY_ADDRESS, formatAddress, streetOk } from "@/components/site/address-store";

describe("endereço da sacola em partes", () => {
  it("sem rua o texto montado fica vazio (nada de ', s/n' no lugar da rua)", () => {
    expect(formatAddress({ street: "", number: "123", neighborhood: "" })).toBe("");
    expect(formatAddress({ street: "  ", number: "", neighborhood: "Centro" })).toBe("");
    expect(formatAddress({ street: "Rua Tiradentes", number: "", neighborhood: "Centro" })).toBe("Rua Tiradentes, s/n — Centro");
    expect(formatAddress({ street: "Rua Tiradentes", number: "88", neighborhood: "" })).toBe("Rua Tiradentes, 88");
  });

  it("digitar o número antes da rua não volta para o endereço antigo", () => {
    // o cliente digitou só o número: as partes valem, a rua continua vazia
    const saved = { ...EMPTY_ADDRESS, number: "1" };
    expect(checkoutAddressParts(saved, { address: formatAddress(saved), reference: "" })).toEqual(saved);
    // só o complemento
    const ref = { ...EMPTY_ADDRESS, reference: "casa azul" };
    expect(checkoutAddressParts(ref, { address: ", s/n", reference: "casa azul" })).toEqual(ref);
  });

  it("endereço antigo (só texto) vira a rua quando nada foi separado ainda", () => {
    expect(checkoutAddressParts(EMPTY_ADDRESS, { address: "Rua A, 10 — Centro", reference: "portão verde" })).toEqual({
      ...EMPTY_ADDRESS,
      street: "Rua A, 10 — Centro",
      reference: "portão verde",
    });
    // lixo gravado antes (", s/n, s/n") não vira rua
    expect(checkoutAddressParts(EMPTY_ADDRESS, { address: ", s/n, s/n", reference: "" }).street).toBe("");
  });

  it("rua precisa de texto de verdade", () => {
    expect(streetOk("Rua Tiradentes")).toBe(true);
    expect(streetOk("Av. Brasil")).toBe(true);
    expect(streetOk(", 1")).toBe(false);
    expect(streetOk(", s/n")).toBe(false);
    expect(streetOk("  ")).toBe(false);
    expect(streetOk("R")).toBe(false);
  });
});
