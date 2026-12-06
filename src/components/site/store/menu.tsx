"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search, SearchX, Sparkles, X } from "lucide-react";
import { discountPercent } from "@/lib/cart";
import { cn, normalize, slugify } from "@/lib/utils";
import { ProductThumb } from "@/components/brand/illustration";
import { useStorePage } from "@/components/site/cart/cart-context";
import { SectionTabs, type SectionTab } from "@/components/site/section-tabs";
import { OffBadge, PriceTag, ProductArt } from "./product-bits";
import type { MenuProduct, MenuSection } from "./types";

/* ==========================================================================
   Cardápio estilo iFood: busca interna, abas fixas com scroll-spy, trilho
   de destaques e linhas com miniatura à direita. Âncoras #p-<id> (vindas
   da busca) rolam até o item e piscam um destaque.
   ========================================================================== */

const RAIL_ID = "sec-destaques";

function groupMenu(products: MenuProduct[]) {
  const map = new Map<string, MenuProduct[]>();
  for (const p of products) {
    const key = p.section?.trim() || "Outros";
    map.set(key, [...(map.get(key) ?? []), p]);
  }
  const sections: MenuSection[] = [...map.entries()].map(([label, items]) => ({
    id: `sec-${slugify(label)}`,
    label,
    // disponíveis primeiro, mantendo a ordem da loja
    items: [...items.filter((i) => i.available), ...items.filter((i) => !i.available)],
  }));
  const hasDestaquesSection = sections.some((s) => normalize(s.label) === "destaques");
  const featured = products.filter((p) => p.featured && p.available);
  const rail = !hasDestaquesSection && featured.length > 0 && products.length > featured.length ? featured : [];
  return { sections, rail };
}

function matches(p: MenuProduct, tokens: string[]) {
  const hay = normalize(`${p.name} ${p.description} ${p.section}`);
  return tokens.every((t) => hay.includes(t));
}

const rootVar = (name: string, fallback: number) => {
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
  return Number.isFinite(v) ? v : fallback;
};

