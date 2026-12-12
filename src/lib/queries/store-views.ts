import "server-only";

import { type EventSource } from "@/lib/constants";
import { trackEvent } from "@/lib/analytics";

/* Visitas às páginas de loja (sem robôs e sem contar de novo a mesma pessoa em 30 min) */

const VISIT_MS = 30 * 60_000;
const g = globalThis as unknown as { __rsViews?: Map<string, number> };
const views = (g.__rsViews ??= new Map());

const BOT_UA = /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse/i;

/**
 * Registra VIEW de forma idempotente por "visita" (mesmo visitante + loja em 30 min).
 * Ignora prefetch do roteador e robôs. Chame com os cabeçalhos lidos no render.
 */
export async function recordStoreView(
  storeId: string,
  source: EventSource,
  h: { ip: string; ua: string; prefetch: boolean; visitor?: string | null },
) {
  if (h.prefetch || !h.ua || BOT_UA.test(h.ua)) return;
  const key = `${h.visitor || `${h.ip}|${h.ua}`}|${storeId}`;
  const now = Date.now();
  const last = views.get(key);
  if (last && now - last < VISIT_MS) return;
  views.set(key, now);
  if (views.size > 20_000) {
    for (const [k, t] of views) if (now - t > VISIT_MS) views.delete(k);
  }
  await trackEvent(storeId, "VIEW", source);
}
