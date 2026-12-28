import type { TimelineEvent } from "@/components/agenda/timeline";
import { dayClosed, itemsOf, itemState, workingPros, type AgendaBlock, type BoardDay } from "./agenda-board";
import type { AgendaItem } from "./agenda-blocks";
import { NEUTRAL_TONE, type AgendaTone } from "./agenda-colors";
import { fromMinutes, toMinutes } from "./booking";
import { addDays, clampDay, dayName, dayTitle, diffDays, freeGaps, monthTitle, monthWeeks, rangeTitle, shiftMonth, WEEK_HEAD, weekdayOf, weekOf, windowOf } from "./calendar-grid";
import type { StoreZone } from "./store-zone";

/**
 * As quatro visões da agenda da loja (Dia, Semana, Mês e Lista): o endereço, o período que cada uma busca e o que vira
 * coluna, bloco ou linha. Puro: a página usa para buscar e a tela para desenhar.
 */
export const AGENDA_VIEWS = [
  { id: "dia", label: "Dia" },
  { id: "semana", label: "Semana" },
  { id: "mes", label: "Mês" },
  { id: "lista", label: "Lista" },
] as const;
export type AgendaViewId = (typeof AGENDA_VIEWS)[number]["id"];
export type AgendaPlace = { view: AgendaViewId; day: string };

/** dias da Semana no celular; no computador é a semana inteira */
export const PHONE_DAYS = 3;
export const LIST_DAYS = 14;
/** até onde dá para andar, para trás e para a frente */
const REACH = 365;

export const agendaLimits = (today: string) => ({ min: addDays(today, -REACH), max: addDays(today, REACH) });
const realDay = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && addDays(v, 0) === v;

/** O que o endereço pede. Sem `ver` (o endereço antigo só tinha `dia`), abre o Dia */
export function readAgendaView(sp: { ver?: string | string[]; dia?: string | string[] }, today: string): AgendaPlace {
  const { min, max } = agendaLimits(today);
  return {
    view: AGENDA_VIEWS.find((v) => v.id === sp.ver)?.id ?? "dia",
    day: realDay(sp.dia) && sp.dia >= min && sp.dia <= max ? sp.dia : today,
  };
}

export function agendaHref({ view, day, pro }: AgendaPlace & { pro: string | null }, today: string): string {
  const q = new URLSearchParams();
  if (view !== "dia") q.set("ver", view);
  if (day !== today) q.set("dia", day);
  if (pro) q.set("quem", pro);
  return `/painel/agenda${q.size ? `?${q}` : ""}`;
}

/** O que buscar no banco: nunca mais que 6 semanas. O Dia busca o mês dele, para os pontos do calendário */
export function viewRange(view: AgendaViewId, day: string): { from: string; days: number } {
  if (view === "lista") return { from: day, days: LIST_DAYS };
  if (view === "semana") {
    const week = weekOf(day);
    const last = [week[6], addDays(day, PHONE_DAYS - 1)].sort()[1];
    return { from: week[0], days: diffDays(week[0], last) + 1 };
  }
  const weeks = monthWeeks(day);
  return { from: weeks[0][0], days: weeks.length * 7 };
}

export const weekDays = (day: string, wide: boolean) => (wide ? weekOf(day) : windowOf(day, PHONE_DAYS));

/** Para onde vai a seta (null = passou de 1 ano) */
export function stepPeriod(view: AgendaViewId, day: string, dir: 1 | -1, wide: boolean, today: string): string | null {
  const to = view === "mes" ? shiftMonth(day, dir) : addDays(day, dir * (view === "dia" ? 1 : view === "lista" ? LIST_DAYS : wide ? 7 : PHONE_DAYS));
  const { min, max } = agendaLimits(today);
  const at = clampDay(to, min, max);
  return at === day ? null : at;
}

export function periodTitle(view: AgendaViewId, day: string, today: string, wide: boolean): string {
  if (view === "mes") return monthTitle(day);
  if (view === "semana") return rangeTitle(weekDays(day, wide));
  if (view === "lista") return rangeTitle(windowOf(day, LIST_DAYS));
  // curto, para caber em 340 px: "Amanhã, 29 de dez" ou "Qua, 30 de dez"
  const near = dayName(day, today);
  const [num, , month] = dayTitle(day).split(", ")[1].split(" ");
  return `${near === dayTitle(day) ? WEEK_HEAD[weekdayOf(day)].short : near}, ${num} de ${month.slice(0, 3)}`;
}

export const daysHave = (days: readonly BoardDay[], day: string) => days.find((d) => d.day === day);

/* ------------------------------ linha do tempo ----------------------------- */

/** Como desenhar: o relógio da loja, a cor de cada profissional e a da loja sem equipe */
export type Look = { now: Date; tz: StoreZone; tones: Record<string, AgendaTone>; plain: AgendaTone };
export type DayColumn = { id: string; pro: string | null; label: string; open: [number, number][] };

