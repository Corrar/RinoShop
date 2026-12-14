"use client";

import { useEffect, useId, useMemo, useRef, useState, type AriaAttributes, type ReactNode } from "react";
import { Check, ChevronDown, Loader2, MapPin, Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Bairro com busca: em vez da lista suspensa do sistema, um campo em que a pessoa
 * digita e a lista da cidade vai filtrando (sem acento, sem maiúscula e entendendo
 * abreviações como "jd" e "vl"). Se o bairro não está na lista, dá para usar o
 * texto digitado mesmo. Teclado: setas, Enter, Esc e Tab.
 */

/** abreviações comuns de nome de bairro */
const ABBR: Record<string, string> = {
  jd: "jardim",
  jdm: "jardim",
  vl: "vila",
  pq: "parque",
  prq: "parque",
  res: "residencial",
  resid: "residencial",
  cj: "conjunto",
  conj: "conjunto",
  lot: "loteamento",
  chac: "chacara",
  sta: "santa",
  sto: "santo",
  sra: "senhora",
};

/** sem acento, minúsculo, só letras, números e espaço (mantém o tamanho de cada letra) */
export function fold(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, " ");
}

/** cada palavra digitada, com a forma por extenso quando é abreviação ("jd" = "jd" ou "jardim") */
function tokens(q: string) {
  return fold(q)
    .split(" ")
    .filter(Boolean)
    .map((w) => (ABBR[w] ? [w, ABBR[w]] : [w]));
}

const startsAny = (word: string, alts: string[]) => alts.some((a) => word.startsWith(a));

/** nota da busca (menor = melhor) ou null quando o bairro não serve */
export function hoodScore(name: string, query: string): number | null {
  const t = tokens(query);
  if (!t.length) return 0;
  const words = fold(name).split(" ").filter(Boolean);
  const full = words.join(" ");
  // cada palavra digitada precisa começar alguma palavra do bairro
  if (!t.every((alts) => words.some((w) => startsAny(w, alts)))) {
    return full.includes(t.map((a) => a[0]).join(" ")) ? 3 : null;
  }
  if (t.length === 1 && startsAny(words[0], t[0])) return words.length === 1 ? 0 : 1;
  return startsAny(words[0], t[0]) ? 1 : 2;
}

/** o bairro da lista que é igual ao texto, ignorando acento e maiúscula */
export function exactHood(list: string[], text: string) {
  const k = fold(text).replace(/\s+/g, " ").trim();
  return k ? list.find((n) => fold(n).replace(/\s+/g, " ").trim() === k) : undefined;
}

/** destaca o começo das palavras que bateram com a busca */
function Highlight({ name, query }: { name: string; query: string }): ReactNode {
  const t = tokens(query);
  if (!t.length) return name;
  return name.split(/(\s+)/).map((part, i) => {
    const f = fold(part);
    const hit = t
      .flat()
      .filter((q) => f.startsWith(q))
      .sort((a, b) => b.length - a.length)[0];
    if (!hit) return part;
    return (
      <span key={i}>
        <b className="font-bold text-ink">{part.slice(0, hit.length)}</b>
        {part.slice(hit.length)}
      </span>
    );
  });
}

