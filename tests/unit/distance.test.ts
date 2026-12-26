import { describe, expect, it } from "vitest";
import { distanceKm, distanceText, freshPosition, positionExpired, publicStoreGeo } from "@/lib/distance";

describe("distância até a loja", () => {
  it("calcula em linha reta", () => {
    // 0,01 grau de latitude ≈ 1,11 km
    expect(distanceKm({ lat: -21.72, lng: -50.72 }, { lat: -21.73, lng: -50.72 })).toBeCloseTo(1.11, 1);
  });

  it("texto curto: metros perto, uma casa decimal até 10 km, inteiro depois", () => {
    expect(distanceText(0.04)).toBe("50 m");
    expect(distanceText(0.349)).toBe("350 m");
    expect(distanceText(1.234)).toBe("1,2 km");
    expect(distanceText(9.96)).toBe("10 km");
    expect(distanceText(23.4)).toBe("23 km");
  });

  it("muito longe (outra região): não mostra", () => {
    expect(distanceText(80)).toBeNull();
  });

  it("a loja só manda o ponto quando tem endereço público, arredondado (~100 m)", () => {
    expect(publicStoreGeo({ latitude: -21.723456, longitude: -50.723456, address: "Rua A, 1" })).toEqual({ lat: -21.723, lng: -50.723 });
    expect(publicStoreGeo({ latitude: -21.72, longitude: -50.72, address: "" })).toBeNull();
    expect(publicStoreGeo({ latitude: null, longitude: -50.72, address: "Rua A, 1" })).toBeNull();
  });

  it("posição guardada no aparelho vale por 30 minutos", () => {
    const now = 1_000_000_000;
    expect(freshPosition({ lat: -21.7, lng: -50.7, at: now - 29 * 60_000 }, now)).toEqual({ lat: -21.7, lng: -50.7 });
    expect(freshPosition({ lat: -21.7, lng: -50.7, at: now - 31 * 60_000 }, now)).toBeNull();
    expect(freshPosition(null, now)).toBeNull();
    expect(freshPosition({ lat: "x", lng: -50.7, at: now } as never, now)).toBeNull();
  });

  it("posição vencida sai do aparelho, como diz a política de privacidade", () => {
    const now = Date.now();
    expect(positionExpired({ at: now - 31 * 60_000 }, now)).toBe(true);
    expect(positionExpired({ at: now - 29 * 60_000 }, now)).toBe(false);
    expect(positionExpired({ at: now + 3_600_000 }, now)).toBe(true);
    expect(positionExpired(null, now)).toBe(false);
  });
});
