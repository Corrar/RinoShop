import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addressMetaStore,
  addressStore,
  checkoutAddressParts,
  clearAddress,
  EMPTY_ADDRESS,
  formatAddress,
  leaveCityAddress,
  saveAddress,
  seedAddress,
  streetOk,
  syncAddress,
} from "@/components/site/address-store";
import { customerStore } from "@/components/site/cart/cart-storage";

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

describe("endereço do aparelho, a conta e a cidade da vitrine", () => {
  const home = { street: "Rua Tiradentes", number: "88", neighborhood: "Centro", reference: "casa azul" };
  const mine = [
    { ...home, id: "casa", city: "rinopolis" },
    { ...home, id: "mãe", street: "Rua Bahia", number: "5", city: "piacatu" },
  ];
  /** o que a sacola mostra nos campos e o texto que ela confere */
  const bag = () => ({ parts: checkoutAddressParts(addressStore.get(), customerStore.get()), text: customerStore.get().address });
  const empty = { parts: EMPTY_ADDRESS, text: "" };

  beforeEach(() => {
    const saved = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) } });
  });
  afterEach(() => void vi.unstubAllGlobals());

  it("trocar de cidade leva o texto e as partes: a sacola não mostra uma rua que ela mesma recusa", () => {
    saveAddress(home);
    leaveCityAddress();
    expect(bag()).toEqual(empty);
  });

  it("aparelho que já ficou só com as partes (texto apagado na troca de cidade): vale como vazio", () => {
    expect(checkoutAddressParts(home, { address: "", reference: "" })).toEqual(EMPTY_ADDRESS);
  });

  it("na cidade nova entra o endereço que a conta tem lá; de volta, o de antes", () => {
    expect(syncAddress("A")).toBe(true);
    seedAddress("A", mine, "rinopolis");
    expect(bag().text).toBe("Rua Tiradentes, 88 — Centro");
    expect(syncAddress("A")).toBe(false);
    leaveCityAddress();
    expect(syncAddress("A")).toBe(true);
    seedAddress("A", mine, "piacatu");
    expect(bag().text).toBe("Rua Bahia, 5 — Centro");
  });

  it("conta sem endereço na cidade: não preenche e procura de novo na próxima abertura", () => {
    syncAddress("A");
    seedAddress("A", mine, "tupa");
    expect(bag()).toEqual(empty);
    expect(syncAddress("A")).toBe(true);
  });

  it("digitou enquanto a lista chegava: o dele fica", () => {
    syncAddress("A");
    saveAddress({ ...home, street: "Rua Nova" }, "A");
    seedAddress("A", mine, "rinopolis");
    expect(bag().parts.street).toBe("Rua Nova");
  });

  it("apagado no X não volta sozinho, nem ao trocar de cidade", () => {
    syncAddress("A");
    seedAddress("A", mine, "rinopolis");
    clearAddress("A");
    expect(bag()).toEqual(empty);
    expect(syncAddress("A")).toBe(false);
    leaveCityAddress();
    expect(syncAddress("A")).toBe(false);
  });

  it("digitado antes de entrar na conta e apagado no X depois: também não volta", () => {
    saveAddress(home);
    expect(syncAddress("A")).toBe(false);
    saveAddress(home, "A");
    clearAddress("A");
    expect(syncAddress("A")).toBe(false);
  });

  it("sair leva o endereço da conta; entrar de novo com ela preenche outra vez (uma vez por login)", () => {
    syncAddress("A");
    seedAddress("A", mine, "rinopolis");
    expect(syncAddress(null)).toBe(false);
    expect(bag()).toEqual(empty);
    expect(syncAddress("A")).toBe(true);
    // quem apagou no X, saiu e entrou de novo também: é outro login
    clearAddress("A");
    syncAddress(null);
    expect(syncAddress("A")).toBe(true);
  });

  it("outra conta no mesmo aparelho não vê o endereço da primeira", () => {
    syncAddress("A");
    seedAddress("A", mine, "rinopolis");
    expect(syncAddress("B")).toBe(true);
    expect(bag()).toEqual(empty);
  });

  it("a cidade do endereço vai junto: a do endereço salvo, a da loja em que a rua foi digitada, nenhuma quando ele sai", () => {
    const city = () => addressMetaStore.get().city ?? "";
    syncAddress("A");
    seedAddress("A", mine, "piacatu");
    expect(city()).toBe("piacatu");
    // número ou complemento mudados na sacola de outra cidade: a rua continua sendo de Piacatu
    saveAddress({ ...home, number: "9" }, "A");
    expect(city()).toBe("piacatu");
    saveAddress({ ...home, street: "Rua Nova" }, "A", "rinopolis");
    expect(city()).toBe("rinopolis");
    // rua digitada numa cidade que o app não conhece: não fica a de antes
    saveAddress(home, "A", "");
    expect(city()).toBe("");
    saveAddress(home, null, "rinopolis");
    clearAddress();
    expect(city()).toBe("");
  });

  it("digitado sem login continua no aparelho antes e depois de entrar", () => {
    saveAddress(home);
    expect(syncAddress(null)).toBe(false);
    expect(syncAddress("A")).toBe(false);
    expect(bag().parts).toEqual(home);
  });

  it("digitado sem login é da primeira conta que entra: some quando ela sai, e a próxima não o vê", () => {
    saveAddress(home, null, "rinopolis");
    syncAddress("A");
    expect(bag().parts).toEqual(home);
    expect(addressMetaStore.get()).toMatchObject({ owner: "A", city: "rinopolis" });
    syncAddress(null);
    expect(bag()).toEqual(empty);
    syncAddress("B");
    expect(bag()).toEqual(empty);
  });
});
