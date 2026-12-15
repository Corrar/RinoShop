"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Rascunho automático de formulário. Enquanto a pessoa preenche, os campos vão para a
 * sessão da aba (sessionStorage). Se a página recarregar no meio (ligação, câmera aberta
 * para a foto, o celular fechou a aba em segundo plano, sessão caiu), o que foi
 * preenchido volta sozinho.
 *
 * - sessionStorage: some quando a aba é fechada de vez (dado pessoal não fica no aparelho);
 * - só restaura se os dados de origem não mudaram desde que o rascunho começou
 *   (não passa por cima de uma edição feita em outro aparelho);
 * - senha nunca entra: não a coloque em `values`.
 */
type Stored = { base: string; values: Record<string, unknown> };

const PREFIX = "vitraa:rascunho:";

function storage(): Storage | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function read(key: string): Stored | null {
  try {
    const raw = storage()?.getItem(PREFIX + key);
    const v = raw ? (JSON.parse(raw) as Stored) : null;
    return v && typeof v === "object" && v.values && typeof v.base === "string" ? v : null;
  } catch {
    return null;
  }
}

function write(key: string, value: Stored | null) {
  try {
    if (value) storage()?.setItem(PREFIX + key, JSON.stringify(value));
    else storage()?.removeItem(PREFIX + key);
  } catch {
    /* sem espaço ou modo privado: segue sem rascunho */
  }
}

type Setters<V> = { [K in keyof V]: (v: V[K]) => void };

/**
 * @param key     identifica o formulário (null desliga)
 * @param values  valores atuais dos campos
 * @param initial valores de origem (vindos do servidor)
 * @param setters como devolver cada valor ao formulário
 */
export function useFormDraft<V extends Record<string, unknown>>(key: string | null, values: V, initial: V, setters: Setters<V>) {
  const base = JSON.stringify(initial);
  const json = JSON.stringify(values);
  const [ready, setReady] = useState(false);
  const [restored, setRestored] = useState(false);
  // ao enviar: o rascunho sai e só volta se a pessoa mexer de novo (ex.: o envio falhou e ela corrige)
  const [sentJson, setSentJson] = useState<string | null>(null);
  const restoredFor = useRef<string | null>(null);
  const settersRef = useRef(setters);
  useEffect(() => {
    settersRef.current = setters;
  });

  // restaura uma vez por formulário, depois de montar (no servidor não há sessionStorage)
  useEffect(() => {
    if (!key || restoredFor.current === key) return;
    restoredFor.current = key;
    const saved = read(key);
    let any = false;
    if (saved && saved.base === base) {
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
    if (!key || !ready || sentJson === json) return;
    write(key, json === base ? null : { base, values: JSON.parse(json) });
  }, [key, ready, json, base, sentJson]);

  return {
    restored,
    /** chame ao enviar o formulário: apaga o rascunho (volta sozinho se a pessoa editar de novo) */
    clear() {
      setRestored(false);
      setSentJson(json);
      if (key) write(key, null);
    },
    /** joga fora o rascunho e volta ao que estava salvo */
    discard() {
      setRestored(false);
      if (key) write(key, null);
      const init = JSON.parse(base) as Record<string, unknown>;
      for (const [name, set] of Object.entries(settersRef.current as Record<string, (v: unknown) => void>)) set(init[name]);
    },
  };
}
