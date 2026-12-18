"use client";

import type { EventSource, EventType } from "@/lib/constants";

export type TrackPayload = {
  storeId: string;
  // VIEW vem da página do servidor; PRODUCT_ORDER e KIT_SHARE só o servidor grava
  type: Exclude<EventType, "VIEW" | "PRODUCT_ORDER" | "KIT_SHARE">;
  source?: EventSource;
  refId?: string | null;
};

/**
 * Envia um evento de métrica sem bloquear a navegação (sendBeacon sobrevive
 * à troca de página / abertura de app externo). Nunca lança erro.
 */
export function track(payload: TrackPayload) {
  try {
    const body = JSON.stringify({ source: "DIRECT", ...payload });
    if (typeof navigator !== "undefined" && navigator.sendBeacon) {
      const ok = navigator.sendBeacon("/api/track", new Blob([body], { type: "application/json" }));
      if (ok) return;
    }
    void fetch("/api/track", {
      method: "POST",
      body,
      keepalive: true,
      headers: { "Content-Type": "application/json" },
    }).catch(() => {});
  } catch {
    /* métricas nunca quebram a interface */
  }
}

/** Impressão de anúncio no máximo uma vez por sessão do navegador */
export function trackImpressionOnce(storeId: string, promotionId: string, source: EventSource) {
  try {
    const key = `rs_imp_${promotionId}`;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
  } catch {
    /* modo privado: segue sem dedupe local (o servidor também deduplica) */
  }
  track({ storeId, type: "AD_IMPRESSION", source, refId: promotionId });
}