const byStart = (a: AgendaBlock, b: AgendaBlock) => a.start - b.start;
/** quem saiu do cadastro deixa a folga aqui, e ela não vale para ninguém */
const applies = (b: AgendaBlock, d: BoardDay, pro: string | null) => (b.proId === null ? true : pro ? b.proId === pro : !d.pros.length || d.pros.some((p) => p.id === b.proId));
/** Bloqueio com nome, de umas horas de um dia só: é um compromisso que a loja anotou, não uma folga */
export const isNote = (b: AgendaBlock) => Boolean(b.fixed) || (b.note !== "" && b.day === b.endDay && !(b.start === 0 && b.end === 1440));
/** O que o compromisso é: turma, aula de toda semana ou o que a loja anotou */
export const noteKind = (b: AgendaBlock) => (b.fixed ? (b.fixed.kind === "class" ? "Turma" : "Toda semana") : "Compromisso");
/** Os compromissos anotados do dia */
export const dayNotes = (d: BoardDay, pro: string | null) => d.blocks.filter((b) => isNote(b) && applies(b, d, pro));
/** A cor de quem atende. Com equipe, o que não tem profissional fica neutro: a cor da loja pode ser igual à de alguém */
export const toneFor = (look: Look, proId: string | null): AgendaTone => (proId !== null && look.tones[proId]) || (Object.keys(look.tones).length ? NEUTRAL_TONE : look.plain);
/** Altura da hora, em px: o atendimento mais curto (ou o passo da loja) precisa de 24 px para o nome caber sem empurrar o vizinho */
export function hourHeight(days: readonly BoardDay[]): number {
  const shortest = Math.min(...days.flatMap((d) => [d.step, ...d.items.map((i) => i.minutes)]));
  return Math.round(Math.min(144, Math.max(64, (24 * 60) / shortest)));
}
const wholeDay = (b: AgendaBlock, d: BoardDay) => d.open.length > 0 && d.open.every(([a, z]) => b.start <= a && b.end >= z);

/** Dia: uma coluna por pessoa que atende (ou que tem alguém marcado, compromisso ou turma mesmo de folga) */
export function dayColumns(d: BoardDay, pro: string | null): DayColumn[] {
  const store = (open: [number, number][]): DayColumn[] => [{ id: "loja", pro: null, label: "Agenda do dia", open }];
  if (!d.pros.length) return store(d.open);
  const on = workingPros(d, pro);
  const has = (id: string) => d.items.some((i) => i.proId === id) || dayNotes(d, id).some((b) => b.proId === id);
  const cols = d.pros
    .filter((p) => (!pro || p.id === pro) && (on.includes(p.id) || has(p.id)))
    .map((p) => ({ id: p.id, pro: p.id, label: p.name, open: on.includes(p.id) ? d.open : [] }));
  return cols.length ? cols : store([]);
}

function itemEvent(i: AgendaItem, columns: string[], look: Look, who: boolean): TimelineEvent {
  const s = itemState(i, look.now, look.tz);
  const start = toMinutes(i.time);
  return {
    id: i.id,
    columns,
    kind: "item",
    title: i.name,
    text: [who && i.proName, i.services].filter(Boolean).join(" · "),
    tone: toneFor(look, i.proId),
    start,
    end: Math.min(1440, start + i.minutes),
    state: s.tone,
    stateText: s.text,
  };
}
const blockEvent = (b: AgendaBlock, columns: string[], look: Look, back: boolean, text?: string): TimelineEvent => {
  const note = isNote(b);
  return { id: b.id, columns, kind: note ? "note" : "block", fixed: Boolean(b.fixed), back: back && !note, title: b.note || "Bloqueado", text: [text, b.fixed && noteKind(b)].filter(Boolean).join(" · ") || undefined, tone: note ? toneFor(look, b.proId) : NEUTRAL_TONE, start: b.start, end: b.end };
};

export function dayEvents(d: BoardDay, pro: string | null, look: Look): TimelineEvent[] {
  const cols = dayColumns(d, pro);
  const at = (id: string | null) => cols.filter((c) => id === null || c.pro === null || c.pro === id).map((c) => c.id);
  return [
    ...itemsOf(d.items, pro).map((i) => itemEvent(i, at(i.proId), look, false)),
    ...d.blocks.filter((b) => applies(b, d, pro)).map((b) => blockEvent(b, at(b.proId), look, true)),
  ].filter((e) => e.columns.length > 0);
}

/** Semana com a equipe toda: a folga de uma pessoa no dia inteiro é escrita no alto do dia ("Ana de folga") */
export function weekAway(d: BoardDay, pro: string | null): string[] {
  if (pro || d.pros.length < 2 || dayClosed(d, null)) return [];
  return d.pros.filter((p) => workingPros(d, p.id).length > 0 && dayClosed(d, p.id)).map((p) => p.name);
}

