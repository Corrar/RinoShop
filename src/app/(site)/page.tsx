import Link from "next/link";
import { Bike, Moon, Sparkles, Star, Store, TicketPercent, Zap } from "lucide-react";
import { getHomeData } from "@/lib/queries/public";
import { popularSearches } from "@/lib/search";
import { number } from "@/lib/format";
import { cn } from "@/lib/utils";
import { HeroCarousel } from "@/components/site/hero-carousel";
import { SearchBox } from "@/components/site/search-box";
import { CategoryGrid } from "@/components/site/category-grid";
import { FeaturedCard } from "@/components/site/featured-card";
import { CouponCard } from "@/components/site/coupon-card";
import { StoreCard } from "@/components/site/store-card";
import { Rail, SectionHeader } from "@/components/site/bits";
import { EmptyState } from "@/components/ui/misc";

export default async function HomePage() {
  const [data, popular] = await Promise.all([getHomeData(), popularSearches(6).catch(() => [])]);
  const { counts } = data;

  const quick = [
    {
      href: "/cupons",
      label: "Cupons",
      short: "Cupons",
      value: number(counts.coupons),
      caption: counts.coupons === 1 ? "ativo agora" : "ativos agora",
      icon: TicketPercent,
      color: "var(--color-amber)",
      rotate: "lg:-rotate-3",
    },
    {
      href: "/buscar?aberto=1",
      label: "Abertos agora",
      short: "Abertos",
      value: number(counts.open),
      caption: counts.open === 1 ? "loja atendendo" : "lojas atendendo",
      icon: Zap,
      color: "var(--color-lavender)",
      rotate: "lg:rotate-2 lg:translate-y-6",
    },
    {
      href: "/buscar?entrega=1",
      label: "Com entrega",
      short: "Entrega",
      value: number(counts.delivery),
      caption: "entregam na cidade",
      icon: Bike,
      color: "var(--color-bone)",
      rotate: "lg:rotate-1 lg:-translate-y-2",
    },
  ];

  return (
    <>
      {/* HERO */}
      <section className="relative border-b-[.5px] border-line">
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="aurora" />
          <div className="dots" />
        </div>
        <div className="relative z-10 mx-auto grid max-w-[1240px] items-center gap-10 px-4 pb-10 pt-9 sm:px-6 sm:pb-14 sm:pt-14 lg:grid-cols-[1.35fr_1fr] lg:gap-14 lg:px-8 lg:pb-20 lg:pt-20">
          <div className="min-w-0 animate-fade-up">
            <div className="eyebrow mb-4 flex items-center gap-2">
              <i
                className="inline-block size-[7px] rounded-full bg-coral animate-pulse-dot"
                style={{ boxShadow: "0 0 0 0 rgb(238 86 65 / .6)" }}
              />
              Rinópolis · SP — {number(counts.stores)} lojas e serviços
            </div>
            <h1 className="font-display text-[44px] font-bold leading-[0.92] tracking-[-0.055em] sm:text-[64px] lg:text-[78px]">
              Tudo de Rinópolis,
              <br />
              <span className="text-coral">num só lugar.</span>
            </h1>
            <p className="mt-5 max-w-xl text-[15.5px] leading-relaxed text-fg-2 sm:text-[17px]">
              Restaurantes, farmácias, lojas e serviços da cidade com cupons de verdade, horário atualizado e
              WhatsApp direto com quem atende.
            </p>
            <SearchBox variant="hero" className="mt-7 max-w-[620px]" placeholder="Pizza, remédio, conserto de celular…" />
            {popular.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-[12.5px] text-fg-3">Em alta:</span>
                {popular.map((p) => (
                  <Link
                    key={p.normalized}
                    href={`/buscar?q=${encodeURIComponent(p.query)}`}
                    className="rounded-full border-[.5px] border-line-2 bg-card/50 px-3 py-1 text-[12.5px] text-fg-2 backdrop-blur transition-colors hover:bg-hover hover:text-fg"
                  >
                    {p.query}
                  </Link>
                ))}
              </div>
            )}
          </div>

          {/* cartões vívidos (estilo fivebot) */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3 lg:grid-cols-2 lg:gap-4">
            {quick.map((q, i) => (
              <Link
                key={q.href}
                href={q.href}
                className={cn(
                  "group relative flex min-w-0 flex-col rounded-[22px] p-3.5 text-ink shadow-vivid transition-transform duration-500 ease-spring hover:-translate-y-1 hover:rotate-0 sm:rounded-[26px] sm:p-5",
                  "animate-fade-up",
                  q.rotate,
                  i === 0 && "lg:col-span-2",
                )}
                style={{ background: q.color, animationDelay: `${120 + i * 90}ms` }}
              >
                <div className="flex items-center gap-2">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-white/45 sm:size-7">
                    <q.icon className="size-3 sm:size-3.5" />
                  </span>
                  <span className="truncate font-mono text-[9.5px] font-medium uppercase tracking-[.1em] opacity-75 sm:text-[11px] sm:tracking-[.12em]">
                    <span className="sm:hidden">{q.short}</span>
                    <span className="hidden sm:inline">{q.label}</span>
                  </span>
                </div>
                <div className="mt-3 font-display text-[30px] font-bold leading-none tracking-[-0.045em] sm:mt-4 sm:text-[44px] lg:text-[52px]">
                  {q.value}
                </div>
                <div className="mt-1 text-[11px] leading-tight opacity-70 sm:text-[13px]">{q.caption}</div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8">
        {/* BANNERS PAGOS */}
        {data.slides.length > 0 && (
          <section className="mt-8 sm:mt-10" aria-label="Destaques">
            <HeroCarousel slides={data.slides} />
          </section>
        )}

        {/* CATEGORIAS */}
        <section className="mt-12 sm:mt-14">
          <SectionHeader eyebrow="Explore a cidade" title="Categorias" href="/buscar" linkLabel="Buscar tudo" />
          <CategoryGrid categories={data.categories} />
        </section>

        {/* EM DESTAQUE (patrocinado) */}
        {data.featured.length > 0 && (
          <section className="mt-14">
            <SectionHeader eyebrow="Patrocinado" title="Em destaque" />
            <Rail>
              {data.featured.map((p) => (
                <FeaturedCard
                  key={p.promotionId}
                  promo={p}
                  source="HOME"
                  className="w-[78%] shrink-0 snap-start sm:w-[300px]"
                />
              ))}
            </Rail>
          </section>
        )}

        {/* CUPONS */}
        {data.coupons.length > 0 && (
          <section className="mt-14">
            <SectionHeader eyebrow="Economize" title="Cupons ativos" href="/cupons" linkLabel="Ver todos" />
            <Rail className="pt-1">
              {data.coupons.map((c, i) => (
                <CouponCard key={c.id} coupon={c} index={i} source="HOME" className="w-[260px] shrink-0 snap-start sm:w-[280px]" />
              ))}
            </Rail>
          </section>
        )}

        {/* ABERTOS AGORA */}
        <section className="mt-14">
          <SectionHeader
            eyebrow={
              <span className="inline-flex items-center gap-2">
                <i className="size-[7px] rounded-full bg-mint animate-pulse-dot" /> Ao vivo
              </span>
            }
            title="Abertos agora"
            href="/buscar?aberto=1"
          />
          {data.openNow.length > 0 ? (
            <StoreRail stores={data.openNow} />
          ) : (
            <EmptyState
              icon={<Moon />}
              title="A cidade está descansando"
              description="Nenhuma loja aberta neste momento. Veja os horários e programe sua visita."
            />
          )}
        </section>

        {/* MAIS BEM AVALIADOS */}
        {data.topRated.length > 0 && (
          <section className="mt-14">
            <SectionHeader
              eyebrow={
                <span className="inline-flex items-center gap-1.5">
                  <Star className="size-3 fill-amber text-amber" /> Quem compra recomenda
                </span>
              }
              title="Mais bem avaliados"
              href="/buscar?ordem=avaliacao"
            />
            <StoreRail stores={data.topRated} />
          </section>
        )}

        {/* NOVOS */}
        {data.newest.length > 0 && (
          <section className="mt-14">
            <SectionHeader
              eyebrow={
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="size-3 text-lavender" /> Acabaram de chegar
                </span>
              }
              title="Novos na cidade"
            />
            <StoreRail stores={data.newest} />
          </section>
        )}

        {/* COM ENTREGA */}
        {data.delivery.length > 0 && (
          <section className="mt-14">
            <SectionHeader
              eyebrow={
                <span className="inline-flex items-center gap-1.5">
                  <Bike className="size-3 text-sky" /> Sem sair de casa
                </span>
              }
              title="Com entrega"
              href="/buscar?entrega=1"
            />
            <StoreRail stores={data.delivery} />
          </section>
        )}

        {data.counts.stores === 0 && (
          <EmptyState
            className="mt-14"
            icon={<Store />}
            title="Nenhuma loja por aqui ainda"
            description="Seja o primeiro comércio de Rinópolis no RinoShop."
            action={
              <Link href="/cadastro/empresa" className="font-semibold text-coral">
                Cadastre sua loja
              </Link>
            }
          />
        )}
      </div>
    </>
  );
}

function StoreRail({ stores }: { stores: Parameters<typeof StoreCard>[0]["store"][] }) {
  return (
    <Rail>
      {stores.map((s) => (
        <StoreCard key={s.id} store={s} from="HOME" className="w-[264px] shrink-0 snap-start sm:w-[280px]" />
      ))}
    </Rail>
  );
}
