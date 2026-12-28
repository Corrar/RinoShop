/** Aulas pelo aluno: grade de quando ele pode, dias e períodos rápidos, limites em texto e rascunho. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cellState, changeRange, EMPTY_PLAN, limitsText, parsePlanDraft, perWeekChoices, planShort, quickAvailability, toggleCells, weekSpan, whoText } from "@/components/site/enrollment/lesson-wish";
import { countdown, holdText, lessonsDone, rowState } from "@/components/site/enrollment/enroll-text";
import { refill, swapLesson, type Board, type Load } from "@/components/site/enrollment/use-planner";
import { DEFAULT_RULES } from "@/lib/lesson-rules";

const NIGHT = { start: 1080, end: 1380 };

describe("grade da semana", () => {
  it("liga e desliga um quadrado", () => {
    const a = toggleCells([], [[2, 2]]);
    expect(a).toEqual([{ day: 2, ...NIGHT }]);
    expect(cellState(a, 2, 2)).toBe("on");
    expect(cellState(a, 2, 1)).toBe("off");
    expect(toggleCells(a, [[2, 2]])).toEqual([]);
  });
  it("vizinhos viram uma faixa, e tirar o do meio separa de novo", () => {
    const all = toggleCells([], [[1, 0], [1, 1], [1, 2]]);
    expect(all).toEqual([{ day: 1, start: 360, end: 1380 }]);
    expect(toggleCells(all, [[1, 1]])).toEqual([{ day: 1, start: 360, end: 720 }, { day: 1, start: 1080, end: 1380 }]);
  });
  it("a linha ou o dia inteiro: completa o que falta; cheio, desliga", () => {
    const row = ([1, 2, 3, 4, 5, 6, 0] as const).map((d) => [d, 2] as [number, number]);
    const one = toggleCells([], [[2, 2]]);
    const full = toggleCells(one, row);
    expect(full).toHaveLength(7);
    expect(toggleCells(full, row)).toEqual([]);
  });
  it("ajuste fino deixa o quadrado pela metade; tocar completa", () => {
    const a = changeRange([{ day: 2, ...NIGHT }], 0, { start: 1140 });
    expect(a).toEqual([{ day: 2, start: 1140, end: 1380 }]);
    expect(cellState(a, 2, 2)).toBe("part");
    expect(cellState(toggleCells(a, [[2, 2]]), 2, 2)).toBe("on");
  });
  it("fim antes do começo não entra", () => {
    const a = [{ day: 2, ...NIGHT }];
    expect(changeRange(a, 0, { end: 1080 })).toEqual(a);
  });
});

describe("dias e períodos rápidos", () => {
  it("sem nada marcado, qualquer hora serve", () => expect(quickAvailability({ days: [], parts: [] })).toEqual([]));
  it("só dias = o dia todo; só período = todos os dias", () => {
    expect(quickAvailability({ days: [2], parts: [] })).toEqual([{ day: 2, start: 360, end: 1380 }]);
    expect(quickAvailability({ days: [], parts: [2] })).toHaveLength(7);
    expect(quickAvailability({ days: [4, 2], parts: [2] })).toEqual([{ day: 2, ...NIGHT }, { day: 4, ...NIGHT }]);
  });
});

describe("limites da escola em texto curto", () => {
  it("diz o que pesa na escolha, sem listar tudo", () => {
    expect(limitsText(DEFAULT_RULES, 6)).toBe("Até 2 aulas por semana");
    expect(limitsText({ ...DEFAULT_RULES, perWeek: 1 }, 6)).toBe("1 aula por semana");
    expect(limitsText({ ...DEFAULT_RULES, perWeek: null }, 6)).toBe("1 aula por dia");
    expect(limitsText({ ...DEFAULT_RULES, restDays: 1 }, 6)).toBe("Até 2 aulas por semana, com 1 dia de descanso");
  });
  it("com uma aula só, não há o que limitar", () => expect(limitsText(DEFAULT_RULES, 1)).toBe(""));
  it("quantas por semana dá para escolher", () => {
    expect(perWeekChoices(DEFAULT_RULES, 6)).toEqual([1, 2]);
    expect(perWeekChoices({ ...DEFAULT_RULES, perWeek: null }, 4)).toEqual([1, 2, 3, 4]);
    // uma opção só não é escolha
    expect(perWeekChoices({ ...DEFAULT_RULES, perWeek: 1 }, 6)).toEqual([]);
  });
  it("o motivo do que não coube fala com o aluno", () => {
    expect(planShort({ missing: 2, code: "availability", text: "Só cabem 4 das 6 nos dias que o aluno pode." })).toBe("Só cabem 4 das 6 nos dias que você pode.");
  });
});

describe("calendário das aulas", () => {
  it("vai da semana da primeira à da última, de segunda a domingo", () => {
    // 31/12/2026 é quinta; 05/01/2027 é terça
    const w = weekSpan("2026-12-31", "2027-01-05");
    expect(w).toHaveLength(2);
    expect(w[0][0]).toBe("2026-12-28");
    expect(w[1][6]).toBe("2027-01-10");
  });
  it("quem dá as aulas", () => {
    const l = (professionalName: string | null) => ({ slot: "2026-12-31|19:00", minutes: 60, professionalId: professionalName, professionalName });
    expect(whoText([l("Bia"), l("Bia")])).toBe("com Bia");
    expect(whoText([l("Bia"), l("Leo")])).toBe("com Bia e Leo");
    expect(whoText([l(null)])).toBe("");
  });
});

describe("rascunho", () => {
  beforeEach(() => vi.unstubAllGlobals());
  it("lê só o que vale", () => {
    expect(parsePlanDraft(null)).toEqual(EMPTY_PLAN);
    const d = parsePlanDraft({ mode: "ask", classId: "t1", quick: { days: [2, 9, "x"], parts: [2, 7] }, grid: [{ day: 2, start: 5, end: 1 }, { day: 3, ...NIGHT }], perWeek: 99, pro: "p", picked: [{ slot: "torto" }, { slot: "2026-12-31|19:00", minutes: 60, professionalId: null, professionalName: null }] });
    expect(d).toEqual({ mode: "ask", classId: "t1", quick: { days: [2], parts: [2] }, grid: [{ day: 3, ...NIGHT }], perWeek: null, pro: "p", picked: [{ slot: "2026-12-31|19:00", minutes: 60, professionalId: null, professionalName: null }] });
  });
});

describe("situação nas listas", () => {
  const e = { kind: "TRIAL", status: "CONFIRMED", cancelledBy: null } as const;
  const trial = { total: 6, done: 2, booked: 2, missed: 0, left: 2 };
  it("o que espera a pessoa vem na frente", () => {
    expect(rowState({ ...e, status: "WAITLIST", kind: "ENROLL", hold: true })).toEqual({ text: "Abriu uma vaga para você", tone: "act" });
    expect(rowState({ ...e, offers: true })).toEqual({ text: "Escolha seu horário", tone: "act" });
  });
  it("experimentais: quantas foram", () => {
    expect(rowState({ ...e, trial })).toEqual({ text: "2 de 6 aulas", tone: "good" });
    expect(rowState({ ...e, trial: { ...trial, done: 0 } }).text).toBe("Aulas confirmadas");
  });
  it("esperando a escola marcar", () => expect(rowState({ ...e, status: "NEW", asked: true })).toEqual({ text: "Esperando a escola", tone: "wait" }));
  it("encerrada ou cancelada: o texto de sempre", () => expect(rowState({ ...e, status: "CANCELLED", cancelledBy: "STORE", offers: true }).text).toBe("A escola cancelou"));
});

describe("vaga guardada", () => {
  const now = new Date("2026-12-31T20:00:00Z");
  it("quanto falta, arredondado para o que ajuda", () => {
    expect(countdown("2027-01-02T20:00:00Z", now)).toBe("2 dias");
    expect(countdown("2027-01-01T18:30:00Z", now)).toBe("22 h");
    expect(countdown("2026-12-31T21:20:00Z", now)).toBe("1 h 20 min");
    expect(countdown("2026-12-31T20:05:00Z", now)).toBe("5 min");
    expect(countdown("2026-12-31T19:59:00Z", now)).toBeNull();
  });
  it("até quando, no relógio da escola (UTC-4), virando o ano", () => {
    expect(holdText("2027-01-02T02:30:00Z", now, "America/Campo_Grande")).toBe("amanhã, às 22:30");
  });
});

describe("experimentais no fim", () => {
  it("só convida quando não falta nenhuma e a última foi dada", () => {
    expect(lessonsDone({ total: 6, done: 6, booked: 0, missed: 0, left: 0 })).toBe(true);
    expect(lessonsDone({ total: 6, done: 5, booked: 0, missed: 1, left: 0 })).toBe(true);
    expect(lessonsDone({ total: 6, done: 5, booked: 1, missed: 0, left: 0 })).toBe(false);
    expect(lessonsDone({ total: 1, done: 0, booked: 0, missed: 1, left: 0 })).toBe(false);
    expect(lessonsDone(null)).toBe(false);
  });
});

describe("trocar e refazer as aulas escolhidas", () => {
  const l = (slot: string) => ({ slot, minutes: 60, professionalId: null, professionalName: null });
  const board = (days: Record<string, string[]>, lessons: string[], count = 3): Board => ({ plan: { lessons: lessons.map(l), text: "", skipped: [], short: null }, days: Object.entries(days).map(([day, times]) => ({ day, label: day, times })), pros: [], count, minutes: 60 });
  it("troca, tira e soma, sempre em ordem de data", () => {
    const two = [l("2026-12-29|19:00"), l("2026-12-31|19:00")];
    expect(swapLesson(two, "2026-12-29|19:00", l("2027-01-02|10:00")).map((x) => x.slot)).toEqual(["2026-12-31|19:00", "2027-01-02|10:00"]);
    expect(swapLesson(two, "2026-12-29|19:00", null)).toHaveLength(1);
    expect(swapLesson(two, null, l("2026-12-30|19:00")).map((x) => x.slot.slice(8, 10))).toEqual(["29", "30", "31"]);
    // o mesmo horário duas vezes vira um só
    expect(swapLesson(two, "2026-12-29|19:00", two[1])).toEqual([two[1]]);
  });
  it("horário ocupado no meio: fica o que ainda cabe e o app completa", async () => {
    const asked: unknown[] = [];
    const load: Load<Board> = async (_, keep) => {
      asked.push(keep.map((k) => k.slot));
      return { ok: true, board: keep.length ? board({}, ["2027-01-05|19:00"]) : board({ "2026-12-31": ["19:00"] }, []) };
    };
    const fresh = await refill(load, { availability: [], perWeek: null, professionalId: null }, [l("2026-12-29|19:00"), l("2026-12-31|19:00")]);
    expect(asked).toEqual([[], ["2026-12-31|19:00"]]);
    expect(fresh?.map((x) => x.slot)).toEqual(["2026-12-31|19:00", "2027-01-05|19:00"]);
  });
  it("sem resposta do servidor, nada muda", async () => {
    expect(await refill(async () => ({ ok: false, message: "x" }), { availability: [], perWeek: null, professionalId: null }, [l("2026-12-29|19:00")])).toBeNull();
  });
});

describe("refill: um horário foi ocupado no meio", () => {
  const lesson = (day: string, pro: string) => ({ slot: `${day}|10:00`, minutes: 60, professionalId: pro, professionalName: pro });
  /** dia 29 só está livre com o Leo; dia 31, com os dois */
  const FREE: Record<string, string[]> = { bia: ["2026-12-31"], leo: ["2026-12-29", "2026-12-31"] };
  const asked: { pro: string | null; keep: string[] }[] = [];
  const load: Load<Board> = async (wish, keep) => {
    asked.push({ pro: wish.professionalId, keep: keep.map((k) => k.slot) });
    const days = [...new Set(wish.professionalId ? FREE[wish.professionalId] : Object.values(FREE).flat())].map((day) => ({ day, label: day, times: ["10:00"] }));
    const lessons = [lesson("2027-01-04", "bia"), lesson("2027-01-07", "bia")].slice(0, 2 - keep.length);
    return { ok: true, board: { plan: { lessons, text: "", skipped: [], short: null }, days, pros: [], count: 2, minutes: 60 } };
  };
  const wish = { availability: [], perWeek: null, professionalId: null };

  it("a aula cujo professor foi ocupado sai, mesmo com outro professor livre na mesma hora", async () => {
    const got = await refill(load, wish, [lesson("2026-12-29", "bia"), lesson("2026-12-31", "bia")]);
    expect(got?.map((l) => l.slot)).toEqual(["2026-12-31|10:00", "2027-01-04|10:00"]);
    expect(asked.at(-1)).toEqual({ pro: null, keep: ["2026-12-31|10:00"] });
  });
  it("a que ainda cabe fica como estava", async () => {
    const got = await refill(load, wish, [lesson("2026-12-29", "leo"), lesson("2026-12-31", "bia")]);
    expect(got).toEqual([lesson("2026-12-29", "leo"), lesson("2026-12-31", "bia")]);
  });
});
