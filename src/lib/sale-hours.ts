import { zonedClock } from "./hours";
import { DEFAULT_ZONE, type StoreZone } from "./store-zone";

/**
 * Produto vendido só em alguns dias ou horários (almoço executivo, café da manhã, rodízio de quinta).
 * A hora que vale é a do pedido: agora, ou a hora marcada quando o pedido é agendado.
 * Regras puras, usadas igual na página da loja e no servidor.
 */
export type SaleWindow = {
  /** 0 = domingo … 6 = sábado, em ordem e sem repetir */
  days: number[];
  /** "HH:MM"; from igual a to = o dia todo; to menor que from = passa da meia-noite */
  from: string;
  to: string;
};

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** "O dia todo" é 00:00 a 00:00. Outro começo igual ao fim é alguém no meio da troca do horário */
export const isAllDay = (w: Pick<SaleWindow, "from" | "to">) => w.from === "00:00" && w.to === "00:00";

/** Por que o horário que a tela mandou não pode ser salvo (null = pode, ou não veio horário) */
export function saleHoursError(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") return null;
  const w = raw as Partial<SaleWindow>;
  if (!w.days?.length) return "Escolha pelo menos um dia de venda, ou desligue o horário próprio.";
  if (w.from && w.to && w.from === w.to && !isAllDay({ from: w.from, to: w.to })) return "O fim precisa ser diferente do começo.";
  return null;
}

/** null = vende sempre (sem regra, regra quebrada ou regra que cobre tudo) */
export function parseSaleHours(raw: unknown): SaleWindow | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const days = [...new Set(Array.isArray(o.days) ? o.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6) : [])].sort((a, b) => a - b);
  if (!days.length) return null;
  const ok = typeof o.from === "string" && TIME.test(o.from) && typeof o.to === "string" && TIME.test(o.to);
  const from = ok ? (o.from as string) : "00:00";
  const to = ok ? (o.to as string) : "00:00";
  return days.length === 7 && from === to ? null : { days, from: from === to ? "00:00" : from, to: from === to ? "00:00" : to };
}

function inWindow(w: SaleWindow, at: Date, tz: StoreZone = DEFAULT_ZONE): boolean {
  const { day, minutes } = zonedClock(at, tz);
  const [a, b] = [min(w.from), min(w.to)];
  if (a === b) return w.days.includes(day);
  if (a < b) return w.days.includes(day) && minutes >= a && minutes < b;
  // passa da meia-noite: a madrugada pertence ao dia anterior
  return (w.days.includes(day) && minutes >= a) || (w.days.includes((day + 6) % 7) && minutes < b);
}

/** À venda neste momento? Combo tem a regra dele e a de cada item: todas precisam valer */
export const onSaleAt = (windows: readonly SaleWindow[] | undefined, at: Date, tz: StoreZone = DEFAULT_ZONE) => (windows ?? []).every((w) => inWindow(w, at, tz));

const NAMES = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

function daysText(days: number[]): string {
  if (days.length === 7) return "todos os dias";
  // a semana começa na segunda: "sexta a domingo" é seguido
  const week = [1, 2, 3, 4, 5, 6, 0].filter((d) => days.includes(d));
  const pos = week.map((d) => (d + 6) % 7);
  if (week.length > 2 && pos.every((p, i) => i === 0 || p === pos[i - 1] + 1)) return `${NAMES[week[0]]} a ${NAMES[week[week.length - 1]]}`;
  const names = week.map((d) => NAMES[d]);
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;
}

/** "segunda a sexta, das 11:00 às 14:00" */
export const saleWindowText = (w: SaleWindow) => (w.from === w.to ? daysText(w.days) : `${daysText(w.days)}, das ${w.from} às ${w.to}`);

/** Texto de quando o produto é vendido (combo: junta as regras diferentes); null = sempre */
export function saleText(windows: readonly SaleWindow[] | undefined): string | null {
  const all = [...new Set((windows ?? []).map(saleWindowText))];
  return all.length ? all.join(" e ") : null;
}
