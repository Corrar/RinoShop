"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowUpRight, CornerDownLeft, History, Loader2, Search, TrendingUp, X } from "lucide-react";
import { CategoryIcon } from "@/components/brand/category-icon";
import { StoreLogo } from "@/components/brand/store-visuals";
import { money } from "@/lib/format";
import type { Suggestions } from "@/lib/search";
import { cn } from "@/lib/utils";
import { Highlight } from "./bits";
import { track } from "./track";

const RECENT_KEY = "rs_recent_searches";
const EMPTY: Suggestions = { query: "", queries: [], categories: [], stores: [], products: [] };

type Item =
  | { kind: "recent"; label: string }
  | { kind: "popular"; label: string }
  | { kind: "search"; label: string }
  | { kind: "category"; slug: string; label: string; icon: string; color: string; count: number }
  | { kind: "store"; data: Suggestions["stores"][number] }
  | { kind: "product"; data: Suggestions["products"][number] };

function readRecent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function rememberSearch(q: string) {
  const v = q.trim();
  if (!v) return;
  try {
    const list = [v, ...readRecent().filter((x) => x.toLowerCase() !== v.toLowerCase())].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

/** Lê ?q= da URL em /buscar para manter o campo sincronizado */
export function SearchBoxFromUrl(props: Omit<Parameters<typeof SearchBox>[0], "defaultValue">) {
  const params = useSearchParams();
  const pathname = usePathname();
  const q = pathname === "/buscar" ? (params.get("q") ?? "") : "";
  return <SearchBox key={q} defaultValue={q} {...props} />;
}

export function SearchBox({
  variant = "header",
  defaultValue = "",
  placeholder = "Busque lojas, produtos, serviços…",
  autoFocus,
  className,
}: {
  variant?: "header" | "hero";
  defaultValue?: string;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cache = useRef(new Map<string, Suggestions>());
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Suggestions>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);

  const fetchSuggest = useCallback(async (q: string, signal?: AbortSignal) => {
    const key = q.trim().toLowerCase();
    const hit = cache.current.get(key);
    if (hit) {
      setData(hit);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/search/suggest?q=${encodeURIComponent(q)}`, { signal });
      const json = (await res.json()) as Suggestions;
      cache.current.set(key, json);
      setData(json);
    } catch {
      /* abortado ou offline */
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  // busca com debounce enquanto digita
  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => fetchSuggest(value, ctrl.signal), value.trim() ? 140 : 0);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [value, open, fetchSuggest]);

  // fecha ao clicar fora
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [open]);

  const q = value.trim();
  const items: Item[] = useMemo(() => {
    const list: Item[] = [];
    if (!q) {
      recent.forEach((label) => list.push({ kind: "recent", label }));
      data.queries
        .filter((p) => !recent.some((r) => r.toLowerCase() === p.label.toLowerCase()))
        .slice(0, 6)
        .forEach((p) => list.push({ kind: "popular", label: p.label }));
      return list;
    }
    if (data.query.trim().toLowerCase() !== q.toLowerCase()) {
      // ainda carregando: mantém só o atalho de busca
      list.push({ kind: "search", label: q });
      return list;
    }
    data.categories.forEach((c) =>
      list.push({ kind: "category", slug: c.slug, label: c.name, icon: c.icon, color: c.color, count: c.count }),
    );
    data.stores.forEach((s) => list.push({ kind: "store", data: s }));
    data.products.forEach((p) => list.push({ kind: "product", data: p }));
    data.queries.forEach((p) => list.push({ kind: "popular", label: p.label }));
    list.push({ kind: "search", label: q });
    return list;
  }, [q, data, recent]);

  function go(item?: Item) {
    setOpen(false);
    inputRef.current?.blur();
    if (!item || item.kind === "search" || item.kind === "recent" || item.kind === "popular") {
      const term = item && "label" in item ? item.label : q;
      if (!term) return;
      rememberSearch(term);
      setValue(term);
      router.push(`/buscar?q=${encodeURIComponent(term)}`);
      return;
    }
    rememberSearch(q);
    if (item.kind === "category") router.push(`/categoria/${item.slug}`);
    else if (item.kind === "store") {
      const s = item.data;
      if (s.sponsored && s.promotionId) track({ storeId: s.id, type: "AD_CLICK", source: "SEARCH", refId: s.promotionId });
      router.push(`/loja/${s.slug}?from=${s.sponsored ? "AD" : "SEARCH"}`);
    } else if (item.kind === "product") {
      router.push(`/loja/${item.data.store.slug}?from=SEARCH#p-${item.data.id}`);
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => (items.length ? (i + 1) % items.length : -1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => (items.length ? (i <= 0 ? items.length - 1 : i - 1) : -1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      go(active >= 0 ? items[active] : undefined);
    } else if (e.key === "Escape") {
      if (open) setOpen(false);
      else inputRef.current?.blur();
    }
  }

  const hero = variant === "hero";
  const showPanel = open && (items.length > 0 || loading);
  const optionId = (i: number) => `${listId}-opt-${i}`;

  let lastGroup = "";
  const groupOf = (it: Item) =>
    it.kind === "recent"
      ? "Buscas recentes"
      : it.kind === "popular"
        ? q
          ? "Buscas populares"
          : "Em alta em Rinópolis"
        : it.kind === "category"
          ? "Categorias"
          : it.kind === "store"
            ? "Lojas"
            : it.kind === "product"
              ? "Produtos e serviços"
              : "";

  return (
    <div ref={rootRef} className={cn("relative w-full min-w-0", className)}>
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          go(active >= 0 ? items[active] : undefined);
        }}
        className={cn(
          "group/search relative flex items-center rounded-full border-[.5px] transition-[background-color,border-color,box-shadow] duration-300",
          hero
            ? "h-14 border-line-2 bg-card/90 pl-5 pr-1.5 shadow-pop backdrop-blur sm:h-16 sm:pl-6"
            : "h-11 border-line bg-sunken/80 pl-4 pr-1.5 hover:border-line-2",
          open && "border-line-2 bg-raised",
        )}
      >
        <Search className={cn("shrink-0 text-fg-3", hero ? "size-5" : "size-4")} />
        <input
          ref={inputRef}
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => {
            setValue(e.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onFocus={() => {
            setRecent(readRecent());
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
          type="search"
          name="q"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          aria-label="Buscar no RinoShop"
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? optionId(active) : undefined}
          className={cn(
            "h-full min-w-0 flex-1 bg-transparent px-3 text-fg outline-none placeholder:text-fg-3 [&::-webkit-search-cancel-button]:hidden",
            hero ? "text-[16px] sm:text-[17px]" : "text-[15px]",
          )}
        />
        {loading && <Loader2 className="mr-2 size-4 shrink-0 animate-spin text-fg-3" />}
        {value && !loading && (
          <button
            type="button"
            onClick={() => {
              setValue("");
              setActive(-1);
              inputRef.current?.focus();
            }}
            className="mr-1 grid size-8 shrink-0 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg"
            aria-label="Limpar busca"
          >
            <X className="size-4" />
          </button>
        )}
        {hero && (
          <button
            type="submit"
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-coral px-4 text-[14px] font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/.3),0_12px_24px_-12px_rgb(238_86_65/.8)] transition-transform duration-200 ease-spring hover:-translate-y-px active:scale-[.97] sm:h-[52px] sm:px-6"
          >
            <span className="hidden sm:inline">Buscar</span>
            <Search className="size-4 sm:hidden" />
          </button>
        )}
      </form>

      {showPanel && (
        <div
          id={listId}
          role="listbox"
          className={cn(
            "absolute inset-x-0 z-50 mt-2 max-h-[min(70vh,560px)] overflow-y-auto overscroll-contain rounded-[22px] border-[.5px] border-line-2 bg-card p-2 shadow-pop animate-fade-up [animation-duration:.25s]",
          )}
        >
          {!q && recent.length > 0 && (
            <div className="flex justify-end px-2 pt-1">
              <button
                type="button"
                className="text-[12px] text-fg-3 hover:text-fg"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  localStorage.removeItem(RECENT_KEY);
                  setRecent([]);
                }}
              >
                Limpar histórico
              </button>
            </div>
          )}
          {items.map((it, i) => {
            const g = groupOf(it);
            const header = g && g !== lastGroup ? g : null;
            lastGroup = g || lastGroup;
            return (
              <div key={`${it.kind}-${i}`}>
                {header && <div className="eyebrow px-3 pb-1.5 pt-3 !text-[10.5px] !text-fg-3">{header}</div>}
                <button
                  id={optionId(i)}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(it)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-[14px] transition-colors",
                    i === active ? "bg-raised" : "hover:bg-hover",
                  )}
                >
                  <SuggestionRow item={it} />
                </button>
              </div>
            );
          })}
          {loading && items.length <= 1 && (
            <div className="grid gap-2 p-2">
              {[0, 1, 2].map((k) => (
                <div key={k} className="h-10 animate-pulse rounded-2xl bg-sunken" />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SuggestionRow({ item }: { item: Item }) {
  if (item.kind === "recent" || item.kind === "popular") {
    const Icon = item.kind === "recent" ? History : TrendingUp;
    return (
      <>
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sunken text-fg-3">
          <Icon className="size-4" />
        </span>
        <span className="flex-1 truncate">{item.label}</span>
        <ArrowUpRight className="size-4 text-fg-3" />
      </>
    );
  }
  if (item.kind === "search") {
    return (
      <>
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-coral/15 text-coral">
          <Search className="size-4" />
        </span>
        <span className="flex-1 truncate">
          Buscar por <b className="font-semibold">“{item.label}”</b>
        </span>
        <CornerDownLeft className="size-4 text-fg-3" />
      </>
    );
  }
  if (item.kind === "category") {
    return (
      <>
        <span
          className="grid size-9 shrink-0 place-items-center rounded-xl"
          style={{ background: `color-mix(in srgb, ${item.color} 20%, transparent)`, color: item.color }}
        >
          <CategoryIcon name={item.icon} className="size-4" />
        </span>
        <span className="flex-1 truncate font-medium">{item.label}</span>
        <span className="font-mono text-[11px] text-fg-3">{item.count} lojas</span>
      </>
    );
  }
  if (item.kind === "store") {
    const s = item.data;
    return (
      <>
        <StoreLogo name={s.name} logoUrl={s.logoUrl} color={s.brandColor} size={36} />
        <span className="grid min-w-0 flex-1 leading-tight">
          <span className="truncate font-medium">{s.name}</span>
          <span className="truncate text-[12px] text-fg-3">
            {s.category} · <span className={s.open ? "text-mint" : undefined}>{s.open ? "Aberto" : "Fechado"}</span>
          </span>
        </span>
        {s.sponsored && (
          <span className="rounded-full bg-amber/15 px-2 py-0.5 font-mono text-[9.5px] uppercase tracking-[.1em] text-amber">
            Patrocinado
          </span>
        )}
      </>
    );
  }
  const p = item.data;
  const price = p.promoPrice != null && p.promoPrice < p.price ? p.promoPrice : p.price;
  return (
    <>
      <span
        className="grid size-9 shrink-0 place-items-center rounded-xl font-display text-[13px] font-bold"
        style={{ background: `color-mix(in srgb, ${p.store.brandColor} 22%, transparent)`, color: p.store.brandColor }}
      >
        {p.name.slice(0, 1)}
      </span>
      <span className="grid min-w-0 flex-1 leading-tight">
        <Highlight parts={p.parts} className="truncate" />
        <span className="truncate text-[12px] text-fg-3">{p.store.name}</span>
      </span>
      <span className="shrink-0 text-[12.5px] font-semibold">{price === 0 ? "Grátis" : money(price)}</span>
    </>
  );
}
