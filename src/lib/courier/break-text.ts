import type { StoreZone } from "@/lib/store-zone";

/** Pausa de quem entrega. A loja vê e continua podendo escolher a pessoa: nada é bloqueado */

export const BREAKS = [
  { key: "15", label: "15 minutos" },
  { key: "30", label: "30 minutos" },
  { key: "60", label: "1 hora" },
  { key: "open", label: "Até eu voltar", hint: "Acaba sozinha depois de 12 horas" },
] as const;
export type BreakKey = (typeof BREAKS)[number]["key"];
export const isBreakKey = (k: unknown): k is BreakKey => BREAKS.some((b) => b.key === k);

export type Break = { until: Date; /** sem hora para voltar: `until` é só o limite */ open: boolean };

export const breakEnd = (key: BreakKey, now: Date) => new Date(now.getTime() + (key === "open" ? 12 * 60 : Number(key)) * 60_000);

/** "em pausa até 14:30"; null = não está em pausa */
export function breakText(b: Break | null | undefined, tz: StoreZone, now: Date): string | null {
  if (!b || b.until <= now) return null;
  return b.open ? "em pausa" : `em pausa até ${b.until.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: tz })}`;
}
