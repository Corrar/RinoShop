import { currentCity } from "@/lib/city";
import type { Metadata } from "next";
import { storeKind } from "@/lib/verticals";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { db } from "@/lib/db";
import { OTHER_CATEGORY_SLUG } from "@/lib/constants";
import { storeRequestTerm } from "@/lib/store-request";
import { BackLink } from "@/components/ui/back-link";
import { getCurrentUser } from "@/lib/auth";
import {
  applyStoreFilters,
  getAllStoreCards,
  getCategories,
  getCategoryTop,
  getFavoriteIds,
  getHeroSlides,
  popularTags,
  storeQuality,
} from "@/lib/queries/public";
import { categoryEmoji } from "@/lib/visuals";
import { cn, normalize } from "@/lib/utils";
import { CategoryChips, CategoryGrid } from "@/components/site/category-grid";
import { HeroCarousel } from "@/components/site/hero-carousel";
import { heroToBanner, type PromoBannerData } from "@/components/site/promo-banner";
import { SearchBox } from "@/components/site/search-box";
import { StoreCard } from "@/components/site/store-card";
import { CHIP_RAIL, SectionHeader } from "@/components/site/bits";
import { FilterBar, chipClass } from "@/components/site/discovery/filter-bar";
import { StoreList } from "@/components/site/discovery/store-list";
import { IllustratedEmpty, pillButton } from "@/components/site/discovery/empty";
import { StoreRequest } from "@/components/site/discovery/store-request";
import {
  NO_FILTERS,
  activeFilterCount,
  one,
  readFilters,
  toStoreFilters,
  writeFilters,
  type DiscoveryFilters,
} from "@/components/site/discovery/filters";
import { Emoji } from "@/components/brand/emoji";

async function getCategory(slug: string) {
  return db.category.findFirst({ where: { slug, active: true } });
}

export async function generateMetadata(props: PageProps<"/categoria/[slug]">): Promise<Metadata> {
  const { slug } = await props.params;
  const cat = await getCategory(slug);
  if (!cat) notFound();
  const city = await currentCity();
  return {
    title: `${cat.name} em ${city.name}`,
    description: `Encontre ${cat.name.toLowerCase()} em ${city.name}: horários, cupons, entrega e WhatsApp direto.`,
    alternates: { canonical: `/categoria/${cat.slug}` },
  };
}

