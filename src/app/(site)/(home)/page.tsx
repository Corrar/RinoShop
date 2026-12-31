import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { currentCity } from "@/lib/city";
import { benefitLine, benefitRule, benefitValue } from "@/lib/coupon-benefit";
import { getHomePersonal } from "@/lib/home-personal";
import { personalOrEmpty } from "@/lib/home-personal-rules";
import { buildHomeShelves, shelfText, spread } from "@/lib/home-shelves";
import { zonedClock } from "@/lib/hours";
import { stampsBadge } from "@/lib/loyalty";
import { getUserLoyaltyCards } from "@/lib/loyalty-server";
import { openStores } from "@/lib/open-stores";
import { applyStoreFilters, getFavoriteStores, getHomeData } from "@/lib/queries/public";
import { jsonLdText } from "@/lib/seo";
import { siteJsonLd } from "@/lib/seo-site";
import { SERVED_CITIES } from "@/lib/served-cities";
import { siteUrl } from "@/lib/site";
import { storeZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { InstallCard } from "@/components/pwa/install-card";
import { shortCategoryName } from "@/components/site/category-grid";
import { CityJump } from "@/components/site/city-jump";
import { HeroCarousel } from "@/components/site/hero-carousel";
import { heroToBanner } from "@/components/site/promo-banner";
import { GlassSearch, type GlassCoupon } from "@/components/site/glass-search";
import { greeting } from "@/components/site/site-header";
import { StoreCard } from "@/components/site/store-card";
import { Rail } from "@/components/site/bits";
import { IllustratedEmpty, pillButton } from "@/components/site/discovery/empty";
import { FilterBar } from "@/components/site/discovery/filter-bar";
import { LIST_STEP } from "@/components/site/discovery/store-list";
import { TagTabs } from "@/components/site/discovery/tag-tabs";
import {
  NO_FILTERS,
  activeFilterCount,
  one,
  readFilters,
  toStoreFilters,
  writeFilters,
  type DiscoveryFilters,
} from "@/components/site/discovery/filters";
import { CartWaitingCard } from "@/components/site/home/cart-waiting-card";
import { CouponTickets } from "@/components/site/home/coupon-tickets";
import { DeviceLiveOrders } from "@/components/site/home/device-live-orders";
import { HomeHeading } from "@/components/site/home/heading";
import { OpenStoresPill } from "@/components/site/home/open-stores-pill";
import { HomeCategories } from "@/components/site/home/home-categories";
import { LiveOrderCard } from "@/components/site/home/live-order-card";
import { LiveRefresh } from "@/components/site/live-refresh";
import { photoToBanner } from "@/components/site/home/photo-hero";
import { PhotoList, PhotoMosaic, PhotoTile } from "@/components/site/home/photo-product";
import { Shortcuts, type Shortcut } from "@/components/site/home/shortcuts";
import { StoreShowcase } from "@/components/site/home/store-showcase";

// filtros (?cat=, ?ordem=…) são a mesma página: o Google indexa só a raiz
export const metadata: Metadata = { alternates: { canonical: "/" } };

/** espaço entre as seções */
const GAP = "mt-6 sm:mt-9 md:mt-12";
const COUPONS_MAX = 8;

export default async function HomePage(props: PageProps<"/">) {
  const sp = await props.searchParams;
  const f = readFilters(sp);
  const catParam = one(sp, "cat").slice(0, 60) || null;
  const [data, user, city] = await Promise.all([getHomeData(), getCurrentUser(), currentCity()]);
  // com login: favoritas, selos, pedido em andamento e "Repetir pedido" (dado da pessoa, fora do cache público)
  const [favorites, personal, stamps] = user
    ? await Promise.all([getFavoriteStores(user.id), personalOrEmpty(getHomePersonal(user.id, city)), getUserLoyaltyCards(user.id)])
    : [[], { live: [], reorders: [] }, []];

  const home = buildHomeShelves(data.photos);
  const banners = [...data.slides.map((s) => heroToBanner(s)), ...home.hero.map(photoToBanner)];
  const cover = banners.length > 0;
  const openNow = openStores(data.stores, city.name, zonedClock(undefined, storeZone(city.uf)).day);

  // melhores primeiro (o cupom que não serve para ninguém nem chega aqui: activeCouponWhere)
  const usable = [...data.coupons].sort((a, b) => benefitRank(b.discountType) - benefitRank(a.discountType) || (b.discountValue ?? 0) - (a.discountValue ?? 0));
  const coupons = spread(usable, (c) => c.store.id).slice(0, COUPONS_MAX);
  const benefits = new Map<string, string>();
  for (const c of usable) if (!benefits.has(c.store.id)) benefits.set(c.store.id, benefitLine(c, c.store.kind));
  // cada tíquete com uma foto diferente da loja
  const taken = new Map<string, number>();
  const couponPhotos = new Map(
    coupons.map((c) => {
      const i = taken.get(c.store.id) ?? 0;
      taken.set(c.store.id, i + 1);
      const own = home.byStore.get(c.store.id) ?? [];
      // do fim para o começo: a primeira é a que mais aparece no resto da página
      return [c.id, own.length ? own[own.length - 1 - (i % own.length)].imageUrl : null] as const;
    }),
  );

  const last = personal.reorders[0];
  const shortcuts = [
    stamps.length > 0 && { href: "/perfil#selos", art: "selos", label: "Meus selos", badge: stampsBadge(stamps) },
    last && { href: personal.reorders.length === 1 ? `/loja/${last.store.slug}?pedido=${last.orderId}&from=HOME` : "/pedidos", art: "repetir", label: "Repetir pedido" },
  ].filter(Boolean) as Shortcut[];
  // Favoritas e Cupons completam a fileira de quem já tem algum atalho (blocos pequenos, até 4)
  if (shortcuts.length > 0 || favorites.length > 0) {
    shortcuts.push({ href: "/favoritos", art: "favoritas", label: "Favoritas" }, { href: "/cupons", art: "cupons", label: "Cupons" });
  }

  // abas "Explorar | Restaurantes | Lanches…" filtram a lista por categoria sem sair da home
  const cat = data.categories.some((c) => c.slug === catParam) ? catParam : null;
  const list = applyStoreFilters(
    cat ? data.stores.filter((s) => s.category.slug === cat || s.extraCategorySlug === cat) : data.stores,
    toStoreFilters(f),
  );
  const filtered = activeFilterCount(f) > 0 || Boolean(cat);
  // no celular os filtros só aparecem quando a pessoa toca em "Filtrar"
  const filtering = filtered || one(sp, "filtrar") === "1";
  // cidade ainda sem lojas: convida a ver a outra cidade atendida (e esconde filtros que não filtram nada)
  const emptyCity = data.stores.length === 0;
  const otherCity = emptyCity ? (SERVED_CITIES.find((c) => c.slug !== city.slug) ?? null) : null;
  // a lista mostra 12 lojas por vez ("Ver mais lojas" pede mais 12)
  const shown = Math.min(500, Math.max(LIST_STEP, Number.parseInt(one(sp, "lojas"), 10) || LIST_STEP));
  const href = (patch: Partial<DiscoveryFilters> & { cat?: string | null }, extra?: Record<string, string>) => {
    const qs = writeFilters(new URLSearchParams(extra), { ...f, ...patch });
    if (filtering && !extra?.filtrar) qs.set("filtrar", "1");
    const c = "cat" in patch ? patch.cat : cat;
    if (c) qs.set("cat", c);
    const q = qs.toString();
    return q ? `/?${q}#lojas` : "/#lojas";
  };
  const hrefFor = (patch: Partial<DiscoveryFilters>) => href(patch);
  const first = user?.name.split(" ")[0];

  // cupons que a busca de vidro acha pelo nome da loja ou por "cupom"
  const searchCoupons: GlassCoupon[] = spread(usable, (c) => c.store.id)
    .slice(0, 24)
    .map((c) => ({ id: c.id, value: benefitValue(c, c.store.kind), rule: benefitRule(c), store: c.store.name, slug: c.store.slug, imageUrl: couponPhotos.get(c.id) ?? null }));

  return (
    <div className="home-in mx-auto max-w-[1200px] px-4 sm:px-6">
      {/* quem é o Vitraa para o Google: logo, perfis oficiais (Google Meu Negócio) e a busca do site */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(siteJsonLd(siteUrl())) }} />
      {/* no celular, com a foto no topo, a saudação fica só para o leitor de tela e para o Google */}
      <h1
        id="home-title"
        className={cn(
          "pt-3 text-[22px] font-semibold leading-[1.18] tracking-[-0.045em] text-muted max-[359px]:text-[20px] sm:text-[36px] md:pt-10 md:text-[48px] md:leading-[1.06]",
          cover && "max-md:sr-only",
        )}
      >
        <span className="line-clamp-1 break-all">
          {greeting(undefined, storeZone(city.uf))}
          {first ? `, ${first}` : ""}.
        </span>
        O que {first ? "você" : "a Região"} <b className="font-bold text-ink">pede</b> hoje?
      </h1>

      {/* TOPO: uma foto por loja, de ponta a ponta no celular; anúncios pagos primeiro (com "Patrocinado") */}
      {cover && (
        <section className="md:mt-7" aria-label="Destaques">
          <HeroCarousel banners={banners} look="cover" label="Destaques" />
        </section>
      )}

      {/* no celular, daqui para baixo é uma folha que sobe por cima da foto */}
      <div className={cn(cover && "relative z-10 max-md:-mx-4 max-md:-mt-7 max-md:rounded-t-[30px] max-md:bg-bg max-md:px-4 max-md:pt-4 sm:max-md:-mx-6 sm:max-md:px-6")}>
        {one(sp, "conta") === "excluida" && (
          <p role="status" className="mx-auto my-3 max-w-md rounded-full bg-mint-soft px-4 py-2 text-center text-[12.5px] font-medium text-mint sm:py-2.5 sm:text-[13.5px]">
            Sua conta foi excluída. Obrigado por ter usado o Vitraa.
          </p>
        )}

        <div className={cn("relative z-20 md:hidden", !cover && "mt-3")}>
          <GlassSearch placeholder="O que você quer hoje?" coupons={searchCoupons} />
        </div>

        {/* PEDIDO EM ANDAMENTO: com login vem da conta; sem login, dos pedidos deste aparelho */}
        {user ? (
          personal.live.length > 0 && (
            <section className="rise mt-4 grid max-w-xl grid-cols-[minmax(0,1fr)] gap-2 sm:mt-5 sm:gap-2.5 md:mt-7" aria-label="Pedido em andamento">
              {personal.live.map((o) => (
                <LiveOrderCard
                  key={o.id}
                  storeName={o.store.name}
                  logoUrl={o.store.logoUrl}
                  brandColor={o.store.brandColor}
                  number={o.number}
                  status={o.status}
                  mode={o.mode}
                  leadTimeDays={o.leadTimeDays}
                  scheduledWhen={o.scheduledWhen}
                  scheduledAhead={o.scheduledAhead}
                  service={o.service}
                  href={`/pedido/${o.id}`}
                />
              ))}
              <LiveRefresh orders={personal.live.map((o) => ({ id: o.id, status: o.status, scheduledAhead: o.scheduledAhead }))} />
            </section>
          )
        ) : (
          <DeviceLiveOrders className="rise mt-4 sm:mt-5 md:mt-7" />
        )}

        {/* SACOLA ESPERANDO: a sacola deste aparelho, com ou sem login */}
        <CartWaitingCard className="rise mt-4 sm:mt-5 md:mt-7" />

        {/* CATEGORIAS (no lg+ elas ficam na barra lateral) */}
        {data.categories.length > 0 && (
          <section className="rise mt-4 sm:mt-6 lg:hidden" style={{ "--d": 1 } as React.CSSProperties} aria-label="Categorias">
            <HomeCategories categories={data.categories} />
          </section>
        )}

        {openNow && (
          <section className="rise mt-4 sm:mt-6 md:mt-7" style={{ "--d": 2 } as React.CSSProperties} aria-label="Lojas abertas">
            <OpenStoresPill data={openNow} />
          </section>
        )}
      </div>

      {coupons.length > 0 && (
        <section className={GAP} aria-label="Cupons para usar">
          <HomeHeading
            before="Cupons para"
            word="usar"
            href="/cupons"
            linkLabel={data.coupons.length > 1 ? `Ver os ${data.coupons.length}` : "Ver tudo"}
            linkContext="cupons"
          />
          <CouponTickets coupons={coupons} photos={couponPhotos} />
        </section>
      )}

      {shortcuts.length > 0 && (
        <div className="mt-5 sm:mt-7">
          <Shortcuts items={shortcuts} />
        </div>
      )}

      {/* PRATELEIRAS POR FOTO: trilho, mosaico e lista se revezam */}
      {home.shelves.map((s, i) => (
        <section key={s.key} className={cn("reveal", GAP)} aria-label={shelfText(s.title)}>
          <HomeHeading
            {...s.title}
            href={s.more ? `/vitrine/${s.key}` : undefined} linkContext={shelfText(s.title)}
            className={s.more === "phone" ? (s.layout === "mosaic" ? "md:[&>a]:hidden" : "sm:[&>a]:hidden") : undefined}
          />
          {s.layout === "rail" ? (
            <Rail className="gap-2.5 sm:gap-4">
              {s.items.map((p) => (
                <PhotoTile key={p.id} item={p} art="h-[124px] sm:h-[184px]" className="w-[140px] shrink-0 snap-start sm:w-[200px]" />
              ))}
            </Rail>
          ) : s.layout === "mosaic" ? (
            <PhotoMosaic items={s.items} />
          ) : (
            <PhotoList items={s.items} />
          )}
          {/* CONVITE: INSTALAR O APP (só celular/Chrome; some depois de instalado). Longe do topo: o
              navegador só libera a instalação depois de carregar, e o cartão surgindo empurrava a página. */}
          {i === 0 && <InstallCard className="mt-6 md:hidden" />}
        </section>
      ))}
      {home.shelves.length === 0 && <InstallCard className="mt-6 md:hidden" />}

      {/* LOJAS EM DESTAQUE (só patrocinadas) */}
      {data.featured.length > 0 && (
        <section className={cn("reveal", GAP)} aria-label="Lojas em destaque, patrocinadas">
          <HomeHeading before="Lojas em" word="destaque" after={<small className="text-[12.5px] font-normal tracking-normal text-fg-2">patrocinadas</small>} />
          <div className="stagger no-scrollbar -mx-4 grid snap-x auto-cols-[max(42%,152px)] grid-flow-col gap-2 overflow-x-auto scroll-px-4 px-4 pb-3 sm:mx-0 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-3 sm:gap-2.5 sm:px-0 md:grid-cols-4 lg:grid-cols-5">
            {data.featured.slice(0, 10).map((p) => (
              <StoreCard key={p.store.id} store={p.store} from="HOME" sponsored promotionId={p.promotionId} className="snap-start" />
            ))}
          </div>
        </section>
      )}

      {/* TODAS AS LOJAS */}
      <section id="lojas" className={cn("scroll-mt-[calc(var(--site-header-h,64px)+8px)]", GAP)} aria-label={`Lojas de ${city.name}`}>
        <HomeHeading
          before="Lojas de"
          word={city.name}
          href={emptyCity ? undefined : filtering ? "/#lojas" : "/?filtrar=1#lojas"}
          linkLabel={filtering ? "Fechar filtros" : "Filtrar"}
          scroll={false}
          className="md:[&>a]:hidden"
        />
        {!(emptyCity && !filtered) && (
          <FilterBar
            className={cn("mb-1", !filtering && "max-md:hidden")}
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
        )}
        {list.length > 0 ? (
          <StoreShowcase
            stores={list}
            benefits={benefits}
            favoriteIds={favorites.map((s) => s.id)}
            limit={shown}
            moreHref={href({}, { lojas: String(shown + LIST_STEP) })}
          />
        ) : (
          <IllustratedEmpty
            emoji="🏪"
            side={["🌙", "🔎"]}
            title={filtered ? "Nenhuma loja com esses filtros" : `Ainda não temos lojas em ${city.name}`}
            description={
              filtered
                ? "Tente tirar um filtro — pode ser que as lojas estejam fechadas agora ou não façam entrega."
                : otherCity
                  ? `O Vitraa está chegando em ${city.name}. Enquanto isso, veja as lojas de ${otherCity.name}. Tem um comércio aqui? O cadastro é grátis.`
                  : `O Vitraa está chegando em ${city.name}. Tem um comércio aqui? O cadastro é grátis.`
            }
            action={
              filtered ? (
                <Link href={href({ ...NO_FILTERS, cat: null })} scroll={false} className={pillButton("light")}>
                  Limpar filtros
                </Link>
              ) : (
                <>
                  {otherCity && <CityJump slug={otherCity.slug} className={pillButton("coral")} />}
                  <Link href="/cadastro/empresa" className={pillButton(otherCity ? "light" : "coral")}>
                    Cadastre sua loja
                  </Link>
                </>
              )
            }
          />
        )}
      </section>
    </div>
  );
}

/** o cupom que chama mais atenção vem antes (e vira a linha verde da loja): porcentagem > valor > entrega > brinde */
const benefitRank = (type: string) => ["GIFT", "FREE_DELIVERY", "FIXED", "PERCENT"].indexOf(type);
