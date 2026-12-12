import { date } from "@/lib/format";

/* Formatos compartilhados pelo quadro e pelo diálogo de pedidos */

export const ETAS = [15, 30, 45, 60];
export const PAY: Record<string, string> = { PIX: "Pix", CARD: "Cartão", CASH: "Dinheiro" };
export const minutesSince = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
export function ago(iso: string, now: number) {
  const m = minutesSince(iso, now);
  if (m < 1) return "agora";
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  return `há ${h}h${m % 60 ? String(m % 60).padStart(2, "0") : ""}`;
}
export const hhmm = (iso: string | null) => (iso ? date(iso, { hour: "2-digit", minute: "2-digit" }) : "");
