import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { applyStoreFilters, getFavoriteStores, getHomeData, storeQuality } from "@/lib/queries/public";
import { HeroCarousel } from "@/components/site/hero-carousel";
import { heroToBanner } from "@/components/site/promo-banner";
import { CategoryArt, CategoryTiles, shortCategoryName } from "@/components/site/category-grid";
import { greeting } from "@/components/site/site-header";
import { CouponCard } from "@/components/site/coupon-card";
import { StoreCard } from "@/components/site/store-card";
import { Band, Rail, SectionHeader, pill } from "@/components/site/bits";
import { ProductTile, TopTenCover } from "@/components/site/discovery/product-tile";
import { TagTabs } from "@/components/site/discovery/tag-tabs";
import { FavoriteRail } from "@/components/site/discovery/favorite-rail";
import { FilterBar } from "@/components/site/discovery/filter-bar";
import { StoreList } from "@/components/site/discovery/store-list";
import { IllustratedEmpty, pillButton } from "@/components/site/discovery/empty";
import {
  NO_FILTERS,
  activeFilterCount,
  one,
  readFilters,
  toStoreFilters,
  writeFilters,
  type DiscoveryFilters,
} from "@/components/site/discovery/filters";
import { cn } from "@/lib/utils";
import { Emoji } from "@/components/brand/emoji";
import { InstallCard } from "@/components/pwa/install-card";

