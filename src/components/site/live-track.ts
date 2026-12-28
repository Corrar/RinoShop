"use client";

import { useEffect, useState } from "react";
import type { TrackAnswer, TrackSpot } from "@/lib/track-text";

/* A última posição de quem entrega, buscada à parte enquanto o mapa está na tela */

/** entre duas buscas */
export const TRACK_EVERY_MS = 5_000;
const MAX_WAIT_MS = 60_000;
/** resposta que não chega não pode prender a próxima busca */
const GIVE_UP_MS = 10_000;
/** mais nova que isto, a posição é "ao vivo": cabe a moto parada, que manda de 15 em 15 s */
export const LIVE_MS = 40_000;

/** `at`: hora do servidor na resposta; `skew`: quanto somar ao relógio do aparelho para dar a dele, em ms */
export type LiveTrack = { spot: TrackSpot | null; at: string; skew: number };

export const isLive = (iso: string, now: number) => now - Date.parse(iso) < LIVE_MS;

/**
 * O ponto da busca. O do pedido chega em outro ritmo, e misturar os dois faria a moto andar aos trancos: só vale se a
 * busca ficou para trás. Desligou: some na hora, mesmo que o pedido na tela ainda tenha o antigo.
 */
export function pickSpot(order: TrackSpot | null, live: LiveTrack | null): TrackSpot | null {
  if (!order || !live) return order;
  const ahead = Date.parse(order.at) - Date.parse(live.spot?.at ?? live.at);
  return ahead > (live.spot ? 2 * TRACK_EVERY_MS : 0) ? order : live.spot;
}

/** Busca de 5 em 5 s, só com a tela à vista; a cada falha espera o dobro, até 1 min. Devolve como parar */
export function trackPoller(url: string, onTrack: (t: LiveTrack) => void): () => void {
  let gone = false;
  let busy = false;
  let fails = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const shown = () => document.visibilityState === "visible";
  async function tick() {
    clearTimeout(timer);
    if (gone || busy || !shown()) return;
    busy = true;
    try {
      const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(GIVE_UP_MS) });
      if (!r.ok) throw new Error("resposta");
      const { track, now } = (await r.json()) as TrackAnswer;
      fails = 0;
      if (!gone) onTrack({ spot: track?.spot ?? null, at: now, skew: Date.parse(now) - Date.now() });
    } catch {
      // fica a última posição, que vai envelhecendo no texto
      fails++;
    }
    busy = false;
    if (!gone && shown()) timer = setTimeout(tick, Math.min(MAX_WAIT_MS, TRACK_EVERY_MS * 2 ** Math.min(fails, 5)));
  }
  const look = () => (shown() ? void tick() : clearTimeout(timer));
  document.addEventListener("visibilitychange", look);
  window.addEventListener("online", tick);
  void tick();
  return () => {
    gone = true;
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", look);
    window.removeEventListener("online", tick);
  };
}

export function useLiveTrack(url: string): LiveTrack | null {
  const [live, setLive] = useState<{ url: string; track: LiveTrack } | null>(null);
  useEffect(() => trackPoller(url, (track) => setLive({ url, track })), [url]);
  return live?.url === url ? live.track : null;
}
