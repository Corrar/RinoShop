import { describe, expect, it } from "vitest";
import { parseOptionGroups, resolveOptions } from "@/lib/cart";
import { bookingMinutes, bookableWhenClosed } from "@/lib/booking";
import { durationRange, durationRangeText } from "@/lib/service-questions";

const RAW = [
  {
    id: "porte",
    name: "Porte",
    min: 1,
    max: 1,
    choices: [
      { id: "p", name: "Pequeno", price: 0, minutes: 0 },
      { id: "m", name: "Médio", price: 1000, minutes: 15 },
      { id: "g", name: "Grande", price: 2000, minutes: 30 },
    ],
  },
  {
    id: "pelo",
    name: "Pelo",
    min: 0,
    max: 1,
    choices: [
      { id: "c", name: "Curto", price: 0 },
      { id: "l", name: "Longo", price: 1500, minutes: 30 },
    ],
  },
];

describe("opção que soma tempo", () => {
  it("guarda minutos válidos e descarta o resto", () => {
    const g = parseOptionGroups([
      {
        id: "x",
        name: "X",
        min: 0,
        max: 5,
        choices: [
          { id: "a", name: "A", price: 0, minutes: 45 },
          { id: "b", name: "B", price: 0, minutes: 7 },
          { id: "c", name: "C", price: 0, minutes: 255 },
          { id: "d", name: "D", price: 0, minutes: -15 },
          { id: "e", name: "E", price: 0, minutes: "30" },
          { id: "f", name: "F", price: 0, minutes: 240 },
        ],
      },
    ]);
    expect(g[0].choices.map((c) => c.minutes)).toEqual([45, undefined, undefined, undefined, undefined, 240]);
    // opção sem minutos não ganha a chave (JSON igual ao de antes)
    expect("minutes" in g[0].choices[1]).toBe(false);
  });

  it("resolveOptions leva os minutos da escolha", () => {
    const r = resolveOptions(parseOptionGroups(RAW), ["g", "l"]);
    expect(r.ok).toBe(true);
    expect(r.chosen.map((c) => c.minutes)).toEqual([30, 30]);
  });

  it("bookingMinutes soma o tempo das opções só em serviço com duração", () => {
    const opts = [{ minutes: 30 }, { minutes: 30 }, {}];
    expect(bookingMinutes([{ durationMin: 60, qty: 1, options: opts }])).toBe(120);
    expect(bookingMinutes([{ durationMin: 60, qty: 2, options: opts }])).toBe(240);
    expect(bookingMinutes([{ durationMin: null, qty: 1, options: opts }])).toBe(0);
    expect(bookableWhenClosed(true, [{ durationMin: null, qty: 1, options: opts }])).toBe(false);
  });

  it("faixa de duração: obrigatório mais barato até o máximo possível", () => {
    const g = parseOptionGroups(RAW);
    expect(durationRange(60, g)).toEqual({ min: 60, max: 120 });
    expect(durationRangeText(60, g)).toBe("≈ 1h a 2h");
    expect(durationRangeText(60, [])).toBe("≈ 1h");
    expect(durationRangeText(null, g)).toBe("");
    // obrigatório sem opção de 0 minuto eleva o mínimo
    const g2 = parseOptionGroups([{ id: "t", name: "T", min: 1, max: 1, choices: [{ id: "u", name: "U", price: 0, minutes: 15 }, { id: "v", name: "V", price: 0, minutes: 45 }] }]);
    expect(durationRange(30, g2)).toEqual({ min: 45, max: 75 });
    expect(durationRangeText(30, g2)).toBe("≈ 45 min a 1h15");
    // grupo com máximo 2 soma as duas maiores
    const g3 = parseOptionGroups([{ id: "t", name: "T", min: 0, max: 2, choices: [{ id: "a", name: "A", price: 0, minutes: 15 }, { id: "b", name: "B", price: 0, minutes: 30 }, { id: "c", name: "C", price: 0, minutes: 60 }] }]);
    expect(durationRange(30, g3)).toEqual({ min: 30, max: 120 });
  });
});
