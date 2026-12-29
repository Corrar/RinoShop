"use client";

import { daysText } from "@/lib/made-to-order";
import { durationRangeText } from "@/lib/service-questions";
import { catalogWord, type StoreKind } from "@/lib/verticals";
import { toast } from "@/components/ui/toast";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, ChevronRight, Clock, FileText, Menu, PackageCheck, Plus, Search, SearchX, X } from "lucide-react";
import { unitPrice } from "@/lib/cart";
import type { Deal, DealNames } from "@/lib/deal";
import { money } from "@/lib/format";
import { UNIT } from "@/lib/measure";
import { promoLabel, promoOf, shownPrice, type ShownPrice } from "@/lib/price-type";
import { sectionIds } from "@/lib/section-ids";
import { cn, normalize } from "@/lib/utils";
import { groupBySection } from "@/lib/menu-order";
import { menuShelves } from "@/lib/store-menu";
import { ItemArt } from "@/components/site/item-art";
import { useStorePage } from "@/components/site/cart/cart-context";
import { SectionTabs, type SectionTab } from "@/components/site/section-tabs";
import { Emoji } from "@/components/brand/emoji";
import { CourseCardPrice } from "./course-card";
import { courseMonthly, isCourseItem } from "./course-text";
import { dealPrice, dealRole, giftStep, menuDeal, stepPrice } from "./deal-view";
import { DealTag, OffBadge, PriceTag } from "./product-bits";
import { Sheet } from "./sheet";
import { CATALOG_ANCHOR, type MenuProduct, type MenuSection } from "./types";
import { useDealBag } from "./use-deal-bag";
import { quickAdd } from "@/lib/quick-add";
import { closedByHours } from "@/lib/hours";
import { saleText } from "@/lib/sale-hours";
import { comboSaves } from "@/lib/combo";
import { flyToCart, reducedMotion } from "@/components/site/cart/fly-to-cart";
import { oneLine } from "@/lib/multiline";
import { takeHash } from "@/lib/url-param";

/* ==========================================================================
   Cardápio estilo iFood: busca interna, abas fixas com scroll-spy, menu ☰
   com todas as seções, grade de destaques escolhidos pela loja, trilho de
   "Mais pedidos" e linhas com miniatura à direita. Âncoras #p-<id> (vindas
   da busca) rolam até o item e piscam um destaque.
   ========================================================================== */

const HIGHLIGHTS_ID = "shelf-destaques"; // prefixo diferente de sec-<seção>: nunca colide
const TOP_ID = "shelf-mais-pedidos";

export function groupMenu(products: MenuProduct[]) {
  // a consulta já vem na ordem da loja; a posição vira a ordem para agrupar pela mesma regra do painel
  const groups = groupBySection(products.map((p, i) => ({ p, section: p.section, sortOrder: i })));
  const ids = sectionIds(groups.map((g) => g.section), "sec-");
  const sections: MenuSection[] = groups.map(({ section: label, items: rows }, i) => {
    const items = rows.map((r) => r.p);
    return {
      id: ids[i],
      label,
      // disponíveis primeiro, mantendo a ordem da loja
      items: [...items.filter((i) => i.available), ...items.filter((i) => !i.available)],
    };
  });
  // topo: destaques escolhidos pela loja (grade) e, com pedidos suficientes, "Mais pedidos" (trilho)
  return { sections, ...menuShelves(products, sections.map((s) => s.label)) };
}

function matches(p: MenuProduct, tokens: string[]) {
  const hay = normalize(`${p.name} ${p.description} ${p.section}`);
  return tokens.every((t) => hay.includes(t));
}

const rootVar = (name: string, fallback: number) => {
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name));
  return Number.isFinite(v) ? v : fallback;
};

/* O respiro entre as seções é margem, não padding: ao tocar na aba, o título para logo abaixo da barra. */
const SECTION = "pt-4 sm:pt-5";
const SECTION_GAP = "mt-7 sm:mt-9";

