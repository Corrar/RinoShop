"use client";

import { useRef, useState, type ReactNode, type RefObject } from "react";
import { ChevronRight, Menu, Search, X } from "lucide-react";
import { SectionTabs, type SectionTab } from "@/components/site/section-tabs";
import { catalogWord, type StoreKind } from "@/lib/verticals";
import { cn } from "@/lib/utils";
import { Sheet } from "./sheet";

/* Partes que o cardápio comum e a loja de roupa usam */

/* O respiro entre as seções é margem, não padding: ao tocar na aba, o título para logo abaixo da barra. */
export const SECTION = "pt-4 sm:pt-5";
export const SECTION_GAP = "mt-7 sm:mt-9";

export function SectionTitle({ children, className }: { children: ReactNode; className?: string }) {
  return <h3 className={cn("text-[19px] font-bold leading-tight tracking-[-0.01em] text-ink [overflow-wrap:anywhere] sm:text-[22px]", className)}>{children}</h3>;
}

export function QtyBadge({ qty, className }: { qty: number; className?: string }) {
  return (
    <span
      key={qty}
      className={cn(
        "grid h-5 min-w-5 place-items-center rounded-full bg-coral px-1.5 text-[11px] sm:h-6 sm:min-w-6 sm:text-[12px] font-semibold tabular-nums text-white shadow-[0_0_0_2px_var(--color-bg)] animate-[rs-pop_.45s_var(--ease-spring)]",
        className,
      )}
      aria-label={`${qty} na sacola`}
    >
      {qty}
    </span>
  );
}

/** Barra fixa do cardápio: busca, abas em pílula e o ☰ com todas as seções */
export function MenuBar({
  store,
  barRef,
  tabs,
  active,
  goTo,
  query,
  onQuery,
  searchOpen,
  setSearchOpen,
}: {
  store: { name: string; kind: StoreKind };
  barRef: RefObject<HTMLDivElement | null>;
  tabs: SectionTab[];
  active: string | null;
  goTo: (id: string) => void;
  query: string;
  onQuery: (v: string) => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
}) {
  const [indexOpen, setIndexOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const searchActive = searchOpen || query.length > 0;
  const closeSearch = () => {
    onQuery("");
    setSearchOpen(false);
  };

  return (
    <>
      {/* barra fixa: busca + abas em pílula */}
      <div
        ref={barRef}
        style={{ top: "var(--rs-header, 0px)" }}
        className="sticky z-20 -mx-4 bg-bg/90 px-4 backdrop-blur-md sm:-mx-6 sm:px-6 xl:mx-0 xl:px-0"
      >
        <div className="flex items-center gap-3">
          {!searchActive && (
            <button
              type="button"
              onClick={() => {
                setSearchOpen(true);
                requestAnimationFrame(() => inputRef.current?.focus());
              }}
              aria-label={`Buscar no ${catalogWord(store.kind)}`}
              className="hit relative grid size-8 shrink-0 place-items-center rounded-full bg-card text-fg-2 shadow-float transition-colors hover:text-ink sm:hidden"
            >
              <Search className="size-[17px]" />
            </button>
          )}
          <label
            className={cn(
              "relative items-center py-1 sm:py-1.5",
              searchActive ? "flex min-w-0 flex-1 sm:w-[260px] sm:flex-none" : "hidden sm:flex sm:w-[240px] sm:shrink-0",
            )}
          >
            <Search className="pointer-events-none absolute left-3.5 size-4 text-fg-2" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && closeSearch()}
              placeholder={`Buscar em ${store.name}`}
              aria-label={`Buscar no ${catalogWord(store.kind)}`}
              enterKeyHint="search"
              className="h-9 w-full min-w-0 rounded-full bg-card pl-9 pr-8 sm:h-10 text-[14px] text-ink shadow-float outline-none transition-shadow placeholder:text-fg-2 focus:shadow-[0_0_0_1.5px_var(--color-ink),var(--shadow-float)] [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQuery("")}
                aria-label="Limpar busca"
                className="hit absolute right-1.5 grid size-7 place-items-center rounded-full text-fg-3 hover:text-fg"
              >
                <X className="size-4" />
              </button>
            )}
          </label>
          {searchActive && (
            <button
              type="button"
              onClick={closeSearch}
              className="hit relative h-9 shrink-0 px-1 text-[13px] font-medium text-ink sm:hidden"
            >
              Cancelar
            </button>
          )}
          {/* ☰ todas as seções numa lista (cardápio grande não cabe nas abas) */}
          {tabs.length > 2 && (
            <button
              type="button"
              onClick={() => setIndexOpen(true)}
              aria-label="Ver todas as seções"
              aria-haspopup="dialog"
              className={cn(
                "hit relative grid size-8 shrink-0 place-items-center rounded-full text-ink transition-colors hover:bg-card sm:size-9",
                searchActive && "max-sm:hidden",
              )}
            >
              <Menu className="size-[18px] sm:size-5" />
            </button>
          )}
          {tabs.length > 0 && (
            <SectionTabs
              sections={tabs}
              active={active}
              onSelect={goTo}
              label={`Seções do ${catalogWord(store.kind)}`}
              className={cn("flex-1", searchActive && "max-sm:hidden")}
            />
          )}
        </div>
      </div>

      <Sheet open={indexOpen} onClose={() => setIndexOpen(false)} label={`Seções do ${catalogWord(store.kind)}`} size="sm">
        <div className="px-4 pb-5 pt-6 sm:px-5 sm:pb-6 sm:pt-5">
          <h3 className="text-[16px] sm:text-[20px] font-semibold text-ink">Seções</h3>
          <ul className="mt-2 divide-y divide-line sm:mt-3">
            {tabs.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => {
                    setIndexOpen(false);
                    // espera a janela fechar (ela devolve a rolagem da página) antes de rolar
                    window.setTimeout(() => goTo(t.id), 320);
                  }}
                  aria-current={active === t.id ? "true" : undefined}
                  className="flex h-12 w-full items-center gap-3 text-left sm:h-14"
                >
                  <span className={cn("min-w-0 flex-1 truncate text-[14px] sm:text-[16px]", active === t.id ? "font-semibold text-ink" : "text-fg")}>{t.label}</span>
                  <span className="text-[12.5px] tabular-nums text-fg-3 sm:text-[13.5px]">{t.count}</span>
                  <ChevronRight className="size-4 text-fg-3" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </Sheet>
    </>
  );
}
