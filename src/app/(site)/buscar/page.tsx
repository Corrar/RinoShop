import { currentCity } from "@/lib/city";
import type { Metadata } from "next";
import Link from "next/link";
import { after } from "next/server";
import { headers } from "next/headers";
import { ChevronRight, Flame, Search, X } from "lucide-react";
import { openNow } from "@/lib/hours";
import { getCurrentUser } from "@/lib/auth";
import {
  applyStoreFilters,
  cityStoreCards,
  getAllStoreCards,
  getCategories,
  getFavoriteIds,
  getProductExtras,
  sortStores,
} from "@/lib/queries/public";
import { clientIp } from "@/lib/rate-limit";
import { logSearch, parseIntents, popularSearches, search, type ProductHit, type StoreHit } from "@/lib/search";
import { isSearchFromPerson } from "@/lib/search-popular";
import { elsewhereCity, storeRequestTerm } from "@/lib/store-request";
import { cn } from "@/lib/utils";
import { CityJump } from "@/components/site/city-jump";
import { CategoryArt, CategoryTiles } from "@/components/site/category-grid";
import { StoreRow } from "@/components/site/store-card";
import { CHIP_RAIL, SectionHeader } from "@/components/site/bits";
import { FilterBar, chipClass } from "@/components/site/discovery/filter-bar";
import { StoreList } from "@/components/site/discovery/store-list";
import { ProductRow, type ProductRowData } from "@/components/site/discovery/product-row";
import { IllustratedEmpty, pillButton } from "@/components/site/discovery/empty";
import { SearchPending } from "@/components/site/discovery/search-pending";
import { StoreRequest } from "@/components/site/discovery/store-request";
import { activeFilterCount, one, readFilters, type DiscoveryFilters } from "@/components/site/discovery/filters";
import { clearHref, emptyView, filterHref, hrefWith, shortTerm, type EmptyView, type Params, type Tab } from "./view";

function readParams(sp: Record<string, string | string[] | undefined>): Params {
  return {
    ...readFilters(sp),
    q: one(sp, "q").slice(0, 120),
    categoria: one(sp, "categoria") || null,
    aba: one(sp, "aba") === "produtos" ? "produtos" : "lojas",
  };
}

