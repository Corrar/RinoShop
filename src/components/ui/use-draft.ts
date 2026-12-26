"use client";

import { useEffect, useRef, useState } from "react";
import { draftFits, draftOnLeave, draftToStore, followServer, openDraft, sendDraft, type StoredDraft } from "@/lib/form-draft";

/**
 * Rascunho automático de formulário. Enquanto a pessoa preenche, os campos vão para a
 * sessão da aba (sessionStorage). Se a página recarregar no meio (ligação, câmera aberta
 * para a foto, o celular fechou a aba em segundo plano, sessão caiu) ou a pessoa voltar sem
 * querer, o que foi preenchido volta sozinho. Só sai quando o servidor confirma que salvou.
 *
 * - sessionStorage: some quando a aba é fechada de vez (dado pessoal não fica no aparelho);
 * - só restaura se os dados de origem não mudaram desde que o rascunho começou
 *   (não passa por cima de uma edição feita em outro aparelho);
 * - senha nunca entra: não a coloque em `values`.
 *
 * As regras ficam em lib/form-draft.ts, com testes.
 */
const PREFIX = "vitraa:rascunho:";

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function read(key: string): StoredDraft | null {
  try {
    const raw = storage()?.getItem(PREFIX + key);
    const v = raw ? (JSON.parse(raw) as StoredDraft) : null;
    return v && typeof v === "object" && v.values && typeof v.base === "string" ? v : null;
  } catch {
    return null;
  }
}

function write(key: string, value: StoredDraft | null) {
  try {
    if (value) storage()?.setItem(PREFIX + key, JSON.stringify(value));
    else storage()?.removeItem(PREFIX + key);
  } catch {
    /* sem espaço ou modo privado: segue sem rascunho */
  }
}

/** Página recarregada (ou aba reaberta pelo celular), em vez de aberta por um link */
const reloaded = () => (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type !== "navigate";

type Setters<V> = { [K in keyof V]: (v: V[K]) => void };

/**
 * @param key     identifica o formulário (null desliga)
 * @param values  valores atuais dos campos
 * @param initial valores de origem (vindos do servidor)
 * @param setters como devolver cada valor ao formulário
 * @param result  resposta do último envio (o estado da ação): recusado ou sem internet, o rascunho fica
 */
export function useFormDraft<V extends Record<string, unknown>>(
  key: string | null,
  values: V,
  initial: V,
  setters: Setters<V>,
  result: { ok: boolean } | null = null,
) {
  const base = JSON.stringify(initial);
  const json = JSON.stringify(values);
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  const [track, setTrack] = useState(() => openDraft(base));
  // compara o objeto da resposta, não só "falhou": a segunda falha seguida também conta
  const [seen, setSeen] = useState({ base, result });
  if (seen.base !== base || seen.result !== result) {
    setSeen({ base, result });
    setTrack(followServer(track, base, seen.result !== result ? result : null));
  }
  const restoredFor = useRef<string | null>(null);
  const settersRef = useRef(setters);
  const live = useRef({ key, track, json });
  useEffect(() => {
    settersRef.current = setters;
    live.current = { key, track, json };
  });

  // restaura uma vez por formulário, depois de montar (no servidor não há sessionStorage)
  useEffect(() => {
    if (!key || restoredFor.current === key) return;
    restoredFor.current = key;
    const saved = read(key);
    let any = false;
    if (draftFits(saved, base, reloaded())) {
      const init = JSON.parse(base) as Record<string, unknown>;
      for (const [name, v] of Object.entries(saved.values)) {
        const set = (settersRef.current as Record<string, ((v: unknown) => void) | undefined>)[name];
        if (set && JSON.stringify(v) !== JSON.stringify(init[name])) {
          set(v);
          any = true;
        }
      }
    }
    // avisar que o rascunho voltou e liberar o salvamento é a razão deste efeito
    setRestored(any);
    setReady(true);
  }, [key, base]);

  useEffect(() => {
    if (key && ready) write(key, draftToStore(track, json));
  }, [key, ready, json, track]);

  // saiu da tela com o envio no ar: salvou e foi para a página seguinte, ou a sessão venceu (a falha mantém a tela aberta)
  useEffect(
    () => () => {
      const { key: k, track: t, json: j } = live.current;
      if (k && t.sent !== null) write(k, draftOnLeave(t, j, window.location.pathname));
    },
    [],
  );

  return {
    restored,
    /** a tela está diferente do que está salvo */
    dirty: json !== base,
    /** chame ao enviar o formulário: o rascunho sai quando o servidor confirmar */
    clear() {
      setRestored(false);
      setTrack((t) => sendDraft(t, json, base));
    },
    /** joga fora o rascunho e volta ao que estava salvo */
    discard() {
      setRestored(false);
      setTrack(openDraft(base));
      const init = JSON.parse(base) as Record<string, unknown>;
      for (const [name, set] of Object.entries(settersRef.current as Record<string, (v: unknown) => void>)) set(init[name]);
    },
  };
}
