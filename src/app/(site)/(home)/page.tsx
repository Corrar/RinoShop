import { currentCity } from "@/lib/city";
import { SERVED_CITIES } from "@/lib/served-cities";
import { CityJump } from "@/components/site/city-jump";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { applyStoreFilters, getFavoriteStores, getHomeData } from "@/lib/queries/public";
import { HeroCarousel } from "@/components/site/hero-carousel";
import { heroToBanner } from "@/components/site/promo-banner";
import { CategoryTiles, shortCategoryName } from "@/components/site/category-grid";
import { greeting } from "@/components/site/site-header";
import { StoreCard } from "@/components/site/store-card";
import { Rail, SectionHeader, chip } from "@/components/site/bits";
import { ProductTile, TopTenCover } from "@/components/site/discovery/product-tile";
import { TagTabs } from "@/components/site/discovery/tag-tabs";
import { FavoriteRail } from "@/components/site/discovery/favorite-rail";
import { FilterBar } from "@/components/site/discovery/filter-bar";
import { LIST_STEP, StoreList } from "@/components/site/discovery/store-list";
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
import { Bike, Clock3, Heart, TicketPercent } from "lucide-react";
import { InstallCard } from "@/components/pwa/install-card";
import { getHomePersonal } from "@/lib/home-personal";
import { personalOrEmpty } from "@/lib/home-personal-rules";
import { LiveOrderCard } from "@/components/site/home/live-order-card";
import { ReorderRail } from "@/components/site/home/reorder-rail";
import { DeviceLiveOrders } from "@/components/site/home/device-live-orders";
import { CartWaitingCard } from "@/components/site/home/cart-waiting-card";
import type { Metadata } from "next";
import { jsonLdText } from "@/lib/seo";
import { siteJsonLd } from "@/lib/seo-site";
import { siteUrl } from "@/lib/site";

