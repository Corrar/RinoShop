import type { StoreZone } from "@/lib/store-zone";
import { lineMinutes } from "@/lib/booking";
import type { ChosenOption } from "@/lib/cart";
import { localDayKey } from "@/lib/dates";
import { isPayWay, payChangeText, type BoardPayChange } from "@/lib/door-payment-text";
import { date } from "@/lib/format";
import { orderedMonths } from "@/lib/monthly";
import type { OrderPixView } from "@/lib/order-pix";
import { durationText } from "@/lib/service-questions";

/* Formatos compartilhados pelo quadro e pelo diálogo de pedidos */

export const ETAS = [15, 30, 45, 60];
export const PAY: Record<string, string> = { PIX: "Pix", CARD: "Cartão", CASH: "Dinheiro" };
export const minutesSince = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
export function ago(iso: string, now: number, tz: StoreZone) {
  const m = minutesSince(iso, now);
  if (m < 1) return "agora";
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `há ${h}h${m % 60 ? String(m % 60).padStart(2, "0") : ""}`;
  // pedido de ontem ou mais velho: "há 82h59" não diz nada, a data diz. "Ontem" é o dia no calendário, não 24 horas atrás
  const yesterday = localDayKey(new Date(iso), tz) === localDayKey(new Date(now - 86_400_000), tz);
  return `${yesterday ? "ontem" : date(iso, { day: "2-digit", month: "2-digit", timeZone: tz })}, ${hhmm(iso, tz)}`;
}
export const hhmm = (iso: string | null, tz: StoreZone) => (iso ? date(iso, { hour: "2-digit", minute: "2-digit", timeZone: tz }) : "");

/** O tempo do serviço no pedido. Por mês, "Duração" já são os meses: o tempo é de cada consulta. `one`: a palavra do ramo */
export function itemTimeText(it: Parameters<typeof lineMinutes>[0] & { options: readonly ChosenOption[] }, one: string): string | null {
  if (!it.durationMin) return null;
  return `${orderedMonths(it) ? `Cada ${one}` : "Duração"}: ${durationText(lineMinutes(it)).replace("≈ ", "")}`;
}

/** Selo do Pix da loja no pedido (null = pedido sem Pix pelo app) */
export function pixBadge(pix: OrderPixView | null): string | null {
  if (!pix) return null;
  switch (pix.state) {
    case "CLAIMED":
      return "Cliente avisou que pagou";
    case "PAID":
      return "Pix recebido";
    case "CANCELLED":
      return "Conferir devolução do Pix";
    default:
      return "Pix pelo app";
  }
}

/** "Mudou de dinheiro para Pix, por João às 18:20": o cliente pagou de outro jeito na porta (null = não mudou) */
export function payChangedText(o: { payment: string | null; payChange?: BoardPayChange | null; tz: StoreZone }, now: number): string | null {
  if (!o.payChange || !isPayWay(o.payment)) return null;
  const { from, by, at } = o.payChange;
  const day = localDayKey(new Date(at), o.tz) === localDayKey(new Date(now), o.tz) ? "" : `em ${date(at, { day: "2-digit", month: "2-digit", timeZone: o.tz })} `;
  return `Mudou ${payChangeText(from, o.payment)}, ${by === "o entregador" ? "pelo entregador" : `por ${by}`} ${day}às ${hhmm(at, o.tz)}`;
}

/** Entregue com um Pix que a loja ainda não confirmou. Na porta o cliente quase nunca avisa que pagou: a troca para Pix já conta */
export const pixToCheck = (o: { status: string; payChange?: unknown; pix?: { state: string } | null }) =>
  o.status === "COMPLETED" && (o.pix?.state === "CLAIMED" || (o.pix?.state === "PAY" && Boolean(o.payChange)));

/** "3 concluídos · 1 cancelado · 1 Pix para conferir" (parte zerada não aparece) */
export function doneSummary(done: readonly { status: string; payChange?: unknown; pix?: { state: string } | null }[]): string {
  const part = (status: string, one: string, many: string) => {
    const n = done.filter((o) => o.status === status).length;
    return n ? `${n} ${n === 1 ? one : many}` : null;
  };
  const toCheck = done.filter((o) => pixToCheck(o) || o.pix?.state === "CLAIMED").length;
  return [part("COMPLETED", "concluído", "concluídos"), part("CANCELLED", "cancelado", "cancelados"), toCheck > 0 && `${toCheck} Pix para conferir`].filter(Boolean).join(" · ");
}

/** Quantos pedidos o Histórico mostra de uma vez */
export const HISTORY_LIMIT = 100;

/** Embaixo da lista cheia: sem isso, ela para no 100º pedido e parece que acabou */
export function historyLimitNote(count: number, q: string): string | null {
  if (count < HISTORY_LIMIT) return null;
  return q.trim()
    ? `Mostrando os ${HISTORY_LIMIT} mais recentes. Escreva mais do nome ou o número para achar o seu.`
    : `Aqui ficam os ${HISTORY_LIMIT} pedidos mais recentes. Para achar um mais antigo, busque pelo número, nome ou telefone do cliente.`;
}
