"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SearchX, Shirt } from "lucide-react";
import { useStorePage } from "@/components/site/cart/cart-context";
import { Rail } from "@/components/site/rail";
import type { SectionTab } from "@/components/site/section-tabs";
import { sizesInStock, sold } from "@/lib/fashion-list";
import { fashionMenu, filterPieces, pieceLink } from "@/lib/fashion-view";
import { cn } from "@/lib/utils";
import { openWith } from "@/lib/variant-bag";
import { dealPrice, giftStep, menuDeal, stepPrice } from "../deal-view";
import { MenuBar, SECTION, SECTION_GAP, SectionTitle } from "../menu-parts";
import { CATALOG_ANCHOR, type MenuProduct } from "../types";
import { useDealBag } from "../use-deal-bag";
import { useMenuNav, useProductLink } from "../use-menu-nav";
import { FashionCard, type CardDeal } from "./fashion-card";
import { SoldPiece } from "./sold-piece";

/* ==========================================================================
   Vitrine da loja de roupa: Novidades (e Destaques, Mais pedidos) em trilhos
   no topo, um filtro de tamanho e as seções em grade de fotos em pé. Só entra
   o que está à venda; o link de peça vendida abre SoldPiece.
   ========================================================================== */

const STICKY = { scrollMarginTop: "var(--rs-sticky, 130px)" };
const GRID_SIZES = "(min-width: 1280px) 190px, (min-width: 1024px) 20vw, (min-width: 640px) 32vw, 46vw";
/**
 * Cartão fora da tela não é desenhado: a loja com 300 peças rola leve. A altura guardada para ele é a da foto (3:4 da
 * coluna, pela largura da grade) mais 76px de texto (nome em uma ou duas linhas); errar aqui faz a aba parar longe da seção. A folga (p-1 -m-1) é do
 * anel de foco, que seria cortado
 */
const GRID = "grid grid-cols-2 gap-x-3 gap-y-5 [container-type:inline-size] sm:grid-cols-3 sm:gap-y-6 lg:grid-cols-4";
const LAZY =
  "min-w-0 -m-1 p-1 rounded-[18px] [content-visibility:auto] [contain-intrinsic-size:auto_calc(66.667cqw+68px)] sm:[contain-intrinsic-size:auto_calc(44.444cqw+65.3px)] lg:[contain-intrinsic-size:auto_calc(33.333cqw+64px)]";

