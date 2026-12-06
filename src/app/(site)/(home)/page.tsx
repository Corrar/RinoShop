import Link from "next/link";
import { Bike, Heart, Megaphone, TicketPercent, Zap } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { applyStoreFilters, getFavoriteStores, getHomeData } from "@/lib/queries/public";
import { HeroCarousel } from "@/components/site/hero-carousel";
import { CategoryGrid } from "@/components/site/category-grid";
import { FeaturedCard } from "@/components/site/featured-card";
import { CouponCard } from "@/components/site/coupon-card";
import { Rail, SectionHeader } from "@/components/site/bits";
import { DealCard } from "@/components/site/discovery/deal-card";
import { FavoriteRail } from "@/components/site/discovery/favorite-rail";
import { FilterBar } from "@/components/site/discovery/filter-bar";
import { StoreList } from "@/components/site/discovery/store-list";
import { IllustratedEmpty, pillButton } from "@/components/site/discovery/empty";
import {
  NO_FILTERS,
  activeFilterCount,
  readFilters,
  toStoreFilters,
  writeFilters,
  type DiscoveryFilters,
} from "@/components/site/discovery/filters";

function greeting(now = new Date()) {
  const h = Number(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).format(now),
  ) % 24;
  return h < 5 ? "Boa madrugada" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

export default async function HomePage(props: PageProps<"/">) {
  const sp = await props.searchParams;
  const f = readFilters(sp);
  const [data, user] = await Promise.all([getHomeData(), getCurrentUser()]);
  const favorites = user ? await getFavoriteStores(user.id) : [];

  const list = applyStoreFilters(data.stores, toStoreFilters(f));
  const filtered = activeFilterCount(f) > 0;
  const hrefFor = (patch: Partial<DiscoveryFilters>) => {
    const qs = writeFilters(new URLSearchParams(), { ...f, ...patch }).toString();
    return qs ? `/?${qs}` : "/";
  };

  const first = user?.name.split(" ")[0];
  const quick = [
    {
      href: hrefFor({ aberto: true }),
      label: `${data.counts.open} abertas agora`,
      icon: Zap,
      tone: "text-mint bg-mint/12",
    },
    { href: "/cupons", label: `${data.counts.coupons} cupons ativos`, icon: TicketPercent, tone: "text-amber bg-amber/12" },
    {
      href: hrefFor({ entrega: true }),
      label: `${data.counts.delivery} com entrega`,
      icon: Bike,
      tone: "text-sky bg-sky/12",
    },
  ];

  return (
    <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
      {/* saudação compacta (conteúdo primeiro, como no iFood) */}
      <section className="relative pt-5 sm:pt-8">
        <div className="animate-fade-up">
          <p className="text-[13.5px] text-fg-3">
            {greeting()}
            {first ? `, ${first}` : ""} 👋
          </p>
          <h1 className="mt-1 font-display text-[27px] font-bold leading-[1.02] tracking-[-0.045em] sm:text-[40px]">
            O que você procura <span className="text-coral">em Rinópolis</span> hoje?
          </h1>
        </div>
        <div className="no-scrollbar -mx-4 mt-3.5 flex gap-1.5 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          {quick.map((q) => (
            <Link
              key={q.label}
              href={q.href}
              scroll={q.href.startsWith("/?") ? false : undefined}
              className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold transition-transform duration-200 active:scale-95 ${q.tone}`}
            >
              <q.icon className="size-3.5" />
              {q.label}
            </Link>
          ))}
        </div>
      </section>

      {/* CATEGORIAS */}
      <section className="mt-5 sm:mt-8" aria-label="Categorias">
        <CategoryGrid categories={data.categories} />
      </section>

      {/* BANNERS PAGOS */}
      {data.slides.length > 0 && (
        <section className="mt-6 sm:mt-9" aria-label="Destaques">
          <HeroCarousel slides={data.slides} />
        </section>
      )}

      {/* OFERTAS DO DIA */}
      {data.deals.length > 0 && (
        <section className="mt-9 sm:mt-12">
          <SectionHeader
            title={
              <span className="inline-flex items-center gap-2">
                Ofertas do dia <span aria-hidden>🔥</span>
              </span>
            }
            caption="Preços promocionais das lojas da cidade"
          />
          <Rail>
            {data.deals.map((d) => (
              <DealCard key={d.id} deal={d} />
            ))}
          </Rail>
        </section>
      )}

      {/* EM DESTAQUE (patrocinado) */}
      {data.featured.length > 0 && (
        <section className="mt-9 sm:mt-12">
          <SectionHeader
            eyebrow={
              <span className="inline-flex items-center gap-1.5">
                <Megaphone className="size-3" /> Patrocinado
              </span>
            }
            title="Em destaque"
          />
          <Rail>
            {data.featured.map((p) => (
              <FeaturedCard key={p.promotionId} promo={p} source="HOME" className="w-[80%] shrink-0 snap-start sm:w-[296px]" />
            ))}
          </Rail>
        </section>
      )}

      {/* FAVORITOS (logado) */}
      {favorites.length > 0 && (
        <section className="mt-9 sm:mt-12">
          <SectionHeader
            eyebrow={
              <span className="inline-flex items-center gap-1.5">
                <Heart className="size-3 fill-pink text-pink" /> Peça de novo
              </span>
            }
            title="Seus favoritos"
            href="/favoritos"
          />
          <FavoriteRail stores={favorites.slice(0, 16)} />
        </section>
      )}

      {/* CUPONS */}
      {data.coupons.length > 0 && (
        <section className="mt-9 sm:mt-12">
          <SectionHeader title="Cupons para economizar" href="/cupons" linkLabel="Ver todos" />
          <Rail className="pt-1">
            {data.coupons.map((c, i) => (
              <CouponCard key={c.id} coupon={c} index={i} source="HOME" className="w-[252px] shrink-0 snap-start sm:w-[272px]" />
            ))}
          </Rail>
        </section>
      )}

      {/* LISTA PRINCIPAL */}
      <section id="lojas" className="mt-10 scroll-mt-28 sm:mt-14">
        <SectionHeader
          title="Lojas em Rinópolis"
          caption={`${data.counts.stores} lojas e serviços · abertas primeiro`}
          className="!mb-1"
        />
        <FilterBar
          filters={f}
          hrefFor={hrefFor}
          count={list.length}
          clearHref={hrefFor(NO_FILTERS)}
          forceOn={{ entrega: f.entrega }}
        />
        {list.length > 0 ? (
          <StoreList stores={list} from="HOME" className="mt-3" />
        ) : (
          <IllustratedEmpty
            emoji="🏪"
            side={["🌙", "🔎"]}
            color="#C9B8FF"
            title={filtered ? "Nenhuma loja com esses filtros" : "Nenhuma loja por aqui ainda"}
            description={
              filtered
                ? "Tente tirar um filtro — pode ser que as lojas estejam fechadas agora ou não façam entrega."
                : "Seja o primeiro comércio de Rinópolis no RinoShop."
            }
            action={
              filtered ? (
                <Link href={hrefFor(NO_FILTERS)} scroll={false} className={pillButton("light")}>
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