export function StoreMenu({ title }: { title: string }) {
  const { products, store, enabled, openProduct, qtyByProduct } = useStorePage();
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lockUntil = useRef(0);

  const { sections, rail } = useMemo(() => groupMenu(products), [products]);
  const tokens = useMemo(() => normalize(query).split(" ").filter(Boolean), [query]);
  const searching = tokens.length > 0;
  const shown = useMemo(
    () =>
      searching
        ? sections.map((s) => ({ ...s, items: s.items.filter((p) => matches(p, tokens)) })).filter((s) => s.items.length)
        : sections,
    [sections, tokens, searching],
  );
  const showRail = !searching && rail.length > 0;
  const tabs: SectionTab[] = useMemo(
    () => [
      ...(showRail ? [{ id: RAIL_ID, label: "Destaques", count: rail.length }] : []),
      ...shown.map((s) => ({ id: s.id, label: s.label, count: s.items.length })),
    ],
    [showRail, rail.length, shown],
  );
  const tabKey = tabs.map((t) => t.id).join("|");
  const resultCount = shown.reduce((n, s) => n + s.items.length, 0);
  const searchActive = searchOpen || query.length > 0;

  /* altura do cabeçalho do site (fixo) e da barra de abas → variáveis CSS */
  useEffect(() => {
    const root = document.documentElement;
    const header = document.querySelector<HTMLElement>("body header");
    const bar = barRef.current;
    function measure() {
      let h = 0;
      if (header) {
        const pos = getComputedStyle(header).position;
        if (pos === "sticky" || pos === "fixed") h = Math.max(0, header.getBoundingClientRect().bottom);
      }
      root.style.setProperty("--rs-header", `${Math.round(h)}px`);
      root.style.setProperty("--rs-sticky", `${Math.round(h + (bar?.offsetHeight ?? 52) + 14)}px`);
    }
    measure();
    const ro = new ResizeObserver(measure);
    if (header) ro.observe(header);
    if (bar) ro.observe(bar);
    return () => ro.disconnect();
  }, []);

  /* scroll-spy */
  useEffect(() => {
    const ids = tabKey ? tabKey.split("|") : [];
    let raf = 0;
    function compute() {
      raf = 0;
      if (Date.now() < lockUntil.current) return;
      const offset = rootVar("--rs-sticky", 130);
      let current: string | null = ids[0] ?? null;
      for (const id of ids) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top - offset <= 8) current = id;
      }
      setActive((prev) => (prev === current ? prev : current));
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(compute);
    };
    const onEnd = () => {
      lockUntil.current = 0;
      onScroll();
    };
    raf = requestAnimationFrame(compute);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scrollend", onEnd);
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scrollend", onEnd);
      window.removeEventListener("resize", onScroll);
    };
  }, [tabKey]);

  /* #p-<id>: rola até o produto e pisca um destaque */
  useEffect(() => {
    let timer = 0;
    function go() {
      const id = decodeURIComponent(window.location.hash.slice(1));
      if (!id.startsWith("p-")) return;
      const el = document.getElementById(id);
      if (!el) return;
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      el.dataset.flash = "false";
      void el.offsetWidth; // reinicia a animação
      el.dataset.flash = "true";
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        el.dataset.flash = "false";
      }, 2600);
    }
    const start = window.setTimeout(go, 150);
    window.addEventListener("hashchange", go);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", go);
    };
  }, []);

  function goTo(id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    lockUntil.current = Date.now() + 1200;
    setActive(id);
    const top = el.getBoundingClientRect().top + window.scrollY - rootVar("--rs-sticky", 130) + 4;
    window.scrollTo({ top, behavior: "smooth" });
  }

  function onQuery(v: string) {
    setQuery(v);
    // mantém os resultados à vista quando se busca com a página rolada
    const root = rootRef.current;
    if (!root) return;
    const top = root.getBoundingClientRect().top + window.scrollY - rootVar("--rs-header", 64) - 8;
    if (window.scrollY > top) window.scrollTo({ top, behavior: "auto" });
  }

  function closeSearch() {
    setQuery("");
    setSearchOpen(false);
  }

  return (
    <section ref={rootRef} aria-labelledby="cardapio-titulo" className="mt-10">
      <div className="mb-3 flex items-end justify-between gap-3">
        <h2 id="cardapio-titulo" className="font-display text-[26px] font-bold tracking-[-0.045em] sm:text-[30px]">
          {title}
        </h2>
        <span className="eyebrow pb-1 !text-[10.5px] !text-fg-3">
          {products.length} {products.length === 1 ? "item" : "itens"}
        </span>
      </div>

      {/* barra fixa: busca + abas */}
      <div
        ref={barRef}
        style={{ top: "var(--rs-header, 64px)" }}
        className="sticky z-20 -mx-4 border-b-[.5px] border-line bg-bg/88 px-4 py-2 backdrop-blur-xl backdrop-saturate-150 sm:mx-0 sm:rounded-full sm:border-[.5px] sm:border-line-2 sm:bg-card/88 sm:p-1.5 sm:shadow-mat"
      >
        <div className="flex items-center gap-1.5">
          {!searchActive && (
            <button
              type="button"
              onClick={() => {
                setSearchOpen(true);
                requestAnimationFrame(() => inputRef.current?.focus());
              }}
              aria-label="Buscar no cardápio"
              className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-fg-2 transition-colors hover:text-fg sm:hidden"
            >
              <Search className="size-[18px]" />
            </button>
          )}
          <label
            className={cn(
              "relative items-center",
              searchActive ? "flex min-w-0 flex-1 sm:w-[260px] sm:flex-none" : "hidden sm:flex sm:w-[230px] sm:shrink-0",
            )}
          >
            <Search className="pointer-events-none absolute left-3 size-4 text-fg-3" />
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && closeSearch()}
              placeholder={`Buscar em ${store.name}`}
              aria-label="Buscar no cardápio"
              enterKeyHint="search"
              className="h-9 w-full min-w-0 rounded-full border-[.5px] border-line bg-sunken pl-9 pr-8 text-[13.5px] outline-none transition-colors placeholder:text-fg-3 focus:border-line-2 focus:bg-raised [&::-webkit-search-cancel-button]:hidden"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQuery("")}
                aria-label="Limpar busca"
                className="absolute right-1.5 grid size-6 place-items-center rounded-full bg-raised text-fg-2 hover:text-fg"
              >
                <X className="size-3.5" />
              </button>
            )}
          </label>
          {searchActive && (
            <button
              type="button"
              onClick={closeSearch}
              className="h-9 shrink-0 rounded-full px-2.5 text-[13px] font-medium text-fg-2 hover:text-fg sm:hidden"
            >
              Cancelar
            </button>
          )}
          {tabs.length > 0 && (
            <SectionTabs
              sections={tabs}
              active={active}
              onSelect={goTo}
              className={cn("flex-1", searchActive && "max-sm:hidden")}
            />
          )}
        </div>
      </div>

      {searching && (
        <p className="mt-4 text-[13px] text-fg-3" aria-live="polite">
          {resultCount ? (
            <>
              <b className="font-semibold text-fg">{resultCount}</b> {resultCount === 1 ? "item encontrado" : "itens encontrados"} para “{query.trim()}”
            </>
          ) : null}
        </p>
      )}

      {/* destaques */}
      {showRail && (
        <div id={RAIL_ID} style={{ scrollMarginTop: "var(--rs-sticky, 130px)" }} className="mt-6">
          <h3 className="mb-3 flex items-center gap-2 font-display text-[20px] font-bold tracking-[-0.035em]">
            <Sparkles className="size-[18px] text-amber" /> Destaques
          </h3>
          <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:mx-0 sm:scroll-px-0 sm:px-0">
            {rail.map((p) => (
              <FeaturedCard
                key={p.id}
                p={p}
                color={store.brandColor}
                qty={qtyByProduct.get(p.id) ?? 0}
                canAdd={enabled}
                onOpen={() => openProduct(p.id)}
              />
            ))}
          </div>
        </div>
      )}

      {/* seções */}
      <div className="mt-2">
        {shown.map((sec) => (
          <div key={sec.id} id={sec.id} style={{ scrollMarginTop: "var(--rs-sticky, 130px)" }} className="pt-7">
            <div className="mb-1 flex items-baseline justify-between gap-3 md:mb-3">
              <h3 className="font-display text-[20px] font-bold tracking-[-0.035em]">{sec.label}</h3>
              <span className="font-mono text-[11px] text-fg-3">
                {sec.items.length} {sec.items.length === 1 ? "item" : "itens"}
              </span>
            </div>
            <ul className="divide-y-[.5px] divide-line md:grid md:grid-cols-2 md:gap-3 md:divide-y-0">
              {sec.items.map((p) => (
                <ProductRow
                  key={p.id}
                  p={p}
                  color={store.brandColor}
                  qty={qtyByProduct.get(p.id) ?? 0}
                  canAdd={enabled}
                  onOpen={() => openProduct(p.id)}
                />
              ))}
            </ul>
          </div>
        ))}
      </div>

      {searching && resultCount === 0 && (
        <div className="mt-6 grid justify-items-center gap-2 rounded-[26px] border-[.5px] border-dashed border-line-2 px-6 py-12 text-center">
          <SearchX className="size-7 text-fg-3" />
          <p className="font-display text-[18px] font-bold tracking-[-0.03em]">Nada com “{query.trim()}” aqui</p>
          <p className="max-w-xs text-[13.5px] text-fg-3">Confira a grafia ou veja o cardápio completo.</p>
          <button
            type="button"
            onClick={closeSearch}
            className="mt-2 h-10 rounded-full bg-fg px-5 text-[13.5px] font-semibold text-ink shadow-key"
          >
            Ver cardápio completo
          </button>
        </div>
      )}
    </section>
  );
}

