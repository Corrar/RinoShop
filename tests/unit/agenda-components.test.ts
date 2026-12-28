/** Calendário do mês e linha do tempo: o que chega no HTML (papéis, nomes para leitor de tela, posição dos blocos). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MonthGrid, type MonthGridProps } from "@/components/agenda/month-grid";
import { DayHead, Timeline, type TimelineProps } from "@/components/agenda/timeline";

const month = (p: Partial<MonthGridProps> = {}) =>
  renderToStaticMarkup(createElement(MonthGrid, { label: "Dia do atendimento", value: "2026-12-30", onPick: () => {}, view: "2026-12-30", onView: () => {}, today: "2026-12-28", ...p }));
const cell = (html: string, day: string) => html.match(new RegExp(`<button[^>]*data-day="${day}"[^>]*>`))?.[0] ?? "";
const rows = (html: string) => html.match(/<div role="row"[^>]*>/g)!.slice(1);

describe("MonthGrid", () => {
  it("é uma grade com nome, cabeçalhos por extenso e um só dia no Tab", () => {
    const html = month();
    expect(html).toContain('role="grid" aria-label="Dia do atendimento"');
    expect(html).toContain('role="columnheader" aria-label="domingo"');
    expect(html.match(/data-day="[^"]+" tabindex="0"/g)).toHaveLength(1);
    expect(cell(html, "2026-12-30")).toContain('tabindex="0"');
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
  });
  it("diz a data por extenso, hoje e a situação do dia", () => {
    const html = month({ dayInfo: (d) => (d === "2026-12-28" ? { off: true, label: "sem horário livre" } : undefined) });
    expect(cell(html, "2026-12-28")).toContain('aria-label="Segunda, 28 de dezembro, hoje, sem horário livre"');
    expect(cell(html, "2026-12-28")).toContain('aria-current="date"');
    expect(cell(html, "2026-12-28")).toContain('aria-disabled="true"');
  });
  it("fora dos limites não dá para escolher, e as setas param", () => {
    const html = month({ min: "2026-12-28", max: "2027-01-10" });
    expect(cell(html, "2026-12-27")).toContain("aria-disabled");
    expect(cell(html, "2026-12-29")).not.toContain("aria-disabled");
    expect(html).toMatch(/aria-disabled="true" aria-label="Mês anterior"/);
    expect(html).toMatch(/aria-disabled="false" aria-label="Próximo mês"/);
  });
  it("recolhido mostra só a semana, inclusive na virada do ano", () => {
    const html = month({ collapsed: true, onCollapsed: () => {} });
    expect(rows(html).filter((r) => !r.includes("inert"))).toHaveLength(1);
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("Próxima semana");
    expect(cell(html, "2027-01-01")).not.toContain("opacity-45");
    expect(rows(month()).filter((r) => r.includes("inert"))).toHaveLength(0);
  });
  it("sem o dia escolhido na tela, o Tab entra por um dia que dá para escolher", () => {
    const html = month({ view: "2027-01-01", min: "2026-12-28", max: "2027-01-10", dayInfo: (d) => ({ off: d < "2027-01-04" }) });
    expect(cell(html, "2027-01-04")).toContain('tabindex="0"');
  });
});

const timeline = (p: Partial<TimelineProps> = {}) =>
  renderToStaticMarkup(
    createElement(Timeline, {
      label: "Agenda do dia",
      now: { day: "2026-12-29", minute: 615 },
      step: 30,
      hourPx: 60,
      columns: [
        { id: "ana", day: "2026-12-29", label: "Ana", open: [[540, 720]], head: "Ana" },
        { id: "bia", day: "2026-12-29", label: "Bia", open: [[540, 720]], head: "Bia" },
      ],
      events: [
        { id: "1", columns: ["ana"], kind: "item", title: "Lívia Exemplo", text: "Manicure", start: 540, end: 630, tone: 1, state: "wait", stateText: "Esperando você" },
        { id: "2", columns: ["ana", "bia"], kind: "block", title: "Almoço", start: 690, end: 720, tone: 8 },
      ],
      ...p,
    }),
  );

describe("Timeline", () => {
  it("bloco na altura da duração, com nome, serviço, hora e situação para o leitor de tela", () => {
    const html = timeline();
    expect(html).toContain('aria-label="Lívia Exemplo, Manicure, das 09:00 às 10:30, Esperando você"');
    // 90 min a 60 px por hora, menos 2 px de respiro; começa 10 px abaixo do alto
    expect(html).toMatch(/top:11px;height:88px/);
  });
  it("bloqueio da loja toda aparece em todas as colunas", () => {
    expect(timeline().match(/Bloqueado: Almoço/g)).toHaveLength(2);
  });
  it("dia inteiro começa na primeira hora da tela, com o nome à vista", () => {
    const html = timeline({ events: [{ id: "f", columns: ["ana"], kind: "block", title: "Férias", start: 0, end: 1440, tone: 8 }] });
    // das 9 às 12, a 60 px por hora
    expect(html).toMatch(/top:11px;height:178px/);
    expect(html).toContain('aria-label="Bloqueado: Férias, dia inteiro"');
    expect(timeline({ events: [{ id: "b", columns: ["ana"], kind: "block", title: "Bloqueado", start: 540, end: 600, tone: 8 }] })).toContain('aria-label="Bloqueado, das 09:00 às 10:00"');
  });
  it("bloqueio da coluna fica por baixo, na largura toda, e quem está marcado aparece em cima", () => {
    const html = timeline({
      events: [
        { id: "f", columns: ["ana"], kind: "block", back: true, title: "Folga", start: 0, end: 1440, tone: 8 },
        { id: "i", columns: ["ana"], kind: "item", title: "Lívia Exemplo", start: 600, end: 660, tone: 1 },
      ],
    });
    expect(html).toMatch(/aria-label="Bloqueado: Folga[^>]*width:calc\(\(100% - 0px\) \/ 1 - 4px\)/);
    expect(html).toMatch(/aria-label="Lívia Exemplo[^>]*z-\[1\][^>]*width:calc\(\(100% - 20px\) \/ 1 - 4px\)/);
  });
  it("dia fechado com um bloqueio menor dentro: o maior não perde largura", () => {
    const html = timeline({
      events: [
        { id: "f", columns: ["ana"], kind: "block", back: true, title: "Fechado", start: 0, end: 1440, tone: 8 },
        { id: "p", columns: ["ana"], kind: "block", back: true, title: "Pausa", start: 600, end: 630, tone: 8 },
      ],
    });
    expect(html).toMatch(/aria-label="Bloqueado: Fechado[^>]*width:calc\(\(100% - 0px\) \/ 1 - 4px\)/);
    expect(html).toMatch(/aria-label="Bloqueado: Pausa[^>]*z-\[1\][^>]*width:calc\(\(100% - 20px\) \/ 1 - 4px\)/);
  });
  it("compromisso anotado se apresenta como compromisso, listrado na cor de quem atende", () => {
    const html = timeline({ events: [{ id: "n", columns: ["ana"], kind: "note", title: "Joana, unha em gel", start: 540, end: 600, tone: 1 }] });
    expect(html).toMatch(/data-agenda="1" aria-label="Compromisso: Joana, unha em gel, das 09:00 às 10:00"[^>]*agenda-note/);
  });
  it("turma e horário de toda semana dizem o que são, e não compromisso", () => {
    const html = timeline({ events: [{ id: "t", columns: ["ana"], kind: "note", fixed: true, title: "Inglês, Kids", text: "Turma", start: 540, end: 600, tone: 1 }] });
    expect(html).toContain('aria-label="Inglês, Kids, Turma, das 09:00 às 10:00"');
  });
  it("vão livre só com onGap, dentro do funcionamento e depois de agora", () => {
    expect(timeline()).not.toContain("Livre das");
    const html = timeline({ onGap: () => {} });
    expect(html).toContain("Livre das 10:30 às 11:30, Ana. Novo compromisso");
    expect(html).toContain("Livre das 10:00 às 11:30, Bia. Novo compromisso");
    expect(timeline({ onGap: () => {}, now: { day: "2026-12-30", minute: 0 } })).not.toContain("Livre das");
  });
  it("linha do agora só no dia de hoje", () => {
    expect(timeline()).toContain(">10:15<");
    expect(timeline({ now: { day: "2026-12-30", minute: 615 } })).not.toContain(">10:15<");
  });
  it("coluna sem atendimento diz por quê", () => {
    const html = timeline({ columns: [{ id: "x", day: "2026-12-31", label: "Quinta", open: [], note: "Folga" }], events: [] });
    expect(html).toContain("Folga");
    expect(html).toContain("08:00");
  });
  it("cabeçalho do dia destaca hoje por escrito", () => {
    expect(renderToStaticMarkup(createElement(DayHead, { day: "2026-12-29", today: "2026-12-29" }))).toContain("Hoje");
    expect(renderToStaticMarkup(createElement(DayHead, { day: "2026-12-30", today: "2026-12-29" }))).toContain("Qua");
  });
});