export function FashionMenu({ title }: { title: string }) {
  const { products, store, openProduct, qtyByProduct, todayDeals } = useStorePage();
  const { deals, lines, totals, names, buying } = useDealBag();
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [gone, setGone] = useState<{ piece: MenuProduct | null; open: boolean }>({ piece: null, open: false });

  const menu = useMemo(() => fashionMenu(products, store.renderedAt ?? 0), [products, store.renderedAt]);
  const sizes = useMemo(() => sizesInStock(products), [products]);
  // o tamanho acabou com a página aberta: o filtro sai sozinho
  const size = picked && sizes.includes(picked) ? picked : null;
  const typed = query.trim();
  const filtering = Boolean(typed || size);
  const sections = useMemo(() => {
    if (!filtering) return menu.sections;
    const hits = new Set(filterPieces(products, typed, size));
    return menu.sections.map((s) => ({ ...s, items: s.items.filter((p) => hits.has(p)) })).filter((s) => s.items.length);
  }, [menu, products, filtering, typed, size]);
  const found = sections.reduce((n, s) => n + s.items.length, 0);
  const count = filtering ? found : menu.count;
  const shelves = useMemo(
    () =>
      filtering
        ? []
        : [
            { id: "shelf-novidades", label: "Novidades", items: menu.news },
            { id: "shelf-destaques", label: menu.highlightsLabel, items: menu.highlights },
            { id: "shelf-mais-pedidos", label: "Mais pedidos", items: menu.top },
          ].filter((s) => s.items.length),
    [filtering, menu],
  );
  const tabs: SectionTab[] = [...shelves, ...sections].map((s) => ({ id: s.id, label: s.label, count: s.items.length }));
  const { rootRef, barRef, active, goTo, keepInView } = useMenuNav(tabs.map((t) => t.id).join("|"));

  const clearText = () => {
    setQuery("");
    setSearchOpen(false);
  };
  const clear = () => {
    clearText();
    setPicked(null);
  };
  // o link é ouvido desde a chegada à página: aqui ele vê a lista de agora, não a do começo
  const live = useRef(products);
  useEffect(() => {
    live.current = products;
  }, [products]);
  useProductLink((id) => {
    if (pieceLink(live.current, id) === "sold") {
      setGone({ piece: live.current.find((p) => p.id === id) ?? null, open: true });
      return true;
    }
    // o filtro escondeu a peça do link: abre a ficha
    if (document.getElementById(`p-${id}`)) return false;
    openProduct(id);
    return true;
  });

  // etiquetas da promoção; sem promoção, nenhum cartão muda quando a sacola muda
  const offers = useMemo(() => {
    const out = new Map<string, CardDeal>();
    if (!todayDeals.length) return out;
    const step = giftStep(deals, lines, totals, buying);
    for (const p of products) {
      const [special, deal] = [dealPrice(p, todayDeals), menuDeal(p, todayDeals)];
      if (!sold(p) && (special || deal)) out.set(p.id, { special, deal, names, ready: stepPrice(p, step, lines, buying) !== null });
    }
    return out;
  }, [products, todayDeals, deals, lines, totals, names, buying]);
  const open = useCallback(
    (id: string) => {
      const p = products.find((x) => x.id === id);
      openProduct(id, p && openWith(p, size));
    },
    [openProduct, products, size],
  );
  const card = (p: MenuProduct, sizes: string, className?: string) => (
    <FashionCard key={p.id} p={p} offer={offers.get(p.id)} qty={qtyByProduct.get(p.id)} onOpen={open} sizes={sizes} oneLine={className !== undefined} className={className} />
  );

  const soldPiece = <SoldPiece piece={gone.piece} open={gone.open} onClose={() => setGone((g) => ({ ...g, open: false }))} />;
  if (!menu.count)
    return (
      <>
        <section className="mt-6 grid justify-items-center rounded-[20px] bg-card px-4 py-6 text-center ring-1 ring-line sm:mt-8 sm:py-10">
          <span className="grid size-11 place-items-center rounded-full bg-sunken text-ink sm:size-14" aria-hidden>
            <Shirt className="size-5 sm:size-6" strokeWidth={2} />
          </span>
          <h2 className="mt-3 text-[16px] font-semibold leading-tight text-ink sm:mt-4 sm:text-[20px]">Tudo vendido por enquanto</h2>
          <p className="mt-1.5 text-[13px] leading-snug text-fg-2 sm:text-[14.5px]">As peças novas aparecem aqui.</p>
        </section>
        {soldPiece}
      </>
    );

  return (
    <section ref={rootRef} id={CATALOG_ANCHOR} aria-labelledby="cardapio-titulo" style={STICKY} className="mt-5 sm:mt-6">
      <div className="flex items-baseline justify-between gap-3 sm:mb-1">
        <h2 id="cardapio-titulo" className="text-[16px] font-semibold text-ink sm:text-[20px]">
          {title}
        </h2>
        <span aria-live="polite" className="text-[12.5px] tabular-nums text-fg-2 sm:text-[13px]">
          {count} {count === 1 ? "peça" : "peças"}
        </span>
      </div>

      <MenuBar
        store={store}
        barRef={barRef}
        tabs={tabs}
        active={active}
        goTo={goTo}
        query={query}
        onQuery={(v) => {
          setQuery(v);
          keepInView();
        }}
        searchOpen={searchOpen}
        setSearchOpen={setSearchOpen}
      />

      {sizes.length > 1 && (
        <div role="group" aria-label="Filtrar por tamanho" className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 pt-2.5 sm:-mx-6 sm:px-6 xl:-mx-1 xl:px-1">
          <span aria-hidden className="shrink-0 pr-0.5 text-[13.5px] text-fg-2 sm:text-[14px]">
            Tamanho
          </span>
          {sizes.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={size === s}
              onClick={() => setPicked(size === s ? null : s)}
              className={cn(
                "hit relative h-9 min-w-11 shrink-0 rounded-full border px-3.5 text-[13.5px] font-medium tabular-nums transition-colors duration-200 sm:text-[14px]",
                size === s ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink",
              )}
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* o tamanho sai tocando nele de novo; só a busca escrita precisa do "Limpar" */}
      {typed && found > 0 && (
        <p className="mt-3 flex items-center gap-3 text-[13px] text-fg-2 sm:text-[14px]">
          <span className="min-w-0 [overflow-wrap:anywhere]">Resultado para “{typed}”</span>
          <button type="button" onClick={clearText} className="hit relative shrink-0 font-semibold text-ink underline decoration-line-2 underline-offset-4">
            Limpar
          </button>
        </p>
      )}

      {shelves.map((s, i) => (
        <div key={s.id} id={s.id} style={STICKY} className={cn(SECTION, i > 0 && SECTION_GAP)}>
          <SectionTitle className="mb-3 sm:mb-4">{s.label}</SectionTitle>
          <Rail>{s.items.map((p) => card(p, "(min-width: 640px) 190px, 43vw", "w-[43%] shrink-0 snap-start sm:w-[190px]"))}</Rail>
        </div>
      ))}

      <div className="pb-3 sm:pb-4">
        {sections.map((s, i) => (
          <div key={s.id} id={s.id} style={STICKY} className={cn(SECTION, (i > 0 || shelves.length > 0) && SECTION_GAP)}>
            <SectionTitle className="mb-3 sm:mb-4">{s.label}</SectionTitle>
            <ul className={GRID}>
              {s.items.map((p) => (
                <li key={p.id} id={`p-${p.id}`} style={{ scrollMarginTop: "var(--rs-sticky, 140px)" }} className={LAZY}>
                  {card(p, GRID_SIZES)}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      {filtering && !found && (
        <div className="mt-4 grid justify-items-center gap-1.5 px-6 py-8 text-center sm:mt-6 sm:py-12">
          <span className="grid size-12 place-items-center rounded-full bg-sunken text-fg-3 sm:size-16">
            <SearchX className="size-[22px] sm:size-7" />
          </span>
          <p className="mt-2 text-[16px] font-semibold text-ink [overflow-wrap:anywhere] sm:text-[18px]">
            Nada{typed && ` com “${typed}”`}
            {size && ` no tamanho ${size}`}
          </p>
          <button type="button" onClick={clear} className="hit relative mt-3 h-11 rounded-full bg-coral px-5 text-[14px] font-semibold text-white transition-colors hover:brightness-95">
            Ver todas as peças
          </button>
        </div>
      )}

      {soldPiece}
    </section>
  );
}
