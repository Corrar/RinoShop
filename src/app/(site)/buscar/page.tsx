import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { headers } from "next/headers";
import { ArrowUpRight, ChevronRight, TrendingUp, Wand2, X } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { applyStoreFilters, getAllStoreCards, getCategories, getProductExtras, sortStores } from "@/lib/queries/public";
import { logSearch, popularSearches, search, type ProductHit, type SearchResult, type StoreHit } from "@/lib/search";
import { categoryEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";
import { EmojiArt } from "@/components/brand/illustration";
import { CategoryGrid, categoryTileStyle } from "@/components/site/category-grid";
import { StoreRow } from "@/components/site/store-card";
import { SectionHeader } from "@/components/site/bits";
import { FilterBar, chipClass } from "@/components/site/discovery/filter-bar";
import { StoreList } from "@/components/site/discovery/store-list";
import { ProductRow, type ProductRowData } from "@/components/site/discovery/product-row";
import { IllustratedEmpty, pillButton } from "@/components/site/discovery/empty";
import {
  NO_FILTERS,
  activeFilterCount,
  one,
  readFilters,
  writeFilters,
  type DiscoveryFilters,
} from "@/components/site/discovery/filters";

type Tab = "lojas" | "produtos";
type Params = DiscoveryFilters & { q: string; categoria: string | null; aba: Tab };

function readParams(sp: Record<string, string | string[] | undefined>): Params {
  return {
    ...readFilters(sp),
    q: one(sp, "q").slice(0, 120),
    categoria: one(sp, "categoria") || null,
    aba: one(sp, "aba") === "produtos" ? "produtos" : "lojas",
  };
}

function hrefWith(p: Params, patch: Partial<Params>) {
  const n = { ...p, ...patch };
  const qs = new URLSearchParams();
  if (n.q) qs.set("q", n.q);
  if (n.categoria) qs.set("categoria", n.categoria);
  writeFilters(qs, n);
  if (n.aba !== "lojas") qs.set("aba", n.aba);
  const s = qs.toString();
  return `/buscar${s ? `?${s}` : ""}`;
}

export async function generateMetadata(props: PageProps<"/buscar">): Promise<Metadata> {
  const { q } = readParams(await props.searchParams);
  return { title: q ? `“${q}” em Rinópolis` : "Buscar lojas e serviços" };
}

export default async function SearchPage(props: PageProps<"/buscar">) {
  const p = readParams(await props.searchParams);
  const engineSort = p.ordem === "avaliacao" || p.ordem === "nome" ? p.ordem : "relevancia";
  const [result, categories, popular, user, h, cards] = await Promise.all([
    search(p.q, { category: p.categoria, open: p.aberto, delivery: p.entrega, coupon: p.cupom, sort: engineSort }),
    getCategories(),
    popularSearches(8).catch(() => []),
    getCurrentUser(),
    headers(),
    getAllStoreCards(),
  ]);

  // registra a busca (só a busca "pura", não cada clique em filtro; ignora prefetch)
  const pure = !p.categoria && activeFilterCount(p) === 0;
  if (p.q.trim() && pure && !h.get("next-router-prefetch")) {
    after(() => logSearch(p.q, result.total, user?.id));
  }

  // completa os resultados com os campos do card (tags, melhor cupom) e aplica os filtros extras
  const byId = new Map(cards.map((c) => [c.id, c]));
  const enrich = (s: StoreHit): StoreHit => {
    const c = byId.get(s.id);
    return c ? { ...s, tags: c.tags, topCoupon: c.topCoupon, pickupAvailable: c.pickupAvailable } : s;
  };
  const extra = { freeDelivery: p.gratis, pickup: p.retirada, verified: p.verificadas };
  let stores = applyStoreFilters(result.stores.map(enrich), extra);
  if (p.ordem === "rapida" || p.ordem === "taxa") {
    // patrocinados continuam fixados no topo
    stores = [...stores.filter((s) => s.sponsored), ...sortStores(stores.filter((s) => !s.sponsored), p.ordem)];
  }
  const extraActive = p.gratis || p.retirada || p.verificadas;
  const storeTotal = extraActive ? stores.length : result.total;

  const hasQuery = result.terms.length > 0;
  const primary = stores.filter((s) => !s.related);
  const related = stores.filter((s) => s.related);

  // produtos: resultados diretos + produtos que casaram dentro das lojas (sem repetir)
  const allowed = new Map(stores.map((s, i) => [s.id, i]));
  const seen = new Set<string>();
  const rawProducts: (ProductHit & { storeId: string })[] = [];
  for (const prod of [...result.products, ...stores.flatMap((s) => s.matchedProducts)]) {
    if (seen.has(prod.id) || !allowed.has(prod.store.id)) continue;
    seen.add(prod.id);
    rawProducts.push({ ...prod, storeId: prod.store.id });
  }
  if (p.ordem !== "relevancia") rawProducts.sort((a, b) => allowed.get(a.storeId)! - allowed.get(b.storeId)!);
  else rawProducts.sort((a, b) => b.score - a.score);
  const productExtras = hasQuery ? await getProductExtras(rawProducts.map((x) => x.id)) : new Map();
  const products: ProductRowData[] = rawProducts.flatMap((prod) => {
    const store = stores[allowed.get(prod.storeId)!];
    if (!store) return [];
    const ex = productExtras.get(prod.id);
    return [
      {
        id: prod.id,
        name: prod.name,
        parts: prod.parts,
        section: prod.section,
        description: ex?.description ?? "",
        tags: ex?.tags ?? "",
        imageUrl: ex?.imageUrl ?? null,
        price: prod.price,
        promoPrice: prod.promoPrice,
        store: {
          slug: store.slug,
          name: store.name,
          logoUrl: store.logoUrl,
          brandColor: store.brandColor,
          open: store.open,
          openLabel: store.openLabel,
          category: store.category,
        },
      },
    ];
  });

  const tab: Tab = hasQuery && p.aba === "produtos" ? "produtos" : "lojas";
  const intentChips = [
    result.intents.open && "aberto agora",
    result.intents.delivery && "com entrega",
    result.intents.coupon && "com cupom",
    result.intents.cheap && "preço baixo",
  ].filter(Boolean) as string[];
  const activeCategory = p.categoria ? categories.find((c) => c.slug === p.categoria) : null;
  const visibleCats = categories.filter((c) => c.count > 0);
  const hrefFor = (patch: Partial<DiscoveryFilters>) => hrefWith(p, patch);
  const clearHref = hrefWith(p, { ...NO_FILTERS, categoria: null });
  const nothing = stores.length === 0;

  const tabs = hasQuery ? (
    <div className="-mb-px flex gap-5 border-b-[.5px] border-line pt-1" role="tablist" aria-label="Tipo de resultado">
      {(
        [
          ["lojas", "Lojas", storeTotal],
          ["produtos", "Produtos", products.length],
        ] as const
      ).map(([key, label, n]) => {
        const on = tab === key;
        return (
          <Link
            key={key}
            href={hrefWith(p, { aba: key })}
            scroll={false}
            role="tab"
            aria-selected={on}
            className={cn(
              "relative inline-flex h-11 items-center gap-1.5 text-[14.5px] font-semibold transition-colors",
              on ? "text-fg" : "text-fg-3 hover:text-fg-2",
            )}
          >
            {label}
            <span
              className={cn(
                "rounded-full px-1.5 py-px font-mono text-[11px] font-medium",
                on ? "bg-coral/15 text-coral" : "bg-sunken text-fg-3",
              )}
            >
              {n}
            </span>
            {on && <i className="absolute inset-x-0 -bottom-px h-[2.5px] rounded-full bg-coral" />}
          </Link>
        );
      })}
    </div>
  ) : null;

  return (
    <div className="mx-auto max-w-[1240px] px-4 pb-10 sm:px-6 lg:px-8">
      {/* título */}
      <header className="pt-5 animate-fade-up sm:pt-8">
        {p.q ? (
          <>
            <p className="text-[13px] text-fg-3">Resultados para</p>
            <h1 className="mt-0.5 font-display text-[28px] font-bold leading-[1.02] tracking-[-0.045em] sm:text-[40px]">
              <span className="text-fg-3">“</span>
              {result.correctedFrom ? result.query : p.q}
              <span className="text-fg-3">”</span>
            </h1>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] text-fg-3">
              <span>
                {storeTotal === 1 ? "1 loja" : `${storeTotal} lojas`}
                {products.length > 0 && ` · ${products.length} ${products.length === 1 ? "produto" : "produtos"}`}
              </span>
              <span className="font-mono text-[11px]">· {String(result.tookMs).replace(".", ",")} ms</span>
              {intentChips.length > 0 && (
                <>
                  <span>· entendi:</span>
                  {intentChips.map((c) => (
                    <span
                      key={c}
                      className="inline-flex items-center gap-1 rounded-full bg-lavender/15 px-2 py-0.5 text-[12px] font-medium text-lavender"
                    >
                      <Wand2 className="size-3" />
                      {c}
                    </span>
                  ))}
                </>
              )}
            </p>
          </>
        ) : (
          <>
            <p className="text-[13px] text-fg-3">Explorar Rinópolis</p>
            <h1 className="mt-0.5 font-display text-[28px] font-bold leading-[1.02] tracking-[-0.045em] sm:text-[40px]">
              Buscar
            </h1>
          </>
        )}

        {result.correctedFrom && (
          <p className="mt-3 rounded-2xl border-[.5px] border-line-2 bg-card px-4 py-3 text-[14px] text-fg-2">
            Mostrando resultados para <b className="text-fg">{result.query}</b>. Nenhum resultado para{" "}
            <span className="text-fg-3 line-through">{result.correctedFrom}</span>.
          </p>
        )}
        {result.didYouMean && (
          <p className="mt-3 text-[15px] text-fg-2">
            Você quis dizer{" "}
            <Link
              href={hrefWith(p, { q: result.didYouMean })}
              className="font-semibold text-coral underline decoration-coral/40 underline-offset-4 hover:decoration-coral"
            >
              {result.didYouMean}
            </Link>
            ?
          </p>
        )}
      </header>

      {/* sem busca: buscas em alta + categorias ilustradas */}
      {!p.q && (
        <>
          {popular.length > 0 && (
            <section className="mt-4">
              <h2 className="eyebrow mb-2 !text-[10.5px] !text-fg-3">Em alta na cidade</h2>
              <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
                {popular.map((s) => (
                  <Link key={s.normalized} href={`/buscar?q=${encodeURIComponent(s.query)}`} className={chipClass(false)}>
                    <TrendingUp className="size-3.5 text-coral" />
                    {s.query}
                  </Link>
                ))}
              </div>
            </section>
          )}
          <section className="mt-6" aria-label="Categorias">
            <CategoryGrid categories={visibleCats} active={p.categoria} />
          </section>
        </>
      )}

      {/* categorias que casaram com a busca */}
      {hasQuery && result.categories.length > 0 && !p.categoria && (
        <div className="no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
          {result.categories.map((c) => (
            <Link
              key={c.slug}
              href={`/categoria/${c.slug}`}
              className="group inline-flex shrink-0 items-center gap-2.5 rounded-[18px] border-[.5px] border-line-2 bg-card py-1.5 pl-1.5 pr-3 transition-[transform,background-color] duration-200 hover:bg-raised active:scale-[.97]"
            >
              <span className="grid size-10 place-items-center rounded-[14px]" style={categoryTileStyle(c.color)}>
                <EmojiArt emoji={categoryEmoji(c)} className="text-[22px]" />
              </span>
              <span className="grid leading-tight">
                <b className="text-[13.5px] font-semibold">{c.name}</b>
                <span className="text-[11.5px] text-fg-3">
                  {c.count === 1 ? "Ver a loja da categoria" : `Ver as ${c.count} lojas`}
                </span>
              </span>
              <ChevronRight className="size-4 text-fg-3 transition-transform group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
      )}

      {!p.q && (
        <SectionHeader
          className="!mb-1 mt-8"
          title="Todas as lojas e serviços"
          caption={`${storeTotal} em Rinópolis · abertas primeiro`}
        />
      )}

      {/* filtros fixos (+ abas Lojas | Produtos) */}
      <FilterBar
        className={p.q ? "mt-4" : undefined}
        top={tabs}
        filters={p}
        hrefFor={hrefFor}
        count={tab === "lojas" ? storeTotal : products.length}
        noun={tab === "lojas" ? ["loja", "lojas"] : ["produto", "produtos"]}
        clearHref={activeFilterCount(p) > 0 || p.categoria ? clearHref : undefined}
        forceOn={{ aberto: result.intents.open, entrega: result.intents.delivery, cupom: result.intents.coupon }}
      >
        {activeCategory && (
          <Link href={hrefWith(p, { categoria: null })} scroll={false} className={cn(chipClass(true), "pl-1.5")}>
            <span className="grid size-6 place-items-center rounded-full text-[13px]" style={categoryTileStyle(activeCategory.color)}>
              {categoryEmoji(activeCategory)}
            </span>
            {activeCategory.name}
            <X className="size-3.5" />
          </Link>
        )}
      </FilterBar>

      {nothing ? (
        <EmptyResults result={result} params={p} popular={popular} categories={visibleCats} />
      ) : tab === "produtos" ? (
        products.length > 0 ? (
          <div className="-mx-3 mt-3 grid grid-cols-1 gap-x-4 md:grid-cols-2">
            {products.map((prod) => (
              <div key={prod.id} className="border-b-[.5px] border-line last:border-0 md:[&:nth-last-child(2):nth-child(odd)]:border-0">
                <ProductRow product={prod} />
              </div>
            ))}
          </div>
        ) : (
          <IllustratedEmpty
            emoji="🛍️"
            side={["🔎", "✨"]}
            color="#FFB938"
            title="Nenhum produto com esse nome"
            description="Mas encontramos lojas que combinam com a sua busca."
            action={
              <Link href={hrefWith(p, { aba: "lojas" })} scroll={false} className={pillButton("light")}>
                Ver lojas
              </Link>
            }
          />
        )
      ) : hasQuery ? (
        <>
          <StoreList stores={primary} from="SEARCH" columns={2} className="mt-3" renderRow={(s) => <StoreRow hit={s} />} />
          {related.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-2 font-display text-[19px] font-bold tracking-[-0.035em]">Também pode te interessar</h2>
              <StoreList stores={related} from="SEARCH" columns={2} renderRow={(s) => <StoreRow hit={s} />} />
            </section>
          )}
        </>
      ) : (
        <StoreList stores={stores} from="SEARCH" className="mt-3" />
      )}
    </div>
  );
}

function EmptyResults({
  result,
  params,
  popular,
  categories,
}: {
  result: SearchResult;
  params: Params;
  popular: { query: string; normalized: string }[];
  categories: Awaited<ReturnType<typeof getCategories>>;
}) {
  const filtered = activeFilterCount(params) > 0 || Boolean(params.categoria);
  return (
    <div className="mt-4 grid grid-cols-1 gap-8">
      <IllustratedEmpty
        emoji="🔍"
        side={["🍕", "💊"]}
        color="#EE5641"
        title={result.terms.length ? "Não achamos nada com esse nome" : "Nenhuma loja com esses filtros"}
        description={
          filtered
            ? "Tente remover alguns filtros — pode ser que a loja esteja fechada agora ou não faça entrega."
            : "Confira a grafia ou tente uma palavra mais simples, como “pizza”, “farmácia” ou “roupa”."
        }
        action={
          <>
            {filtered && (
              <Link href={hrefWith(params, { ...NO_FILTERS, categoria: null })} scroll={false} className={pillButton("light")}>
                Limpar filtros
              </Link>
            )}
            {result.didYouMean && (
              <Link href={hrefWith(params, { q: result.didYouMean })} className={pillButton("coral")}>
                Buscar “{result.didYouMean}”
              </Link>
            )}
          </>
        }
      />

      {popular.length > 0 && (
        <section>
          <h2 className="mb-3 font-display text-[19px] font-bold tracking-[-0.035em]">O que a cidade está buscando</h2>
          <div className="flex flex-wrap gap-1.5">
            {popular.map((s) => (
              <Link key={s.normalized} href={`/buscar?q=${encodeURIComponent(s.query)}`} className={chipClass(false)}>
                <TrendingUp className="size-3.5 text-coral" />
                {s.query}
                <ArrowUpRight className="size-3.5 text-fg-3" />
              </Link>
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="mb-3 font-display text-[19px] font-bold tracking-[-0.035em]">Ou navegue por categoria</h2>
        <CategoryGrid categories={categories} />
      </section>
    </div>
  );
}
