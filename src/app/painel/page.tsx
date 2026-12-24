import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { ArrowRight, Bike, CalendarClock, Check, ChevronRight, Clock, Gift, Megaphone, QrCode, TicketPercent, UsersRound } from "lucide-react";
import type { ReactNode } from "react";
import { AcceptingSwitch } from "@/components/painel/accepting-switch";
import { StoreStatusBanner } from "@/components/painel/status-banner";
import { SURFACE, StatCell as Stat } from "@/components/painel/surface";
import { PilotCertificate } from "@/components/pilot/pilot";
import { isAndroidApp } from "@/lib/app-mode-server";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { date, money, number } from "@/lib/format";
import { openState } from "@/lib/hours";
import { acceptingNow, resumeText } from "@/lib/order-pause";
import { promoShortcut } from "@/lib/painel-app-mode";
import { attentionItems } from "@/lib/painel-attention";
import { pushPublicKey } from "@/lib/push";
import { getChannelSummary, getStoreChecklist, getStoreToday } from "@/lib/queries/merchant";
import { activeCouponWhere } from "@/lib/queries/public";
import { rateLimit } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { sectionHref } from "@/lib/store-sections";
import { needsVerification, verificationEnabled, verifyStore } from "@/lib/store-verification/run";
import { storeZone } from "@/lib/store-zone";
import { cn, whatsappLink } from "@/lib/utils";
import { storeKindOf } from "@/lib/verticals";

// mesmo segmento do layout: o template do painel não se aplica a esta página
// a verificação da loja em análise pode rodar depois desta página (after): até 5 min
export const maxDuration = 300;

export const metadata: Metadata = { title: { absolute: "Início · Painel Vitraa" } };