export async function generateMetadata(props: PageProps<"/buscar">): Promise<Metadata> {
  const { q } = readParams(await props.searchParams);
  // páginas de resultado não entram no Google (evita spam de termos inventados indexados)
  return {
    title: q ? `“${q.slice(0, 60)}” em ${(await currentCity()).name}` : "Buscar lojas e serviços",
    alternates: { canonical: "/buscar" },
    ...(q ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function SearchPage(props: PageProps<"/buscar">) {
  const p = readParams(await props.searchParams);
  const engineSort = p.ordem === "avaliacao" || p.ordem === "nome" ? p.ordem : "relevancia";
  const city = await currentCity();
  const [result, categories, popular, user, h, cards] = await Promise.all([
    search(p.q, { category: p.categoria, open: p.aberto, delivery: p.entrega, coupon: p.cupom, sort: engineSort }),
    getCategories(),
    popularSearches(8, city).catch(() => []),
    getCurrentUser(),
    headers(),
    getAllStoreCards(),
  ]);
  const favoriteIds = user ? [...(await getFavoriteIds(user.id))] : [];

  // registra a busca (só a busca "pura", não cada clique em filtro; ignora prefetch)
  const pure = !p.categoria && activeFilterCount(p) === 0;
  // "chaveiro em Piacatu" com o app em Rinópolis: o que vale é o que existe em Piacatu
  const elsewhere = elsewhereCity(p.q, city, result.stores);
  const [there, thereCards] = elsewhere
    ? await Promise.all([
        search(p.q, { city: elsewhere, category: p.categoria, open: p.aberto, delivery: p.entrega, coupon: p.cupom }),
        cityStoreCards(elsewhere),
      ])
    : [null, []];
  const askCity = elsewhere ?? city;
  // imagem/iframe de outro site apontando para cá, robô ou prévia de link não entram (inflariam as populares)
  if (p.q.trim() && pure && !h.get("next-router-prefetch") && isSearchFromPerson({ dest: h.get("sec-fetch-dest"), ua: h.get("user-agent") })) {
    const ip = await clientIp();
    after(() => logSearch(p.q, (there ?? result).total, { userId: user?.id, ip, citySlug: askCity.slug }));
  }

  // completa os resultados com os campos do card (tags, melhor cupom) e aplica os filtros extras
  const byId = new Map([...cards, ...thereCards].map((c) => [c.id, c]));
  const enrich = (s: StoreHit): StoreHit => {
    const c = byId.get(s.id);
    return c ? { ...s, tags: c.tags, topCoupon: c.topCoupon, pickupAvailable: c.pickupAvailable } : s;
  };
  const extra = { freeDelivery: p.gratis, pickup: p.retirada, verified: p.verificadas };
  // o índice de busca tem cache de 1 min: some na hora com loja que acabou de sair do ar
  const live = cards.length ? result.stores.filter((s) => byId.has(s.id)) : result.stores;
  let stores = applyStoreFilters(live.map(enrich), extra);
  if (p.ordem === "rapida" || p.ordem === "taxa") {
    // patrocinados continuam fixados no topo
    stores = [...stores.filter((s) => s.sponsored), ...sortStores(stores.filter((s) => !s.sponsored), p.ordem)];
  }
  const extraActive = p.gratis || p.retirada || p.verificadas;
  const hasQuery = result.terms.length > 0;
  const primary = stores.filter((s) => !s.related);
  const related = stores.filter((s) => s.related);
  // a contagem é só de quem casou com a busca inteira; "Também pode te interessar" fica à parte
  const relatedTotal = extraActive ? related.length : result.relatedTotal;
  const storeTotal = (extraActive ? stores.length : result.total) - relatedTotal;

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
        imageUrl: prod.imageUrl ?? ex?.imageUrl ?? null,
        price: prod.price,
        promoPrice: prod.promoPrice,
        priceType: prod.priceType,
        unit: prod.unit,
        max: prod.max,
        pack: prod.pack,
        about: prod.about,
        vehicle: prod.vehicle,
        emoji: prod.emoji,
        store: {
          slug: store.slug,
          name: store.name,
          logoUrl: store.logoUrl,
          brandColor: store.brandColor,
          open: store.open,
          openLabel: store.openLabel,
          paused: store.paused,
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
  const hrefFor = (patch: Partial<DiscoveryFilters>) => filterHref(p, patch, result.query);
  const nothing = stores.length === 0;
  // achou de verdade? Só "relacionadas" não conta. `fit`: alguma é mesmo do ramo (chaveiro também mostra outra loja de Serviços)
  const main = there ? applyStoreFilters(there.stores.map(enrich), extra).filter((s) => !s.related) : primary;
  let found = main.length > 0;
  const thereNow = found && Boolean(there?.fit);
  let { fit, correctedFrom } = there ?? result;
  const { rest, intents } = parseIntents(p.q);
  // "farmácia aberta agora" também filtra, como os filtros da tela: a loja pode existir e estar só fechada
  if (pure ? !fit && (intents.open || intents.delivery || intents.coupon) : hasQuery && nothing) {
    const all = await search(rest, { city: askCity });
    found ||= all.total > 0;
    fit = all.fit;
    correctedFrom ??= all.correctedFrom;
  }
  // "Quero essa loja no Vitraa": busca sem filtro em que nenhuma loja é do ramo procurado. Busca corrigida
  // sozinha fica de fora: não dá para saber se a palavra certa é a digitada ou a corrigida
  const wanted = pure && hasQuery && !fit && !correctedFrom ? storeRequestTerm(p.q) : null;
  const empty = nothing
    ? emptyView({
        // o texto que a busca usou: pode ter sido corrigido
        p: { ...p, q: result.query },
        hasTerms: hasQuery,
        city,
        elsewhere,
        thereNow,
        fit,
        found,
        hasCategories: visibleCats.length > 0,
        didYouMean: Boolean(result.didYouMean),
      })
    : null;
  const storeRow = (s: StoreHit) => <StoreRow hit={s} favorite={favoriteIds.includes(s.id)} />;

  // poucos resultados: completa a página com outras lojas bem avaliadas (abertas primeiro)
  const shown = new Set(stores.map((s) => s.id));
  const suggestions =
    hasQuery && tab === "lojas" && !nothing && stores.length < 4
      ? cards
          .filter((c) => !shown.has(c.id))
          .sort((a, b) => Number(openNow(b)) - Number(openNow(a)) || b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount)
          .slice(0, 6)
      : [];

  // abas "Lojas | Itens" (texto vermelho + sublinhado vermelho na ativa)
  const tabs = hasQuery ? (
    <div className="-mx-4 flex border-b border-line sm:-mx-6 lg:mx-0 lg:w-[420px]" role="tablist" aria-label="Tipo de resultado">
      {(
        [
          ["lojas", "Lojas", storeTotal],
          ["produtos", "Itens", products.length],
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
            aria-label={`${label} (${n})`}
            className={cn(
              "relative inline-flex h-11 flex-1 items-center justify-center text-[14.5px] transition-colors sm:h-12 sm:text-[16px]",
              on ? "font-medium text-coral" : "text-fg-2 hover:text-fg",
            )}
          >
            {label}
            {on && <i className="absolute inset-x-0 -bottom-px h-[2px] bg-coral" />}
          </Link>
        );
      })}
    </div>
  ) : null;

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-10 sm:px-6">
      {/* título (desktop) + avisos de correção */}
      <header className={cn("md:pt-8", !p.q && "pt-3")}>
        {p.q ? (
          <>
            <h1 className="hidden text-[24px] font-semibold text-ink md:block">
              Resultados para “{result.correctedFrom ? result.query : p.q}”
            </h1>
            <p className="hidden text-[13px] text-fg-2 md:mt-1 md:block">
              {storeTotal === 1 ? "1 loja" : `${storeTotal} lojas`}
              {relatedTotal > 0 && ` · ${relatedTotal} ${relatedTotal === 1 ? "relacionada" : "relacionadas"}`}
              {products.length > 0 && ` · ${products.length} ${products.length === 1 ? "item" : "itens"}`}
              {intentChips.length > 0 && ` · entendi: ${intentChips.join(", ")}`}
            </p>
          </>
        ) : (
          <h1 className="sr-only text-[24px] font-semibold text-ink md:not-sr-only">Buscar em {city.name}</h1>
        )}

        {elsewhere && found && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-[14px] bg-sunken px-3.5 py-2.5 sm:gap-3 sm:px-4 sm:py-3">
            <p className="text-[13px] text-fg-2 sm:text-[14px]">
              Você está vendo as lojas de {city.name}. Quer ver as de <b className="font-semibold text-ink">{elsewhere.name}</b>?
            </p>
            <CityJump slug={elsewhere.slug} className={pillButton("light")} />
          </div>
        )}
        {elsewhere && !found && !hasQuery && !nothing && (
          <p className="mt-3 rounded-[14px] bg-sunken px-3.5 py-2.5 text-[13px] text-fg-2 sm:px-4 sm:py-3 sm:text-[14px]">
            {extraActive || intentChips.length > 0 ? "Não achamos lojas assim em" : "Ainda não temos lojas em"} <b className="font-semibold text-ink">{elsewhere.name}</b>. Estas são de {city.name}.
          </p>
        )}
        {result.correctedFrom && (
          <p className="mt-3 rounded-[14px] bg-sunken px-3.5 py-2.5 text-[13px] text-fg-2 sm:px-4 sm:py-3 sm:text-[14px]">
            Mostrando resultados para <b className="font-semibold text-ink">{result.query}</b>. Nenhum resultado para{" "}
            <span className="text-fg-3 line-through">{result.correctedFrom}</span>.
          </p>
        )}
        {result.didYouMean && (
          <p className="mt-3 text-[14px] text-fg-2 sm:text-[15px]">
            Você quis dizer{" "}
            <Link href={hrefWith(p, { q: result.didYouMean })} className="font-semibold text-coral hover:underline">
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
            <section className="mt-1 md:mt-5">
              <h2 className="mb-2.5 text-[16px] font-semibold text-ink sm:mb-3 sm:text-[18px]">Buscas em alta</h2>
              <TrendingChips popular={popular} className={cn("no-scrollbar -mx-4 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0", CHIP_RAIL)} />
            </section>
          )}
          {visibleCats.length > 0 && (
            <section id="categorias" className="mt-5 scroll-mt-24 sm:mt-7" aria-label="Categorias">
              <h2 className="mb-2.5 text-[16px] font-semibold text-ink sm:mb-3 sm:text-[18px]">Categorias</h2>
              <CategoryTiles categories={visibleCats} />
            </section>
          )}
        </>
      )}

      {/* categorias que casaram com a busca */}
      {hasQuery && result.categories.length > 0 && !p.categoria && (
        <div className="no-scrollbar -mx-4 mt-1 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0 md:mt-4">
          {result.categories.map((c) => (
            <Link
              key={c.slug}
              href={`/categoria/${c.slug}`}
              className="group inline-flex shrink-0 items-center gap-2 rounded-[12px] bg-sunken py-1.5 pl-1.5 pr-2.5 transition-colors hover:bg-raised sm:gap-2.5 sm:rounded-[14px] sm:pr-3"
            >
              <span className="grid size-8 place-items-center rounded-[8px] bg-card sm:size-10">
                <CategoryArt category={c} className="text-[25px] sm:text-[32px]" />
              </span>
              <span className="grid leading-tight">
                <b className="text-[13px] font-medium text-ink sm:text-[14px]">{c.name}</b>
                <span className="text-[11.5px] text-fg-2 sm:text-[12px]">
                  {c.count === 1 ? "Ver a loja da categoria" : `Ver as ${c.count} lojas`}
                </span>
              </span>
              <ChevronRight className="size-4 text-fg-3 transition-transform group-hover:translate-x-0.5" />
            </Link>
          ))}
        </div>
      )}

      {!p.q && !empty?.emptyCity && (
        <SectionHeader className="!mb-0 mt-6 sm:mt-8" title="Todas as lojas" caption={`${storeTotal} em ${city.name} · abertas primeiro`} />
      )}

      {/* filtros fixos (+ abas Lojas | Itens); na cidade sem loja não há o que filtrar */}
      {!empty?.emptyCity && (
        <FilterBar
          className={p.q ? "mt-0 md:mt-3" : undefined}
          top={tabs}
          filters={p}
          hrefFor={hrefFor}
          count={tab === "lojas" ? storeTotal : products.length}
          noun={tab === "lojas" ? ["loja", "lojas"] : ["item", "itens"]}
          clearHref={activeFilterCount(p) > 0 || p.categoria ? clearHref(p) : undefined}
          forceOn={{ aberto: result.intents.open, entrega: result.intents.delivery, cupom: result.intents.coupon }}
        >
          {activeCategory && (
            <Link href={hrefWith(p, { categoria: null })} scroll={false} className={cn(chipClass(true), "pl-2.5 sm:pl-2.5")}>
              <CategoryArt category={activeCategory} className="text-[20px]" />
              {activeCategory.name}
              <X className="-mr-1 size-3.5" strokeWidth={2.4} />
            </Link>
          )}
        </FilterBar>
      )}

      <SearchPending>
      {empty ? (
        <EmptyResults
          view={empty}
          params={p}
          // a loja existe com a grafia digitada: corrigir a palavra não muda nada
          didYouMean={fit ? null : result.didYouMean}
          // sem busca, as duas listas já estão no começo da página
          popular={p.q ? popular : []}
          categories={p.q ? visibleCats : []}
          canRequest={wanted !== null}
          city={askCity}
        />
      ) : tab === "produtos" ? (
        products.length > 0 ? (
          <div className="stagger grid grid-cols-1 gap-x-10 md:grid-cols-2">
            {products.map((prod) => (
              <div key={prod.id} className="border-b border-line last:border-0 md:[&:nth-last-child(2):nth-child(odd)]:border-0">
                <ProductRow product={prod} />
              </div>
            ))}
          </div>
        ) : (
          <IllustratedEmpty
            emoji="🛍️"
            side={["🔎", "✨"]}
            title="Nenhum item com esse nome"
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
          <StoreList stores={primary} from="SEARCH" columns={2} renderRow={storeRow} />
          {related.length > 0 && (
            <section className="mt-6 sm:mt-8">
              <h2 className="mb-1 text-[16px] font-semibold text-ink sm:text-[18px]">Também pode te interessar</h2>
              <StoreList stores={related} from="SEARCH" columns={2} renderRow={storeRow} />
            </section>
          )}
          {wanted && (
            <section className="mt-6 grid justify-items-center gap-2.5 rounded-[20px] bg-sunken px-4 py-5 text-center sm:mt-8 sm:gap-3 sm:px-5 sm:py-6">
              {/* com loja na tela, "ainda não temos" poderia ser injusto com ela */}
              <h2 className="text-[15px] font-semibold text-ink sm:text-[16px]">
                {found ? "Não achou o que procurava?" : `Ainda não temos “${shortTerm(wanted.label)}” em ${askCity.name}`}
              </h2>
              {found && (
                <p className="-mt-1 max-w-sm text-[13px] text-fg-2 sm:text-[14px]">
                  Toque e a gente anota que falta “{shortTerm(wanted.label)}” em {askCity.name}.
                </p>
              )}
              <StoreRequest
                key={`${askCity.slug}:${wanted.term}`}
                term={p.q}
                city={askCity.name}
                tone={found || result.didYouMean ? "light" : "coral"}
              />
            </section>
          )}
          {suggestions.length > 0 && (
            <section className="mt-7 sm:mt-10">
              <h2 className="text-[16px] font-semibold text-ink sm:text-[18px]">Outras lojas pra você</h2>
              <p className="mb-1 text-[12.5px] text-fg-2 sm:text-[13px]">As mais bem avaliadas de {city.name}</p>
              <StoreList stores={suggestions} from="SEARCH" columns={2} favoriteIds={favoriteIds} />
            </section>
          )}
        </>
      ) : (
        <StoreList stores={stores} from="SEARCH" favoriteIds={favoriteIds} />
      )}
      </SearchPending>
    </div>
  );
}

