/** Pedido agendado numa sacola que ficou aberta: a hora escolhida vale só para o dia em que foi escolhida. */
import { describe, expect, it } from "vitest";
import { periodIssue, schedulePick } from "@/components/site/cart/schedule-pick";

const today = { day: "2026-12-26", label: "Hoje", times: ["18:00", "18:30"] };
const tomorrow = { day: "2026-12-27", label: "Amanhã", times: ["08:30", "18:00", "18:30"] };

describe("schedulePick", () => {
  it("nada escolhido: mostra o primeiro dia, sem hora", () => {
    expect(schedulePick([today, tomorrow], null, null)).toEqual({ shown: today, ok: false });
  });

  it("dia e hora escolhidos", () => {
    expect(schedulePick([today, tomorrow], tomorrow.day, "08:30")).toEqual({ shown: tomorrow, ok: true });
    expect(schedulePick([today, tomorrow], today.day, "08:30")).toEqual({ shown: today, ok: false });
  });

  it("o último horário de hoje passou: '18:30' de hoje não vira amanhã calado", () => {
    expect(schedulePick([tomorrow], today.day, "18:30")).toEqual({ shown: tomorrow, ok: false });
  });

  it("sem dia aberto", () => {
    expect(schedulePick([], today.day, "18:30")).toEqual({ shown: undefined, ok: false });
  });
});

describe("periodIssue: dia e período do atendimento", () => {
  const pick = { onScreen: true, day: today.day, today: today.day, free: true };

  it("escolha que ainda vale, ou nenhuma", () => {
    expect(periodIssue(pick)).toBeNull();
    expect(periodIssue({ ...pick, day: null, free: false })).toBeNull();
  });

  it("lotou, a loja não atende ou o período de hoje acabou", () => {
    expect(periodIssue({ ...pick, free: false })).toBe("taken");
  });

  it("a sacola passou da meia-noite: o dia escolhido virou ontem", () => {
    expect(periodIssue({ ...pick, today: tomorrow.day, free: false })).toBe("gone");
  });

  it("pedido agendado que passou e depois 'pedir para agora': sem o bloco na tela, nada trava o envio", () => {
    expect(periodIssue({ ...pick, onScreen: false, today: tomorrow.day, free: false })).toBeNull();
  });
});
