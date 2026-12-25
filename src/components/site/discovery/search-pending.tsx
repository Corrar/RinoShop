"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { SEARCH_START, pendingSearchTerm, settlePending, type PendingState } from "@/lib/search-pending";

/**
 * Envolve os resultados da busca: assim que uma busca nova começa (caixa de busca,
 * chip, filtro), a lista antiga fica apagada e aparece "Buscando…" até a nova chegar.
 */
export function SearchPending({ children }: { children: ReactNode }) {
  const key = useSearchParams().toString();
  const [state, setState] = useState<PendingState>({ key, pending: null });
  // resultado novo chegou (ou Voltar): o aviso some de vez
  const settled = settlePending(state, key);
  if (settled !== state) setState(settled);
  const showing = settled.pending;
  const setPending = (pending: PendingState["pending"]) => setState((s) => ({ ...s, pending }));

  useEffect(() => {
    const here = () => window.location.pathname + window.location.search;
    const start = (term: string) => setPending({ term, from: new URLSearchParams(window.location.search).toString() });
    const onStart = (e: Event) => start(String((e as CustomEvent).detail ?? ""));
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.composedPath().find((n): n is HTMLAnchorElement => n instanceof HTMLAnchorElement);
      if (!a?.href || (a.target && a.target !== "_self")) return;
      const to = new URL(a.href, window.location.href);
      if (to.origin !== window.location.origin) return;
      const term = pendingSearchTerm(to.pathname + to.search, here());
      if (term !== null) start(term);
    };
    window.addEventListener(SEARCH_START, onStart);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener(SEARCH_START, onStart);
      document.removeEventListener("click", onClick, true);
    };
  }, []);

  // se a navegação não terminar (erro), o aviso some sozinho
  useEffect(() => {
    if (!showing) return;
    const t = window.setTimeout(() => setPending(null), 12_000);
    return () => window.clearTimeout(t);
  }, [showing]);

  return (
    <div className="relative" aria-busy={showing ? true : undefined} data-search-pending={showing ? "" : undefined}>
      {showing && (
        <p
          role="status"
          className="sticky top-2 z-10 mx-auto mb-3 flex w-fit items-center gap-2 rounded-full bg-ink px-3.5 py-1.5 text-[13px] font-medium text-on-ink shadow-lg sm:px-4 sm:py-2 sm:text-[14px]"
        >
          <span className="size-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white motion-reduce:animate-none sm:size-4" />
          {showing.term ? <>Buscando “{showing.term.slice(0, 40)}”…</> : "Atualizando…"}
        </p>
      )}
      <div className={showing ? "pointer-events-none opacity-35 transition-opacity duration-150" : "transition-opacity duration-150"}>
        {children}
      </div>
    </div>
  );
}