export default async function CategoryPage(props: PageProps<"/categoria/[slug]">) {
  const [{ slug }, sp] = await Promise.all([props.params, props.searchParams]);
  const cat = await getCategory(slug);
  if (!cat) notFound();

  const f = readFilters(sp);
  const tag = one(sp, "tag").slice(0, 60) || null;
  const href = (patch: Partial<DiscoveryFilters> & { tag?: string | null }, hash = "") => {
    const n = { ...f, ...patch };
    const qs = writeFilters(new URLSearchParams(), n);
    const t = "tag" in patch ? patch.tag : tag;
    if (t) qs.set("tag", t);
    const s = qs.toString();
    return `/categoria/${slug}${s ? `?${s}` : ""}${hash}`;
  };

  const [all, top, categories, slides, user, city] = await Promise.all([
    // loja com esta como segunda categoria também aparece aqui
    getAllStoreCards({ OR: [{ categoryId: cat.id }, { extraCategoryId: cat.id }] }),
    getCategoryTop(cat.id),
    getCategories(),
    getHeroSlides(),
    getCurrentUser(),
    currentCity(),
  ]);
  const favoriteIds = user ? [...(await getFavoriteIds(user.id))] : [];

  const ranked = [...all].sort((a, b) => storeQuality(b) - storeQuality(a));
  const stores = applyStoreFilters(ranked, toStoreFilters(f, { tag }));
  const tags = popularTags(ranked, 12);
  const filtered = activeFilterCount(f) > 0 || Boolean(tag);
  const emoji = categoryEmoji(cat);
  // "Celulares e Eletrônicos" cortava o placeholder em celular de 360px: fica "Buscar em Celulares"
  const shortName = cat.name.length > 12 ? cat.name.split(" e ")[0] : cat.name;
  // a categoria atual vem primeiro, para o chip ativo ficar à vista no celular
  const visibleCats = [
    ...categories.filter((c) => c.slug === slug),
    ...categories.filter((c) => c.slug !== slug && c.count > 0),
  ];
  const others = categories.filter((c) => c.slug !== slug && c.count > 0);
  const openCount = all.filter((s) => s.open).length;
  // lista vazia com filtro: diz qual filtro esvaziou (e não só "nenhuma loja" sob "3 lojas")
  const withoutOpen = f.aberto ? applyStoreFilters(ranked, toStoreFilters({ ...f, aberto: false }, { tag })).length : 0;
  const allClosed = stores.length === 0 && withoutOpen > 0;
  // categoria sem loja: dá para pedir ("Outros" não diz que loja falta)
  const canRequest = all.length === 0 && slug !== OTHER_CATEGORY_SLUG && storeRequestTerm(cat.name) !== null;
  // a próxima a abrir: hoje antes de amanhã; no mesmo dia, pelo horário ("HH:MM" ordena como texto)
  const nextRank = (l: string) => (l.startsWith("Abre hoje") ? 0 : l.startsWith("Abre amanhã") ? 1 : 2);
  const nextStore = allClosed
    ? ranked
        .filter((s) => s.openLabel.startsWith("Abre "))
        .sort((a, b) => nextRank(a.openLabel) - nextRank(b.openLabel) || a.openLabel.localeCompare(b.openLabel))[0]
    : undefined;

  // banners: anúncios HOME_HERO de lojas da categoria + destaques automáticos (cupons, entrega grátis)
  const freeCount = all.filter((s) => s.deliveryAvailable && s.deliveryFee === 0).length;
  const bestPct = Math.max(0, ...all.map((s) => (s.topCoupon?.discountType === "PERCENT" ? s.topCoupon.discountValue : 0)));
  const withCoupon = all.filter((s) => s.couponCount > 0).length;
  const banners: PromoBannerData[] = [
    ...slides.filter((s) => s.store.categorySlug === slug).map((s) => heroToBanner(s, "CATEGORY")),
    ...(withCoupon > 0
      ? [
          {
            id: "cupons",
            href: href({ cupom: true }, "#lojas"),
            // título curto (a página já é da categoria) para o "15% OFF" caber no banner
            title: bestPct > 0 ? `Cupons com ${bestPct}% OFF` : `Cupons de desconto em ${cat.name}`,
            subtitle: `${withCoupon} ${withCoupon === 1 ? "loja com cupom" : "lojas com cupom"}`,
            bg: cat.color,
            emoji: "🎟️",
            cta: "Ver lojas",
          },
        ]
      : []),
    ...(freeCount > 0
      ? [
          {
            id: "gratis",
            href: href({ gratis: true }, "#lojas"),
            title: "Entrega Grátis",
            subtitle: `${freeCount} ${freeCount === 1 ? "loja" : "lojas"} de ${cat.name.toLowerCase()}`,
            bg: "#50A773",
            emoji: "🛵",
            cta: "Aproveitar",
          },
        ]
      : []),
  ];

  // "Lojas em destaque": CATEGORY_TOP (pago) + as mais bem colocadas abertas
  const topIds = new Set(top.map((t) => t.store.id));
  const highlights = [
    ...top.map((t) => ({ store: t.store, promotionId: t.promotionId as string | null })),
    ...ranked.filter((s) => !topIds.has(s.id) && s.open).map((s) => ({ store: s, promotionId: null })),
  ].slice(0, 10);

  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
      {/* topo no celular: voltar + "Buscar em {categoria}" */}
      <div className="flex items-center gap-1 pt-[calc(8px+env(safe-area-inset-top))] md:hidden">
        <BackLink href="/" aria-label="Voltar" className="hit relative -ml-1.5 grid size-9 shrink-0 place-items-center rounded-full text-coral active:bg-sunken">
          <ChevronLeft className="size-[22px]" strokeWidth={2} />
        </BackLink>
        <SearchBox scope={{ slug, name: cat.name }} placeholder={`Buscar em ${shortName}`} className="min-w-0 flex-1" />
      </div>

      {/* título (desktop) */}
      <header className="hidden pt-8 md:block">
        <nav className="flex items-center gap-1 text-[13px] text-fg-2" aria-label="Navegação">
          <Link href="/" className="hover:text-coral">
            Início
          </Link>
          <ChevronRight className="size-3.5 text-fg-3" />
          <span>Categorias</span>
        </nav>
        <h1 className="mt-1 flex items-center gap-2 text-[28px] font-semibold text-ink">
          <Emoji char={emoji} />
          {cat.name}
        </h1>
        <p className="mt-0.5 text-[14px] text-fg-2">
          {all.length} {all.length === 1 ? "loja" : "lojas"} em {city.name}
          {openCount > 0 && ` · ${openCount} ${openCount === 1 ? "aberta" : "abertas"} agora`}
        </p>
      </header>

      {/* categorias (a atual em destaque) */}
      <CategoryChips
        className="mt-1.5 sm:mt-3 md:mt-5"
        categories={visibleCats}
        active={slug}
        allLabel={null}
        wrap={false}
        hrefFor={(s) => `/categoria/${s ?? slug}`}
      />

      {/* sub-categorias: tags mais comuns */}
      {tags.length > 1 && (
        <div className={cn("no-scrollbar -mx-4 mt-1.5 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:mt-3 sm:flex-wrap sm:px-0", CHIP_RAIL)}>
          <Link href={href({ tag: null })} scroll={false} className={chipClass(!tag)}>
            Tudo
          </Link>
          {tags.map((t) => {
            const on = Boolean(tag && normalize(tag) === normalize(t.tag));
            return (
              <Link
                key={t.tag}
                href={href({ tag: on ? null : t.tag })}
                scroll={false}
                aria-current={on ? "true" : undefined}
                className={cn(chipClass(on), "capitalize")}
              >
                {t.tag}
              </Link>
            );
          })}
        </div>
      )}

      {/* banners */}
      {banners.length > 0 && (
        <section className="mt-3 sm:mt-4 md:mt-6" aria-label={`Promoções em ${cat.name}`}>
          <HeroCarousel banners={banners} label={`Promoções em ${cat.name}`} />
        </section>
      )}

      {/* aviso verde de entrega grátis */}
      {freeCount > 0 && (
        <Link
          href={href({ gratis: true }, "#lojas")}
          scroll={false}
          className="hit-y relative mt-3 flex h-9 items-center justify-center gap-1.5 rounded-full border border-mint/70 px-4 text-[13px] text-fg transition-colors hover:bg-mint-soft sm:mt-4 sm:inline-flex sm:h-11 sm:text-[14px] sm:justify-start"
        >
          <span aria-hidden>🛵</span>
          <span>
            <b className="font-medium text-mint">Entrega Grátis</b> em {freeCount} {freeCount === 1 ? "loja" : "lojas"}
          </span>
          <ChevronRight className="size-4 text-mint" />
        </Link>
      )}

      {/* lojas em destaque */}
      {highlights.length > 1 && (
        <section className="mt-6 sm:mt-7 md:mt-10">
          <SectionHeader title="Lojas em destaque" href="#lojas" />
          <div className="stagger no-scrollbar -mx-4 grid snap-x auto-cols-[max(42%,152px)] grid-flow-col gap-2 overflow-x-auto scroll-px-4 px-4 sm:mx-0 sm:auto-cols-auto sm:gap-2.5 sm:grid-flow-row sm:grid-cols-3 sm:px-0 md:grid-cols-4 lg:grid-cols-5">
            {highlights.map((h) => (
              <StoreCard
                key={h.store.id}
                store={h.store}
                from="CATEGORY"
                sponsored={Boolean(h.promotionId)}
                promotionId={h.promotionId}
                className="snap-start"
              />
            ))}
          </div>
        </section>
      )}

      {/* todas as lojas */}
      <section id="lojas" className="mt-6 scroll-mt-4 sm:mt-7 md:mt-10 md:scroll-mt-[calc(var(--site-header-h,72px)+8px)]">
        <SectionHeader title={`Lojas de ${cat.name.toLowerCase()}`} className="!mb-0" />
        <FilterBar
          filters={f}
          hrefFor={(patch) => href(patch)}
          count={stores.length}
          clearHref={filtered ? href({ ...NO_FILTERS, tag: null }) : undefined}
          kind={storeKind(cat.slug)}
        />
        {stores.length === 0 ? (
          <IllustratedEmpty
            emoji={emoji}
            side={["🔎", "🌙"]}
            title={
              allClosed
                ? withoutOpen === 1
                  ? `A loja ${withoutOpen < all.length ? "com esses filtros" : `de ${cat.name.toLowerCase()}`} está fechada agora`
                  : `As ${withoutOpen} lojas ${withoutOpen < all.length ? "com esses filtros" : `de ${cat.name.toLowerCase()}`} estão fechadas agora`
                : all.length
                  ? `Nenhuma das ${all.length} lojas tem esses filtros`
                  : "Ainda não há lojas nesta categoria"
            }
            description={
              allClosed
                ? `${nextStore ? `${nextStore.name} ${nextStore.openLabel.replace(/^Abre/, "abre")}. ` : ""}Dá para ver as lojas e o catálogo mesmo fechadas.`
                : all.length
                  ? "Tente remover algum filtro para ver mais opções."
                  : canRequest
                    ? "Peça essa loja ou, se o negócio é seu, cadastre no Vitraa."
                    : "Conhece algum comércio dessa área? Convide para entrar no Vitraa."
            }
            action={
              allClosed ? (
                <Link href={href({ aberto: false }, "#lojas")} scroll={false} className={pillButton("light")}>
                  Ver {withoutOpen === 1 ? "a loja" : `as ${withoutOpen} lojas`}
                </Link>
              ) : all.length ? (
                <Link href={`/categoria/${slug}`} scroll={false} className={pillButton("light")}>
                  Limpar filtros ({all.length} {all.length === 1 ? "loja" : "lojas"})
                </Link>
              ) : (
                <>
                  {canRequest && <StoreRequest key={`${city.slug}:${slug}`} term={cat.name} city={city.name} />}
                  <Link href="/cadastro/empresa" className={pillButton(canRequest ? "light" : "coral")}>
                    Cadastrar um negócio
                  </Link>
                </>
              )
            }
          />
        ) : (
          <StoreList stores={stores} from="CATEGORY" favoriteIds={favoriteIds} />
        )}
      </section>

      {others.length > 0 && (
        <section className="mt-8 sm:mt-12">
          <SectionHeader title="Outras categorias" />
          <CategoryGrid categories={others} />
        </section>
      )}
    </div>
  );
}
