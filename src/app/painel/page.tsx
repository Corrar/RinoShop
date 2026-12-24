import { storeZone } from "@/lib/store-zone";
import { acceptingNow } from "@/lib/order-pause";
import type { Metadata } from "next";
import Link from "next/link";
import { PilotCertificate } from "@/components/pilot/pilot";
import {
  ArrowRight,
  ArrowUpRight,
  BadgeCheck,
  Car,
  Check,
  ChevronRight,
  Gift,
  House,
  LayoutGrid,
  Link2,
  Megaphone,
  Package,
  PencilLine,
  QrCode,
  ReceiptText,
  Search,
  Star,
  TicketPercent,
} from "lucide-react";
import type { ReactNode } from "react";
import { isAndroidApp } from "@/lib/app-mode-server";
import { promoShortcut } from "@/lib/painel-app-mode";
import { requireMerchant } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { AD_TYPE_LABEL, type AdType } from "@/lib/constants";
import { date, money, number, percent } from "@/lib/format";
import { db } from "@/lib/db";
import { openState, type OpenState } from "@/lib/hours";
import { activeCouponWhere } from "@/lib/queries/public";
import { StoreLogo } from "@/components/brand/store-visuals";
import { cn } from "@/lib/utils";
import { Progress } from "@/components/painel/ui";
import { SURFACE, SectionHead, Segmented, StatCell as Stat } from "@/components/painel/surface";
import { TagPill } from "@/app/(site)/perfil/parts";
import { ButtonLink } from "@/components/ui/button";
import { Table, EmptyState } from "@/components/ui/misc";
import { OverviewChart } from "@/components/painel/overview-chart";
import { StoreStatusBanner } from "@/components/painel/status-banner";
import { whatsappLink } from "@/lib/utils";
import { delta } from "@/components/painel/kpi";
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
import { after } from "next/server";
import { rateLimit } from "@/lib/rate-limit";
import { needsVerification, verificationEnabled, verifyStore } from "@/lib/store-verification/run";

// mesmo segmento do layout: o template do painel não se aplica a esta página
// a verificação da loja em análise pode rodar depois desta página (after): até 5 min
export const maxDuration = 300;

export const metadata: Metadata = { title: { absolute: "Visão geral · Painel Vitraa" } };

const VIEWS = [
  { key: "canal", label: "Por canal" },
  { key: "dia", label: "Por dia" },
  { key: "cupom", label: "Cupons" },
] as const;

const CHANNELS: { key: ChannelKey; label: string; icon: ReactNode }[] = [
  { key: "HOME", label: "Página inicial", icon: <House /> },
  { key: "SEARCH", label: "Busca", icon: <Search /> },
  { key: "CATEGORY", label: "Categorias", icon: <LayoutGrid /> },
  { key: "AD", label: "Destaques pagos", icon: <Megaphone /> },
  { key: "COUPONS", label: "Cupons", icon: <TicketPercent /> },
  { key: "DIRECT", label: "Direto e favoritos", icon: <Link2 /> },
];

const contactsOf = (s: ChannelStats) => s.whatsapp + s.phone;