export function HoodPicker({
  id,
  value,
  onChange,
  options,
  placeholder = "Digite ou escolha",
  className,
  maxLength = 60,
  title = "Bairros",
  loading = false,
  ...aria
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
  className?: string;
  maxLength?: number;
  /** cabeçalho da lista, ex.: "Bairros de Tupã" */
  title?: string;
  /** buscando os bairros da cidade */
  loading?: boolean;
} & Pick<AriaAttributes, "aria-invalid" | "aria-describedby">) {
  const listId = useId();
  const input = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [draft, setQuery] = useState(value);
  const [typed, setTyped] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);

  // fora do foco o campo mostra o valor atual; digitando, mostra o rascunho
  const query = focused ? draft : value;

  const exact = exactHood(options, query);
  const items = useMemo(() => {
    if (!typed || !query.trim()) return options.map((name) => ({ name, free: false }));
    const hits = options
      .map((name, i) => ({ name, i, s: hoodScore(name, query) }))
      .filter((x): x is { name: string; i: number; s: number } => x.s != null)
      .sort((a, b) => a.s - b.s || a.i - b.i);
    const list = hits.map(({ name }) => ({ name, free: false }));
    // "usar o texto" só quando a busca não está claramente achando um bairro da lista
    const strong = hits.some((h) => h.s <= 1);
    return exact || strong ? list : [...list, { name: query.trim(), free: true }];
  }, [options, query, typed, exact]);

  const showPanel = open && (options.length > 0 || loading);
  const activeIdx = Math.min(active, items.length - 1);

  // a opção ativa fica sempre à vista ao navegar com as setas
  useEffect(() => {
    if (!showPanel) return;
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${activeIdx}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activeIdx, showPanel]);

  function openList() {
    setOpen(true);
    // abre já na opção escolhida
    const at = options.findIndex((n) => n === value);
    setActive(at >= 0 && !typed ? at : 0);
  }

  function pick(name: string) {
    const canonical = exactHood(options, name) ?? name.trim();
    onChange(canonical);
    setQuery(canonical);
    setTyped(false);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return openList();
      const d = e.key === "ArrowDown" ? 1 : -1;
      setActive((a) => (Math.min(a, items.length - 1) + d + items.length) % items.length);
    } else if (e.key === "Enter" && showPanel && items[activeIdx]) {
      e.preventDefault();
      pick(items[activeIdx].name);
    } else if (e.key === "Tab" && showPanel && typed && items[activeIdx] && !items[activeIdx].free) {
      pick(items[activeIdx].name);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <input
        ref={input}
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-activedescendant={showPanel && items[activeIdx] ? `${listId}-${activeIdx}` : undefined}
        autoComplete="off"
        autoCapitalize="words"
        spellCheck={false}
        enterKeyHint="done"
        maxLength={maxLength}
        value={query}
        placeholder={placeholder}
        onFocus={() => {
          setQuery(value);
          setFocused(true);
          openList();
        }}
        onClick={() => !open && openList()}
        onBlur={() => {
          setFocused(false);
          setOpen(false);
          setTyped(false);
          // "centro" vira "Centro", com a grafia da lista
          const match = exactHood(options, query);
          if (match && match !== query) {
            setQuery(match);
            onChange(match);
          }
        }}
        onChange={(e) => {
          const v = e.target.value;
          setQuery(v);
          setTyped(true);
          setOpen(true);
          setActive(0);
          onChange(exactHood(options, v) ?? v);
        }}
        onKeyDown={onKeyDown}
        className={cn(className, "pr-11")}
        {...aria}
      />
      {loading && !open ? (
        <Loader2 className="pointer-events-none absolute right-4 top-1/2 size-[18px] -translate-y-1/2 animate-spin text-fg-2" aria-hidden />
      ) : options.length > 0 && (
        <button
          type="button"
          tabIndex={-1}
          aria-label={showPanel ? "Fechar lista de bairros" : "Ver todos os bairros"}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (showPanel) return setOpen(false);
            setTyped(false);
            input.current?.focus();
            openList();
          }}
          className="absolute right-1.5 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-fg-2 transition-colors hover:bg-ink/5 hover:text-ink"
        >
          <ChevronDown className={cn("size-[18px] transition-transform duration-200", showPanel && "rotate-180")} aria-hidden />
        </button>
      )}

      {showPanel && (
        <div className="hood-pop absolute right-0 top-[calc(100%+8px)] z-40 w-full min-w-[264px] overflow-hidden rounded-[20px] border border-line bg-card shadow-[0_24px_48px_-20px_rgb(30_28_24/.35)]">
          <p className="flex items-center justify-between gap-2 border-b border-line px-4 pb-2 pt-3 text-[11.5px] font-semibold uppercase tracking-[.08em] text-fg-3">
            <span className="truncate">{title}</span>
            {typed && query.trim() && !loading && <span className="shrink-0 normal-case tracking-normal">{items.filter((x) => !x.free).length} de {options.length}</span>}
          </p>
          {loading && (
            <p className="flex items-center gap-2.5 px-4 pt-3 text-[14px] text-fg-2" role="status">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Buscando bairros…
            </p>
          )}
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={title}
            onMouseDown={(e) => e.preventDefault()}
            className="max-h-[min(292px,42dvh)] overflow-y-auto overscroll-contain p-1.5"
          >
            {items.map((it, i) => {
              const selected = !it.free && it.name === value;
              return (
                <li
                  key={(it.free ? "free:" : "") + it.name}
                  id={`${listId}-${i}`}
                  data-idx={i}
                  role="option"
                  aria-selected={selected}
                  onClick={() => pick(it.name)}
                  onMouseMove={() => active !== i && setActive(i)}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 rounded-[14px] px-2.5 text-[15px] text-fg-2 transition-colors",
                    i === activeIdx && "bg-sunken text-ink",
                    it.free && "mt-1",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "grid size-7 shrink-0 place-items-center rounded-full",
                      it.free ? "border-[1.5px] border-dashed border-ink/25 text-ink" : selected ? "bg-brand text-white" : "bg-sunken text-fg-2",
                      i === activeIdx && !it.free && !selected && "bg-card",
                    )}
                  >
                    {it.free ? <Plus className="size-3.5" strokeWidth={2.4} /> : <MapPin className="size-3.5" strokeWidth={2.2} />}
                  </span>
                  <span className="min-w-0 flex-1 truncate py-2">
                    {it.free ? (
                      <>
                        Usar <b className="font-semibold text-ink">“{it.name}”</b>
                        <span className="block text-[12.5px] leading-tight text-fg-3">bairro fora da lista</span>
                      </>
                    ) : (
                      <span className={cn(selected && "font-semibold text-ink")}>
                        <Highlight name={it.name} query={typed ? query : ""} />
                      </span>
                    )}
                  </span>
                  {selected && <Check className="size-4 shrink-0 text-brand" strokeWidth={2.8} aria-hidden />}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