function SectionTitle({ children, className }: { children: React.ReactNode; className?: string }) {
  return <h3 className={cn("text-[19px] font-bold leading-tight tracking-[-0.01em] text-ink [overflow-wrap:anywhere] sm:text-[22px]", className)}>{children}</h3>;
}

export function StoreMenu({ title }: { title: string }) {
  const { products, store, enabled, openProduct, qtyByProduct, add, toast: pageToast, todayDeals } = useStorePage();
  const { deals, lines, totals, names, buying } = useDealBag();
  // compre e leve com a compra na sacola: a etiqueta de quem se leva muda
  const step = giftStep(deals, lines, totals, buying);
  /** o "+" de produto simples: 1 na sacola, sem abrir a ficha (com adicionais, abre a ficha) */
  const quickAddOf = (p: MenuProduct) => {
    if (isCourseItem(p)) return undefined;
    // fora do dia ou horário de venda com a loja aberta: a ficha explica quando dá para pedir
    if (p.offHours && !closedByHours(store)) return undefined;
    // o que vem no combo não é escolha: sem outra opção, o "+" põe direto
    const how = quickAdd({ ...p, options: p.options.filter((g) => !g.fixed) }, { storeKind: store.kind, inCart: qtyByProduct.get(p.id) ?? 0 });
    if (how !== "add" && how !== "full") return undefined;
    return (from: Element | null) => {
      if (how === "full") {
        pageToast(`Todas as unidades de ${p.name} já estão na sua sacola.`, "info");
        return;
      }
      const flies = !reducedMotion();
      if (add(p.id, 1, "", [], undefined, flies) && flies) flyToCart(from);
    };
  };
  // curso não vai para a sacola: sem o "+"
  const canAdd = (p: MenuProduct) => enabled && !isCourseItem(p) && !(p.offHours && !closedByHours(store));
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [indexOpen, setIndexOpen] = useState(false);
  const rootRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lockUntil = useRef(0);

  const { sections, highlights, highlightsLabel, top } = useMemo(() => groupMenu(products), [products]);
  const tokens = useMemo(() => normalize(query).split(" ").filter(Boolean), [query]);
  const searching = tokens.length > 0;
  const shown = useMemo(
    () =>
      searching
        ? sections.map((s) => ({ ...s, items: s.items.filter((p) => matches(p, tokens)) })).filter((s) => s.items.length)
        : sections,
    [sections, tokens, searching],
  );
  const showHighlights = !searching && highlights.length > 0;
  const showTop = !searching && top.length > 0;
  const tabs: SectionTab[] = useMemo(
    () => [
      ...(showHighlights ? [{ id: HIGHLIGHTS_ID, label: highlightsLabel, count: highlights.length }] : []),
      ...(showTop ? [{ id: TOP_ID, label: "Mais pedidos", count: top.length }] : []),
      ...shown.map((s) => ({ id: s.id, label: s.label, count: s.items.length })),
    ],
    [showHighlights, highlightsLabel, highlights.length, showTop, top.length, shown],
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
      // sem cabeçalho fixo (celular), a barra do cardápio para abaixo do relógio
      h = Math.max(h, parseFloat(getComputedStyle(root).getPropertyValue("--safe-top")) || 0);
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
      let id = takeHash();
      // ?produto=<id> (link de produto compartilhado): abre o produto e limpa a URL
      const qs = new URLSearchParams(window.location.search);
      const shared = qs.get("produto");
      if (shared) {
        qs.delete("produto");
        const rest = qs.toString();
        history.replaceState(null, "", `${window.location.pathname}${rest ? `?${rest}` : ""}`);
        id = `add-${shared}`;
      }
      // #add-<id> (botão "+" dos cartões da home): abre o produto direto
      if (id.startsWith("add-")) {
        const pid = id.slice(4);
        const p = products.find((x) => x.id === pid);
        id = `p-${pid}`;
        if (!p) {
          toast.error("Esse produto não está disponível agora. Veja as outras opções da loja.");
          return;
        }
        // indisponível: abre igual, com "Avise-me quando voltar" no lugar de adicionar
        if (enabled || !p.available) {
          openProduct(pid);
          return;
        }
      }
      // #avaliacoes (estrelas de "Meus pedidos"): na navegação dentro do app o
      // navegador não rola sozinho até a âncora
      if (id === "avaliacoes") {
        document.getElementById(id)?.scrollIntoView({ block: "start", behavior: "smooth" });
        return;
      }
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
    // roda só na chegada à página e quando a âncora muda
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    <section ref={rootRef} id={CATALOG_ANCHOR} aria-labelledby="cardapio-titulo" style={{ scrollMarginTop: "var(--rs-sticky, 130px)" }} className="mt-5 sm:mt-6">
      <div className="flex sm:mb-1 items-baseline justify-between gap-3">
        <h2 id="cardapio-titulo" className="text-[16px] sm:text-[20px] font-semibold text-ink">
          {title}
        </h2>
        <span className="text-[12.5px] text-fg-2 sm:text-[13px]">
          {products.length} {store.school ? (products.length === 1 ? "curso" : "cursos") : products.length === 1 ? "item" : "itens"}
        </span>
      </div>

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

      {searching && (
        <p className="mt-3 text-[12.5px] text-fg-2 sm:mt-4 sm:text-[13.5px]" aria-live="polite">
          {resultCount ? (
            <>
              <b className="font-semibold text-ink">{resultCount}</b> {resultCount === 1 ? "item encontrado" : "itens encontrados"} para “{query.trim()}”
            </>
          ) : null}
        </p>
      )}

      {/* destaques escolhidos pela loja: grade de fotos grandes */}
      {showHighlights && (
        <div id={HIGHLIGHTS_ID} style={{ scrollMarginTop: "var(--rs-sticky, 130px)" }} className={SECTION}>
          <SectionTitle className="mb-3 sm:mb-4">{highlightsLabel}</SectionTitle>
          <ul className="stagger grid grid-cols-3 gap-x-2.5 gap-y-4 sm:grid-cols-4 sm:gap-x-3 sm:gap-y-5 lg:grid-cols-5">
            {highlights.map((p) => (
              <li key={p.id} className="min-w-0">
                <FeaturedCard p={p} special={dealPrice(p, todayDeals)} qty={qtyByProduct.get(p.id) ?? 0} canAdd={canAdd(p)} onOpen={() => openProduct(p.id)} onQuickAdd={enabled ? quickAddOf(p) : undefined} fluid />
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* mais pedidos */}
      {showTop && (
        <div id={TOP_ID} style={{ scrollMarginTop: "var(--rs-sticky, 130px)" }} className={cn(SECTION, showHighlights && SECTION_GAP)}>
          <SectionTitle className="mb-3 sm:mb-4">Mais pedidos</SectionTitle>
          <div className="stagger no-scrollbar -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2.5 overflow-x-auto sm:gap-3 px-4 pb-1 sm:mx-0 sm:scroll-px-0 sm:px-0">
            {top.map((p) => (
              <FeaturedCard
                key={p.id}
                p={p}
                special={dealPrice(p, todayDeals)}
                qty={qtyByProduct.get(p.id) ?? 0}
                canAdd={canAdd(p)}
                onOpen={() => openProduct(p.id)}
                onQuickAdd={enabled ? quickAddOf(p) : undefined}
              />
            ))}
          </div>
        </div>
      )}

      {/* seções */}
      <div className="pb-3 sm:pb-4">
        {shown.map((sec, i) => (
          <div key={sec.id} id={sec.id} style={{ scrollMarginTop: "var(--rs-sticky, 130px)" }} className={cn(SECTION, (i > 0 || showHighlights || showTop) && SECTION_GAP)}>
            {/* no celular a lista começa numa linha, logo abaixo do título; no computador os itens já são cartões */}
            <SectionTitle className="pb-3.5 max-md:border-b max-md:border-line md:pb-4">{sec.label}</SectionTitle>
            <ul className="max-md:[&>li:last-child>button]:border-b-0 md:grid md:grid-cols-2 md:gap-3">
              {sec.items.map((p) => (
                <ProductRow
                  key={p.id}
                  p={p}
                  deal={menuDeal(p, todayDeals)}
                  names={names}
                  ready={stepPrice(p, step, lines, buying) !== null}
                  special={dealPrice(p, todayDeals)}
                  kind={store.kind}
                  qty={qtyByProduct.get(p.id) ?? 0}
                  canAdd={canAdd(p)}
                  onOpen={() => openProduct(p.id)}
                  onQuickAdd={enabled ? quickAddOf(p) : undefined}
                />
              ))}
            </ul>
          </div>
        ))}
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

      {searching && resultCount === 0 && (
        <div className="mt-4 grid justify-items-center gap-1.5 px-6 py-8 text-center sm:mt-6 sm:gap-2 sm:py-12">
          <span className="grid size-12 place-items-center rounded-full bg-sunken sm:size-16 text-fg-3">
            <SearchX className="size-[22px] sm:size-7" />
          </span>
          <p className="mt-2 text-[16px] font-semibold text-ink [overflow-wrap:anywhere] sm:text-[18px]">Nada com “{query.trim()}” aqui</p>
          <p className="max-w-xs text-[13px] text-fg-2 sm:text-[14px]">Confira a grafia ou veja o {catalogWord(store.kind)} completo.</p>
          <button
            type="button"
            onClick={closeSearch}
            className="hit relative mt-3 h-9 rounded-full bg-coral px-4 text-[13px] sm:h-11 sm:px-5 sm:text-[14px] font-semibold text-white transition-colors hover:brightness-95"
          >
            Ver {catalogWord(store.kind)} completo
          </button>
        </div>
      )}
    </section>
  );
}

/** Selo "🔥 Mais pedido" / "2º mais pedido" nas linhas do cardápio */
function TopBadge({ rank, className }: { rank: number; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 self-start rounded-[6px] bg-ember-soft px-1.5 py-[3px] text-[11px] font-semibold leading-none sm:text-[12px] text-ember-deep",
        className,
      )}
    >
      <Emoji char="🔥" className="text-[11px] sm:text-[12px]" />
      {rank === 1 ? "Mais pedido" : `${rank}º mais pedido`}
    </span>
  );
}

/** "+" branco sobre a foto (só aparece quando dá pra pedir pela sacola) */
/**
 * "+" do cardápio. Com `onAdd` (produto simples), tocar nele põe 1 na sacola sem abrir a ficha;
 * o resto do cartão continua abrindo a ficha. Leitor de tela e teclado usam a ficha, como antes.
 */
function AddBadge({ className, onAdd }: { className?: string; onAdd?: (from: Element | null) => void }) {
  return (
    <span
      aria-hidden
      data-quick-add={onAdd ? "" : undefined}
      onClick={
        onAdd
          ? (e) => {
              e.preventDefault();
              e.stopPropagation();
              onAdd(e.currentTarget.parentElement);
            }
          : undefined
      }
      className={cn(
        "grid size-7 place-items-center rounded-full bg-card text-ink sm:size-8 shadow-[0_2px_8px_rgb(30_28_24/.16)] transition-transform duration-200 group-hover:scale-110 group-active:scale-90",
        // área de toque maior que o desenho
        onAdd && "after:absolute after:-inset-2.5 after:content-[''] active:scale-90",
        className,
      )}
    >
      <Plus className="size-[15px] sm:size-[17px]" strokeWidth={2.2} />
    </span>
  );
}

function QtyBadge({ qty, className }: { qty: number; className?: string }) {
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

function ProductRow({
  p,
  deal,
  names,
  ready,
  special,
  kind,
  qty,
  canAdd,
  onOpen,
  onQuickAdd,
}: {
  p: MenuProduct;
  /** promoção do dia de que o item participa */
  deal: Deal | null;
  names: DealNames;
  /** compre e leve: a compra já está na sacola, e este item sai com vantagem */
  ready: boolean;
  /** "cada item por R$ X" valendo agora: o preço de/por no lugar do preço do item */
  special: ShownPrice | null;
  kind: StoreKind;
  qty: number;
  canAdd: boolean;
  onOpen: () => void;
  onQuickAdd?: (from: Element | null) => void;
}) {
  return (
    <li id={`p-${p.id}`} style={{ scrollMarginTop: "var(--rs-sticky, 140px)" }} className="rounded-[8px]">
      <button
        type="button"
        onClick={onOpen}
        aria-label={p.available ? undefined : p.combo.length ? `${p.name} — esgotado por enquanto` : `${p.name} — indisponível. Toque para pedir aviso quando voltar`}
        className={cn(
          "group flex w-full items-stretch gap-3 border-b border-line py-4 text-left sm:gap-4 sm:py-4 transition-colors duration-200",
          "md:h-full md:rounded-[20px] md:bg-card md:p-4 md:shadow-float",
          p.available ? "md:hover:border-fg-3/50 md:hover:shadow-mat active:bg-hover md:active:bg-card" : "active:bg-hover md:active:bg-card",
        )}
      >
        <div className="flex min-w-0 flex-1 flex-col">
          {p.topRank != null && p.available && <TopBadge rank={p.topRank} className="mb-1 sm:mb-1.5" />}
          <h4 className={cn("text-[14px] sm:text-[15.5px] font-medium leading-snug", p.available ? "text-ink" : "text-fg-3")}>{p.name}</h4>
          {(p.description || p.combo.length > 0) && (
            <p className={cn("mt-0.5 line-clamp-2 text-[12.5px] sm:mt-1 sm:text-[13.5px] leading-snug", p.available ? "text-fg-2" : "text-fg-3")}>
              {oneLine(p.description) || p.combo.map((c) => (c.qty > 1 ? `${c.qty} ${c.name}` : c.name)).join(" + ")}
            </p>
          )}
          <DealTag deal={deal} priced={special !== null} kind={kind} role={deal && dealRole(p, deal)} names={names} ready={ready} className="mt-1.5" />
          {p.available && p.leadTimeDays != null && (
            <p className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium sm:text-[12.5px] text-fg-2">
              <PackageCheck className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden />
              Encomenda · até {daysText(p.leadTimeDays)}
            </p>
          )}
          {p.available && p.windows.length > 0 && (
            <p className={cn("mt-1 inline-flex items-center gap-1 text-[12px] font-medium sm:text-[12.5px]", p.offHours ? "text-coral" : "text-fg-2")}>
              <Clock className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden />
              Só {saleText(p.windows)}
            </p>
          )}
          {p.available && p.requiresPrescription && (
            <p className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium sm:text-[12.5px] text-fg-2">
              <FileText className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden />
              Com receita · consulte a farmácia
            </p>
          )}
          {p.available && p.durationMin && p.measure?.unit !== "hora" && (
            <p className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium sm:text-[12.5px] text-fg-2">
              <Clock className="size-3.5 shrink-0" strokeWidth={2.2} aria-hidden />
              {durationRangeText(p.durationMin, p.options)}
            </p>
          )}
          <div className="mt-auto pt-1.5 sm:pt-2.5">
            {p.available && p.course ? (
              <CourseCardPrice price={p.price} offer={p.course} />
            ) : p.available ? (
              <span className="flex flex-wrap items-baseline gap-x-2">
                <PriceTag {...(special ?? shownPrice(p))} />
                {comboSaves(p) > 0 && <span className="text-[12px] font-semibold text-mint sm:text-[12.5px]">economize {money(comboSaves(p))}</span>}
              </span>
            ) : p.combo.length > 0 ? (
              <span className="inline-flex rounded-[4px] bg-sunken px-2 py-0.5 text-[11.5px] font-medium text-fg-2 sm:text-[12px]">Combo esgotado por enquanto</span>
            ) : (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="inline-flex rounded-[4px] bg-sunken px-2 py-0.5 text-[11.5px] font-medium text-fg-2 sm:text-[12px]">Indisponível</span>
                {/* tocar abre o produto com "Avise-me quando voltar" */}
                <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-coral sm:text-[12.5px]" aria-hidden>
                  <Bell className="size-3.5" /> Avise-me
                </span>
              </span>
            )}
          </div>
        </div>
        <span className="relative shrink-0 self-start">
          <ItemArt
            name={p.name}
            imageUrl={p.imageUrl}
            emoji={p.emoji}
            dim={!p.available}
            className="size-[88px] sm:size-[108px]"
          />
          {qty > 0 && <QtyBadge qty={qty} className="absolute -left-1.5 -top-1.5" />}
          {p.available && canAdd && !p.requiresPrescription && <AddBadge className="absolute bottom-1.5 right-1.5" onAdd={onQuickAdd} />}
        </span>
      </button>
    </li>
  );
}

function FeaturedCard({
  p,
  special,
  qty,
  canAdd,
  onOpen,
  onQuickAdd,
  fluid = false,
}: {
  p: MenuProduct;
  /** preço da promoção do dia (dealPrice) */
  special: ShownPrice | null;
  qty: number;
  canAdd: boolean;
  onOpen: () => void;
  onQuickAdd?: (from: Element | null) => void;
  /** na grade de destaques: ocupa a coluna inteira (no trilho a largura é fixa) */
  fluid?: boolean;
}) {
  const price = special ?? shownPrice(p);
  const promo = promoOf(price);
  const free = price.priceType === "FIXED" && unitPrice(price) === 0;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "press group flex flex-col self-start text-left",
        fluid ? "w-full" : "w-[124px] shrink-0 snap-start sm:w-[168px]",
      )}
    >
      <ItemArt name={p.name} imageUrl={p.imageUrl} emoji={p.emoji} scale={0.58} className="zoom-media aspect-square w-full" rounded={fluid ? "rounded-[16px]" : "rounded-[12px]"}>
        {/* posição no ranking: só no trilho "Mais pedidos" (na grade de destaques confundiria) */}
        {p.topRank != null && !fluid && (
          <span className="absolute left-0 top-0 grid h-6 min-w-7 place-items-center rounded-br-[12px] bg-ink px-1.5 text-[12px] sm:h-7 sm:min-w-8 sm:px-2 sm:text-[13px] font-extrabold tabular-nums leading-none text-on-ink">
            {p.topRank}º
          </span>
        )}
        {qty > 0 && <QtyBadge qty={qty} className="absolute right-2 top-2" />}
        {canAdd && !p.requiresPrescription && (
          <AddBadge className={cn("absolute", fluid ? "bottom-1.5 right-1.5" : "bottom-2 right-2")} onAdd={onQuickAdd} />
        )}
      </ItemArt>
      {p.course ? (
        <b className="mt-1.5 text-[14px] font-semibold tabular-nums text-ink sm:mt-2 sm:text-[15px]">{courseMonthly(p.price)}</b>
      ) : (
        <span className="mt-1.5 flex flex-wrap items-center gap-x-1.5 sm:mt-2">
          {/* coluna estreita: com preço por sabor vai só o menor ("a partir de R$ 60,00 o kg") */}
          {(price.priceType === "FROM" || price.max) && <span className="text-[11.5px] text-fg-2 sm:text-[12px]">a partir de</span>}
          <b className={cn("text-[14px] font-semibold tabular-nums sm:text-[15px]", promo || free ? "text-mint" : "text-ink")}>
            {price.priceType === "QUOTE" ? "Sob orçamento" : free ? "Grátis" : money(unitPrice(price))}
          </b>
          {(price.unit || price.pack) && <span className="text-[11.5px] text-fg-2 sm:text-[12px]">{price.unit ? UNIT[price.unit].price : price.pack}</span>}
          <OffBadge label={promoLabel(promo)} />
        </span>
      )}
      <span className="mt-0.5 line-clamp-2 text-[13px] leading-snug sm:text-[14px] text-ink">{p.name}</span>
    </button>
  );
}