export default async function PainelPage({ searchParams }: PageProps<"/painel">) {
  const sp = await searchParams;
  const { user, store } = await requireMerchant();
  const inApp = await isAndroidApp();
  const settings = await getSettings();
  // loja em análise: retoma a verificação automática se ela se perdeu (função encerrada no meio)
  let checking = false;
  if (store.status === "PENDING" && verificationEnabled()) {
    const last = await db.storeVerification.findFirst({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, select: { status: true } });
    checking = !last || last.status === "RUNNING";
    if ((await needsVerification(store.id)) && (await rateLimit(`verify:${store.id}`, 2, 600)).ok) {
      const storeId = store.id;
      const trigger = last ? "retry" : "signup";
      after(() => verifyStore(storeId, { trigger }).then(() => undefined));
    }
  }
  const period = resolvePeriod(sp.periodo);
  const view = VIEWS.find((v) => v.key === sp.ver)?.key ?? "canal";
  const welcome = sp["bem-vindo"] === "1";

  const now = new Date();
  const tz = storeZone(store.state);
  const [summary, checklist, productCount, activeCoupons, unanswered, activePromos, pendingPromos, cheapestAd, weekOrders, waiting, vehicleCount] = await Promise.all([
    getChannelSummary(store.id, period.days, tz),
    getStoreChecklist(store),
    db.product.count({ where: { storeId: store.id } }),
    db.coupon.count({ where: { storeId: store.id, ...activeCouponWhere(now) } }),
    db.review.count({ where: { storeId: store.id, reply: null, comment: { not: "" }, hiddenAt: null } }),
    db.promotion.count({ where: { storeId: store.id, status: "ACTIVE", endsAt: { gte: now } } }),
    db.promotion.count({ where: { storeId: store.id, status: "PENDING_PAYMENT" } }),
    db.adProduct.findFirst({ where: { active: true }, orderBy: { pricePerDay: "asc" }, select: { pricePerDay: true } }),
    // pedidos de verdade (antes contava cliques no WhatsApp e dizia "nenhum" com pedidos na fila)
    db.order.count({
      where: { storeId: store.id, channel: "APP", status: { not: "CANCELLED" }, createdAt: { gte: new Date(now.getTime() - 7 * 86_400_000) } },
    }),
    db.order.count({ where: { storeId: store.id, channel: "APP", status: "NEW" } }),
    store.sellsVehicles ? db.vehicle.count({ where: { storeId: store.id, status: { not: "SOLD" } } }) : 0,
  ]);
  const [series, refs] = await Promise.all([
    view === "dia" ? getDailySeries(store.id, period.days, tz) : Promise.resolve(null),
    view === "cupom" ? getRefBreakdown(store.id, period.days, tz) : Promise.resolve(null),
  ]);

  const { totals, previous, channels } = summary;
  const contacts = contactsOf(totals);
  const contactRate = totals.views ? contacts / totals.views : 0;
  const rankedChannels = [...CHANNELS].sort((a, b) => channels[b.key].views - channels[a.key].views);
  const topChannel = rankedChannels[0];
  const maxShare = totals.views ? channels[topChannel.key].views / totals.views : 0;
  const hours = openState(store.openingHours, now, tz);
  const live = store.status === "ACTIVE";
  const minAdPrice = cheapestAd?.pricePerDay ?? null;

  const promo = promoShortcut(inApp, pendingPromos, activePromos);
  const shortcuts: { href: string; icon: ReactNode; label: string; caption: string; alert?: boolean }[] = [
    store.sellsVehicles
      ? { href: "/painel/veiculos", icon: <Car />, label: "Veículos", caption: vehicleCount ? `${number(vehicleCount)} à venda` : "Cadastrar" }
      : { href: "/painel/produtos", icon: <Package />, label: "Produtos", caption: productCount ? `${number(productCount)} ${productCount === 1 ? "item" : "itens"}` : store.catalogOnRequest ? "Sob consulta" : "Cadastrar" },
    { href: "/painel/cupons", icon: <TicketPercent />, label: "Cupons", caption: activeCoupons ? `${activeCoupons} ${activeCoupons === 1 ? "ativo" : "ativos"}` : "Criar cupom" },
    // app da Play Store: sem "a pagar" nem convite para anunciar; no lugar, o kit de divulgação
    promo
      ? { href: "/painel/destaques", icon: <Megaphone />, label: "Destaques", ...promo }
      : { href: "/painel/divulgar", icon: <QrCode />, label: "Divulgar", caption: "Cartaz e link da loja" },
    {
      href: "/painel/avaliacoes",
      icon: <Star />,
      label: "Avaliações",
      caption: unanswered ? `${unanswered} sem resposta` : store.ratingCount ? `${number(store.ratingCount)} no total` : "Nenhuma ainda",
      alert: unanswered > 0,
    },
    {
      href: "/painel/pedidos",
      icon: <ReceiptText />,
      label: "Pedidos",
      caption: waiting
        ? `${number(waiting)} ${waiting === 1 ? "novo esperando" : "novos esperando"}`
        : weekOrders
          ? `${number(weekOrders)} na semana`
          : acceptingNow(store)
            ? "Nenhum na semana"
            : "Pedidos pausados",
    },
    // fidelidade no lugar do plano (que segue no menu): é a ferramenta que traz o cliente de volta
    {
      href: "/painel/fidelidade",
      icon: <Gift />,
      label: "Cartão fidelidade",
      caption: store.loyaltyEnabled
        ? store.loyaltyRewardType === "PRODUCT"
          ? `${store.loyaltyGoal} compras = 1 produto grátis`
          : store.loyaltyRewardType === "FIXED" && store.loyaltyRewardAmount
            ? `${store.loyaltyGoal} compras = ${money(store.loyaltyRewardAmount)} off`
            : `${store.loyaltyGoal} compras = ${store.loyaltyRewardPercent}% off`
        : "Ligar cartão",
    },
  ];

  const href = (patch: Record<string, string>) => {
    const params = new URLSearchParams();
    const merged = { ver: view, periodo: period.key, ...patch };
    if (merged.ver !== "canal") params.set("ver", merged.ver);
    if (merged.periodo !== "30") params.set("periodo", merged.periodo);
    const q = params.toString();
    return q ? `/painel?${q}` : "/painel";
  };

  const periodText = period.days ? `Nos últimos ${period.days} dias` : "Desde que sua loja entrou no Vitraa";
  const firstName = user.name.split(" ")[0];

  const today = date(now, { weekday: "long", day: "numeric", month: "long", timeZone: tz });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-8">
      {welcome &&
        (store.pilotNumber ? (
          <PilotCertificate
            number={store.pilotNumber}
            storeName={store.name}
            ownerName={firstName}
            since={store.createdAt}
            pending={store.status === "PENDING"}
          >
            <WelcomeActions slug={store.slug} />
          </PilotCertificate>
        ) : (
          <WelcomeCard city={store.city} name={firstName} slug={store.slug} pending={store.status === "PENDING"} />
        ))}
      <StoreStatusBanner
        inApp={inApp}
        status={store.status}
        checking={checking}
        rejectReason={store.rejectReason}
        supportHref={settings.supportPhone ? whatsappLink(settings.supportPhone, `Oi! Sou da loja ${store.name} e o cadastro foi recusado.`) : null}
        billingEnabled={settings.billingEnabled}
        subscription={store.subscription}
      />

      {/* saudação + cartão da loja */}
      <header className="grid grid-cols-[minmax(0,1fr)] gap-5">
        <div>
          <p className="text-[13.5px] font-medium first-letter:uppercase text-fg-3">{today}</p>
          <h1 className="mt-1 text-[30px] font-bold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[38px]">Olá, {firstName}</h1>
          <p className="mt-2 text-[15px] leading-snug text-fg-2">Acompanhe sua loja e atraia mais clientes em {store.city}.</p>
        </div>
        <StoreHero store={store} live={live} hours={hours} />
      </header>

      {/* atalhos */}
      <nav aria-label="Atalhos" className="stagger grid grid-cols-2 gap-3 lg:grid-cols-3">
        {shortcuts.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className="group flex min-h-[128px] flex-col justify-between rounded-[24px] bg-card p-4 shadow-float transition-[box-shadow,transform] duration-200 ease-spring hover:shadow-mat active:scale-[.98] sm:p-5"
          >
            <span className="flex items-start justify-between gap-2">
              <span className="grid size-10 place-items-center rounded-full border-[1.5px] border-ink text-ink [&_svg]:size-[18px]">
                {t.icon}
              </span>
              {t.alert ? (
                <i className="mt-1 size-2.5 rounded-full bg-coral ring-4 ring-coral-soft" aria-label="Precisa de atenção" />
              ) : (
                <ArrowUpRight className="size-[18px] text-fg-3 transition-colors group-hover:text-ink" />
              )}
            </span>
            <span className="mt-5 grid min-w-0 gap-0.5 leading-tight">
              <b className="truncate text-[16px] font-semibold tracking-[-0.01em] text-ink">{t.label}</b>
              <span className={cn("truncate text-[13px]", t.alert ? "font-semibold text-coral" : "text-fg-2")}>{t.caption}</span>
            </span>
          </Link>
        ))}
      </nav>

      {checklist.done < checklist.total && <Checklist {...checklist} />}

      {/* desempenho */}
      <section className="grid grid-cols-[minmax(0,1fr)] gap-4" aria-labelledby="desempenho">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <h2 id="desempenho" className="text-[24px] font-bold leading-tight tracking-[-0.02em] text-ink sm:text-[28px]">
              Desempenho
            </h2>
            <p className="mt-1.5 max-w-2xl text-[14.5px] leading-relaxed text-fg-2">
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
          <Segmented
            fill
            label="Período"
            className="lg:w-[340px] lg:shrink-0"
            items={PERIODS.map((p) => ({ label: p.label, href: href({ periodo: p.key }), active: p.key === period.key }))}
          />
        </div>

        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-[28px] bg-line shadow-float sm:grid-cols-3" aria-label="Indicadores">
          <Stat label="Visualizações" value={number(totals.views)} delta={previous ? delta(totals.views, previous.views) : null} />
          <Stat label="WhatsApp" value={number(totals.whatsapp)} delta={previous ? delta(totals.whatsapp, previous.whatsapp) : null} />
          <Stat label="Taxa de contato" value={percent(contactRate)} caption={`${number(contacts)} de ${number(totals.views)} visitas`} />
          <Stat label="Cupons copiados" value={number(totals.coupons)} delta={previous ? delta(totals.coupons, previous.coupons) : null} />
          <Stat
            label="Avaliação média"
            value={store.ratingCount ? store.ratingAvg.toFixed(1).replace(".", ",") : "—"}
            caption={store.ratingCount ? `${number(store.ratingCount)} avaliações` : "Sem avaliações ainda"}
          />
          <Stat
            label="Compartilhados"
            value={number(totals.shares)}
            delta={previous ? delta(totals.shares, previous.shares) : null}
            caption={totals.shares ? undefined : "Links da loja enviados"}
          />
        </div>

        <Segmented
          fill
          label="Visualização"
          className="mt-2 sm:w-[360px] sm:justify-self-start"
          items={VIEWS.map((v) => ({ label: v.label, href: href({ ver: v.key }), active: v.key === view }))}
        />

        {view === "canal" && (
          <section className={cn(SURFACE, "p-5 sm:p-6")} aria-label="Visitas por canal">
            <SectionHead title="De onde vêm as visitas" caption="Cada canal do app que levou gente até a sua loja." />
            <ol className="mt-5 grid gap-5">
              {rankedChannels.map((c, i) => {
                const s = channels[c.key];
                const share = totals.views ? s.views / totals.views : 0;
                const sc = contactsOf(s);
                const w = maxShare ? share / maxShare : 0;
                return (
                  <li key={c.key} className="flex items-start gap-3.5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-ink [&_svg]:size-[18px]">
                      {c.icon}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline justify-between gap-3">
                        <span className="flex min-w-0 items-center gap-2">
                          <span className="truncate text-[15px] font-semibold text-ink">{c.label}</span>
                          {i === 0 && s.views > 0 && <TagPill size="sm">Top</TagPill>}
                        </span>
                        <span className="shrink-0 text-[15px] font-semibold text-ink tabular-nums">{number(s.views)}</span>
                      </div>
                      <div className="mt-2 h-[6px] overflow-hidden rounded-full bg-sunken">
                        <div
                          className="grow-x h-full rounded-full bg-ink"
                          style={{ width: `${Math.max(w * 100, w > 0 ? 3 : 0)}%`, opacity: i === 0 ? 1 : 0.55 }}
                        />
                      </div>
                      <p className="mt-1.5 text-[12.5px] text-fg-2 tabular-nums">
                        {percent(share)} das visitas · {number(sc)} {sc === 1 ? "contato" : "contatos"}
                        <span className="hidden sm:inline">
                          {" "}
                          ({s.views ? percent(sc / s.views) : "0%"}) · {number(s.coupons)} {s.coupons === 1 ? "cupom copiado" : "cupons copiados"}
                        </span>
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        )}

        {view === "dia" && series && (
          <section className={cn(SURFACE, "p-5 sm:p-6")} aria-label="Visitas por dia">
            <SectionHead title="Visitas e contatos por dia" caption="Passe o dedo ou o mouse sobre o gráfico para ver cada dia." />
            <div className="mt-5">
              <OverviewChart data={series} />
            </div>
            <details className="mt-5 overflow-hidden rounded-[18px] bg-sunken/60">
              <summary className="cursor-pointer px-4 py-3.5 text-[14px] font-semibold text-ink">Ver em tabela</summary>
              <Table className="max-h-80 overflow-y-auto bg-card">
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
          </section>
        )}

        {view === "cupom" && refs && (
          <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
            <section className={cn(SURFACE, "p-5 sm:p-6")} aria-label="Cupons">
              <SectionHead title="Cupons" caption="Quantas vezes cada cupom foi copiado no período." more={{ href: "/painel/cupons", label: "Gerenciar" }} />
              <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-4">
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
                        <div key={c.id}>
                          <div className="flex items-center justify-between gap-3">
                            <span className="flex min-w-0 items-center gap-2.5">
                              <b className="shrink-0 rounded-full border-[1.5px] border-dashed border-ink px-2.5 py-0.5 text-[12px] font-bold tracking-wide text-ink">
                                {c.code}
                              </b>
                              <span className="truncate text-[13.5px] text-fg-2">{c.title}</span>
                            </span>
                            <b className="text-[15px] font-semibold text-ink tabular-nums">{number(c.copies)}</b>
                          </div>
                          <Progress value={c.copies / max} color="var(--color-ink)" className="mt-2" />
                        </div>
                      );
                    })}
                    {refs.untaggedCopies > 0 && (
                      <p className="text-[12.5px] text-fg-3">
                        + {number(refs.untaggedCopies)} cópias feitas pela lista geral de cupons (sem cupom identificado).
                      </p>
                    )}
                  </>
                )}
              </div>
            </section>
            {/* no app, sem destaques no período a seção não aparece (nada de convite para anunciar) */}
            {!(inApp && refs.promotions.length === 0) && <section className={cn(SURFACE, "p-5 sm:p-6")} aria-label="Destaques pagos">
              <SectionHead title="Destaques pagos" caption="Quantas pessoas viram e clicaram nos seus anúncios." more={{ href: "/painel/destaques", label: "Ver todos" }} />
              <div className="mt-4">
                {refs.promotions.length === 0 ? (
                  <EmptyState
                    icon={<Megaphone />}
                    title="Nenhum destaque no período"
                    description={inApp ? "Quando houver destaques no período, os números aparecem aqui." : "Coloque sua loja no topo da página inicial a partir de poucos reais por dia."}
                    action={inApp ? undefined : <ButtonLink href="/painel/destaques/novo" size="sm">Destacar minha loja</ButtonLink>}
                  />
                ) : (
                  <ul className="divide-y divide-line">
                    {refs.promotions.map((p) => (
                      <li key={p.id} className="flex items-center gap-3 py-3.5">
                        <span className="size-10 shrink-0 rounded-full ring-1 ring-line-2" style={{ background: p.bgColor }} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[14.5px] font-semibold text-ink">{p.title}</p>
                          <p className="truncate text-[12.5px] text-fg-2">
                            {AD_TYPE_LABEL[p.adProduct.type as AdType] ?? p.adProduct.name} · {date(p.startsAt, { day: "2-digit", month: "short" })} –{" "}
                            {date(p.endsAt, { day: "2-digit", month: "short" })}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <b className="block text-[15px] font-semibold text-ink tabular-nums">{number(p.clicks)} cliques</b>
                          <span className="text-[12px] text-fg-3 tabular-nums" title={`${number(p.impressions)} vistas`}>
                            <span className="hidden sm:inline">{number(p.impressions)} vistas · </span>CTR{" "}
                            {percent(p.impressions ? p.clicks / p.impressions : 0)}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>}
          </div>
        )}
      </section>

      {activePromos === 0 && !inApp && <PromoBanner city={store.city} fromPrice={minAdPrice} />}
    </div>
  );
}

/** Cartão da loja: logo, nome, status de funcionamento e atalhos para a página pública */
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
    ? { text: store.status === "PENDING" ? "Em análise" : store.status === "REJECTED" ? "Cadastro recusado" : "Suspensa", dot: "bg-amber", ring: "border-amber text-[#946200]" }
    : hours.open
      ? { text: `Aberta agora · ${hours.label.replace("Aberto ", "")}`, dot: "bg-mint", ring: "border-ink text-ink" }
      : { text: `Fechada · ${hours.label}`, dot: "bg-fg-3", ring: "border-line-2 text-fg-2" };
  return (
    <section className={cn(SURFACE, "flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6")}>
      <div className="flex min-w-0 flex-1 items-center gap-4">
        <StoreLogo
          name={store.name}
          logoUrl={store.logoUrl}
          color={store.brandColor}
          size={64}
          className="shrink-0 shadow-[0_6px_16px_-6px_rgb(0_0_0/.25)]"
        />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <h2 className="truncate text-[19px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[21px]">{store.name}</h2>
            {store.verified && <BadgeCheck className="size-[18px] shrink-0 fill-coral text-white" strokeWidth={2.2} aria-label="Loja verificada" />}
          </div>
          <p className="mt-0.5 truncate text-[13.5px] text-fg-2">
            {store.category.name} · {store.neighborhood}
            {store.ratingCount > 0 && <> · ★ {store.ratingAvg.toFixed(1).replace(".", ",")}</>}
          </p>
          <span className={cn("mt-2.5 inline-flex min-h-7 max-w-full items-center gap-1.5 rounded-full border-[1.5px] px-3 py-1 text-[12.5px] font-semibold leading-tight", status.ring)}>
            <i className={cn("size-2 shrink-0 rounded-full", status.dot, live && hours.open && "animate-pulse")} aria-hidden />
            <span>{status.text}</span>
          </span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5 sm:flex sm:shrink-0">
        <Link
          href="/painel/loja"
          className="inline-flex h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] border-ink px-3 text-[14px] min-[380px]:px-5 font-semibold text-ink transition-colors hover:bg-sunken/60 [&_svg]:size-4"
        >
          <PencilLine />
          Editar loja
        </Link>
        <Link
          href={`/loja/${store.slug}`}
          target="_blank"
          className="inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink transition-opacity hover:opacity-90 [&_svg]:size-4"
        >
          Ver loja
          <ArrowUpRight />
        </Link>
      </div>
    </section>
  );
}