function AddBadge({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-8 place-items-center rounded-full bg-fg text-ink shadow-[0_6px_14px_-4px_rgb(0_0_0/.7)] transition-transform duration-300 ease-spring group-hover:scale-110 group-active:scale-90",
        className,
      )}
    >
      <Plus className="size-[18px]" strokeWidth={2.4} />
    </span>
  );
}

function QtyBadge({ qty, className }: { qty: number; className?: string }) {
  return (
    <span
      key={qty}
      className={cn(
        "grid h-6 min-w-6 place-items-center rounded-full bg-coral px-1.5 font-mono text-[11.5px] font-bold text-white shadow-[0_0_0_2.5px_var(--color-bg)] animate-[rs-pop_.45s_var(--ease-spring)]",
        className,
      )}
      aria-label={`${qty} na sacola`}
    >
      {qty}
    </span>
  );
}

function ProductRow({
  p,
  color,
  qty,
  canAdd,
  onOpen,
}: {
  p: MenuProduct;
  color: string;
  qty: number;
  canAdd: boolean;
  onOpen: () => void;
}) {
  return (
    <li
      id={`p-${p.id}`}
      style={{ scrollMarginTop: "var(--rs-sticky, 140px)" }}
      className="-mx-2 rounded-[22px] md:mx-0"
    >
      <button
        type="button"
        onClick={onOpen}
        disabled={!p.available}
        aria-label={p.available ? undefined : `${p.name} — indisponível`}
        className={cn(
          "group flex w-full items-stretch gap-4 rounded-[22px] px-2 py-4 text-left transition-[background-color,border-color,transform] duration-200",
          "md:h-full md:border-[.5px] md:border-line md:bg-card md:p-4",
          p.available
            ? "hover:bg-hover md:hover:-translate-y-px md:hover:border-line-2 md:hover:bg-card active:scale-[.99]"
            : "cursor-not-allowed",
        )}
      >
        <div className="flex min-w-0 flex-1 flex-col">
          <h4 className={cn("text-[15px] font-semibold leading-snug", !p.available && "text-fg-3")}>{p.name}</h4>
          {p.description && (
            <p className={cn("mt-1 line-clamp-2 text-[13px] leading-snug", p.available ? "text-fg-3" : "text-fg-3/70")}>
              {p.description}
            </p>
          )}
          <div className="mt-auto pt-3">
            {p.available ? (
              <PriceTag price={p.price} promoPrice={p.promoPrice} />
            ) : (
              <span className="inline-flex rounded-full bg-sunken px-2.5 py-1 text-[11.5px] font-semibold text-fg-3">Indisponível</span>
            )}
          </div>
        </div>
        <div className="relative shrink-0 self-start">
          <ProductThumb
            name={p.name}
            imageUrl={p.imageUrl}
            emoji={p.emoji}
            color={color}
            rounded="rounded-[18px]"
            className={cn("size-[104px] sm:size-[112px]", !p.available && "opacity-45 grayscale")}
          />
          {qty > 0 && <QtyBadge qty={qty} className="absolute -left-1.5 -top-1.5" />}
          {p.available && canAdd && <AddBadge className="absolute bottom-1.5 right-1.5" />}
        </div>
      </button>
    </li>
  );
}

