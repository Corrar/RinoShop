import { DEFAULT_ZONE, type StoreZone } from "./store-zone";
import { date } from "./format";

/**
 * Sob encomenda: a loja não tem o item parado; quando o pedido chega, ela pede ao
 * fornecedor (ou produz) e avisa quando ficar pronto. O prazo é em dias corridos,
 * contados a partir do aceite da loja.
 */

/** Prazos oferecidos no cadastro do produto e no aceite do pedido */
export const LEAD_DAY_OPTIONS = [1, 2, 3, 5, 7, 10, 15, 20, 30] as const;
export const LEAD_DAYS_MAX = 60;
export const MINUTES_PER_DAY = 1440;

/** Previsão gravada em minutos (etaMinutes): o aceite da encomenda manda dias × 1440 */
export const ETA_MAX_MINUTES = LEAD_DAYS_MAX * MINUTES_PER_DAY;

/** Dias válidos (1–60) ou null para pronta entrega */
export function cleanLeadDays(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : Number.NaN;
  if (!Number.isInteger(n) || n < 1) return null;
  return Math.min(n, LEAD_DAYS_MAX);
}

/** "1 dia" | "5 dias" */
export const daysText = (d: number) => (d === 1 ? "1 dia" : `${d} dias`);

/** Selo curto do produto: "Sob encomenda · até 5 dias" */
export const leadBadge = (d: number) => `Sob encomenda · até ${daysText(d)}`;

/** Maior prazo entre os itens (null = nada sob encomenda) */
export function orderLeadDays(items: { leadDays?: number | null }[]): number | null {
  let max = 0;
  for (const i of items) if (i.leadDays && i.leadDays > max) max = i.leadDays;
  return max || null;
}

/** Pedido só com itens sob encomenda: pode ser feito com a loja fechada (ela confirma quando abrir) */
export function allMadeToOrder(items: { leadDays?: number | null }[]): boolean {
  return items.length > 0 && items.every((i) => Boolean(i.leadDays));
}

/** Opções de prazo no aceite: o prazo do produto e os vizinhos (a loja pode ajustar) */
export function acceptDayChoices(leadDays: number): number[] {
  const all = [...new Set([...LEAD_DAY_OPTIONS, leadDays])].sort((a, b) => a - b);
  const i = all.indexOf(leadDays);
  const start = Math.max(0, Math.min(i - 1, all.length - 4));
  return all.slice(start, start + 4);
}

/** Previsão é em dias (encomenda) quando passa de um dia */
export const isDaysEta = (minutes: number | null | undefined) => (minutes ?? 0) >= MINUTES_PER_DAY;

/** Data prevista: aceite + previsão */
export function etaDate(acceptedAt: Date | string | null | undefined, minutes: number | null | undefined): Date | null {
  if (!acceptedAt || !minutes) return null;
  return new Date(new Date(acceptedAt).getTime() + minutes * 60_000);
}

/** "cerca de 30 min" | "até 18/12" (no fuso da loja) */
export function etaText(acceptedAt: Date | string | null | undefined, minutes: number | null | undefined, tz: StoreZone = DEFAULT_ZONE): string | null {
  if (!minutes) return null;
  if (!isDaysEta(minutes)) return `cerca de ${minutes} min`;
  const when = etaDate(acceptedAt ?? new Date(), minutes);
  return when ? `até ${date(when, { day: "2-digit", month: "2-digit", timeZone: tz })}` : null;
}
