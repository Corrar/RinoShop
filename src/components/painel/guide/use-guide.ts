"use client";

import { useCallback, useEffect, useState } from "react";
import { speaksOfPerson, talkOfPerson } from "@/lib/store-guide/private";
import { START, parseGuide, type GuideState } from "./guide-state";

/* A história e a sugestão ficam na aba, por loja: abrir Trabalhos e voltar não perde nada. Some ao fechar a aba */
export const PREFIX = "vitraa:assistente:";

/** O que ela escreveu nesta tela, em qualquer campo */
const written = (s: GuideState): string[] => [
  s.story, s.change, s.more, s.answer?.question ?? "",
  ...Object.values(s.replies).map((r) => r.text),
  ...Object.values(s.edits).flatMap((e) => [e.name, ...Object.values(e.answers)]),
  ...(s.plan ? [...s.plan.items.map((i) => i.description), ...s.plan.works.flatMap((w) => [w.title, w.text])] : []),
];
/** O que vai para a aba; null = nada. Em loja de saúde, texto que fala de uma pessoa não fica guardado */
export function kept(s: GuideState, discreet = false): string | null {
  if (s.stage === "tell" && !s.story.trim() && !s.plan) return null;
  if (discreet && (written(s).some(speaksOfPerson) || (s.talk && talkOfPerson(s.talk)))) return null;
  return JSON.stringify(s);
}
function keep(key: string, s: GuideState, discreet: boolean) {
  try {
    const raw = kept(s, discreet);
    if (raw === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, raw);
  } catch {
    /* aba sem espaço ou sem permissão: fica só na memória */
  }
}

/** O estado da tela, guardado a cada mudança. `ready`: já olhou o que estava guardado */
export function useGuide(storeId: string, discreet = false) {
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
    if (ready) keep(key, s, discreet);
  }, [key, ready, s, discreet]);
  const change = useCallback((next: (s: GuideState) => Partial<GuideState>) => setState((now) => ({ ...now, ...next(now) })), []);
  return { s, change, ready };
}