function EmptyResults({
  view,
  params,
  didYouMean,
  popular,
  categories,
  canRequest,
  city,
}: {
  view: EmptyView;
  params: Params;
  didYouMean: string | null;
  popular: { query: string; normalized: string }[];
  categories: Awaited<ReturnType<typeof getCategories>>;
  /** mostra "Quero essa loja no Vitraa" */
  canRequest: boolean;
  /** cidade do pedido: a escrita na busca ou a do app */
  city: { slug: string; name: string };
}) {
  return (
    <div className="mt-1 grid grid-cols-1 gap-6 sm:mt-2 sm:gap-8">
      {/* cidade sem loja: o mesmo aviso do Início */}
      <IllustratedEmpty
        emoji={view.emptyCity ? "🏪" : "🔍"}
        side={view.emptyCity ? ["🌙", "🔎"] : ["🍕", "💊"]}
        title={view.title}
        description={view.description}
        action={
          <>
            {view.jump && <CityJump slug={view.jump.slug} className={pillButton("coral")} />}
            {view.emptyCity && (
              <Link href="/cadastro/empresa" className={pillButton(view.jump ? "light" : "coral")}>
                Cadastre sua loja
              </Link>
            )}
            {view.see && (
              <Link href={view.see.href} scroll={false} className={pillButton("coral")}>
                {view.see.label}
              </Link>
            )}
            {view.clear && (
              <Link href={clearHref(params)} scroll={false} className={pillButton("light")}>
                Limpar filtros
              </Link>
            )}
            {didYouMean && (
              <Link href={hrefWith(params, { q: didYouMean })} className={pillButton("coral")}>
                Buscar “{didYouMean}”
              </Link>
            )}
            {/* com sugestão de grafia, ela continua sendo o botão principal */}
            {canRequest && (
              <StoreRequest key={`${city.slug}:${params.q}`} term={params.q} city={city.name} tone={didYouMean ? "light" : "coral"} />
            )}
          </>
        }
      />

      {popular.length > 0 && (
        <section>
          <h2 className="mb-2.5 text-[16px] font-semibold text-ink sm:mb-3 sm:text-[18px]">Buscas em alta</h2>
          <TrendingChips popular={popular} className="flex-wrap" />
        </section>
      )}

      {categories.length > 0 && (
        <section>
          <h2 className="mb-2.5 text-[16px] font-semibold text-ink sm:mb-3 sm:text-[18px]">Ou navegue por categoria</h2>
          <CategoryTiles categories={categories} />
        </section>
      )}
    </div>
  );
}

/** Buscas em alta: chips cinza-claro; as 3 primeiras ganham o foguinho 3D */
function TrendingChips({ popular, className }: { popular: { query: string; normalized: string }[]; className?: string }) {
  return (
    <div className={cn("flex gap-2", className)}>
      {popular.map((s, i) => (
        <Link
          key={s.normalized}
          href={`/buscar?q=${encodeURIComponent(s.query)}`}
          className="hit-y relative inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-sunken px-3 text-[13px] text-fg transition-[background-color,transform] duration-200 hover:bg-raised active:scale-[.96] motion-reduce:active:scale-100 sm:px-3.5 sm:text-[14px]"
        >
          {i < 3 ? (
            <Flame aria-hidden className="size-3.5 text-coral sm:size-4" />
          ) : (
            <Search aria-hidden className="size-3.5 text-fg-3 sm:size-4" />
          )}
          {s.query}
        </Link>
      ))}
    </div>
  );
}