function Checklist({ items, done, total }: Awaited<ReturnType<typeof getStoreChecklist>>) {
  const pct = Math.round((done / total) * 100);
  return (
    <section className={cn(SURFACE, "p-5 sm:p-6")} aria-labelledby="checklist">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold text-coral">Primeiros passos</p>
          <h2 id="checklist" className="mt-1 text-[20px] font-semibold leading-tight tracking-[-0.02em] text-ink sm:text-[22px]">
            Sua loja pronta para vender
          </h2>
          <p className="mt-1 text-[13.5px] text-fg-2">Cada passo deixa a loja mais perto do primeiro pedido.</p>
        </div>
        <div className="shrink-0 text-right">
          <b className="block text-[34px] font-bold leading-none tracking-[-0.03em] text-ink tabular-nums">{pct}%</b>
          <span className="mt-1 block text-[12.5px] text-fg-3">
            {done} de {total} passos
          </span>
        </div>
      </div>
      <div className="mt-4 flex gap-1.5" aria-hidden>
        {items.map((it) => (
          <i key={it.key} className={cn("h-1.5 flex-1 rounded-full", it.done ? "bg-ink" : "bg-sunken")} />
        ))}
      </div>
      <ol className="mt-3 divide-y divide-line">
        {items.map((it, i) =>
          it.done ? null : (
            <li key={it.key}>
              <Link href={it.href} className="group flex items-center gap-3.5 py-3.5">
                <span className="grid size-8 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-[13px] font-semibold text-fg-2 transition-colors group-hover:border-ink group-hover:text-ink">
                  {i + 1}
                </span>
                <span className="grid min-w-0 flex-1 gap-0.5 leading-tight">
                  <span className="text-[15px] font-semibold text-ink">{it.label}</span>
                  <span className="text-[13px] text-fg-2">{it.hint}</span>
                </span>
                <ChevronRight className="size-[18px] shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
              </Link>
            </li>
          ),
        )}
      </ol>
    </section>
  );
}