function FeaturedCard({
  p,
  color,
  qty,
  canAdd,
  onOpen,
}: {
  p: MenuProduct;
  color: string;
  qty: number;
  canAdd: boolean;
  onOpen: () => void;
}) {
  const off = discountPercent(p);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group w-[min(66vw,248px)] shrink-0 snap-start text-left sm:w-[236px]"
    >
      <ProductArt
        name={p.name}
        imageUrl={p.imageUrl}
        emoji={p.emoji}
        color={color}
        emojiScale={0.6}
        className="aspect-[5/4] rounded-[24px] ring-[.5px] ring-white/10 transition-transform duration-500 ease-spring group-hover:-translate-y-1"
      >
        {off > 0 && <OffBadge percent={off} className="absolute left-3 top-3 !text-[11.5px] !py-0.5 !px-2" />}
        {qty > 0 && <QtyBadge qty={qty} className="absolute right-3 top-3" />}
        {canAdd && <AddBadge className="absolute bottom-3 right-3 size-9" />}
      </ProductArt>
      <p className="mt-2.5 line-clamp-1 text-[14.5px] font-semibold leading-snug">{p.name}</p>
      {p.description && <p className="line-clamp-1 text-[12.5px] text-fg-3">{p.description}</p>}
      <PriceTag price={p.price} promoPrice={p.promoPrice} size="sm" badge={false} className="mt-1" />
    </button>
  );
}
