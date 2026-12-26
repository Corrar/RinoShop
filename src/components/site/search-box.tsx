"use client";

import { openWord } from "@/lib/hours";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useCity } from "./city-context";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArrowUpLeft, CircleX, Clock, CornerDownLeft, Loader2, Search, TrendingUp } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { money } from "@/lib/format";
import { categoryEmoji } from "@/lib/visuals";
import type { Suggestions } from "@/lib/search";
import { readSuggestions, suggestRequest } from "@/lib/suggest-request";
import { cn } from "@/lib/utils";
import { Highlight } from "./bits";
import { itemHref } from "./item-href";
import { track } from "./track";
import { Emoji } from "@/components/brand/emoji";
import { announceSearch } from "@/lib/search-pending";
import { startNavProgress } from "@/components/ui/nav-progress";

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
  scope,
  trailing,
  className,
}: {
  /** conteúdo fixo à direita dentro da pílula (ex.: chip da cidade) */
  trailing?: ReactNode;
  /** busca restrita a uma categoria ("Buscar em Mercados") */
  scope?: { slug: string; name: string };
  variant?: "header" | "hero" | "page";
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
  const city = useCity();
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<Suggestions>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const [recent, setRecent] = useState<string[]>([]);

  const fetchSuggest = useCallback(
    async (q: string, signal?: AbortSignal) => {
      // a cidade entra na chave e na URL: depois de trocar de cidade não volta a da antiga
      const { key, url } = suggestRequest(q, city.slug);
      const hit = cache.current.get(key);
      if (hit) {
        setData(hit);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(url, { signal });
        const json = await readSuggestions(res);
        // recusada ou com erro: não guarda, a próxima tentativa pergunta de novo
        if (!json) return;
        cache.current.set(key, json);
        setData(json);
      } catch {
        /* abortado ou offline */
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [city.slug],
  );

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
      const to = `/buscar?q=${encodeURIComponent(term)}${scope ? `&categoria=${encodeURIComponent(scope.slug)}` : ""}`;
      if (announceSearch(to)) startNavProgress();
      router.push(to);
      return;
    }
    rememberSearch(q);
    if (item.kind === "category") router.push(`/categoria/${item.slug}`);
    else if (item.kind === "store") {
      const s = item.data;
      if (s.sponsored && s.promotionId) track({ storeId: s.id, type: "AD_CLICK", source: "SEARCH", refId: s.promotionId });
      router.push(`/loja/${s.slug}?from=${s.sponsored ? "AD" : "SEARCH"}`);
    } else if (item.kind === "product") {
      router.push(itemHref(item.data.store.slug, "SEARCH", item.data));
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
          : `Em alta em ${city.name}`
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
          "group/search relative flex items-center rounded-full bg-card shadow-float transition-[box-shadow] duration-200 focus-within:ring-[1.5px] focus-within:ring-ink",
          hero ? "h-12 pl-1.5 pr-1.5 sm:h-16 sm:pl-2 sm:pr-2" : variant === "page" ? "h-[46px] px-1.5" : "h-11 pl-1.5 pr-1.5 md:h-12",
          open && "shadow-[0_0_0_1px_var(--color-line-2),var(--shadow-float)]",
        )}
      >
        <span
          aria-hidden
          className={cn(
            "grid shrink-0 place-items-center rounded-full transition-colors group-focus-within/search:text-ink",
            hero ? "size-9 bg-sunken text-fg-2 sm:size-11" : "size-8 text-ink md:size-9 md:bg-sunken md:text-fg-2",
          )}
        >
          <Search className={hero ? "size-[17px] sm:size-[19px]" : "size-[18px] md:size-[17px]"} strokeWidth={2} />
        </span>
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
          aria-label={scope ? `Buscar em ${scope.name}` : "Buscar no Vitraa"}
          role="combobox"
          aria-expanded={showPanel}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? optionId(active) : undefined}
          className={cn(
            "h-full min-w-0 flex-1 bg-transparent px-1.5 text-ink outline-none placeholder:text-fg-2 md:px-3 [&::-webkit-search-cancel-button]:hidden",
            hero ? "text-[16px] sm:text-[17px]" : "text-[16px] md:text-[15px]",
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
            className="hit relative mr-1 grid size-7 shrink-0 place-items-center rounded-full text-fg-3 hover:text-fg-2 md:size-8"
            aria-label="Limpar busca"
          >
            <CircleX className="size-[18px] fill-fg-3/80 text-card md:size-5" strokeWidth={2} />
          </button>
        )}
        {trailing}
        {hero && (
          <button
            type="submit"
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-ink px-3.5 text-[13px] font-medium text-on-ink transition-opacity hover:opacity-85 sm:h-11 sm:px-5 sm:text-[14px]"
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
            "absolute inset-x-0 z-50 mt-1.5 max-h-[min(70vh,560px)] overflow-y-auto overscroll-contain rounded-[18px] bg-card p-1.5 shadow-pop animate-fade-up [animation-duration:.2s] md:mt-2 md:rounded-[20px] md:p-2",
          )}
        >
          {!q && recent.length > 0 && (
            <div className="flex justify-end px-2 pt-1">
              <button
                type="button"
                className="text-[12.5px] font-medium text-fg-2 hover:text-ink md:text-[13px]"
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
                {header && <div className="px-2.5 pb-1 pt-2.5 text-[12.5px] font-semibold text-ink md:px-3 md:pt-3 md:text-[13px]">{header}</div>}
                <button
                  id={optionId(i)}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(it)}
                  className={cn(
                    "flex min-h-11 w-full items-center gap-2.5 rounded-[12px] px-2.5 py-1.5 text-left text-[13.5px] text-fg transition-colors md:min-h-0 md:gap-3 md:px-3 md:py-2 md:text-[14px]",
                    i === active ? "bg-hover" : "hover:bg-hover",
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
                <div key={k} className="h-10 animate-pulse rounded-[14px] bg-sunken" />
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
    const Icon = item.kind === "recent" ? Clock : TrendingUp;
    return (
      <>
        <Icon className="size-4 shrink-0 text-fg-3 md:size-[18px]" strokeWidth={2} />
        <span className="flex-1 truncate">{item.label}</span>
        <ArrowUpLeft className="size-4 text-fg-3" />
      </>
    );
  }
  if (item.kind === "search") {
    return (
      <>
        <Search className="size-4 shrink-0 text-fg-2 md:size-[18px]" strokeWidth={2.2} />
        <span className="flex-1 truncate">
          Buscar por <b className="font-semibold text-ink">“{item.label}”</b>
        </span>
        <CornerDownLeft className="size-4 text-fg-3" />
      </>
    );
  }
  if (item.kind === "category") {
    return (
      <>
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-sunken text-[18px] leading-none md:size-9 md:rounded-[14px] md:text-[20px]">
          <Emoji char={categoryEmoji({ slug: item.slug, icon: item.icon })} />
        </span>
        <span className="flex-1 truncate text-ink">{item.label}</span>
        <span className="text-[11.5px] text-fg-3 md:text-[12px]">{item.count} {item.count === 1 ? "loja" : "lojas"}</span>
      </>
    );
  }
  if (item.kind === "store") {
    const s = item.data;
    return (
      <>
        <StoreLogo name={s.name} logoUrl={s.logoUrl} color={s.brandColor} size={36} className="max-md:size-8! max-md:text-[11.5px]!" />
        <span className="grid min-w-0 flex-1 leading-tight">
          <span className="truncate text-ink">{s.name}</span>
          <span className="truncate text-[11.5px] text-fg-2 md:text-[12px]">
            {s.category} · {openWord(s)}
          </span>
        </span>
        {s.sponsored && <span className="text-[11px] text-fg-3">Patrocinado</span>}
      </>
    );
  }
  const p = item.data;
  const promo = p.promoPrice != null && p.promoPrice < p.price;
  const price = promo ? (p.promoPrice as number) : p.price;
  return (
    <>
      <span
        aria-hidden
        className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-sunken text-[12.5px] font-semibold text-fg-2 md:size-9 md:rounded-[14px] md:text-[13px]"
      >
        {p.name.slice(0, 1)}
      </span>
      <span className="grid min-w-0 flex-1 leading-tight">
        <Highlight parts={p.parts} className="truncate" />
        <span className="truncate text-[11.5px] text-fg-2 md:text-[12px]">{p.store.name}</span>
      </span>
      <span className={cn("shrink-0 text-[13px] font-semibold", p.priceType !== "QUOTE" && p.priceType !== "ASK" && (promo || price === 0) ? "text-mint" : "text-ink")}>
        {p.priceType === "ASK" ? "A combinar" : p.priceType === "QUOTE" ? "Orçamento" : price === 0 ? "Grátis" : p.priceType === "FROM" ? `${money(price)}+` : money(price)}
      </span>
    </>
  );
}
