"use client";

import { useEffect, useState } from "react";
import { Loader2, PenLine, Search, X } from "lucide-react";
import { searchNiches, type NicheCategory } from "@/lib/niche-search";
import { normalize } from "@/lib/utils";

type Verdict = { real: boolean; name: string; slug: string | null };
/** null: não deu para conferir (IA desligada, limite ou falha) */
type Answer = Verdict | null;

export type NicheView = {
  /** categorias a mostrar, na ordem; null = todas (sem pesquisa) */
  ids: string[] | null;
  /** "Sorveteria fica em Açaí e Doces" */
  note: string | null;
  /** ramo real sem categoria: botão "Outro: nome" */
  suggestion: string | null;
  /** aviso quando não há o que sugerir */
  message: string | null;
  loading: boolean;
};

/**
 * Pesquisa de ramo: a lista conhecida resolve na hora; termo desconhecido vai ao agente
 * (/api/cadastro/ramo) depois de uma pausa na digitação. Nada vira sugestão sem
 * estar na lista ou sem o agente confirmar que o ramo existe.
 */
export function useNicheSearch(query: string, categories: NicheCategory[]): NicheView {
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const result = searchNiches(query, categories);
  const pending = result.status === "unknown" ? result.term : null;
  const key = pending ? normalize(pending).trim() : null;

  useEffect(() => {
    if (!pending || !key || key in answers) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch("/api/cadastro/ramo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ term: pending }),
        signal: ctl.signal,
      })
        .then((r) => (r.ok ? (r.json() as Promise<{ verdict?: Answer }>) : { verdict: null }))
        .then((d) => setAnswers((a) => ({ ...a, [key]: d.verdict ?? null })))
        .catch(() => {
          if (!ctl.signal.aborted) setAnswers((a) => ({ ...a, [key]: null }));
        });
    }, 550);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [pending, key, answers]);

  const name = (id: string) => categories.find((c) => c.id === id)?.name ?? "";
  const empty: NicheView = { ids: null, note: null, suggestion: null, message: null, loading: false };
  switch (result.status) {
    case "empty":
      return empty;
    case "noise":
      return { ...empty, ids: [], message: `Não entendemos “${query.trim()}”. Escreva o ramo, por exemplo: padaria, oficina, floricultura.` };
    case "match":
      return {
        ...empty,
        ids: result.ids,
        note: result.via && result.ids[0] && normalize(result.via) !== normalize(name(result.ids[0])) ? `${result.via} fica em ${name(result.ids[0])}.` : null,
        message: result.ids.length ? null : "Nenhuma categoria com esse nome.",
      };
    case "other":
      return { ...empty, ids: result.ids, suggestion: result.name };
    case "unknown": {
      if (!key || !(key in answers)) return { ...empty, ids: [], loading: true };
      const v = answers[key];
      if (v?.real && v.slug) {
        const cat = categories.find((c) => c.slug === v.slug);
        if (cat) return { ...empty, ids: [cat.id], note: `${v.name} fica em ${cat.name}.` };
      }
      if (v?.real) return { ...empty, ids: [], suggestion: v.name };
      if (v && !v.real) return { ...empty, ids: [], message: `Não encontramos “${result.term}” como ramo de comércio. Confira a escrita ou escolha uma categoria da lista.` };
      return { ...empty, ids: [], message: `Não achamos “${result.term}” na lista. Escolha a categoria mais parecida ou toque em “Outro” e escreva o seu ramo.` };
    }
  }
}

export function NicheSearchInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-4 size-[18px] -translate-y-1/2 text-fg-3" strokeWidth={2.2} aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Pesquisar ramo: padaria, oficina…"
        aria-label="Pesquisar o ramo da loja"
        enterKeyHint="search"
        autoComplete="off"
        maxLength={48}
        onKeyDown={(e) => {
          // Enter não envia o cadastro no meio da pesquisa
          if (e.key === "Enter") e.preventDefault();
        }}
        className="h-[52px] w-full rounded-full border-[1.5px] border-line-2 bg-card pr-12 pl-11 text-[15.5px] text-ink outline-none placeholder:text-fg-3 focus:border-ink [&::-webkit-search-cancel-button]:hidden"
      />
      {value && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Limpar pesquisa"
          className="absolute top-1/2 right-2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-fg-2 hover:bg-sunken"
        >
          <X className="size-[17px]" strokeWidth={2.2} />
        </button>
      )}
    </div>
  );
}

/** Linha de estado da pesquisa + o botão "Outro: nome" quando o ramo existe e não tem categoria */
export function NicheSearchStatus({
  view,
  onPickOther,
  blocked,
}: {
  view: NicheView;
  onPickOther: (name: string) => void;
  /** já tem 2 escolhidas: o botão explica em vez de marcar */
  blocked: boolean;
}) {
  return (
    <div aria-live="polite" className="grid gap-2 empty:hidden">
      {view.loading && (
        <p className="flex items-center gap-2 text-[13.5px] text-fg-2">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" /> Conferindo esse ramo…
        </p>
      )}
      {view.note && <p className="text-[13.5px] text-fg-2">{view.note}</p>}
      {view.message && <p className="text-[13.5px] leading-snug text-fg-2">{view.message}</p>}
      {view.suggestion && (
        <>
          <button
            type="button"
            onClick={() => onPickOther(view.suggestion!)}
            aria-disabled={blocked || undefined}
            className="press flex min-h-[58px] items-center gap-2.5 rounded-[16px] border-[1.5px] border-dashed border-ink/50 bg-card p-2.5 pr-3 text-left text-[14.5px] font-semibold text-ink transition-colors hover:border-ink aria-disabled:opacity-50"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-[12px] bg-sunken">
              <PenLine className="size-[17px]" strokeWidth={2.2} />
            </span>
            <span className="grid min-w-0">
              <span>Usar “{view.suggestion}”</span>
              <span className="text-[12.5px] font-medium text-fg-2">Ainda não tem categoria: entra como Outro</span>
            </span>
          </button>
          {blocked && <p className="text-[13px] text-fg-2">Você já escolheu 2. Desmarque uma categoria para usar este ramo.</p>}
        </>
      )}
    </div>
  );
}
