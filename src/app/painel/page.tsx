import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Circle,
  ExternalLink,
  House,
  LayoutGrid,
  Link2,
  Megaphone,
  PartyPopper,
  PencilLine,
  Search,
  TicketPercent,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { ReactNode } from "react";
import { requireMerchant } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { AD_TYPE_LABEL, type AdType } from "@/lib/constants";
import { date, money, number, percent } from "@/lib/format";
import { db } from "@/lib/db";
import { openState, type OpenState } from "@/lib/hours";
import { activeCouponWhere } from "@/lib/queries/public";
import { Emoji } from "@/components/brand/emoji";
import { StoreLogo } from "@/components/brand/store-visuals";
import { cn } from "@/lib/utils";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { ChipLinks, IconChip, Progress, TONES, UnderlineTabs, type Tone } from "@/components/painel/ui";
import { ButtonLink } from "@/components/ui/button";
import { Table, EmptyState } from "@/components/ui/misc";
import { OverviewChart } from "@/components/painel/overview-chart";
import { StoreStatusBanner } from "@/components/painel/status-banner";
import {
  PERIODS,
  getChannelSummary,
  getDailySeries,
  getRefBreakdown,
  getStoreChecklist,
  resolvePeriod,
  type ChannelKey,
  type ChannelStats,
} from "@/lib/queries/merchant";

export const metadata: Metadata = { title: "Visão geral" };

const VIEWS = [
  { key: "canal", label: "Por canal" },
  { key: "dia", label: "Por dia" },
  { key: "cupom", label: "Por cupom e destaque" },
] as const;

const CHANNELS: { key: ChannelKey; label: string; tone: Tone; icon: ReactNode }[] = [
  { key: "HOME", label: "Página inicial", tone: "coral", icon: <House /> },
  { key: "SEARCH", label: "Busca", tone: "lavender", icon: <Search /> },
  { key: "CATEGORY", label: "Categorias", tone: "amber", icon: <LayoutGrid /> },
  { key: "AD", label: "Destaques pagos", tone: "mint", icon: <Megaphone /> },
  { key: "COUPONS", label: "Cupons", tone: "pink", icon: <TicketPercent /> },
  { key: "DIRECT", label: "Direto e favoritos", tone: "sky", icon: <Link2 /> },
];

const contactsOf = (s: ChannelStats) => s.whatsapp + s.phone;