/** Semana: cada dia é uma coluna. O bloqueio de vários dias é um só, com todas as colunas dele */
export function weekEvents(days: readonly BoardDay[], pro: string | null, look: Look): TimelineEvent[] {
  const blocks = new Map<string, TimelineEvent & { columns: string[] }>();
  const out: TimelineEvent[] = [];
  for (const d of days) {
    const team = !pro && d.pros.length > 1;
    out.push(...itemsOf(d.items, pro).map((i) => itemEvent(i, [d.day], look, team)));
    const away = weekAway(d, pro);
    for (const b of d.blocks) {
      const name = d.pros.find((p) => p.id === b.proId)?.name;
      if (!applies(b, d, pro) || (team && name && away.includes(name) && wholeDay(b, d))) continue;
      const seen = blocks.get(b.id);
      if (seen) seen.columns.push(d.day);
      else blocks.set(b.id, { ...blockEvent(b, [], look, !team || !name, team ? name : undefined), columns: [d.day] });
    }
  }
  return [...out, ...blocks.values()];
}

/* ----------------------------------- mês ----------------------------------- */

/** O dia no calendário do mês, pequeno: vão até 42 deles para a tela */
export type MiniDay = { day: string; items: { t: string; n: string; p: string | null; done?: true; note?: true }[]; off: Record<string, string> };

const DONE = ["COMPLETED", "DONE", "MISSED"];
function offText(d: BoardDay, pro: string | null): string | null {
  if (!d.open.length) return "Fechado";
  if (!workingPros(d, pro).length) return pro ? "Folga" : "Fechado";
  return dayClosed(d, pro) ? "Folga" : null;
}

export function miniDay(d: BoardDay): MiniDay {
  const off: Record<string, string> = {};
  for (const id of [null, ...d.pros.map((p) => p.id)]) {
    const text = offText(d, id);
    if (text) off[id ?? ""] = text;
  }
  const first = (name: string) => name.trim().split(/[\s,;:]+/)[0];
  const items: MiniDay["items"] = [
    ...d.items.map((i) => ({ t: i.time, n: first(i.name), p: i.proId, ...(DONE.includes(i.status) && { done: true as const }) })),
    ...dayNotes(d, null).map((b) => ({ t: fromMinutes(b.start), n: first(b.note), p: b.proId, note: true as const })),
  ];
  return { day: d.day, off, items: items.sort((a, b) => a.t.localeCompare(b.t)) };
}
export const miniOff = (m: MiniDay, pro: string | null): string | null => m.off[pro ?? ""] ?? null;
export const miniItems = (m: MiniDay, pro: string | null) => (pro ? m.items.filter((i) => i.p === null || i.p === pro) : m.items);

/* ---------------------------------- lista ---------------------------------- */

export type ListRow = { at: number; item: AgendaItem; block: null } | { at: number; item: null; block: AgendaBlock };

/** Lista: os dias com alguém marcado ou com bloqueio. O de vários dias aparece uma vez, no primeiro dia da lista */
export function listDays(days: readonly BoardDay[], pro: string | null): { day: string; count: number; rows: ListRow[] }[] {
  const seen = new Set<string>();
  return days
    .map((d) => {
      const items = itemsOf(d.items, pro);
      const blocks = d.blocks.filter((b) => (pro ? applies(b, d, pro) : true) && !seen.has(b.id)).sort(byStart);
      blocks.forEach((b) => seen.add(b.id));
      const rows: ListRow[] = [
        ...items.map((item) => ({ at: toMinutes(item.time), item, block: null })),
        ...blocks.map((b) => ({ at: Math.max(b.start, d.open[0]?.[0] ?? 0), item: null, block: b })),
      ];
      return { day: d.day, count: items.length + dayNotes(d, pro).length, rows: rows.sort((a, b) => a.at - b.at) };
    })
    .filter((d) => d.rows.length > 0);
}

/* ----------------------------- novo compromisso ---------------------------- */

/** Os nomes de quem já está nessa hora com a mesma pessoa. `skip`: o próprio compromisso, quando ele está mudando */
export function clashes(d: BoardDay, b: Pick<AgendaBlock, "start" | "end" | "proId">, skip?: string): string[] {
  const meets = (start: number, end: number) => start < b.end && b.start < end;
  return [
    ...itemsOf(d.items, b.proId).filter((i) => !DONE.includes(i.status) && meets(toMinutes(i.time), toMinutes(i.time) + i.minutes)).map((i) => i.name),
    ...dayNotes(d, null).filter((n) => n.id !== skip && (b.proId === null || n.proId === null || n.proId === b.proId) && meets(n.start, n.end)).map((n) => n.note),
  ];
}

/** O primeiro horário livre do dia a partir de `after`, no passo da loja (null = não tem) */
export function suggestStart(d: BoardDay, pro: string | null, after: number): number | null {
  const from = Math.ceil(after / d.step) * d.step;
  const starts = workingPros(d, pro).flatMap((who) => {
    const busy = [
      ...itemsOf(d.items, who).map((i) => ({ start: toMinutes(i.time), end: toMinutes(i.time) + i.minutes })),
      ...d.blocks.filter((b) => b.proId === null || b.proId === who),
    ];
    return freeGaps(d.open, busy, from).slice(0, 1).map((g) => g.start);
  });
  return starts.length ? Math.min(...starts) : null;
}
