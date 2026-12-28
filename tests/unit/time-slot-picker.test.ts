/** Marcar e remarcar: o que chega na tela em cada caso, e as frases do horário escolhido. */
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TimeSlotPicker } from "@/components/site/cart/time-slot-picker";
import { firstFree, slotLine } from "@/components/site/slot/view";

const days = [
  { day: "2026-12-28", label: "Hoje", times: [] },
  { day: "2026-12-29", label: "Amanhã", times: ["14:30"] },
  { day: "2026-12-30", label: "Qua 30/12", times: ["09:00", "11:00", "13:00", "19:00"] },
  { day: "2027-01-02", label: "Sáb 02/01", times: ["08:00"] },
];
const pros = [
  { id: "a", name: "Ana" },
  { id: "b", name: "Bia" },
];
const html = (p: Partial<ComponentProps<typeof TimeSlotPicker>> = {}) =>
  renderToStaticMarkup(
    createElement(TimeSlotPicker, { pros: [], pro: null, onPro: () => {}, days, day: null, onDay: () => {}, time: null, onTime: () => {}, today: "2026-12-28", ...p }),
  );
const cell = (h: string, day: string) => h.match(new RegExp(`<button[^>]*data-day="${day}"[^>]*>`))?.[0] ?? "";
const radios = (h: string) => h.match(/role="radio"/g)?.length ?? 0;

describe("firstFree", () => {
  it("o primeiro dia com vaga, na primeira hora", () => {
    expect(firstFree(days)).toEqual({ day: "2026-12-29", time: "14:30" });
    expect(firstFree([days[0]])).toBeNull();
    expect(firstFree(null)).toBeNull();
  });
});

describe("slotLine", () => {
  const now = new Date("2026-12-28T10:00:00-03:00");
  const tz = "America/Sao_Paulo" as const;
  it("dia curto, começo e fim, e com quem", () => {
    expect(slotLine("2026-12-30|11:00", { now, tz, minutes: 60, professional: "Ana" })).toBe("Qua, 30/12 · 11:00 às 12:00 · com Ana");
    expect(slotLine("2026-12-28|23:30", { now, tz, minutes: 60 })).toBe("Hoje · 23:30 às 00:30");
    expect(slotLine("2026-12-29|09:00", { now, tz })).toBe("Amanhã · às 09:00");
  });
  it("hoje é o da loja: na virada do dia, uma hora a menos muda o nome", () => {
    const late = new Date("2027-01-01T00:30:00-03:00");
    expect(slotLine("2027-01-01|09:00", { now: late, tz })).toBe("Hoje · às 09:00");
    expect(slotLine("2027-01-01|09:00", { now: late, tz: "America/Campo_Grande" })).toBe("Amanhã · às 09:00");
  });
  it("sem hora marcada não há o que dizer", () => {
    expect(slotLine(null, { now, tz })).toBe("");
    expect(slotLine("2026-12-30|MORNING", { now, tz })).toBe("");
  });
});

describe("TimeSlotPicker", () => {
  it("abre no mês do primeiro dia com vaga; dia sem vaga fica apagado e diz isso", () => {
    const h = html();
    expect(h).toContain("Dezembro de 2026");
    expect(h).toContain('aria-expanded="true"');
    expect(cell(h, "2026-12-28")).toContain("sem horário livre");
    expect(cell(h, "2026-12-28")).toContain('aria-disabled="true"');
    expect(cell(h, "2026-12-29")).toContain("1 horário livre");
    expect(cell(h, "2026-12-30")).toContain("4 horários livres");
    // dentro da janela, mas a loja não mandou esse dia
    expect(cell(h, "2026-12-31")).toContain('aria-disabled="true"');
    expect(radios(h)).toBe(0);
  });
  it("as setas param no último dia que veio, qualquer que seja a janela", () => {
    expect(html()).toMatch(/aria-disabled="false" aria-label="Próximo mês"/);
    expect(html({ days: days.slice(0, 3) })).toMatch(/aria-disabled="true" aria-label="Próximo mês"/);
    const far = html({ days: [...days, { day: "2027-03-20", label: "", times: ["08:00"] }], day: "2027-02-10" });
    expect(far).toContain("Fevereiro de 2027");
    expect(far).toMatch(/aria-disabled="false" aria-label="Próximo mês"/);
  });
  it("horários por parte do dia, sem parte vazia", () => {
    const h = html({ day: "2026-12-30", time: "11:00" });
    expect(h).toContain("Manhã");
    expect(h).toContain("Tarde");
    expect(h).toContain("Noite");
    expect(html({ day: "2026-12-29" })).not.toContain("Noite");
    expect(radios(h)).toBe(4);
    expect(h.match(/aria-checked="true"/g)).toHaveLength(1);
    // um só ponto de parada do Tab
    expect(h.match(/role="radio"[^>]*tabindex="0"/g)).toHaveLength(1);
  });
  it("primeiro horário livre some quando já é o escolhido", () => {
    expect(html()).toContain("Primeiro horário livre");
    expect(html()).toContain("Amanhã, 14:30");
    expect(html({ day: "2026-12-29", time: "14:30" })).not.toContain("Primeiro horário livre");
  });
  it("profissionais só aparecem quando a loja tem", () => {
    expect(html()).not.toContain("Sem preferência");
    const h = html({ pros, pro: "a" });
    expect(h).toContain("Sem preferência");
    expect(h).toMatch(/aria-checked="true" aria-label="Com Ana"/);
  });
  it("carregando: esqueleto, sem calendário", () => {
    const h = html({ days: null });
    expect(h).toContain("Buscando horários livres");
    expect(h).not.toContain('role="grid"');
  });
  it("trocando de profissional: o que estava na tela fica, sem toque", () => {
    const h = html({ day: "2026-12-30", busy: true });
    expect(h).toContain('aria-busy="true"');
    expect(h).toContain('inert=""');
    expect(h).toContain('role="grid"');
    expect(html()).toContain('aria-busy="false"');
  });
  it("falhou: tentar de novo", () => {
    const h = html({ days: null, failed: true });
    expect(h).toContain('role="alert"');
    expect(h).toContain("Tentar de novo");
  });
  it("dia escolhido que lotou: avisa e reabre o mês", () => {
    const h = html({ day: "2026-12-28" });
    expect(h).toContain("Sem horário livre nesse dia");
  });
  it("horário que alguém pegou: avisa e mantém o dia", () => {
    const h = html({ day: "2026-12-30", time: "10:00" });
    expect(h).toContain("10:00 não está mais livre");
    expect(h).toContain('aria-selected="true"');
    expect(html({ day: "2026-12-30", time: "10:00", busy: true })).not.toContain("não está mais livre");
  });
  it("ninguém tem vaga: o texto de quem chama; com a pessoa lotada, oferece qualquer uma", () => {
    const none = days.map((d) => ({ ...d, times: [] }));
    const h = html({ days: none, full: "Não há horário livre." });
    expect(h).toContain("Não há horário livre.");
    expect(h).not.toContain('role="grid"');
    const bia = html({ days: none, pros, pro: "b", full: "Não há horário livre." });
    expect(bia).toContain("Bia não tem horário livre nos próximos dias.");
    expect(bia).toContain("Ver com qualquer pessoa");
    expect(html({ days: none, pros: [pros[1]], pro: "b" })).not.toContain("Ver com qualquer pessoa");
  });
  it("pedido agendado: fala em pedido e já abre na semana, que o título abre no mês", () => {
    const h = html({ purpose: "pedido", day: "2026-12-29" });
    expect(h).toContain('aria-label="Dia do pedido"');
    expect(h).toContain('aria-expanded="false"');
  });
});
