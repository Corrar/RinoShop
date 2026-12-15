"use client";

import { useEffect, useId, useMemo, useRef, useState, type AriaAttributes } from "react";
import { Check, ChevronDown, Loader2, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { cityLabel, cityOf, searchCities, type City, type CityRow } from "@/lib/city-search";
import { SERVED_CITIES, SERVED_CITIES_TEXT } from "@/lib/served-cities";

/** só as cidades onde o Vitraa já funciona (loja de outra cidade não apareceria para ninguém) */
const SERVED_IDS = new Set(SERVED_CITIES.map((c) => c.id));

/**
 * Cidade com busca na lista do IBGE (carregada na primeira vez que o campo é usado),
 * limitada às cidades onde o Vitraa funciona; digitando, filtra sem acento. Só aceita
 * cidade da lista.
 */

let cache: Promise<CityRow[]> | null = null;
function loadCities() {
  cache ??= fetch("/api/cidades")
    .then((r) => (r.ok ? (r.json() as Promise<CityRow[]>) : Promise.reject(new Error(String(r.status)))))
    .catch((e) => {
      cache = null;
      throw e;
    });
  return cache;
}

export function CityPicker({
  id,
  value,
  onChange,
  className,
  ...aria
}: {
  id: string;
  value: City | null;
  onChange: (c: City) => void;
  className?: string;
} & Pick<AriaAttributes, "aria-invalid" | "aria-describedby">) {
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [rows, setRows] = useState<CityRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState("");
  const [typed, setTyped] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);

  const label = value ? cityLabel(value) : "";
  const query = focused ? draft : label;
  const items = useMemo(() => {
    if (!rows) return [];
    const served = rows.filter((r) => SERVED_IDS.has(r[0]));
    return typed && query.trim() ? searchCities(served, query) : served;
  }, [rows, query, typed]);
  const activeIdx = Math.min(active, Math.max(0, items.length - 1));
  const showPanel = open;

  useEffect(() => {
    if (!showPanel) return;
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${activeIdx}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activeIdx, showPanel]);

  function ensureLoaded() {
    if (rows) return;
    setFailed(false);
    loadCities().then(setRows, () => setFailed(true));
  }

  function pick(r: CityRow) {
    onChange(cityOf(r));
    setDraft(r[1]);
    setTyped(false);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      if (!items.length) return;
      const d = e.key === "ArrowDown" ? 1 : -1;
      setActive((a) => (Math.min(a, items.length - 1) + d + items.length) % items.length);
    } else if ((e.key === "Enter" || (e.key === "Tab" && typed)) && open && items[activeIdx]) {
      if (e.key === "Enter") e.preventDefault();
      pick(items[activeIdx]);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      setOpen(false);
    }
  }

  return (
    <div className="relative">
      <MapPin className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-fg-2" strokeWidth={2} aria-hidden />
      <input
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showPanel}
        aria-controls={listId}
        aria-activedescendant={showPanel && items[activeIdx] ? `${listId}-${activeIdx}` : undefined}
        autoComplete="off"
        spellCheck={false}
        enterKeyHint="done"
        maxLength={60}
        value={query}
        placeholder="Digite a cidade"
        onFocus={(e) => {
          ensureLoaded();
          setDraft(label);
          setTyped(false);
          setFocused(true);
          setOpen(true);
          setActive(0);
          // seleciona o texto: digitar já troca a cidade
          e.currentTarget.select();
        }}
        onClick={() => !open && setOpen(true)}
        onBlur={() => {
          setFocused(false);
          setOpen(false);
          setTyped(false);
        }}
        onChange={(e) => {
          setDraft(e.target.value);
          setTyped(true);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        className={cn(className, "pl-11 pr-11")}
        {...aria}
      />
      <ChevronDown
        className={cn("pointer-events-none absolute right-4 top-1/2 size-[18px] -translate-y-1/2 text-fg-2 transition-transform duration-200", showPanel && "rotate-180")}
        aria-hidden
      />

      {showPanel && (
        <div className="hood-pop absolute left-0 top-[calc(100%+8px)] z-40 w-full min-w-[264px] overflow-hidden rounded-[20px] border border-line bg-card shadow-[0_24px_48px_-20px_rgb(30_28_24/.35)]">
          <p className="border-b border-line px-4 pb-2 pt-3 text-[11.5px] font-semibold uppercase tracking-[.08em] text-fg-3">
            Cidades onde o Vitraa já funciona
          </p>
          {!rows ? (
            <p className="flex items-center gap-2.5 px-4 py-4 text-[14px] text-fg-2" role="status">
              {failed ? (
                "Não deu para carregar as cidades. Toque fora e tente de novo."
              ) : (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden /> Carregando cidades…
                </>
              )}
            </p>
          ) : items.length === 0 ? (
            <p className="px-4 py-4 text-[14px] text-fg-2" role="status">
              O Vitraa ainda não chegou em “{query.trim()}”. Por enquanto: {SERVED_CITIES_TEXT}.
            </p>
          ) : (
            <ul
              ref={listRef}
              id={listId}
              role="listbox"
              aria-label="Cidades"
              onMouseDown={(e) => e.preventDefault()}
              className="max-h-[min(292px,42dvh)] overflow-y-auto overscroll-contain p-1.5"
            >
              {items.map((r, i) => {
                const selected = value?.id === r[0];
                return (
                  <li
                    key={r[0]}
                    id={`${listId}-${i}`}
                    data-idx={i}
                    role="option"
                    aria-selected={selected}
                    onClick={() => pick(r)}
                    onMouseMove={() => active !== i && setActive(i)}
                    className={cn(
                      "flex min-h-11 cursor-pointer items-center gap-3 rounded-[14px] px-3 text-[15px] text-ink transition-colors",
                      i === activeIdx && "bg-sunken",
                    )}
                  >
                    <span className={cn("min-w-0 flex-1 truncate py-2", selected && "font-semibold")}>{r[1]}</span>
                    <span className="shrink-0 rounded-full border border-line-2 px-2 py-px text-[11.5px] font-semibold text-fg-2">{r[2]}</span>
                    {selected && <Check className="size-4 shrink-0 text-brand" strokeWidth={2.8} aria-hidden />}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
