import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { applyStoreFilters, getFavoriteStores, getHomeData, storeQuality } from "@/lib/queries/public";
import { HeroCarousel } from "@/components/site/hero-carousel";
import { heroToBanner } from "@/components/site/promo-banner";
import { CategoryTiles, shortCategoryName } from "@/components/site/category-grid";
import { greeting } from "@/components/site/site-header";
import { CouponCard } from "@/components/site/coupon-card";
import { StoreCard } from "@/components/site/store-card";
import { Rail, SectionHeader } from "@/components/site/bits";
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
  const strips = [
    freeDelivery > 0 && {
      href: hrefFor({ gratis: true }),
      emoji: "🛵",
      text: (
        <>
          <b className="font-medium text-mint">Entrega Grátis</b> em {freeDelivery} {freeDelivery === 1 ? "loja" : "lojas"}
        </>
      ),
      tone: "border border-mint/60 text-fg",
    },
    data.counts.open > 0 && {
      href: hrefFor({ aberto: true }),
      emoji: "🔥",
      text: <>{data.counts.open === 1 ? "1 loja aberta agora" : `${data.counts.open} lojas abertas agora`}</>,
      tone: "bg-[#FFF5D6] text-[#8A6200]",
    },
  ].filter(Boolean) as { href: string; emoji: string; text: React.ReactNode; tone: string }[];

  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
      {/* SAUDAÇÃO + CUPONS */}
      <div className="flex items-center justify-between gap-3 pt-2 md:pt-7">
        <div className="min-w-0">
          <h1 className="truncate text-[18px] font-semibold leading-tight text-ink md:text-[24px]">
            {greeting()}
            {user ? `, ${user.name.split(" ")[0]}` : "!"}
          </h1>
          <Link
            href={user ? "/favoritos" : "/entrar"}
            className="mt-0.5 inline-flex items-center gap-0.5 text-[13.5px] font-medium text-lavender"
          >
            {user ? "Ver minhas lojas favoritas" : "Entre e salve suas lojas"}
            <ChevronRight className="size-4" strokeWidth={2.2} />
          </Link>
        </div>
        {data.counts.coupons > 0 && (
          <Link
            href="/cupons"
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#F1EAFD] px-3 text-[13px] font-medium text-lavender transition-opacity active:opacity-70"
          >
            <span className="text-[17px] leading-none">
              <Emoji char="💎" />
            </span>
            {data.counts.coupons} cupons pra usar
          </Link>
        )}
      </div>

      {/* CONVITE: INSTALAR O APP (só celular/Chrome; some depois de instalado) */}
      <InstallCard className="mt-4 md:hidden" />

      {/* CATEGORIAS */}
      <section className="rise mt-4 md:mt-6" style={{ "--d": 1 } as React.CSSProperties} aria-label="Categorias">
        <CategoryTiles categories={data.categories} />
      </section>

      {/* BANNERS PAGOS (HOME_HERO) */}
      {data.slides.length > 0 && (
        <section className="rise mt-6 md:mt-8" style={{ "--d": 2 } as React.CSSProperties} aria-label="Destaques">
          <HeroCarousel banners={data.slides.map((s) => heroToBanner(s))} label="Destaques patrocinados" />
        </section>
      )}

      {/* FAIXAS INFORMATIVAS */}
      {strips.length > 0 && (
        <div className="rise no-scrollbar -mx-4 mt-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0" style={{ "--d": 3 } as React.CSSProperties}>
          {strips.map((s) => (
            <Link
              key={s.href}
              href={s.href}
              className={cn(
                "press inline-flex h-10 shrink-0 items-center gap-2 rounded-full pl-3 pr-2.5 text-[13.5px]",
                s.tone,
              )}
            >
              <span aria-hidden className="text-[18px] leading-none">
                <Emoji char={s.emoji} />
              </span>
              <span>{s.text}</span>
              <ChevronRight className="size-4 opacity-70" />
            </Link>
          ))}
        </div>
      )}

      {/* TOP 10 (mais pedidos pelo WhatsApp; completa com destaques das lojas) */}
      {data.top.items.length >= 4 && (
        <section className="reveal mt-8 md:mt-10">
          <SectionHeader
            title={data.top.ranked >= 3 ? "Top 10 mais pedidos" : "Top 10 da cidade"}
            caption={data.top.ranked >= 3 ? "O que Rinópolis mais pediu nos últimos 30 dias" : "Os destaques e as promoções das lojas"}
          />
          <Rail>
            <TopTenCover real={data.top.ranked >= 3} />
            {data.top.items.map((p, i) => (
              <ProductTile key={p.id} item={p} rank={i + 1} />
            ))}
          </Rail>
        </section>
      )}

      {/* OFERTAS DO DIA */}
      {data.deals.length > 0 && (
        <section className="reveal mt-8 md:mt-10">
          <SectionHeader title="Ofertas do dia" caption="Preços baixos por tempo limitado" />
          <Rail>
            {data.deals.map((d) => (
              <ProductTile key={d.id} item={d} />
            ))}
          </Rail>
        </section>
      )}

      {/* LOJAS EM DESTAQUE (patrocinadas primeiro) */}
      {highlights.length > 0 && (
        <section className="reveal mt-8 md:mt-10">
          <SectionHeader title="Lojas em destaque" href="#lojas" />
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
        </section>
      )}

      {/* PEÇA DE NOVO (favoritos, logado) */}
      {favorites.length > 0 && (
        <section className="reveal mt-8 md:mt-10">
          <SectionHeader title="Peça de novo" href="/favoritos" />
          <FavoriteRail stores={favorites.slice(0, 16)} />
        </section>
      )}

      {/* CUPONS */}
      {data.coupons.length > 0 && (
        <section className="reveal mt-8 md:mt-10">
          <SectionHeader title="Cupons pra você" href="/cupons" />
          <Rail>
            {data.coupons.map((c) => (
              <CouponCard key={c.id} coupon={c} source="HOME" className="lift w-[326px] shrink-0 snap-start sm:w-[340px]" />
            ))}
          </Rail>
        </section>
      )}

      {/* LISTA PRINCIPAL */}
      <section id="lojas" className="mt-8 scroll-mt-[calc(var(--site-header-h,64px)+8px)] md:mt-10">
        <SectionHeader title="Lojas" className="!mb-0" />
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
          <StoreList stores={list} from="HOME" favoriteIds={favoriteIds ?? []} />
        ) : (
          <IllustratedEmpty
            emoji="🏪"
            side={["🌙", "🔎"]}
            title={filtered ? "Nenhuma loja com esses filtros" : "Nenhuma loja por aqui ainda"}
            description={
              filtered
                ? "Tente tirar um filtro — pode ser que as lojas estejam fechadas agora ou não façam entrega."
                : "Seja o primeiro comércio de Rinópolis no RinoShop."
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