export default async function PainelPage({ searchParams }: PageProps<"/painel">) {
  const sp = await searchParams;
  const { user, store } = await requireMerchant();
  const settings = await getSettings();
  const period = resolvePeriod(sp.periodo);
  const view = VIEWS.find((v) => v.key === sp.ver)?.key ?? "canal";
  const welcome = sp["bem-vindo"] === "1";

  const now = new Date();
  const [summary, checklist, productCount, activeCoupons, unanswered, activePromos, pendingPromos, cheapestAd] = await Promise.all([
    getChannelSummary(store.id, period.days),
    getStoreChecklist(store),
    db.product.count({ where: { storeId: store.id } }),
    db.coupon.count({ where: { storeId: store.id, ...activeCouponWhere(now) } }),
    db.review.count({ where: { storeId: store.id, reply: null, comment: { not: "" } } }),
    db.promotion.count({ where: { storeId: store.id, status: "ACTIVE", endsAt: { gte: now } } }),
    db.promotion.count({ where: { storeId: store.id, status: "PENDING_PAYMENT" } }),
    db.adProduct.findFirst({ where: { active: true }, orderBy: { pricePerDay: "asc" }, select: { pricePerDay: true } }),
  ]);
  const [series, refs] = await Promise.all([
    view === "dia" ? getDailySeries(store.id, period.days) : Promise.resolve(null),
    view === "cupom" ? getRefBreakdown(store.id, period.days) : Promise.resolve(null),
  ]);

  const { totals, previous, channels } = summary;
  const contacts = contactsOf(totals);
  const contactRate = totals.views ? contacts / totals.views : 0;
  const rankedChannels = [...CHANNELS].sort((a, b) => channels[b.key].views - channels[a.key].views);
  const topChannel = rankedChannels[0];
  const maxShare = totals.views ? channels[topChannel.key].views / totals.views : 0;
  const hours = openState(store.openingHours, now);
  const live = store.status === "ACTIVE";
  const minAdPrice = cheapestAd?.pricePerDay ?? null;

  const shortcuts: { href: string; emoji: string; label: string; caption: string; alert?: boolean }[] = [
    { href: "/painel/produtos", emoji: "🛍️", label: "Produtos", caption: productCount ? `${number(productCount)} ${productCount === 1 ? "item" : "itens"}` : "Cadastrar" },
    { href: "/painel/cupons", emoji: "🎟️", label: "Cupons", caption: activeCoupons ? `${activeCoupons} ${activeCoupons === 1 ? "ativo" : "ativos"}` : "Criar cupom" },
    {
      href: "/painel/destaques",
      emoji: "📣",
      label: "Destaques",
      caption: pendingPromos ? `${pendingPromos} a pagar` : activePromos ? `${activePromos} no ar` : "Anunciar",
      alert: pendingPromos > 0,
    },
    {
      href: "/painel/avaliacoes",
      emoji: "⭐",
      label: "Avaliações",
      caption: unanswered ? `${unanswered} sem resposta` : store.ratingCount ? `${number(store.ratingCount)} no total` : "Nenhuma ainda",
      alert: unanswered > 0,
    },
    { href: "/painel/loja", emoji: "🏪", label: "Minha loja", caption: "Editar perfil" },
    { href: "/painel/plano", emoji: "💎", label: "Plano", caption: store.subscription?.plan.name ?? "Grátis" },
  ];

  const href = (patch: Record<string, string>) => {
    const params = new URLSearchParams();
    const merged = { ver: view, periodo: period.key, ...patch };
    if (merged.ver !== "canal") params.set("ver", merged.ver);
    if (merged.periodo !== "30") params.set("periodo", merged.periodo);
    const q = params.toString();
    return q ? `/painel?${q}` : "/painel";
  };

  const periodText = period.days ? `Nos últimos ${period.days} dias` : "Desde que sua loja entrou no RinoShop";
  const firstName = user.name.split(" ")[0];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      {welcome && <WelcomeCard name={firstName} slug={store.slug} pending={store.status === "PENDING"} />}
      <StoreStatusBanner status={store.status} billingEnabled={settings.billingEnabled} subscription={store.subscription} />

      {/* saudação + cartão da loja */}
      <header className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-[22px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[28px]">
            Olá, {firstName}
            <Emoji char="👋" className="text-[24px] sm:text-[30px]" />
          </h1>
          <p className="mt-1 text-[14px] text-fg-2">Acompanhe sua loja e atraia mais clientes em Rinópolis.</p>
        </div>
        <StoreHero store={store} live={live} hours={hours} />
      </header>

      {/* atalhos com ilustração 3D */}
      <nav aria-label="Atalhos" className="stagger grid grid-cols-3 gap-2.5 sm:gap-3 lg:grid-cols-6">
        {shortcuts.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className="group relative flex flex-col items-start gap-2 rounded-2xl border border-line bg-white p-3 transition-[border-color,box-shadow,transform] duration-200 ease-spring hover:border-line-2 hover:shadow-mat active:scale-[.97] sm:p-4"
          >
            <span className="grid size-11 place-items-center rounded-full bg-sunken transition-transform duration-300 ease-spring group-hover:scale-110 sm:size-12">
              <Emoji char={t.emoji} className="text-[26px] sm:text-[28px]" />
            </span>
            <span className="grid min-w-0 max-w-full leading-tight">
              <b className="truncate text-[13.5px] font-semibold text-ink sm:text-[14px]">{t.label}</b>
              <span className={cn("truncate text-[11.5px] sm:text-[12.5px]", t.alert ? "font-semibold text-coral" : "text-fg-3")}>
                {t.caption}
              </span>
            </span>
            {t.alert && <i className="absolute right-3 top-3 size-2 rounded-full bg-coral" aria-hidden />}
          </Link>
        ))}
      </nav>

      {checklist.done < checklist.total && <Checklist {...checklist} />}

      {/* desempenho */}
      <section className="grid grid-cols-[minmax(0,1fr)] gap-4" aria-labelledby="desempenho">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h2 id="desempenho" className="flex items-center gap-2 text-[18px] font-semibold text-ink sm:text-[20px]">
              <Emoji char="📊" className="text-[22px]" />
              Desempenho da loja
            </h2>
            <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-fg-2">
              {totals.views > 0 ? (
                <>
                  {periodText}, <b className="font-semibold text-ink">{number(totals.views)} visitas</b> e{" "}
                  <b className="font-semibold text-ink">{number(contacts)} contatos</b>. Quem mais trouxe gente:{" "}
                  <b className="font-semibold text-ink">{topChannel.label}</b>.
                </>
              ) : (
                <>{periodText} ainda não registramos visitas. Complete sua loja e compartilhe o link.</>
              )}
            </p>
          </div>
          <ChipLinks
            className="-mx-4 px-4 sm:mx-0 sm:shrink-0 sm:px-0"
            items={PERIODS.map((p) => ({ label: p.label, href: href({ periodo: p.key }), active: p.key === period.key }))}
          />
        </div>

        <div className="stagger grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3 xl:grid-cols-5" aria-label="Indicadores">
          <Kpi emoji="👀" label="Visualizações" value={number(totals.views)} delta={previous ? delta(totals.views, previous.views) : null} />
          <Kpi emoji="💬" label="WhatsApp" value={number(totals.whatsapp)} delta={previous ? delta(totals.whatsapp, previous.whatsapp) : null} />
          <Kpi emoji="🎯" label="Taxa de contato" value={percent(contactRate)} caption={`${number(contacts)} de ${number(totals.views)} visitas`} />
          <Kpi emoji="🎟️" label="Cupons copiados" value={number(totals.coupons)} delta={previous ? delta(totals.coupons, previous.coupons) : null} />
          <Kpi
            emoji="⭐"
            label="Avaliação média"
            value={store.ratingCount ? store.ratingAvg.toFixed(1).replace(".", ",") : "—"}
            caption={store.ratingCount ? `${number(store.ratingCount)} avaliações` : "Sem avaliações ainda"}
            className="col-span-2 sm:col-span-1"
          />
        </div>

        <UnderlineTabs items={VIEWS.map((v) => ({ label: v.label, href: href({ ver: v.key }), active: v.key === view }))} />

      {view === "canal" && (
        <Card className="overflow-hidden">
          <div className="hidden grid-cols-[minmax(0,1fr)_96px_96px_96px] gap-4 border-b border-line bg-sunken/60 px-5 py-2.5 text-[11.5px] font-semibold uppercase tracking-[.04em] text-fg-3 sm:grid">
            <span>Canal</span>
            <span className="text-right">Visitas</span>
            <span className="text-right">Contatos</span>
            <span className="text-right">Cupons</span>
          </div>
          <ol className="divide-y divide-line">
            {rankedChannels.map((c, i) => {
              const s = channels[c.key];
              const share = totals.views ? s.views / totals.views : 0;
              const sc = contactsOf(s);
              return (
                <li
                  key={c.key}
                  className="grid grid-cols-[minmax(0,1fr)_76px] items-center gap-x-3 px-4 py-3.5 sm:gap-x-4 sm:grid-cols-[minmax(0,1fr)_96px_96px_96px] sm:px-5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <IconChip tone={c.tone}>{c.icon}</IconChip>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-[14px] font-semibold text-ink">{c.label}</span>
                        {i === 0 && s.views > 0 && (
                          <span className="shrink-0 rounded-full bg-mint-soft px-1.5 py-px text-[10.5px] font-semibold text-[#2e7d4f]">
                            Top
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex items-center gap-2">
                        <Progress value={maxShare ? share / maxShare : 0} color={TONES[c.tone].color} className="sm:max-w-[320px]" />
                        <span className="w-9 shrink-0 text-[11.5px] text-fg-3 tabular-nums">{percent(share)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <b className="text-[17px] font-bold text-ink tabular-nums">{number(s.views)}</b>
                    <span className="block text-[11.5px] text-fg-3 sm:hidden">
                      {number(sc)} {sc === 1 ? "contato" : "contatos"}
                    </span>
                  </div>
                  <div className="hidden text-right sm:block">
                    <b className="text-[15px] font-semibold text-ink tabular-nums">{number(sc)}</b>
                    <span className="block text-[11.5px] text-fg-3 tabular-nums">{s.views ? percent(sc / s.views) : "0%"}</span>
                  </div>
                  <div className="hidden text-right sm:block">
                    <b className="text-[15px] font-semibold text-ink tabular-nums">{number(s.coupons)}</b>
                    <span className="block text-[11.5px] text-fg-3">copiados</span>
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>
      )}

      {view === "dia" && series && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Visitas e contatos por dia</CardTitle>
              <p className="mt-1 text-[13px] text-fg-3">Passe o dedo ou o mouse sobre o gráfico para ver cada dia.</p>
            </div>
          </CardHeader>
          <CardBody>
            <OverviewChart data={series} />
            <details className="mt-5 rounded-xl border border-line">
              <summary className="cursor-pointer px-4 py-3 text-[13px] font-semibold text-fg hover:text-coral">Ver em tabela</summary>
              <Table className="max-h-80 overflow-y-auto">
                <thead>
                  <tr>
                    <th>Dia</th>
                    <th className="text-right">Visitas</th>
                    <th className="text-right">Contatos</th>
                    <th className="text-right">Cupons</th>
                  </tr>
                </thead>
                <tbody>
                  {[...series].reverse().map((p) => (
                    <tr key={p.day}>
                      <td>{date(`${p.day}T12:00:00Z`, { weekday: "short", day: "2-digit", month: "short", timeZone: "UTC" })}</td>
                      <td className="text-right tabular-nums">{p.views}</td>
                      <td className="text-right tabular-nums">{p.contacts}</td>
                      <td className="text-right tabular-nums">{p.coupons}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </details>
          </CardBody>
        </Card>
      )}

      {view === "cupom" && refs && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Cupons</CardTitle>
                <p className="mt-1 text-[13px] text-fg-3">Quantas vezes cada cupom foi copiado no período.</p>
              </div>
              <ButtonLink href="/painel/cupons" variant="ghost" size="sm">
                Gerenciar
              </ButtonLink>
            </CardHeader>
            <CardBody className="grid gap-2">
              {refs.coupons.length === 0 ? (
                <EmptyState
                  icon={<TicketPercent />}
                  title="Nenhum cupom ainda"
                  description="Cupons atraem quem está procurando promoção na aba Cupons do app."
                  action={<ButtonLink href="/painel/cupons/novo" size="sm">Criar cupom</ButtonLink>}
                />
              ) : (
                <>
                  {refs.coupons.map((c) => {
                    const max = Math.max(1, refs.coupons[0].copies);
                    return (
                      <div key={c.id} className="grid gap-2 rounded-xl border border-line px-4 py-3">
                        <div className="flex items-center justify-between gap-3">
                          <span className="flex min-w-0 items-center gap-2">
                            <b className="shrink-0 rounded-md border border-dashed border-mint/60 bg-mint-soft px-1.5 py-px text-[12px] font-bold tracking-wide text-[#2e7d4f]">
                              {c.code}
                            </b>
                            <span className="truncate text-[13px] text-fg-2">{c.title}</span>
                          </span>
                          <b className="text-lg font-bold text-ink tabular-nums">{number(c.copies)}</b>
                        </div>
                        <Progress value={c.copies / max} color="var(--color-mint)" />
                      </div>
                    );
                  })}
                  {refs.untaggedCopies > 0 && (
                    <p className="px-1 text-xs text-fg-3">
                      + {number(refs.untaggedCopies)} cópias feitas pela lista geral de cupons (sem cupom identificado).
                    </p>
                  )}
                </>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Destaques pagos</CardTitle>
                <p className="mt-1 text-[13px] text-fg-3">Quantas pessoas viram e clicaram nos seus anúncios.</p>
              </div>
              <ButtonLink href="/painel/destaques" variant="ghost" size="sm">
                Ver todos
              </ButtonLink>
            </CardHeader>
            <CardBody className="grid gap-2">
              {refs.promotions.length === 0 ? (
                <EmptyState
                  icon={<Megaphone />}
                  title="Nenhum destaque no período"
                  description="Coloque sua loja no topo da página inicial a partir de poucos reais por dia."
                  action={<ButtonLink href="/painel/destaques/novo" size="sm">Destacar minha loja</ButtonLink>}
                />
              ) : (
                refs.promotions.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 rounded-xl border border-line px-4 py-3">
                    <span className="size-9 shrink-0 rounded-full ring-1 ring-line" style={{ background: p.bgColor }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13.5px] font-semibold text-ink">{p.title}</p>
                      <p className="truncate text-xs text-fg-3">
                        {AD_TYPE_LABEL[p.adProduct.type as AdType] ?? p.adProduct.name} · {date(p.startsAt, { day: "2-digit", month: "short" })} –{" "}
                        {date(p.endsAt, { day: "2-digit", month: "short" })}
                      </p>
                    </div>
                    <div className="text-right text-xs">
                      <div>
                        <b className="text-[13.5px] text-ink">{number(p.clicks)}</b> <span className="text-fg-2">cliques</span>
                      </div>
                      <div className="text-fg-3">
                        {number(p.impressions)} vistas · CTR {percent(p.impressions ? p.clicks / p.impressions : 0)}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </CardBody>
          </Card>
        </div>
      )}

      </section>

      {activePromos === 0 && <PromoBanner fromPrice={minAdPrice} />}
    </div>
  );
}

function delta(current: number, prev: number) {
  if (!prev) return current > 0 ? { up: true, text: "novo" } : null;
  const d = (current - prev) / prev;
  return { up: d >= 0, text: `${d >= 0 ? "+" : ""}${Math.round(d * 100)}%` };
}

function Kpi({
  emoji,
  label,
  value,
  caption,
  delta,
  className,
}: {
  emoji: string;
  label: string;
  value: ReactNode;
  caption?: ReactNode;
  delta?: { up: boolean; text: string } | null;
  className?: string;
}) {
  return (
    <div className={cn("rounded-2xl border border-line bg-white p-3.5 sm:p-4", className)}>
      <div className="flex items-center gap-2">
        <Emoji char={emoji} className="shrink-0 text-[20px]" />
        <span className="truncate text-[12.5px] font-medium text-fg-2">{label}</span>
      </div>
      <div className="mt-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="text-[24px] font-bold leading-none tracking-[-0.02em] text-ink tabular-nums sm:text-[26px]">{value}</span>
        {delta && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 rounded-full px-1.5 py-px text-[11px] font-semibold [&_svg]:size-3",
              delta.up ? "bg-mint-soft text-[#2e7d4f]" : "bg-coral-soft text-coral",
            )}
            title="Comparado ao período anterior"
          >
            {delta.up ? <TrendingUp /> : <TrendingDown />}
            {delta.text}
          </span>
        )}
      </div>
      <div className="mt-1.5 truncate text-xs text-fg-3">{caption ?? (delta ? "vs. período anterior" : "\u00a0")}</div>
    </div>
  );
}

/** Cartão da loja: capa, logo, status de funcionamento e atalhos para a página pública */
function StoreHero({
  store,
  live,
  hours,
}: {
  store: Awaited<ReturnType<typeof requireMerchant>>["store"];
  live: boolean;
  hours: OpenState;
}) {
  const status = !live
    ? { text: store.status === "PENDING" ? "Em análise" : "Suspensa", dot: "bg-amber", pill: "bg-[#FFF5D9] text-[#946200]" }
    : hours.open
      ? { text: `Aberta agora · ${hours.label.replace("Aberto ", "")}`, dot: "bg-mint", pill: "bg-mint-soft text-[#2e7d4f]" }
      : { text: `Fechada · ${hours.label}`, dot: "bg-fg-3", pill: "bg-sunken text-fg-2" };
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-white">
      <div
        className="relative h-20 bg-cover bg-center sm:h-24"
        style={
          store.coverUrl
            ? { backgroundImage: `url(${store.coverUrl})` }
            : { background: `linear-gradient(120deg, ${store.brandColor} 0%, color-mix(in srgb, ${store.brandColor} 65%, #000) 100%)` }
        }
      >
        <span aria-hidden className="absolute inset-0 bg-gradient-to-b from-transparent to-black/25" />
      </div>
      <div className="flex flex-col gap-4 px-4 pb-4 sm:flex-row sm:items-end sm:gap-5 sm:px-5 sm:pb-5">
        <div className="flex min-w-0 flex-1 items-end gap-3 sm:gap-4">
          <StoreLogo
            name={store.name}
            logoUrl={store.logoUrl}
            color={store.brandColor}
            size={76}
            className="-mt-9 shrink-0 shadow-[0_4px_14px_rgb(0_0_0/.14)] ring-4 ring-white sm:-mt-11"
          />
          <div className="min-w-0 flex-1 pt-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <h2 className="truncate text-[18px] font-bold leading-tight text-ink sm:text-[20px]">{store.name}</h2>
              {store.verified && <BadgeCheck className="size-[18px] shrink-0 fill-coral text-white" strokeWidth={2.2} aria-label="Loja verificada" />}
            </div>
            <p className="mt-0.5 truncate text-[13px] text-fg-2">
              {store.category.name} · {store.neighborhood}
              {store.ratingCount > 0 && (
                <>
                  {" · "}
                  <span className="font-semibold text-[#E7A600]">★ {store.ratingAvg.toFixed(1).replace(".", ",")}</span>
                </>
              )}
            </p>
            <span className={cn("mt-2 inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-1 text-[12.5px] font-semibold", status.pill)}>
              <i className={cn("size-2 rounded-full", status.dot, live && hours.open && "animate-pulse")} aria-hidden />
              {status.text}
            </span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex">
            <ButtonLink href="/painel/loja" variant="ghost" size="sm" className="border border-line-2">
              <PencilLine />
              Editar loja
            </ButtonLink>
            <ButtonLink href={`/loja/${store.slug}`} target="_blank" size="sm">
              <ExternalLink />
              Ver como cliente
            </ButtonLink>
        </div>
      </div>
    </section>
  );
}

function Checklist({ items, done, total }: Awaited<ReturnType<typeof getStoreChecklist>>) {
  const pending = items.filter((it) => !it.done);
  return (
    <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-coral-soft">
          <Emoji char="🚀" className="text-[24px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-[16px] font-semibold leading-tight text-ink">Complete sua loja</h2>
          <p className="mt-0.5 text-[13px] text-fg-2">
            {done} de {total} passos · lojas completas recebem mais contatos
          </p>
        </div>
        <span className="hidden text-[22px] font-bold tracking-tight text-ink tabular-nums sm:block">
          {Math.round((done / total) * 100)}%
        </span>
      </div>
      <div className="mt-3.5 flex gap-1" aria-hidden>
        {items.map((it) => (
          <i key={it.key} className={cn("h-1.5 flex-1 rounded-full", it.done ? "bg-mint" : "bg-sunken")} />
        ))}
      </div>
      <ul className="-mx-4 mt-3 flex snap-x gap-2.5 overflow-x-auto px-4 pb-1 no-scrollbar sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 lg:grid-cols-3">
        {pending.map((it) => (
          <li key={it.key} className="w-[230px] shrink-0 snap-start sm:w-auto">
            <Link
              href={it.href}
              className="group flex h-full items-center gap-3 rounded-xl border border-line px-3 py-3 transition-colors hover:border-coral/40 hover:bg-coral-soft/40"
            >
              <Circle className="size-5 shrink-0 text-line-2 group-hover:text-coral" />
              <span className="grid min-w-0 gap-0.5 leading-tight">
                <span className="text-[13.5px] font-semibold text-ink">{it.label}</span>
                <span className="text-xs text-fg-2">{it.hint}</span>
              </span>
              <ArrowRight className="ml-auto size-4 shrink-0 text-coral transition-transform group-hover:translate-x-0.5" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Convite para anunciar (só aparece quando a loja não tem destaque no ar) */
function PromoBanner({ fromPrice }: { fromPrice: number | null }) {
  return (
    <section
      className="relative isolate overflow-hidden rounded-2xl px-5 py-5 text-white sm:px-8 sm:py-7"
      style={{ background: "linear-gradient(135deg, #EA1D2C 0%, #B3121F 100%)" }}
    >
      <span
        aria-hidden
        className="absolute inset-0 -z-10 opacity-50"
        style={{ backgroundImage: "radial-gradient(rgb(255 255 255 / .14) 1.4px, transparent 1.6px)", backgroundSize: "18px 18px" }}
      />
      <span
        aria-hidden
        className="absolute -right-12 top-1/2 -z-10 aspect-square h-[82%] -translate-y-1/2 rounded-full bg-white shadow-[inset_0_-10px_24px_rgb(0_0_0/.10)] sm:right-[4%] sm:h-[130%]"
      />
      <span aria-hidden className="absolute right-[5%] top-1/2 -z-10 -translate-y-1/2 sm:right-[10%]">
        <span className="relative block">
          <Emoji char="📣" className="rotate-[-12deg] text-[50px] drop-shadow-[0_12px_14px_rgb(0_0_0/.28)] sm:text-[96px]" />
          <Emoji char="✨" className="absolute -left-4 -top-3 text-[22px] sm:-left-10 sm:text-[40px]" />
          <Emoji char="📈" className="absolute -bottom-3 -right-1 rotate-[8deg] text-[22px] sm:-right-6 sm:text-[40px]" />
        </span>
      </span>
      <div className="max-w-[64%] sm:max-w-[58%]">
        <p className="text-[11px] font-semibold uppercase tracking-[.06em] text-white/85 sm:text-[12px]">Destaques RinoShop</p>
        <p className="mt-1 text-[19px] font-extrabold leading-[1.1] tracking-[-0.02em] sm:text-[30px]">
          Apareça no topo pra toda Rinópolis
        </p>
        <p className="mt-2 text-[13px] text-white/90 sm:text-[15px]">
          {fromPrice ? `A partir de ${money(fromPrice)} por dia.` : "Escolha onde e por quantos dias."} Sem contrato.
        </p>
        <Link
          href="/painel/destaques/novo"
          className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-full bg-white px-5 text-[14px] font-semibold text-coral transition-transform active:scale-95"
        >
          Destacar minha loja
          <ArrowRight className="size-4" />
        </Link>
      </div>
    </section>
  );
}

function WelcomeCard({ name, slug, pending }: { name: string; slug: string; pending: boolean }) {
  return (
    <section className="relative isolate overflow-hidden rounded-2xl bg-coral p-6 text-white sm:p-8">
      <div className="absolute -right-16 -top-20 -z-10 size-64 rounded-full bg-white/10" aria-hidden />
      <div className="absolute -bottom-24 right-24 -z-10 size-48 rounded-full bg-white/10" aria-hidden />
      <div className="relative grid gap-4 sm:max-w-xl">
        <span className="grid size-11 place-items-center rounded-full bg-white text-coral [&_svg]:size-5">
          <PartyPopper />
        </span>
        <h2 className="text-[26px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[32px]">
          Bem-vindo ao RinoShop, {name}!
        </h2>
        <p className="text-[15px] leading-relaxed text-white/90">
          {pending
            ? "Recebemos o cadastro da sua loja. Ela passa por uma conferência rápida e logo aparece para toda Rinópolis. "
            : "Sua loja já está no ar para toda Rinópolis. "}
          Siga o passo a passo abaixo para deixá-la completa e começar a receber contatos.
        </p>
        <div className="flex flex-wrap gap-2">
          <ButtonLink href="/painel/loja" className="bg-white text-coral hover:bg-white">
            Completar minha loja
          </ButtonLink>
          <ButtonLink
            href={`/loja/${slug}`}
            target="_blank"
            variant="ghost"
            className="border border-white/60 text-white hover:bg-white/10 hover:text-white"
          >
            Ver como ficou
          </ButtonLink>
        </div>
      </div>
    </section>
  );
}
