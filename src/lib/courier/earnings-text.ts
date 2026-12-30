import type { StoreZone } from "@/lib/store-zone";
import type { CareKind } from "./bike-text";
import { dayText, isDayKey } from "./rules";

/** Ganhos e gastos do motoboy: tipos, rótulos e contas de calendário, sem servidor (a tela usa) */

export const PERIODS = ["dia", "semana", "mes"] as const;
export type Period = (typeof PERIODS)[number];
export const PERIOD_LABEL: Record<Period, string> = { dia: "Dia", semana: "Semana", mes: "Mês" };
export const isPeriod = (p: unknown): p is Period => PERIODS.some((x) => x === p);

/** Dias "AAAA-MM-DD", com as pontas dentro. `prev` e `next`: um dia do período vizinho, para usar como `ref` */
export type PeriodRange = { from: string; to: string; prev: string; next: string; label: string };

export const ENTRY_KINDS = { FUEL: "Gasolina", MAINTENANCE: "Manutenção", OTHER: "Outros gastos", INCOME: "Ganho por fora" } as const;
export type EntryKind = keyof typeof ENTRY_KINDS;
export const isEntryKind = (k: unknown): k is EntryKind => typeof k === "string" && Object.hasOwn(ENTRY_KINDS, k);

/** só pega erro de digitação */
export const ENTRY_MAX_CENTS = 1_000_000;
export const ENTRY_NOTE_MAX = 120;
export const ENTRIES_PER_DAY = 30;

export type EntryInput = { kind: EntryKind; cents: number; day: string; note?: string; /** km da moto; só em FUEL e MAINTENANCE */ km?: number | null; /** o que foi feito, só ao criar uma MAINTENANCE: recomeça o lembrete da moto */ care?: CareKind | null };
export const hasKm = (kind: EntryKind) => kind === "FUEL" || kind === "MAINTENANCE";

/** `cents` é sempre positivo; em ENTRY, só INCOME soma */
export type EarningLine =
  | { type: "ENTRY"; id: string; day: string; cents: number; kind: EntryKind; note: string; km?: number }
  /** a pessoa tocou em "Recebi". `day`: quando recebeu; `workDay`: o dia do trabalho. `cancelFee`: a loja desmarcou em cima da hora */
  | { type: "RECEIVED"; id: string; day: string; cents: number; inssCents: number; store: string; dealId: string; workDay: string; cancelFee: boolean };

/** Valor fechado com a loja que a pessoa ainda não confirmou. NÃO entra no lucro */
export type DueLine = {
  id: string; dealId: string; store: string; cents: number; inssCents: number; workDay: string; cancelFee: boolean;
  /** último dia do prazo combinado */
  dueDay: string;
  /** passou do prazo, e a loja não marcou que pagou (ou a pessoa avisou que não recebeu) */
  late: boolean;
  /** a loja marcou que pagou: falta a pessoa confirmar (STORE_SAYS_PAID) */
  storeSaysPaid: boolean;
  /** a pessoa já avisou "Ainda não recebi" */
  complained: boolean;
};
export const STORE_SAYS_PAID = "A loja marcou que pagou. Recebeu? Confirme no combinado.";

export type EarningsView = {
  period: Period;
  range: PeriodRange;
  /** hoje no relógio da cidade da pessoa: data máxima da anotação */
  today: string;
  /** a primeira data que uma anotação aceita */
  firstDay: string;
  tz: StoreZone;
  /** no período: confirmado pela pessoa, já sem o INSS */
  receivedCents: number;
  /** no período: "Ganho por fora" anotado */
  incomeCents: number;
  /** no período: gastos anotados */
  expenseCents: number;
  byKind: Record<EntryKind, number>;
  /** receivedCents + incomeCents - expenseCents. Pode ser negativo. Nunca inclui o que falta receber */
  profitCents: number;
  /** HOJE, de qualquer data e não só do período: tudo o que falta receber (inclui lateCents) */
  dueCents: number;
  /** a parte de dueCents que venceu */
  lateCents: number;
  /** as linhas de dueCents, a que vence primeiro no alto */
  due: DueLine[];
  /** dias já trabalhados, de qualquer data, ainda sem acerto fechado: não têm valor certo e ficam fora de tudo acima */
  toSettle: number;
  /** entregas concluídas pelo app no período. Só um registro: nunca mostrar como meta, comparação ou prêmio */
  deliveries: number;
  /** recebidos e anotações do período, do mais novo para o mais antigo */
  lines: EarningLine[];
};

const DAY_MS = 86_400_000;
const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** "AAAA-MM-DD" mais n dias */
export const addDays = (key: string, n: number): string => new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/** Semana de segunda a domingo. `ref`: qualquer dia do período, já conferido */
export function periodRange(period: Period, ref: string): PeriodRange {
  if (!isDayKey(ref)) throw new Error("Data inválida.");
  const weekday = new Date(`${ref}T00:00:00Z`).getUTCDay();
  if (period === "dia") return { from: ref, to: ref, prev: addDays(ref, -1), next: addDays(ref, 1), label: `${WEEKDAYS[weekday]}, ${dayText(ref)}` };
  if (period === "semana") {
    const from = addDays(ref, -((weekday + 6) % 7)), to = addDays(from, 6);
    const start = from.slice(0, 4) === to.slice(0, 4) ? dayText(from).slice(0, 5) : dayText(from);
    return { from, to, prev: addDays(from, -7), next: addDays(from, 7), label: `${start} a ${dayText(to)}` };
  }
  const from = `${ref.slice(0, 7)}-01`;
  const next = `${addDays(from, 31).slice(0, 7)}-01`;
  return { from, to: addDays(next, -1), prev: `${addDays(from, -1).slice(0, 7)}-01`, next, label: `${MONTHS[Number(ref.slice(5, 7)) - 1]} de ${ref.slice(0, 4)}` };
}