/** Convite para anunciar (só aparece quando a loja não tem destaque no ar) */
function PromoBanner({ fromPrice, city }: { fromPrice: number | null; city: string }) {
  return (
    <Link
      href="/painel/destaques/novo"
      className="group relative isolate block overflow-hidden rounded-[28px] theme-ink bg-ink px-5 pb-6 pt-5 text-on-ink shadow-[0_18px_36px_-20px_rgb(0_0_0/.55)] transition-transform active:scale-[.99] sm:px-8 sm:py-7"
    >
      <span aria-hidden className="pointer-events-none absolute -right-20 -top-24 -z-10 size-72 rounded-full bg-[radial-gradient(closest-side,rgb(233_69_47/.42),transparent)]" />
      <p className="text-[13px] font-semibold text-[#ff8a70]">Destaques Vitraa</p>
      <span className="mt-1 flex items-end justify-between gap-4">
        <span className="grid min-w-0 gap-1.5">
          <b className="text-[22px] font-semibold leading-[1.15] tracking-[-0.02em] sm:text-[28px]">Apareça no topo pra toda {city}</b>
          <span className="text-[14px] leading-snug text-white/60">
            {fromPrice ? `A partir de ${money(fromPrice)} por dia.` : "Escolha onde e por quantos dias."} Sem contrato.
          </span>
        </span>
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white text-ink transition-transform group-hover:translate-x-0.5">
          <ArrowRight className="size-[18px]" strokeWidth={2.2} />
        </span>
      </span>
    </Link>
  );
}