export default async function HomePage(props: PageProps<"/">) {
  const sp = await props.searchParams;
  const f = readFilters(sp);
  const catParam = one(sp, "cat").slice(0, 60) || null;
  const [data, user] = await Promise.all([getHomeData(), getCurrentUser()]);
  const favorites = user ? await getFavoriteStores(user.id) : [];
  const favoriteIds = user ? favorites.map((s) => s.id) : undefined;

  // abas "Explorar | Restaurantes | Lanches…" filtram a lista por categoria sem sair da home
  const cat = data.categories.some((c) => c.slug === catParam) ? catParam : null;
  const list = applyStoreFilters(
    cat ? data.stores.filter((s) => s.category.slug === cat) : data.stores,
    toStoreFilters(f),
  );
  const filtered = activeFilterCount(f) > 0 || Boolean(cat);
  const href = (patch: Partial<DiscoveryFilters> & { cat?: string | null }) => {
    const qs = writeFilters(new URLSearchParams(), { ...f, ...patch });
    const c = "cat" in patch ? patch.cat : cat;
    if (c) qs.set("cat", c);
    const q = qs.toString();
    return q ? `/?${q}#lojas` : "/#lojas";
  };
  const hrefFor = (patch: Partial<DiscoveryFilters>) => href(patch);

  // "Lojas em destaque": patrocinadas (HOME_FEATURED) + as mais bem colocadas
  const featuredIds = new Set(data.featured.map((p) => p.store.id));
  const highlights = [
    ...data.featured.map((p) => ({ store: p.store, promotionId: p.promotionId as string | null })),
    ...data.stores
      .filter((s) => !featuredIds.has(s.id) && s.open)
      .sort((a, b) => storeQuality(b) - storeQuality(a))
      .map((s) => ({ store: s, promotionId: null })),
  ].slice(0, 10);

  const freeDelivery = data.stores.filter((s) => s.deliveryAvailable && s.deliveryFee === 0).length;
  // atalhos em pílula logo abaixo do título (como "Reunião do dia" no fivebot)
  const shortcuts = [
    data.counts.open > 0 && { href: hrefFor({ aberto: true }), emoji: "🔥", label: "Abertas agora" },
    freeDelivery > 0 && { href: hrefFor({ gratis: true }), emoji: "🛵", label: "Entrega grátis" },
    data.counts.coupons > 0 && { href: "/cupons", emoji: "💎", label: `${data.counts.coupons} cupons` },
    user && favorites.length > 0 && { href: "/favoritos", emoji: "❤️", label: "Favoritas" },
  ].filter(Boolean) as { href: string; emoji: string; label: string }[];

  const first = user?.name.split(" ")[0];
  const heroCats = data.categories.slice(0, 5);
  const open = data.counts.open;

  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
      {/* TOPO: mascotes 3D + pergunta grande em cinza com a palavra-chave em preto */}
      <section className="rise pt-5 text-center md:pt-10 lg:pt-12" aria-labelledby="home-title">
        {heroCats.length > 0 && (
          <div aria-hidden className="flex justify-center gap-2.5 text-[46px] sm:gap-4 md:text-[60px]">
            {heroCats.map((c, i) => (
              <span key={c.slug} className="bob" style={{ "--i": i } as React.CSSProperties}>
                <CategoryArt category={c} />
              </span>
            ))}
          </div>
        )}
        <h1
          id="home-title"
          className="mx-auto mt-4 max-w-[13ch] text-[34px] font-bold leading-[1.02] tracking-[-0.05em] text-muted sm:max-w-[16ch] md:mt-6 md:text-[52px]"
        >
          {greeting()}
          {first ? `, ${first}` : ""}. O que {first ? "você" : "a cidade"} <span className="text-ink">pede</span> hoje?
        </h1>
        <p className="mx-auto mt-3 max-w-[40ch] text-[14px] text-fg-2 md:text-[15px]">
          {open > 0 ? (
            <>
              {open === 1 ? "Há " : "São "}
              <b className="font-semibold text-ink">{open}</b> {open === 1 ? "loja aberta" : "lojas abertas"} agora
            </>
          ) : (
            <>
              <b className="font-semibold text-ink">{data.counts.stores}</b> lojas na cidade
            </>
          )}
          {data.counts.coupons > 0 ? (
            <>
              {" "}
              e <b className="font-semibold text-ink">{data.counts.coupons}</b> {data.counts.coupons === 1 ? "cupom" : "cupons"} pra usar.
            </>
          ) : (
            "."
          )}
        </p>
        {shortcuts.length > 0 && (
          <div className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 pb-2 pt-1 sm:mx-0 sm:flex-wrap sm:justify-center sm:px-0 md:mt-7">
            {shortcuts.map((s) => (
              <Link key={s.href} href={s.href} className={cn(pill(), "h-10 pl-2.5 pr-4 font-medium text-ink max-sm:first:ml-auto max-sm:last:mr-auto")}>
                <span aria-hidden className="text-[20px] leading-none">
                  <Emoji char={s.emoji} />
                </span>
                {s.label}
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* CONVITE: INSTALAR O APP (só celular/Chrome; some depois de instalado) */}
      <InstallCard className="mt-5 md:hidden" />

      {/* CATEGORIAS (no lg+ elas ficam na barra lateral) */}
      <section className="rise mt-6 md:mt-10 lg:hidden" style={{ "--d": 1 } as React.CSSProperties} aria-label="Categorias">
        <CategoryTiles categories={data.categories} />
      </section>

      {/* BANNERS PAGOS (HOME_HERO) */}
      {data.slides.length > 0 && (
        <section className="rise mt-8 md:mt-10" style={{ "--d": 2 } as React.CSSProperties} aria-label="Destaques">
          <HeroCarousel banners={data.slides.map((s) => heroToBanner(s))} label="Destaques patrocinados" />
        </section>
      )}

      {/* TOP 10 (mais pedidos pelo WhatsApp; completa com destaques das lojas) */}
      {data.top.items.length >= 4 && (
        <Band tone="amber" className="reveal mt-8 md:mt-10">
          <SectionHeader
            icon={<Emoji char="🏆" />}
            title={data.top.ranked >= 3 ? "Top 10 mais pedidos" : "Top 10 da cidade"}
            caption={data.top.ranked >= 3 ? "O que Rinópolis mais pediu nos últimos 30 dias" : "Os destaques e as promoções das lojas"}
          />
          <Rail>
            <TopTenCover real={data.top.ranked >= 3} />
            {data.top.items.map((p, i) => (
              <ProductTile key={p.id} item={p} rank={i + 1} />
            ))}
          </Rail>
        </Band>
      )}

      {/* OFERTAS DO DIA */}
      {data.deals.length > 0 && (
        <Band tone="coral" className="reveal mt-4 md:mt-5">
          <SectionHeader icon={<Emoji char="⏰" />} title="Ofertas do dia" caption="Preços baixos por tempo limitado" />
          <Rail>
            {data.deals.map((d) => (
              <ProductTile key={d.id} item={d} />
            ))}
          </Rail>
        </Band>
      )}

      {/* LOJAS EM DESTAQUE (patrocinadas primeiro) */}
      {highlights.length > 0 && (
        <Band tone="ink" className="reveal mt-4 md:mt-5">
          <SectionHeader dark icon={<Emoji char="⭐" />} title="Lojas em destaque" caption="Escolhidas a dedo na cidade" href="#lojas" />
          <div className="stagger no-scrollbar -mx-4 grid snap-x auto-cols-[45%] grid-flow-col grid-rows-2 gap-2.5 overflow-x-auto scroll-px-4 px-4 sm:mx-0 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-3 sm:grid-rows-none sm:px-0 md:grid-cols-4 lg:grid-cols-5">
            {highlights.map((h) => (
              <StoreCard
                key={h.store.id}
                store={h.store}
                from="HOME"
                sponsored={Boolean(h.promotionId)}
                promotionId={h.promotionId}
                className="snap-start"
              />
            ))}
          </div>
        </Band>
      )}

      {/* PEÇA DE NOVO (favoritos, logado) */}
      {favorites.length > 0 && (
        <Band tone="lavender" className="reveal mt-4 md:mt-5">
          <SectionHeader icon={<Emoji char="❤️" />} title="Peça de novo" caption="Suas lojas favoritas" href="/favoritos" />
          <FavoriteRail stores={favorites.slice(0, 16)} />
        </Band>
      )}

      {/* CUPONS */}
      {data.coupons.length > 0 && (
        <Band tone="mint" className="reveal mt-4 md:mt-5">
          <SectionHeader icon={<Emoji char="🎟️" />} title="Cupons pra você" caption="Copie o código e use no pedido" href="/cupons" />
          <Rail>
            {data.coupons.map((c) => (
              <CouponCard key={c.id} coupon={c} source="HOME" className="lift w-[326px] shrink-0 snap-start sm:w-[340px]" />
            ))}
          </Rail>
        </Band>
      )}

      {/* LISTA PRINCIPAL */}
      <section id="lojas" className="mt-8 scroll-mt-[calc(var(--site-header-h,64px)+8px)] md:mt-10">
        <SectionHeader
          icon={<Emoji char="🏪" />}
          title="Todas as lojas"
          caption={`${data.counts.stores} ${data.counts.stores === 1 ? "loja" : "lojas"} em Rinópolis`}
          className="!mb-1"
        />
        <FilterBar
          filters={f}
          hrefFor={hrefFor}
          count={list.length}
          clearHref={href({ ...NO_FILTERS, cat: null })}
          forceOn={{ entrega: f.entrega }}
          top={
            data.categories.length > 1 ? (
              <TagTabs
                label="Categorias de loja"
                tabs={[
                  { key: "all", label: "Explorar", href: href({ cat: null }), active: !cat },
                  ...data.categories.map((c) => ({
                    key: c.slug,
                    label: shortCategoryName(c.name),
                    href: href({ cat: c.slug }),
                    active: cat === c.slug,
                  })),
                ]}
              />
            ) : undefined
          }
        />
        {list.length > 0 ? (
          <div className="mt-1 rounded-[28px] bg-card px-3 py-3 shadow-float sm:px-5 sm:py-4">
            <StoreList stores={list} from="HOME" favoriteIds={favoriteIds ?? []} />
          </div>
        ) : (
          <IllustratedEmpty
            emoji="🏪"
            side={["🌙", "🔎"]}
            title={filtered ? "Nenhuma loja com esses filtros" : "Nenhuma loja por aqui ainda"}
            description={
              filtered
                ? "Tente tirar um filtro — pode ser que as lojas estejam fechadas agora ou não façam entrega."
                : "Seja o primeiro comércio de Rinópolis no PedeRino."
            }
            action={
              filtered ? (
                <Link href={href({ ...NO_FILTERS, cat: null })} scroll={false} className={pillButton("light")}>
                  Limpar filtros
                </Link>
              ) : (
                <Link href="/cadastro/empresa" className={pillButton("coral")}>
                  Cadastre sua loja
                </Link>
              )
            }
          />
        )}
      </section>
    </div>
  );
}