// filtros (?cat=, ?ordem=…) são a mesma página: o Google indexa só a raiz
export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function HomePage(props: PageProps<"/">) {
  const sp = await props.searchParams;
  const f = readFilters(sp);
  const catParam = one(sp, "cat").slice(0, 60) || null;
  const [data, user, city] = await Promise.all([getHomeData(), getCurrentUser(), currentCity()]);
  // com login: favoritas, pedido em andamento e "Peça de novo" (dado da pessoa, fora do cache público)
  const [favorites, personal] = user
    ? await Promise.all([getFavoriteStores(user.id), personalOrEmpty(getHomePersonal(user.id, city))])
    : [[], { live: [], reorders: [] }];
  const reorderStoreIds = new Set(personal.reorders.map((r) => r.store.id));
  const favoriteRail = favorites.filter((s) => !reorderStoreIds.has(s.id));
  const favoriteIds = user ? favorites.map((s) => s.id) : undefined;

  // abas "Explorar | Restaurantes | Lanches…" filtram a lista por categoria sem sair da home
  const cat = data.categories.some((c) => c.slug === catParam) ? catParam : null;
  const list = applyStoreFilters(
    cat ? data.stores.filter((s) => s.category.slug === cat || s.extraCategorySlug === cat) : data.stores,
    toStoreFilters(f),
  );
  const filtered = activeFilterCount(f) > 0 || Boolean(cat);
  // cidade ainda sem lojas: convida a ver a outra cidade atendida (e esconde filtros que não filtram nada)
  const emptyCity = data.counts.stores === 0;
  const otherCity = emptyCity ? (SERVED_CITIES.find((c) => c.slug !== city.slug) ?? null) : null;
  // a lista mostra 12 lojas por vez ("Ver mais lojas" pede mais 12)
  const shown = Math.min(500, Math.max(LIST_STEP, Number.parseInt(one(sp, "lojas"), 10) || LIST_STEP));
  const href = (patch: Partial<DiscoveryFilters> & { cat?: string | null }) => {
    const qs = writeFilters(new URLSearchParams(), { ...f, ...patch });
    const c = "cat" in patch ? patch.cat : cat;
    if (c) qs.set("cat", c);
    const q = qs.toString();
    return q ? `/?${q}#lojas` : "/#lojas";
  };
  const hrefFor = (patch: Partial<DiscoveryFilters>) => href(patch);

  // "Lojas em destaque": só as patrocinadas (HOME_FEATURED); as outras já estão na lista logo abaixo
  const highlights = data.featured.map((p) => ({ store: p.store, promotionId: p.promotionId as string | null })).slice(0, 10);

  const freeDelivery = data.stores.filter((s) => s.deliveryAvailable && s.deliveryFee === 0).length;
  // atalhos em pílula logo abaixo do título (como "Reunião do dia" no fivebot)
  const shortcuts = [
    data.counts.open > 0 && { href: hrefFor({ aberto: true }), icon: <Clock3 />, label: "Abertas agora" },
    freeDelivery > 0 && { href: hrefFor({ gratis: true }), icon: <Bike />, label: "Entrega grátis" },
    data.counts.coupons > 0 && { href: "/cupons", icon: <TicketPercent />, label: `${data.counts.coupons} cupons` },
    user && favorites.length > 0 && { href: "/favoritos", icon: <Heart />, label: "Favoritas" },
  ].filter(Boolean) as { href: string; icon: React.ReactNode; label: string }[];

  const first = user?.name.split(" ")[0];
  const open = data.counts.open;

  return (
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6">
      {/* quem é o Vitraa para o Google: logo, perfis oficiais (Google Meu Negócio) e a busca do site */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(siteJsonLd(siteUrl())) }} />
      {one(sp, "conta") === "excluida" && (
        <p role="status" className="mx-auto mt-4 max-w-md rounded-full bg-mint-soft px-4 py-2 text-center text-[12.5px] font-medium text-mint sm:py-2.5 sm:text-[13.5px]">
          Sua conta foi excluída. Obrigado por ter usado o Vitraa.
        </p>
      )}
      {/* TOPO: pergunta grande em cinza com a palavra-chave em preto */}
      <section className="rise pt-3 text-center sm:pt-5 md:pt-10 lg:pt-12" aria-labelledby="home-title">
        <h1
          id="home-title"
          className="mx-auto text-[21px] font-bold leading-[1.15] tracking-[-0.04em] text-muted sm:max-w-[16ch] sm:text-[34px] sm:leading-[1.02] sm:tracking-[-0.05em] md:mt-6 md:text-[52px]"
        >
          {greeting()}
          {first ? `, ${first}` : ""}. O que {first ? "você" : "a Região"} <span className="text-ink">pede</span> hoje?
        </h1>
        <p className="mx-auto mt-1 max-w-[46ch] text-[13px] text-fg-2 sm:mt-3 sm:max-w-[40ch] sm:text-[14px] md:text-[15px]">
          {open > 0 ? (
            <>
              {open === 1 ? "Há " : "São "}
              <b className="font-semibold text-ink">{open}</b> {open === 1 ? "loja aberta" : "lojas abertas"} agora
            </>
          ) : data.counts.stores === 0 ? (
            <>Ainda não temos lojas em {city.name}</>
          ) : (
            <>
              <b className="font-semibold text-ink">{data.counts.stores}</b> {data.counts.stores === 1 ? "loja" : "lojas"} na Região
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
          <div className="no-scrollbar -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 pb-2 pt-1 sm:mx-0 sm:mt-5 sm:flex-wrap sm:justify-center sm:px-0 md:mt-7">
            {shortcuts.map((s) => (
              <Link key={s.href} href={s.href} className={cn(chip(), "pl-3 pr-3.5 sm:h-10 sm:pl-3.5 sm:pr-4 font-medium text-ink max-sm:first:ml-auto max-sm:last:mr-auto")}>
                <span aria-hidden className="text-coral [&>svg]:size-4 sm:[&>svg]:size-[18px]">
                  {s.icon}
                </span>
                {s.label}
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* SACOLA ESPERANDO: a sacola deste aparelho, com ou sem login */}
      <CartWaitingCard className="rise mt-3 sm:mt-5 md:mt-7" />

      {/* PEDIDO EM ANDAMENTO: com login vem da conta; sem login, dos pedidos deste aparelho */}
      {user ? (
        personal.live.length > 0 && (
          <section className="rise mx-auto mt-3 grid max-w-xl gap-2 sm:mt-5 sm:gap-2.5 md:mt-7" aria-label="Pedido em andamento">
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
                service={o.service}
                href={`/pedido/${o.id}`}
              />
            ))}
          </section>
        )
      ) : (
        <DeviceLiveOrders className="rise mt-3 sm:mt-5 md:mt-7" />
      )}

      {/* CATEGORIAS (no lg+ elas ficam na barra lateral) */}
      <section className="rise mt-3 sm:mt-6 md:mt-10 lg:hidden" style={{ "--d": 1 } as React.CSSProperties} aria-label="Categorias">
        <CategoryTiles categories={data.categories} />
      </section>

      {/* PEÇA DE NOVO (pedidos da conta): antes dos banners, é o que quem volta mais quer */}
      {personal.reorders.length > 0 && (
        <section className="reveal mt-6 sm:mt-8 md:mt-10">
          <SectionHeader title="Peça de novo" caption="A sacola volta montada" href="/pedidos" linkLabel="Meus pedidos" />
          <ReorderRail items={personal.reorders} />
        </section>
      )}

      {/* BANNERS PAGOS (HOME_HERO) */}
      {data.slides.length > 0 && (
        <section className="rise mt-6 sm:mt-8 md:mt-10" style={{ "--d": 2 } as React.CSSProperties} aria-label="Destaques">
          <HeroCarousel banners={data.slides.map((s) => heroToBanner(s))} label="Destaques patrocinados" />
        </section>
      )}

      {/* TOP 10 (mais pedidos pelo WhatsApp; completa com destaques das lojas) */}
      {data.top.items.length >= 4 && (
        <section className="reveal mt-6 sm:mt-8 md:mt-10">
          <SectionHeader
            title={data.top.ranked >= 3 ? "Top 10 mais pedidos" : "Top 10 da Região"}
            caption={data.top.ranked >= 3 ? `O que ${city.name} mais pediu nos últimos 30 dias` : "Os destaques e as promoções das lojas"}
          />
          <Rail>
            <TopTenCover real={data.top.ranked >= 3} />
            {data.top.items.map((p, i) => (
              <ProductTile key={p.id} item={p} rank={i + 1} />
            ))}
          </Rail>
        </section>
      )}

      {/* CONVITE: INSTALAR O APP (só celular/Chrome; some depois de instalado).
          Fica abaixo da primeira tela: o navegador só libera a instalação depois de
          carregar, e o cartão surgindo no topo empurrava a página (layout shift). */}
      <InstallCard className="mt-6 sm:mt-8 md:hidden" />

      {/* LOJAS EM DESTAQUE (só patrocinadas) */}
      {highlights.length > 0 && (
        <section className="reveal mt-6 sm:mt-8 md:mt-10">
          <SectionHeader title="Lojas em destaque" caption="Patrocinadas" />
          <div className="stagger no-scrollbar -mx-4 grid snap-x auto-cols-[max(42%,152px)] grid-flow-col grid-rows-2 gap-2 overflow-x-auto scroll-px-4 px-4 sm:mx-0 sm:auto-cols-auto sm:gap-2.5 sm:grid-flow-row sm:grid-cols-3 sm:grid-rows-none sm:px-0 md:grid-cols-4 lg:grid-cols-5">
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

      {/* SUAS FAVORITAS (logado; sem as que já estão em Peça de novo) */}
      {favoriteRail.length > 0 && (
        <section className="reveal mt-6 sm:mt-8 md:mt-10">
          <SectionHeader title="Suas favoritas" href="/favoritos" />
          <FavoriteRail stores={favoriteRail.slice(0, 16)} />
        </section>
      )}

      {/* LISTA PRINCIPAL */}
      <section id="lojas" className="mt-6 scroll-mt-[calc(var(--site-header-h,64px)+8px)] sm:mt-8 md:mt-10">
        <SectionHeader title="Lojas" className="!mb-0" />
        {!(emptyCity && !filtered) && (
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
        )}
        {list.length > 0 ? (
          <StoreList
            stores={list}
            from="HOME"
            favoriteIds={favoriteIds ?? []}
            limit={shown}
            moreHref={(next) => {
              const qs = writeFilters(new URLSearchParams(), f);
              if (cat) qs.set("cat", cat);
              qs.set("lojas", String(next));
              return `/?${qs}#lojas`;
            }}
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
