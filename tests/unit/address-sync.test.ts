import { describe, expect, it } from "vitest";
import { EMPTY_META, addressKey, pickSeed, syncDecision } from "@/lib/address-sync";

describe("addressKey", () => {
  it("ignora espaços e maiúsculas", () =>
    expect(addressKey({ street: "Rua  Tiradentes ", number: "88", city: "rinopolis" })).toBe(addressKey({ street: "rua tiradentes", number: "88", city: "rinopolis" })));
  it("ignora acentos", () =>
    expect(addressKey({ street: "Avenida São João", number: "1", city: "rinopolis" })).toBe(addressKey({ street: "avenida sao joao", number: "1", city: "rinopolis" })));
  it("número diferente é outro endereço", () =>
    expect(addressKey({ street: "Rua A", number: "88", city: "rinopolis" })).not.toBe(addressKey({ street: "Rua A", number: "89", city: "rinopolis" })));
  it("cidade diferente é outro endereço", () =>
    expect(addressKey({ street: "Rua A", number: "88", city: "piacatu" })).not.toBe(addressKey({ street: "Rua A", number: "88", city: "rinopolis" })));
});

describe("syncDecision", () => {
  it("convidado com endereço digitado: nada muda", () =>
    expect(syncDecision({ userId: null, meta: EMPTY_META, deviceEmpty: false })).toEqual({ clear: false, seed: false }));
  it("saiu da conta: limpa o endereço que era dela", () =>
    expect(syncDecision({ userId: null, meta: { ...EMPTY_META, owner: "A" }, deviceEmpty: false })).toEqual({ clear: true, seed: false }));
  it("outra conta no mesmo aparelho: limpa e preenche com o dela", () =>
    expect(syncDecision({ userId: "B", meta: { owner: "A", savedId: "x", seededFor: "A" }, deviceEmpty: false })).toEqual({ clear: true, seed: true }));
  it("primeiro login com o aparelho vazio: preenche", () =>
    expect(syncDecision({ userId: "A", meta: EMPTY_META, deviceEmpty: true })).toEqual({ clear: false, seed: true }));
  it("já preencheu e o cliente apagou no X: não volta sozinho", () =>
    expect(syncDecision({ userId: "A", meta: { owner: "", savedId: "", seededFor: "A" }, deviceEmpty: true })).toEqual({ clear: false, seed: false }));
  it("endereço digitado sem login e depois login: fica o digitado", () =>
    expect(syncDecision({ userId: "A", meta: EMPTY_META, deviceEmpty: false })).toEqual({ clear: false, seed: false }));
});

describe("pickSeed", () => {
  const list = [
    { id: "1", city: "piacatu" },
    { id: "2", city: "rinopolis" },
    { id: "3", city: "rinopolis" },
  ];
  it("o mais recente da cidade da vitrine", () => expect(pickSeed(list, "rinopolis")?.id).toBe("2"));
  it("nenhum da cidade: nada", () => expect(pickSeed(list, "parapua")).toBeNull());
});
