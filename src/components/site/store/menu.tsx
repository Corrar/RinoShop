"use client";

import { catalogWord } from "@/lib/verticals";
import { useMemo, useState } from "react";
import { SearchX } from "lucide-react";
import { unitPrice } from "@/lib/cart";
import { money } from "@/lib/format";
import { UNIT } from "@/lib/measure";
import { promoLabel, promoOf, shownPrice, type ShownPrice } from "@/lib/price-type";
import { sectionIds } from "@/lib/section-ids";
import { cn, normalize } from "@/lib/utils";
import { groupBySection } from "@/lib/menu-order";
import { menuShelves } from "@/lib/store-menu";
import { ItemArt } from "@/components/site/item-art";
import { useStorePage } from "@/components/site/cart/cart-context";
import type { SectionTab } from "@/components/site/section-tabs";
import { CourseCardPrice } from "./course-card";
import { courseMonthly, isCourseItem } from "./course-text";
import { dealPrice, giftStep, menuDeal, stepPrice } from "./deal-view";
import { FashionMenu } from "./fashion/fashion-menu";
import { AddBadge, ItemFacts, ItemGone, TopBadge, goneLabel, itemDetail, type ItemProps } from "./menu-facts";
import { MenuBar, QtyBadge, SECTION, SECTION_GAP, SectionTitle } from "./menu-parts";
import { OffBadge, PriceTag } from "./product-bits";
import { ServiceCard, isServiceCard } from "./service-card";
import { CATALOG_ANCHOR, type MenuProduct, type MenuSection } from "./types";
import { useDealBag } from "./use-deal-bag";
import { useMenuNav, useProductLink } from "./use-menu-nav";
import { quickAdd } from "@/lib/quick-add";
import { closedByHours } from "@/lib/hours";
import { comboSaves } from "@/lib/combo";
import { flyToCart, reducedMotion } from "@/components/site/cart/fly-to-cart";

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

export function StoreMenu({ title }: { title: string }) {
  return useStorePage().store.kind === "fashion" ? <FashionMenu title={title} /> : <ListMenu title={title} />;
}

function ListMenu({ title }: { title: string }) {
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
  const { rootRef, barRef, active, goTo, keepInView } = useMenuNav(tabKey);
  useProductLink();

  function onQuery(v: string) {
    setQuery(v);
    keepInView();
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

      <MenuBar store={store} barRef={barRef} tabs={tabs} active={active} goTo={goTo} query={query} onQuery={onQuery} searchOpen={searchOpen} setSearchOpen={setSearchOpen} />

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
            <SectionTitle className={cn("pb-3.5 md:pb-4", !isServiceCard(sec.items[0], store.kind) && "max-md:border-b max-md:border-line")}>{sec.label}</SectionTitle>
            <ul className="max-md:[&>li:last-child>button]:border-b-0 md:grid md:grid-cols-2 md:gap-3">
              {sec.items.map((p) => {
                const Item = isServiceCard(p, store.kind) ? ServiceCard : ProductRow;
                return (
                  <Item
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
                );
              })}
            </ul>
          </div>
        ))}
      </div>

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

function ProductRow({ p, deal, names, ready, special, kind, qty, canAdd, onOpen, onQuickAdd }: ItemProps) {
  const detail = itemDetail(p);
  return (
    <li id={`p-${p.id}`} style={{ scrollMarginTop: "var(--rs-sticky, 140px)" }} className="rounded-[8px]">
      <button
        type="button"
        onClick={onOpen}
        aria-label={goneLabel(p)}
        className={cn(
          "group flex w-full items-stretch gap-3 border-b border-line py-4 text-left sm:gap-4 sm:py-4 transition-colors duration-200",
          "md:h-full md:rounded-[20px] md:bg-card md:p-4 md:shadow-float",
          p.available ? "md:hover:border-fg-3/50 md:hover:shadow-mat active:bg-hover md:active:bg-card" : "active:bg-hover md:active:bg-card",
        )}
      >
        <div className="flex min-w-0 flex-1 flex-col">
          {p.topRank != null && p.available && <TopBadge rank={p.topRank} className="mb-1 sm:mb-1.5" />}
          <h4 className={cn("text-[14px] sm:text-[15.5px] font-medium leading-snug", p.available ? "text-ink" : "text-fg-3")}>{p.name}</h4>
          {detail && <p className={cn("mt-0.5 line-clamp-2 text-[12.5px] sm:mt-1 sm:text-[13.5px] leading-snug", p.available ? "text-fg-2" : "text-fg-3")}>{detail}</p>}
          <ItemFacts p={p} deal={deal} special={special} kind={kind} names={names} ready={ready} />
          <div className="mt-auto pt-1.5 sm:pt-2.5">
            {p.available && p.course ? (
              <CourseCardPrice price={p.price} offer={p.course} />
            ) : p.available ? (
              <span className="flex flex-wrap items-baseline gap-x-2">
                <PriceTag {...(special ?? shownPrice(p))} />
                {comboSaves(p) > 0 && <span className="text-[12px] font-semibold text-mint sm:text-[12.5px]">economize {money(comboSaves(p))}</span>}
              </span>
            ) : (
              <ItemGone p={p} />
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
