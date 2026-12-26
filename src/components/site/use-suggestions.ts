"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Suggestions } from "@/lib/search";
import { readSuggestions, suggestRequest } from "@/lib/suggest-request";
import { useCity } from "./city-context";

const EMPTY: Suggestions = { query: "", queries: [], categories: [], stores: [], products: [] };

/** por quanto tempo a resposta guardada vale sem perguntar de novo: loja abre e fecha, preço e produto mudam */
const FRESH_MS = 60_000;
type Kept = { at: number; data: Suggestions };

/** Resposta guardada: aparece na hora, mesmo antiga; se passou do prazo, pergunta de novo enquanto ela está na tela */
export function keptSuggestions(kept: Map<string, Kept>, key: string, now: number) {
  const hit = kept.get(key);
  // idade negativa: o relógio do celular foi acertado para trás
  const age = hit ? now - hit.at : -1;
  return { show: hit?.data ?? null, ask: age < 0 || age >= FRESH_MS };
}

/** Sugestões do texto digitado, com espera entre teclas e memória do que já veio (usado pelas duas caixas de busca) */
export function useSuggestions(value: string, open: boolean) {
  const cache = useRef(new Map<string, Kept>());
  const city = useCity();
  const [data, setData] = useState<Suggestions>(EMPTY);
  const [loading, setLoading] = useState(false);
  /** texto cuja busca falhou (sem internet, limite) */
  const [failed, setFailed] = useState<string | null>(null);

  const load = useCallback(
    async (q: string, signal?: AbortSignal) => {
      // a cidade entra na chave e na URL: depois de trocar de cidade não volta a da antiga
      const { key, url } = suggestRequest(q, city.slug);
      const { show, ask } = keptSuggestions(cache.current, key, Date.now());
      if (show) setData(show);
      setLoading(ask && !show);
      setFailed(null);
      if (!ask) return;
      try {
        const res = await fetch(url, { signal });
        const json = await readSuggestions(res);
        // recusada ou com erro: não guarda, a próxima tentativa pergunta de novo; com a guardada na tela, fica ela
        if (!json) return show ? undefined : setFailed(q);
        cache.current.set(key, { at: Date.now(), data: json });
        setData(json);
      } catch {
        // trocou de texto (abortado) não é falha; ficar sem internet é
        if (!signal?.aborted && !show) setFailed(q);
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

  // fechou antes de a resposta chegar: o pedido foi abandonado e nada desligaria o "carregando"
  return { data, loading: open && loading, failed, city };
}
