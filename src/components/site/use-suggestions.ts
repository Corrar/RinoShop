"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Suggestions } from "@/lib/search";
import { readSuggestions, suggestRequest } from "@/lib/suggest-request";
import { useCity } from "./city-context";

const EMPTY: Suggestions = { query: "", queries: [], categories: [], stores: [], products: [] };

/** Sugestões do texto digitado, com espera entre teclas e memória do que já veio (usado pelas duas caixas de busca) */
export function useSuggestions(value: string, open: boolean) {
  const cache = useRef(new Map<string, Suggestions>());
  const city = useCity();
  const [data, setData] = useState<Suggestions>(EMPTY);
  const [loading, setLoading] = useState(false);
  /** texto cuja busca falhou (sem internet, limite) */
  const [failed, setFailed] = useState<string | null>(null);

  const load = useCallback(
    async (q: string, signal?: AbortSignal) => {
      // a cidade entra na chave e na URL: depois de trocar de cidade não volta a da antiga
      const { key, url } = suggestRequest(q, city.slug);
      const hit = cache.current.get(key);
      if (hit) {
        setData(hit);
        setFailed(null);
        return setLoading(false);
      }
      setLoading(true);
      setFailed(null);
      try {
        const res = await fetch(url, { signal });
        const json = await readSuggestions(res);
        // recusada ou com erro: não guarda, a próxima tentativa pergunta de novo
        if (!json) return setFailed(q);
        cache.current.set(key, json);
        setData(json);
      } catch {
        // trocou de texto (abortado) não é falha; ficar sem internet é
        if (!signal?.aborted) setFailed(q);
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [city.slug],
  );

  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => load(value, ctrl.signal), value.trim() ? 140 : 0);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [value, open, load]);

  return { data, loading, failed, city };
}
