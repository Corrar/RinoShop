import { describe, expect, it } from "vitest";
import { PILOT_SEATS, pilotLabel, seatsFrom } from "@/lib/pilot-shared";

describe("vagas do projeto piloto", () => {
  it("sem loja piloto, a próxima é a nº 1", () => {
    expect(seatsFrom(null)).toEqual({ taken: 0, left: PILOT_SEATS, next: 1 });
  });

  it("conta pelo maior número entregue (vaga de loja apagada não volta)", () => {
    expect(seatsFrom(3)).toEqual({ taken: 3, left: 7, next: 4 });
  });

  it("fecha depois da décima", () => {
    expect(seatsFrom(10)).toEqual({ taken: 10, left: 0, next: null });
    expect(seatsFrom(12).next).toBeNull();
  });

  it("número com dois dígitos, como num ingresso", () => {
    expect(pilotLabel(4)).toBe("04");
    expect(pilotLabel(10)).toBe("10");
  });
});
