/** Contas do calendário: tudo em "AAAA-MM-DD" e minutos do dia, sem depender do fuso do aparelho. */
import { afterEach, describe, expect, it } from "vitest";
import {
  addDays,
  clampDay,
  dayName,
  dayTitle,
  diffDays,
  freeGaps,
  gapAt,
  hourWindow, openMinute,
  layoutDay,
  monthTitle,
  monthWeeks,
  partsOfDay,
  rangeTitle,
  shiftMonth,
  spanText,
  stepView,
  viewSteps,
  weekOf,
  weekdayOf,
  windowOf,
} from "@/lib/calendar-grid";

const TZ = process.env.TZ;
afterEach(() => {
  process.env.TZ = TZ;
});

describe("dias", () => {
  it("anda dias virando mês, ano e fevereiro de ano bissexto", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2027-02-28", 1)).toBe("2027-03-01");
    expect(diffDays("2026-12-28", "2027-01-10")).toBe(13);
    expect(weekdayOf("2026-12-28")).toBe(1);
  });

  it("o fuso do aparelho não muda nada", () => {
    for (const tz of ["America/Campo_Grande", "Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
      process.env.TZ = tz;
      expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
      expect(weekOf("2026-12-28")[0]).toBe("2026-12-27");
      expect(dayTitle("2026-12-30")).toBe("Quarta, 30 de dezembro");
    }
  });

  it("anda meses sem pular o mês curto", () => {
    expect(shiftMonth("2027-01-31", 1)).toBe("2027-02-28");
    expect(shiftMonth("2026-12-15", 1)).toBe("2027-01-15");
    expect(shiftMonth("2027-01-15", -1)).toBe("2026-12-15");
    expect(shiftMonth("2028-02-29", 12)).toBe("2029-02-28");
  });

  it("prende o dia nos limites", () => {
    expect(clampDay("2026-12-01", "2026-12-28", "2027-01-10")).toBe("2026-12-28");
    expect(clampDay("2027-02-01", "2026-12-28", "2027-01-10")).toBe("2027-01-10");
    expect(clampDay("2027-01-02", "2026-12-28", "2027-01-10")).toBe("2027-01-02");
    expect(clampDay("2027-01-02")).toBe("2027-01-02");
  });
});

