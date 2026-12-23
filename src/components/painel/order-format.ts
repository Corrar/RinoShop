import type { StoreZone } from "@/lib/store-zone";
import { date } from "@/lib/format";
import type { OrderPixView } from "@/lib/order-pix";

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
  // pedido de ontem ou mais velho: "há 82h59" não diz nada, a data diz
  const days = Math.floor(h / 24);
  return days === 1 ? `ontem, ${hhmm(iso, tz)}` : `${date(iso, { day: "2-digit", month: "2-digit", timeZone: tz })}, ${hhmm(iso, tz)}`;
}
export const hhmm = (iso: string | null, tz: StoreZone) => (iso ? date(iso, { hour: "2-digit", minute: "2-digit", timeZone: tz }) : "");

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
