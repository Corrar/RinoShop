import { describe, expect, it } from "vitest";
import { gpsPinFor, keepsGps, nearestServedCity, streetLine } from "@/lib/store-location";

// centro de Rinópolis e um ponto a ~1 km dele; Parapuã fica a ~10 km de Rinópolis
const RINO = { lat: -21.728308, lng: -50.7226134 };
const PERTO = { lat: -21.7215, lng: -50.7181 };

describe("streetLine", () => {
  it("junta rua e número no formato do campo", () => {
    expect(streetLine("Rua Sete de Setembro", "101")).toBe("Rua Sete de Setembro, 101");
    expect(streetLine(" Rua XV ", "")).toBe("Rua XV");
  });
});

describe("nearestServedCity", () => {
  it("acha a cidade do app mais perto do ponto", () => {
    expect(nearestServedCity(PERTO.lat, PERTO.lng)?.slug).toBe("rinopolis");
    expect(nearestServedCity(-21.781309, -50.7922396)?.slug).toBe("parapua");
  });

  it("longe de todas (São Paulo capital) não é nenhuma", () => {
    expect(nearestServedCity(-23.55, -46.63)).toBeNull();
  });
});

describe("gpsPinFor", () => {
  it("aceita o ponto perto da cidade da loja, arredondado", () => {
    expect(gpsPinFor(PERTO.lat, PERTO.lng, "Rinópolis", "SP")).toEqual({ lat: -21.7215, lng: -50.7181 });
    expect(gpsPinFor(String(RINO.lat), String(RINO.lng), "rinopolis", "sp")).toEqual({ lat: -21.728308, lng: -50.722613 });
  });

  it("recusa ponto de outra cidade, coordenada inválida ou cidade fora do app", () => {
    expect(gpsPinFor(-23.55, -46.63, "Rinópolis", "SP")).toBeNull();
    expect(gpsPinFor("", "", "Rinópolis", "SP")).toBeNull();
    expect(gpsPinFor("abc", "1", "Rinópolis", "SP")).toBeNull();
    expect(gpsPinFor(null, undefined, "Rinópolis", "SP")).toBeNull();
    expect(gpsPinFor(PERTO.lat, PERTO.lng, "Tupã", "SP")).toBeNull();
  });
});

describe("keepsGps", () => {
  const found = { address: "Rua Sete de Setembro, 101", neighborhood: "Centro" };

  it("corrigir só o número mantém o ponto do GPS", () => {
    expect(keepsGps(found, found)).toBe(true);
    expect(keepsGps(found, { address: "Rua Sete de Setembro, 115", neighborhood: "centro" })).toBe(true);
  });

  it("trocar a rua ou o bairro descarta o ponto (não era o endereço de onde a pessoa estava)", () => {
    expect(keepsGps(found, { address: "Av. Brasil, 10", neighborhood: "Centro" })).toBe(false);
    expect(keepsGps(found, { address: "Rua Sete de Setembro, 101", neighborhood: "Vila Nova" })).toBe(false);
  });
});