function WelcomeCard({ name, slug, pending, city }: { name: string; slug: string; pending: boolean; city: string }) {
  return (
    <section className="relative isolate overflow-hidden rounded-[28px] theme-ink bg-ink px-5 pb-6 pt-6 text-on-ink shadow-[0_18px_36px_-20px_rgb(0_0_0/.55)] sm:p-8">
      <span aria-hidden className="pointer-events-none absolute -right-20 -top-24 -z-10 size-80 rounded-full bg-[radial-gradient(closest-side,rgb(233_69_47/.42),transparent)]" />
      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-[#ff8a70]">
        <Check className="size-4" strokeWidth={2.6} />
        {pending ? "Cadastro recebido" : "Sua loja está no ar"}
      </p>
      <h2 className="mt-1.5 text-[26px] font-semibold leading-[1.1] tracking-[-0.02em] sm:text-[32px]">Bem-vindo ao Vitraa, {name}</h2>
      <p className="mt-2.5 max-w-xl text-[15px] leading-relaxed text-white/65">
        {pending
          ? `Sua loja passa por uma conferência rápida e logo aparece para toda ${city}. `
          : `Toda ${city} já pode encontrar sua loja. `}
        Siga os primeiros passos abaixo para deixá-la completa e começar a receber contatos.
      </p>
      <div className="mt-5">
        <WelcomeActions slug={slug} />
      </div>
    </section>
  );
}

function WelcomeActions({ slug }: { slug: string }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5 sm:flex">
        <Link
          href="/painel/loja"
          className="inline-flex h-12 items-center justify-center gap-1.5 rounded-full bg-white px-6 text-[15px] font-semibold text-ink transition-transform active:scale-[.98]"
        >
          Completar minha loja
          <ArrowRight className="size-[18px]" />
        </Link>
        <Link
          href={`/loja/${slug}`}
          target="_blank"
          className="inline-flex h-12 items-center justify-center rounded-full border-[1.5px] border-white/25 px-6 text-[15px] font-semibold text-white transition-colors hover:bg-white/10"
        >
          Ver como ficou
        </Link>
    </div>
  );
}