describe("mês e semana", () => {
  it("semanas começam no domingo e completam com os dias vizinhos", () => {
    const w = monthWeeks("2026-12-28");
    expect(w).toHaveLength(5);
    expect(w[0][0]).toBe("2026-11-29");
    expect(w[4]).toEqual(["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(w.every((x) => x.length === 7)).toBe(true);
  });
  it("mês de 4 e de 6 semanas", () => {
    expect(monthWeeks("2026-02-10")).toHaveLength(4);
    expect(monthWeeks("2027-05-01")).toHaveLength(6);
  });
  it("janela de n dias a partir de um dia", () => {
    expect(windowOf("2026-12-31", 3)).toEqual(["2026-12-31", "2027-01-01", "2027-01-02"]);
  });
  it("as setas param nos limites", () => {
    const lim = { min: "2026-12-28", max: "2027-01-10" };
    expect(viewSteps("2026-12-28", "month", lim)).toEqual({ prev: null, next: "2027-01-01" });
    expect(viewSteps("2027-01-05", "month", lim)).toEqual({ prev: "2026-12-28", next: null });
    expect(viewSteps("2026-12-28", "week", lim)).toEqual({ prev: null, next: "2027-01-03" });
    expect(viewSteps("2027-01-10", "week", lim)).toEqual({ prev: "2027-01-03", next: null });
    expect(viewSteps("2027-01-05", "month", {})).toEqual({ prev: "2026-12-01", next: "2027-02-01" });
  });
  it("teclado: setas, começo e fim da semana, mês e ano", () => {
    expect(stepView("2026-12-31", "ArrowRight")).toBe("2027-01-01");
    expect(stepView("2026-12-31", "ArrowUp")).toBe("2026-12-24");
    expect(stepView("2026-12-30", "Home")).toBe("2026-12-27");
    expect(stepView("2026-12-30", "End")).toBe("2027-01-02");
    expect(stepView("2027-01-31", "PageDown")).toBe("2027-02-28");
    expect(stepView("2026-12-30", "PageUp", true)).toBe("2025-12-30");
    expect(stepView("2026-12-30", "a")).toBeNull();
  });
});

describe("textos", () => {
  it("títulos em português, sem depender do idioma do servidor", () => {
    expect(monthTitle("2026-12-28")).toBe("Dezembro de 2026");
    expect(dayTitle("2027-03-01")).toBe("Segunda, 1 de março");
    expect(rangeTitle(["2026-12-28", "2026-12-29", "2026-12-30"])).toBe("28 a 30 de dezembro");
    expect(rangeTitle(["2026-12-31", "2027-01-01"])).toBe("31 de dez a 1 de jan");
    expect(rangeTitle(["2026-12-31"])).toBe("Quinta, 31 de dezembro");
  });
  it("hoje, amanhã e ontem", () => {
    expect(dayName("2027-01-01", "2026-12-31")).toBe("Amanhã");
    expect(dayName("2026-12-31", "2026-12-31")).toBe("Hoje");
    expect(dayName("2026-12-31", "2027-01-01")).toBe("Ontem");
    expect(dayName("2027-01-04", "2026-12-31")).toBe("Segunda, 4 de janeiro");
  });
  it("duração curta", () => {
    expect([30, 60, 90, 125].map(spanText)).toEqual(["30 min", "1h", "1h30", "2h05"]);
  });
  it("separa manhã, tarde e noite e não mostra parte vazia", () => {
    expect(partsOfDay(["08:00", "11:30", "12:00", "17:59"])).toEqual([
      { id: "MORNING", label: "Manhã", times: ["08:00", "11:30"] },
      { id: "AFTERNOON", label: "Tarde", times: ["12:00", "17:59"] },
    ]);
    expect(partsOfDay(["18:00"]).map((p) => p.label)).toEqual(["Noite"]);
  });
});

describe("blocos da linha do tempo", () => {
  const at = (id: string, start: number, end: number) => ({ id, start, end });
  const box = (list: ReturnType<typeof layoutDay<ReturnType<typeof at>>>) => Object.fromEntries(list.map((p) => [p.item.id, [p.col, p.cols]]));

  it("um atrás do outro ocupam a largura toda", () => {
    const l = layoutDay([at("b", 600, 660), at("a", 540, 600)]);
    expect(box(l)).toEqual({ a: [0, 1], b: [0, 1] });
    expect(l.map((p) => [p.top, p.height])).toEqual([[540, 60], [600, 60]]);
  });
  it("os que se cruzam dividem a coluna; o de depois volta à largura toda", () => {
    expect(box(layoutDay([at("a", 540, 660), at("b", 570, 600), at("c", 610, 700), at("d", 700, 720)]))).toEqual({ a: [0, 2], b: [1, 2], c: [1, 2], d: [0, 1] });
  });
  it("três ao mesmo tempo", () => {
    expect(box(layoutDay([at("a", 540, 600), at("b", 540, 600), at("c", 540, 600)]))).toEqual({ a: [0, 3], b: [1, 3], c: [2, 3] });
  });
  it("atendimento curto tem altura mínima e não fica por baixo do seguinte", () => {
    const l = layoutDay([at("a", 540, 550), at("b", 550, 610)], 24);
    expect(l[0].height).toBe(24);
    expect(box(l)).toEqual({ a: [0, 2], b: [1, 2] });
  });
  it("passou da meia-noite: corta no fim do dia, sem sumir", () => {
    const [p] = layoutDay([at("a", 1435, 1500)], 24);
    expect(p.top + p.height).toBe(1440);
    expect(p.height).toBe(24);
  });
});

describe("horas que aparecem", () => {
  it("abre de hora em hora, com o que ficou fora do funcionamento", () => {
    expect(hourWindow([[540, 720], [780, 1110]])).toEqual({ from: 540, to: 1140 });
    expect(hourWindow([[540, 1080]], [{ start: 425, end: 480 }, { start: 1140, end: 1230 }])).toEqual({ from: 420, to: 1260 });
  });
  it("bloqueio de dia inteiro não abre a madrugada", () => {
    expect(hourWindow([[540, 1080]], [{ start: 0, end: 1440 }])).toEqual({ from: 540, to: 1080 });
    expect(hourWindow([[540, 1080]], [{ start: 0, end: 720 }])).toEqual({ from: 540, to: 1080 });
  });
  it("loja fechada: horário comercial; aberta 24 h: o dia todo", () => {
    expect(hourWindow([])).toEqual({ from: 480, to: 1080 });
    expect(hourWindow([[0, 1440]])).toEqual({ from: 0, to: 1440 });
  });
});

describe("vãos livres", () => {
  it("o que sobra do funcionamento, sem o que já passou", () => {
    expect(freeGaps([[540, 720], [780, 1080]], [{ start: 600, end: 630 }, { start: 610, end: 660 }, { start: 780, end: 840 }])).toEqual([
      { start: 540, end: 600 },
      { start: 660, end: 720 },
      { start: 840, end: 1080 },
    ]);
    expect(freeGaps([[540, 720]], [{ start: 600, end: 660 }], 610)).toEqual([{ start: 660, end: 720 }]);
    expect(freeGaps([[540, 720]], [{ start: 0, end: 1440 }])).toEqual([]);
  });
  it("o toque cai no passo da loja e não passa do vão", () => {
    const gap = { start: 540, end: 720 };
    expect(gapAt(gap, 607, 30)).toEqual({ start: 600, end: 660 });
    expect(gapAt(gap, 700, 30)).toEqual({ start: 690, end: 720 });
    expect(gapAt({ start: 550, end: 575 }, 552, 30)).toEqual({ start: 550, end: 575 });
    expect(gapAt(gap, 540, 15, 30)).toEqual({ start: 540, end: 570 });
  });
});

describe("openMinute: por onde a grade abre", () => {
  const at = (...h: [number, number][]) => h.map(([a, b]) => ({ start: a * 60, end: b * 60 }));
  it("hoje: meia hora antes de agora, sem as horas vazias que já passaram", () => {
    expect(openMinute(at([17, 18]), 480, 950)).toBe(900);
  });
  it("hoje com alguém em atendimento: o começo dele fica à vista", () => {
    expect(openMinute(at([14, 16], [17, 18]), 480, 950)).toBe(810);
    // um bloqueio da tarde inteira não puxa a tela para trás
    expect(openMinute(at([9, 18]), 480, 950)).toBe(900);
  });
  it("outro dia: perto do primeiro compromisso; vazio, na abertura", () => {
    expect(openMinute(at([17, 18], [14, 15]), 480, null)).toBe(810);
    expect(openMinute([], 480, null)).toBe(480);
    expect(openMinute(at([0, 24]), 540, null)).toBe(540);
  });
  it("loja 24 horas sem ninguém: abre de manhã", () => {
    expect(openMinute([], 0, null)).toBe(480);
  });
});
