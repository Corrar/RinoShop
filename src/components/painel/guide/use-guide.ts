"use client";

import { useCallback, useEffect, useState } from "react";
import { START, parseGuide, type GuideState } from "./guide-state";

/* A história e a sugestão ficam na aba, por loja: abrir Trabalhos e voltar não perde nada. Some ao fechar a aba */
const PREFIX = "vitraa:assistente:";

function keep(key: string, s: GuideState) {
  try {
    if (s.stage === "tell" && !s.story.trim() && !s.plan) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(s));
  } catch {
    /* aba sem espaço ou sem permissão: fica só na memória */
  }
}

/** O estado da tela, guardado a cada mudança. `ready`: já olhou o que estava guardado */
export function useGuide(storeId: string) {
  const key = PREFIX + storeId;
  const [s, setState] = useState<GuideState>(START);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem(key);
    } catch {
      /* sem permissão */
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- no servidor não há aba: só dá para saber depois de montar
    if (raw) setState(parseGuide(raw));
    setReady(true);
  }, [key]);
  useEffect(() => {
    if (ready) keep(key, s);
  }, [key, ready, s]);
  const change = useCallback((next: (s: GuideState) => Partial<GuideState>) => setState((now) => ({ ...now, ...next(now) })), []);
  return { s, change, ready };
}
