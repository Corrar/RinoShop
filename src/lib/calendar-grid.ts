/**
 * Contas do calendário (mês, semana e linha do tempo). Puro, para a tela e o servidor: os dias andam em texto
 * "AAAA-MM-DD" e as horas em minutos do dia, sempre no relógio da LOJA. Nada aqui lê o fuso do aparelho: quem chama
 * manda o "hoje" pronto (slotDay e minutesNow, em preferred-slot.ts).
 */
export const DAY_MINUTES = 1440;

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
/** cabeçalho das colunas, domingo primeiro */
export const WEEK_HEAD = [
  { short: "Dom", letter: "D", long: "domingo" },
  { short: "Seg", letter: "S", long: "segunda" },
  { short: "Ter", letter: "T", long: "terça" },
  { short: "Qua", letter: "Q", long: "quarta" },
  { short: "Qui", letter: "Q", long: "quinta" },
  { short: "Sex", letter: "S", long: "sexta" },
  { short: "Sáb", letter: "S", long: "sábado" },
] as const;

const utc = (day: string) => new Date(`${day}T12:00:00Z`);
const key = (d: Date) => d.toISOString().slice(0, 10);
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const num = (day: string) => Number(day.slice(8, 10));
const monthIndex = (day: string) => Number(day.slice(5, 7)) - 1;

/* ----------------------------------- dias ---------------------------------- */

export function addDays(day: string, n: number): string {
  const d = utc(day);
  d.setUTCDate(d.getUTCDate() + n);
  return key(d);
}
export const diffDays = (from: string, to: string) => Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000);
/** 0 = domingo */
export const weekdayOf = (day: string) => utc(day).getUTCDay();
export const sameMonth = (a: string, b: string) => a.slice(0, 7) === b.slice(0, 7);
export const monthStart = (day: string) => `${day.slice(0, 7)}-01`;

/** O mesmo dia `n` meses depois; 31 de janeiro + 1 = 28 de fevereiro */
export function shiftMonth(day: string, n: number): string {
  const d = utc(monthStart(day));
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(num(day), last));
  return key(d);
}

export const clampDay = (day: string, min?: string, max?: string) => (min && day < min ? min : max && day > max ? max : day);

/* ------------------------------- mês e semana ------------------------------ */

/** Os `n` dias a partir de `day` */
export const windowOf = (day: string, n: number): string[] => Array.from({ length: n }, (_, i) => addDays(day, i));
/** A semana do dia, de domingo a sábado */
export const weekOf = (day: string): string[] => windowOf(addDays(day, -weekdayOf(day)), 7);
/** As semanas do mês do dia (4 a 6), completas com os dias dos meses vizinhos */
export function monthWeeks(day: string): string[][] {
  const out: string[][] = [];
  for (let w = weekOf(monthStart(day)); !out.length || sameMonth(w[0], day); w = windowOf(addDays(w[0], 7), 7)) out.push(w);
  return out;
}

export type DayLimits = { min?: string; max?: string };
/** Para onde vão as setas do mês ou da semana (null = passou do limite) */
export function viewSteps(view: string, unit: "month" | "week", { min, max }: DayLimits): { prev: string | null; next: string | null } {
  const from = unit === "month" ? monthStart(view) : weekOf(view)[0];
  const next = unit === "month" ? shiftMonth(from, 1) : addDays(from, 7);
  const prev = unit === "month" ? shiftMonth(from, -1) : addDays(from, -7);
  return { prev: min && from <= min ? null : clampDay(prev, min, max), next: max && next > max ? null : clampDay(next, min, max) };
}

/** O dia para onde a tecla leva o foco (null = não é tecla do calendário). Shift + Page anda um ano */
export function stepView(day: string, pressed: string, shift = false): string | null {
  switch (pressed) {
    case "ArrowLeft":
      return addDays(day, -1);
    case "ArrowRight":
      return addDays(day, 1);
    case "ArrowUp":
      return addDays(day, -7);
    case "ArrowDown":
      return addDays(day, 7);
    case "Home":
      return weekOf(day)[0];
    case "End":
      return weekOf(day)[6];
    case "PageUp":
      return shiftMonth(day, shift ? -12 : -1);
    case "PageDown":
      return shiftMonth(day, shift ? 12 : 1);
    default:
      return null;
  }
}

/* ---------------------------------- textos --------------------------------- */

