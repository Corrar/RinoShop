import { describe, expect, it } from "vitest";
import { nextFreeStart, remainingSlots } from "@/lib/ad-slots";

const DAY = 86_400_000;
const d0 = new Date("2026-12-20T03:00:00Z"); // 00:00 em Rinópolis
const at = (day: number) => new Date(d0.getTime() + day * DAY);
const span = (from: number, to: number) => ({ startsAt: at(from), endsAt: at(to) });

describe("remainingSlots: vagas livres no pior dia do período", () => {
  it("sem nada marcado: todas as vagas", () => expect(remainingSlots([], 3, at(0), at(7))).toBe(3));
  it("conta o dia mais cheio do período", () => {
    const busy = [span(0, 3), span(2, 5), span(2, 4)];
    expect(remainingSlots(busy, 3, at(0), at(7))).toBe(0);
    expect(remainingSlots(busy, 3, at(5), at(7))).toBe(3);
    expect(remainingSlots(busy, 3, at(0), at(2))).toBe(2);
  });
  it("destaque que acaba quando o outro começa usa a mesma vaga, mesmo contando a partir das 11h", () => {
    const eleven = new Date(d0.getTime() + 11 * 3_600_000);
    expect(remainingSlots([span(0, 3), span(3, 6)], 2, eleven, at(6))).toBe(1);
    // os dois ao mesmo tempo por algumas horas contam, mesmo no meio do período
    expect(remainingSlots([span(0, 3), { startsAt: new Date(at(3).getTime() - 3_600_000), endsAt: at(6) }], 2, eleven, at(6))).toBe(0);
  });
  it("nunca fica negativo", () => expect(remainingSlots([span(0, 2), span(0, 2)], 1, at(0), at(1))).toBe(0));
});

describe("nextFreeStart: primeira data com vaga para todos os dias", () => {
  it("hoje livre: hoje", () => expect(nextFreeStart([], 1, at(0), 7, 90)).toEqual(at(0)));
  it("pula até o fim do destaque que ocupa a única vaga", () =>
    expect(nextFreeStart([span(0, 5)], 1, at(0), 3, 90)).toEqual(at(5)));
  it("acha a brecha que cabe o período inteiro", () =>
    // vaga livre nos dias 3-4, mas 3 dias só cabem a partir do dia 8
    expect(nextFreeStart([span(0, 3), span(5, 8)], 1, at(0), 3, 90)).toEqual(at(8)));
  it("brecha do tamanho certo serve", () => expect(nextFreeStart([span(0, 3), span(5, 8)], 1, at(0), 2, 90)).toEqual(at(3)));
  it("lotado até o limite de agendamento: nenhuma", () => expect(nextFreeStart([span(0, 200)], 1, at(0), 3, 90)).toBeNull());
});