export default async function PainelPage({ searchParams }: PageProps<"/painel">) {
  const sp = await searchParams;
  // os números saíram daqui para Desempenho: endereço antigo (favorito, aba aberta) segue para lá
  if (typeof sp.ver === "string" || typeof sp.periodo === "string") {
    const q = new URLSearchParams();
    if (typeof sp.ver === "string") q.set("ver", sp.ver);
    if (typeof sp.periodo === "string") q.set("periodo", sp.periodo);
    redirect(`/painel/desempenho?${q}`);
  }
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
  const welcome = sp["bem-vindo"] === "1";

  const now = new Date();
  const tz = storeZone(store.state);
  const [today, week, checklist, productCount, activeCoupons, unanswered, activePromos, pendingPromos, cheapestAd, vehicleCount, soldOut, noPhoto, devices, pushKey] = await Promise.all([
    getStoreToday(store.id, tz, now),
    getChannelSummary(store.id, 7, tz),
    getStoreChecklist(store),
    db.product.count({ where: { storeId: store.id } }),
    db.coupon.count({ where: { storeId: store.id, ...activeCouponWhere(now) } }),
    db.review.count({ where: { storeId: store.id, reply: null, comment: { not: "" }, hiddenAt: null } }),
    db.promotion.count({ where: { storeId: store.id, status: "ACTIVE", endsAt: { gte: now } } }),
    db.promotion.count({ where: { storeId: store.id, status: "PENDING_PAYMENT" } }),
    db.adProduct.findFirst({ where: { active: true }, orderBy: { pricePerDay: "asc" }, select: { pricePerDay: true } }),
    store.sellsVehicles ? db.vehicle.count({ where: { storeId: store.id, status: { not: "SOLD" } } }) : 0,
    // acabou o estoque ou tem cliente esperando voltar (o que a loja só tirou do ar não conta)
    db.product.count({ where: { storeId: store.id, available: false, OR: [{ stock: { lte: 0 } }, { stockAlerts: { some: {} } }] } }),
    db.product.count({ where: { storeId: store.id, imageUrl: null } }),
    db.pushSubscription.count({ where: { userId: user.id } }),
    pushPublicKey(),
  ]);

  const hours = openState(store.openingHours, now, tz);
  const live = store.status === "ACTIVE";
  const minAdPrice = cheapestAd?.pricePerDay ?? null;
  const service = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service";
  // garagem sem produtos: não recebe pedido pelo app, o cliente chama no WhatsApp
  const garageOnly = store.sellsVehicles && productCount === 0;
  const accepting = acceptingNow(store, now);
  const resume = resumeText(store, now, tz);
  const contacts = week.totals.whatsapp + week.totals.phone;
  const photoStep = checklist.items.some((i) => i.key === "fotos" && !i.done);

  const attention = attentionItems({
    newOrders: today.waiting,
    pixToCheck: today.pixToCheck,
    unanswered,
    soldOut,
    // serviço vende sem foto, e os primeiros passos já pedem as fotos
    noPhoto: service || photoStep ? 0 : noPhoto,
    pendingPayments: pendingPromos,
    alertsOff: !garageOnly && Boolean(pushKey) && devices === 0,
    inApp,
    live,
  });

  const promo = promoShortcut(inApp, pendingPromos, activePromos);
  const shortcuts: { href: string; icon: ReactNode; label: string; caption: string; alert?: boolean }[] = [
    { href: sectionHref("horarios"), icon: <Clock />, label: "Horários", caption: hours.label },
    service
      ? { href: sectionHref("servico"), icon: <CalendarClock />, label: "Agenda", caption: "Como o cliente marca" }
      : { href: sectionHref("entrega"), icon: <Bike />, label: "Entrega", caption: store.deliveryAvailable ? "Taxa e tempo" : "Só retirada" },
    { href: "/painel/cupons", icon: <TicketPercent />, label: "Cupons", caption: activeCoupons ? `${activeCoupons} ${activeCoupons === 1 ? "ativo" : "ativos"}` : "Criar cupom" },
    { href: "/painel/fidelidade", icon: <Gift />, label: "Cartão fidelidade", caption: store.loyaltyEnabled ? `Ligado: ${store.loyaltyGoal} compras` : "Desligado" },
    { href: "/painel/divulgar", icon: <QrCode />, label: "Divulgar", caption: "Cartaz e link" },
    // app da Play Store: sem "a pagar" nem convite para anunciar
    promo
      ? { href: "/painel/destaques", icon: <Megaphone />, label: "Destaques", ...promo }
      : { href: "/painel/equipe", icon: <UsersRound />, label: "Equipe", caption: "Quem ajuda na loja" },
  ];

  const firstName = user.name.split(" ")[0];

  const dayText = date(now, { weekday: "long", day: "numeric", month: "long", timeZone: tz });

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

      <header>
        <p className="text-[13.5px] font-medium first-letter:uppercase text-fg-3">{dayText}</p>
        <h1 className="mt-1 text-[30px] font-bold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[38px]">Olá, {firstName}</h1>
      </header>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-8 lg:grid-cols-2 lg:items-start">
        {/* hoje na loja */}
        <section className="grid gap-3" aria-labelledby="hoje">
          <h2 id="hoje" className="px-1 text-[18px] font-semibold tracking-[-0.01em] text-ink">
            Hoje
          </h2>
          <div className={cn(SURFACE, "overflow-hidden")}>
            <div className="grid grid-cols-2 gap-px bg-line">
              {garageOnly ? (
                <>
                  <Stat label="Veículos à venda" value={number(vehicleCount)} caption="na sua garagem" />
                  <Stat label="Contatos" value={number(contacts)} caption="nos últimos 7 dias" />
                </>
              ) : (
                <>
                  <Stat label="Vendas de hoje" value={money(today.revenue)} caption={`Ontem: ${money(today.revenueYesterday)}`} />
                  <Stat
                    label="Pedidos de hoje"
                    value={number(today.orders)}
                    caption={today.inProgress ? `${number(today.inProgress)} em andamento` : `Ontem: ${number(today.ordersYesterday)}`}
                  />
                </>
              )}
            </div>
            {live && !garageOnly && (
              <div className="border-t border-line">
                <AcceptingSwitch accepting={accepting} resume={resume} />
              </div>
            )}
            <Link
              href={garageOnly ? "/painel/veiculos" : "/painel/pedidos"}
              className="flex min-h-[52px] items-center justify-between border-t border-line px-4 text-[14.5px] font-semibold text-ink transition-colors hover:bg-hover sm:px-5"
            >
              {garageOnly ? "Ver veículos" : "Ver pedidos"}
              <ChevronRight className="size-[18px] text-fg-3" aria-hidden />
            </Link>
          </div>
        </section>

        {/* o que espera o lojista */}
        <section className="grid gap-3" aria-labelledby="resolver">
          <h2 id="resolver" className="px-1 text-[18px] font-semibold tracking-[-0.01em] text-ink">
            Para resolver
          </h2>
          {attention.length === 0 ? (
            <p className={cn(SURFACE, "flex items-center gap-3 p-4 text-[14.5px] text-fg-2 sm:p-5")}>
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-mint/15 text-mint">
                <Check className="size-[18px]" strokeWidth={2.6} aria-hidden />
              </span>
              Tudo em dia. Nada esperando por você.
            </p>
          ) : (
            <ul className={cn(SURFACE, "overflow-hidden")}>
              {attention.map((it, i) => (
                <li key={it.key} className={cn(i > 0 && "border-t border-line")}>
                  <Link href={it.href} className="group flex min-h-[64px] items-center gap-3 px-4 py-3 transition-colors hover:bg-hover active:bg-hover sm:px-5">
                    <span className={cn("size-2.5 shrink-0 rounded-full", it.urgent ? "bg-coral" : "bg-line-2")} aria-hidden />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <b className="text-[15px] font-semibold leading-tight text-ink">{it.label}</b>
                      <span className="text-[13px] leading-snug text-fg-2">{it.hint}</span>
                    </span>
                    <ChevronRight className="size-[18px] shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {checklist.done < checklist.total && <Checklist {...checklist} />}

      <section className="grid gap-3" aria-labelledby="atalhos">
        <h2 id="atalhos" className="px-1 text-[18px] font-semibold tracking-[-0.01em] text-ink">
          Atalhos
        </h2>
        <ul className="grid grid-cols-2 gap-2.5 lg:grid-cols-3">
          {shortcuts.map((t) => (
            <li key={t.href}>
              <Link
                href={t.href}
                className="flex h-full min-h-[68px] items-center gap-3 rounded-[22px] bg-card px-3.5 py-3 shadow-float transition-[box-shadow,transform] hover:shadow-mat active:scale-[.98]"
              >
                <span className="shrink-0 text-ink [&_svg]:size-5">{t.icon}</span>
                <span className="grid min-w-0 gap-0.5 leading-tight">
                  <b className="text-[14.5px] font-semibold text-ink">{t.label}</b>
                  <span className={cn("line-clamp-2 text-[12.5px]", t.alert ? "font-semibold text-coral" : "text-fg-2")}>{t.caption}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <Link
        href="/painel/desempenho?periodo=7"
        className={cn(SURFACE, "group flex items-center gap-4 p-4 transition-shadow hover:shadow-mat sm:p-5")}
      >
        <span className="grid min-w-0 flex-1 gap-1">
          <b className="text-[15.5px] font-semibold leading-tight text-ink">Desempenho</b>
          <span className="text-[13.5px] leading-snug text-fg-2">
            {week.totals.views > 0
              ? `Em 7 dias: ${number(week.totals.views)} ${week.totals.views === 1 ? "visita" : "visitas"} e ${number(contacts)} ${contacts === 1 ? "contato" : "contatos"}.`
              : "Nenhuma visita em 7 dias. Compartilhe o link da sua loja."}
          </span>
        </span>
        <ChevronRight className="size-[18px] shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>

      {activePromos === 0 && !inApp && <PromoBanner city={store.city} fromPrice={minAdPrice} />}
    </div>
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
