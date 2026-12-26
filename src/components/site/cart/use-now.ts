"use client";

import { useEffect, useState } from "react";

/**
 * A hora (ms) para o que muda sozinho na tela: a cada minuto e quando a pessoa volta para o app, porque com ele em
 * segundo plano o celular para os relógios da página. null = ainda vale o que veio do servidor.
 */
export function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") setNow(Date.now());
    };
    const id = setInterval(tick, 60_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, []);
  return now;
}