/** "Dezembro de 2026" */
export const monthTitle = (day: string) => `${upper(MONTHS[monthIndex(day)])} de ${day.slice(0, 4)}`;
/** "Quarta, 30 de dezembro" */
export const dayTitle = (day: string) => `${upper(WEEKDAYS[weekdayOf(day)])}, ${num(day)} de ${MONTHS[monthIndex(day)]}`;
/** "Hoje", "Amanhã", "Ontem" ou "Quarta, 30 de dezembro" */
export function dayName(day: string, today: string): string {
  const n = diffDays(today, day);
  return n === 0 ? "Hoje" : n === 1 ? "Amanhã" : n === -1 ? "Ontem" : dayTitle(day);
}
/** "28 a 30 de dezembro" ou "31 de dez a 1 de jan" */
export function rangeTitle(days: readonly string[]): string {
  const [a, b] = [days[0], days[days.length - 1]];
  if (a === b) return dayTitle(a);
  if (sameMonth(a, b)) return `${num(a)} a ${num(b)} de ${MONTHS[monthIndex(a)]}`;
  const short = (d: string) => `${num(d)} de ${MONTHS[monthIndex(d)].slice(0, 3)}`;
  return `${short(a)} a ${short(b)}`;
}
/** "45 min", "1h", "1h30" */
export function spanText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m} min` : m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

const PARTS = [
  { id: "MORNING", label: "Manhã", until: "12:00" },
  { id: "AFTERNOON", label: "Tarde", until: "18:00" },
  { id: "EVENING", label: "Noite", until: "99" },
] as const;
export type DayPart = { id: (typeof PARTS)[number]["id"]; label: string; times: string[] };
/** Horários "HH:MM" separados em Manhã, Tarde e Noite (parte vazia não aparece) */
export const partsOfDay = (times: readonly string[]): DayPart[] =>
  PARTS.map(({ id, label, until }, i) => ({ id, label, times: times.filter((t) => t < until && (i === 0 || t >= PARTS[i - 1].until)) })).filter((p) => p.times.length > 0);

/* ------------------------------ linha do tempo ----------------------------- */

export type Span = { start: number; end: number };
export type Placed<T> = {
  item: T;
  /** minutos do dia: quem desenha multiplica pela altura da hora */
  top: number;
  height: number;
  /** coluna (de 0) e em quantas a largura foi dividida */
  col: number;
  cols: number;
};

/** Põe os blocos do dia lado a lado quando se cruzam. `min`: altura mínima, em minutos, para o texto caber */
export function layoutDay<T extends Span>(items: readonly T[], min = 0): Placed<T>[] {
  const list = [...items]
    .map((item) => {
      const height = Math.max(Math.min(item.end, DAY_MINUTES) - item.start, min);
      return { item, top: Math.max(0, Math.min(item.start, DAY_MINUTES - height)), height, col: 0, cols: 1 };
    })
    .sort((a, b) => a.top - b.top || b.height - a.height);
  let group: Placed<T>[] = [];
  /** até onde vai o último de cada coluna do grupo */
  let ends: number[] = [];
  const close = () => {
    for (const p of group) p.cols = ends.length;
    group = [];
    ends = [];
  };
  for (const p of list) {
    if (group.length && p.top >= Math.max(...ends)) close();
    const free = ends.findIndex((end) => end <= p.top);
    p.col = free < 0 ? ends.length : free;
    ends[p.col] = p.top + p.height;
    group.push(p);
  }
  close();
  return list;
}

const floorHour = (m: number) => Math.floor(m / 60) * 60;
const ceilHour = (m: number) => Math.ceil(m / 60) * 60;

/** Da primeira à última hora que a linha do tempo mostra: o funcionamento e o que foi marcado fora dele */
export function hourWindow(open: readonly (readonly [number, number])[], spans: readonly Span[] = []): { from: number; to: number } {
  // bloqueio "até 24:00" ou "desde 0:00" não abre a madrugada
  const starts = [...open.map((o) => o[0]), ...spans.filter((s) => s.start > 0).map((s) => s.start)];
  const ends = [...open.map((o) => o[1]), ...spans.filter((s) => s.end < DAY_MINUTES).map((s) => s.end)];
  const from = starts.length ? floorHour(Math.min(...starts)) : 480;
  const to = ends.length ? ceilHour(Math.max(...ends)) : 1080;
  return { from, to: Math.min(DAY_MINUTES, Math.max(to, from + 60)) };
}

/** bloqueio mais comprido que isto não puxa a tela para trás */
const LONG = 240;
/** loja 24 horas: sem ninguém de madrugada, o dia abre daqui */
const MORNING = 480;
const halfBefore = (m: number) => Math.max(0, Math.floor((m - 30) / 30) * 30);

/**
 * O minuto que a grade mostra no alto ao abrir. Hoje (`now`): logo antes de agora, com quem está sendo atendido inteiro
 * à vista. Outro dia: logo antes do primeiro compromisso; sem nenhum, a abertura (`opens`)
 */
export function openMinute(spans: readonly Span[], opens: number, now: number | null): number {
  if (now !== null) return halfBefore(Math.min(now, ...spans.filter((s) => s.start <= now && now < s.end && s.end - s.start <= LONG).map((s) => s.start)));
  const first = Math.min(...spans.filter((s) => s.start > 0).map((s) => s.start));
  return Number.isFinite(first) ? halfBefore(first) : opens < 360 ? MORNING : opens;
}

/** Os vãos livres dentro do funcionamento, a partir de `after` (hoje: o minuto de agora) */
export function freeGaps(open: readonly (readonly [number, number])[], busy: readonly Span[], after = 0): Span[] {
  const taken = [...busy].sort((a, b) => a.start - b.start);
  const out: Span[] = [];
  for (const [a, b] of open) {
    let at = Math.max(a, after);
    for (const s of taken) {
      if (s.end <= at || s.start >= b) continue;
      if (s.start > at) out.push({ start: at, end: s.start });
      at = Math.max(at, s.end);
    }
    if (at < b) out.push({ start: at, end: b });
  }
  return out;
}

/** O toque no minuto `at` vira um horário no passo da loja, sem sair do vão */
export function gapAt(gap: Span, at: number, step: number, minutes = 60): Span {
  const start = Math.min(Math.max(Math.floor(at / step) * step, gap.start), gap.end - 1);
  return { start, end: Math.min(start + minutes, gap.end) };
}
