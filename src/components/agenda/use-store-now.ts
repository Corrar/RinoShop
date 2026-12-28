"use client";

import { useEffect, useState } from "react";
import { minutesNow, slotDay } from "@/lib/preferred-slot";
import type { StoreZone } from "@/lib/store-zone";

export type StoreNow = { day: string; minute: number };
const MINUTE = 60_000;

/** O relógio da tela, de minuto em minuto. Começa no `iso` do servidor (sem piscar). Para lojas de fusos diferentes juntas */
export function useNow(iso: string): Date {
  const [at, setAt] = useState(() => Math.floor(Date.parse(iso) / MINUTE));
  useEffect(() => {
    // mesmo minuto: o React não redesenha nada
    const tick = () => setAt(Math.floor(Date.now() / MINUTE));
    const timer = setInterval(tick, 15_000);
    // celular que ficou no bolso: acerta ao voltar
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return new Date(at * MINUTE);
}

/** O dia e o minuto de agora no relógio da LOJA */
export function useStoreNow(iso: string, tz: StoreZone): StoreNow {
  const now = useNow(iso);
  return { day: slotDay(now, 0, tz), minute: minutesNow(now, tz) };
}
