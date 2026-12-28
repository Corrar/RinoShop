import type { StoreZone } from "@/lib/store-zone";
import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ChevronRight, RotateCcw, Star, UserRound } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { enrollRows } from "@/lib/enroll-rows";
import { listMyEnrollments } from "@/lib/enrollments";
import { quoteHref } from "@/lib/quote";
import { listMyQuotes } from "@/lib/quotes";
import { OPEN_ORDER_STATUS, orderNumber, orderStatusLabel, type OrderStatus } from "@/lib/constants";
import { getUserOrders, ORDER_HISTORY_LIMIT } from "@/lib/orders";
import { db } from "@/lib/db";
import { ordersSummary, ownStoreIds, reviewsToAsk } from "@/lib/order-history";
import { date, money } from "@/lib/format";
import { myAgenda } from "@/lib/my-agenda-server";
import { scheduledAhead } from "@/lib/home-personal-rules";
import { isTimedSlot, orderSlotText, slotDay, slotText } from "@/lib/preferred-slot";
import { orderTotalText } from "@/lib/price-type";
import { itemLineText } from "@/lib/weigh-view";
import { cn } from "@/lib/utils";
import { storeZone } from "@/lib/store-zone";
import { deliveryLabel, pickupLabel, storeKindOf } from "@/lib/verticals";
import { StoreLogo } from "@/components/brand/store-visuals";
import { WhatsAppIcon } from "@/components/site/icons";
import { ClearOrdersButton, DeleteOrderButton } from "@/components/site/order-buttons";
import { AgendaLink } from "@/components/site/agenda/agenda-link";
import { LiveRefresh } from "@/components/site/live-refresh";
import { LinkOrders, LocalOrders } from "@/components/site/local-orders";
import { DeviceEnrollments, EnrollSection, UnlessDeviceEnrollments } from "@/components/site/enrollment/enroll-list";
import { DeviceQuotes, QuoteSection, UnlessDeviceQuotes } from "@/components/site/quote/quote-list";
import { OrderSteps } from "@/components/site/home/live-order-card";
import { storeReviewHref } from "@/app/(site)/pedido/[id]/avaliar/links";
import { Card, Insight, MascotHero, RowLink, TagPill } from "@/app/(site)/perfil/parts";

export const metadata: Metadata = { title: "Meus pedidos", robots: { index: false } };

/* Pedidos no estilo das telas de configurações do app de referência (o mesmo do Perfil):
   título forte, cartões brancos agrupados por dia, pílulas com contorno, o pedido em
   andamento em destaque com barra de etapas, e o Rino nos estados vazios. */

type Order = Awaited<ReturnType<typeof getUserOrders>>[number];

/** "Hoje", "Ontem" ou "12 de dezembro" (no relógio da cidade da loja) */
function dayLabel(d: Date, tz: StoreZone) {
  const key = slotDay(d, 0, tz);
  const now = new Date();
  if (key === slotDay(now, 0, tz)) return "Hoje";
  if (key === slotDay(now, -1, tz)) return "Ontem";
  return date(d, { day: "numeric", month: "long", timeZone: tz, ...(d.getUTCFullYear() !== now.getUTCFullYear() ? { year: "numeric" } : {}) });
}

const isOpen = (o: Order) => o.channel === "APP" && OPEN_ORDER_STATUS.includes(o.status as OrderStatus);
const hhmm = (d: Date, tz: StoreZone) => date(d, { hour: "2-digit", minute: "2-digit", timeZone: tz });
const kindOf = (o: Order) => storeKindOf({ categorySlug: o.store.category?.slug, offersServices: o.store.offersServices });
/** onde o pedido é atendido; em loja de serviço não é entrega nem retirada */
const modeText = (o: Order) => (o.mode === "DELIVERY" ? deliveryLabel(kindOf(o)) : pickupLabel(kindOf(o)));
/** serviço com hora marcada: o horário é o que a pessoa procura no cartão */
const bookedSlot = (o: Order) => (kindOf(o) === "service" && isTimedSlot(o.preferredSlot) ? o.preferredSlot : null);
const itemsLine = (o: Order) => o.items.map(itemLineText).join(", ");

/* ---------------------------------- página --------------------------------- */

export default async function OrdersPage() {
  const user = await getCurrentUser();
  if (!user) return <GuestOrders />;
  const [orders, quotes, enrollments, agenda] = await Promise.all([getUserOrders(user.id), listMyQuotes(user.id), listMyEnrollments(user.id), myAgenda(user.id)]);

  const storeIds = [...new Set(orders.map((o) => o.storeId))];
  const [reviews, ownStores] = await Promise.all([
    storeIds.length
      ? db.review.findMany({ where: { userId: user.id, storeId: { in: storeIds } }, select: { storeId: true, orderId: true, visitKey: true, createdAt: true } })
      : [],
    ownStoreIds(user.id, storeIds),
  ]);
  const askReview = reviewsToAsk(orders, reviews, ownStores);

  const live = orders.filter(isOpen);
  const past = orders.filter((o) => !isOpen(o));
  const groups: { label: string; items: Order[] }[] = [];
  for (const o of past) {
    const label = dayLabel(o.createdAt, o.tz);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(o);
    else groups.push({ label, items: [o] });
  }

  const { count, spent, shops } = ordersSummary(orders);

  const quoteIds = quotes.map((q) => q.id);
  // resposta esperando a pessoa vem antes de tudo; sem isso, os pedidos em andamento ficam na frente
  const quoteFirst = quotes.some((q) => q.status === "ANSWERED");
  const quoteSection = (
    <QuoteSection
      title="Orçamentos"
      rows={quotes.map((q) => ({
        id: q.id,
        href: quoteHref(q.id, null),
        storeName: q.store.name,
        logoUrl: q.store.logoUrl,
        brandColor: q.store.brandColor,
        text: q.text.replace(/\s+/g, " ").slice(0, 80),
        createdAt: q.createdAt,
        tz: storeZone(q.store.state),
        status: q.status,
        priceMin: q.priceMin,
        priceMax: q.priceMax,
      }))}
    />
  );

  const enrollSection = <EnrollSection title="Cursos e matrículas" rows={enrollRows(enrollments)} />;

  const summary =
    count > 1 ? (
      <Card className="rise" title="Seu resumo" caption="Somando os pedidos que não foram cancelados.">
        <dl className="grid grid-cols-3 divide-x divide-line">
          <Stat label="pedidos" value={String(count)} />
          <Stat label="no total" value={money(spent)} />
          <Stat label={shops === 1 ? "loja" : "lojas"} value={String(shops)} />
        </dl>
      </Card>
    ) : null;

  return (
    <Page
      caption={
        orders.length
          ? `${orders.length} ${orders.length === 1 ? "pedido feito" : "pedidos feitos"} pela sua conta`
          : "Seus pedidos e o andamento de cada um ficam aqui"
      }
      // computador: resumo (ou "Como funciona") numa coluna ao lado; no celular vem depois da lista
      aside={summary ? <div className="hidden lg:grid lg:gap-5">{summary}</div> : <HowItWorks />}
    >
      <AgendaLink own={agenda} nowIso={new Date().toISOString()} />
      {quoteFirst && quoteSection}
      {orders.length === 0 ? (
        quotes.length + enrollments.length > 0 ? (
          <>
            {!quoteFirst && quoteSection}
            {enrollSection}
          </>
        ) : (
          <UnlessDeviceQuotes>
            <UnlessDeviceEnrollments>
              <EmptyHero title="Nenhum pedido ainda" text="Monte a sacola numa loja e faça o pedido: você acompanha cada etapa por aqui e pede de novo com um toque." />
            </UnlessDeviceEnrollments>
          </UnlessDeviceQuotes>
        )
      ) : (
        <>
          {live.length > 0 && (
            <section className="grid gap-3" aria-labelledby="andamento">
              <Label id="andamento">Em andamento</Label>
              {live.map((o, i) => (
                <LiveCard key={o.id} order={o} d={i} />
              ))}
              <LiveRefresh orders={live.map((o) => ({ id: o.id, status: o.status, scheduledAhead: scheduledAhead(o), total: o.total, slot: bookedSlot(o) }))} />
            </section>
          )}

          {!quoteFirst && quoteSection}
          {enrollSection}

          {/* celular: o resumo fica entre o pedido ao vivo e o histórico */}
          {summary && <div className="grid lg:hidden">{summary}</div>}

          {groups.map((g, gi) => (
            <section key={g.label} className="grid gap-2" aria-label={g.label}>
              <Label>{g.label}</Label>
              <ul
                className="rise divide-y divide-line overflow-hidden rounded-[20px] sm:rounded-[26px] bg-card shadow-float"
                style={{ "--d": gi + 1 } as CSSProperties}
              >
                {g.items.map((o) => (
                  <HistoryRow key={o.id} order={o} askReview={askReview.has(o.id)} />
                ))}
              </ul>
            </section>
          ))}

          {past.length > 0 && (
            <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 pt-1 text-[12px] sm:text-[12.5px] leading-snug text-fg-3">
              <span className="max-w-[440px]">
                {orders.length >= ORDER_HISTORY_LIMIT ? `Mostrando os ${ORDER_HISTORY_LIMIT} pedidos mais recentes. ` : ""}
                Remover do histórico não cancela o pedido nem apaga o registro da loja.
              </span>
              <ClearOrdersButton ids={past.map((o) => o.id)} />
            </footer>
          )}
        </>
      )}
      <DeviceQuotes exclude={quoteIds} title="Orçamentos pedidos neste aparelho sem entrar na conta" />
      <DeviceEnrollments exclude={enrollments.map((e) => e.id)} title="Matrículas pedidas neste aparelho sem entrar na conta" />
      <LocalOrders exclude={orders.map((o) => o.id)} title="Feitos neste aparelho sem entrar na conta" />
      <LinkOrders ids={orders.map((o) => o.id)} />
    </Page>
  );
}

function GuestOrders() {
  return (
    <Page caption="Pedidos feitos neste aparelho" aside={<HowItWorks />}>
      <AgendaLink own={[]} nowIso={new Date().toISOString()} />
      <DeviceQuotes title="Orçamentos" />
      <DeviceEnrollments title="Cursos e matrículas" />
      <LocalOrders
        title="Neste aparelho"
        empty={
          <UnlessDeviceQuotes>
            <UnlessDeviceEnrollments>
              <EmptyHero
                title="Nenhum pedido por aqui"
                text="Faça um pedido numa loja e acompanhe cada etapa por aqui. Entrando na conta, seu histórico fica salvo em qualquer aparelho."
                signIn
              />
            </UnlessDeviceEnrollments>
          </UnlessDeviceQuotes>
        }
        after={
          <div className="rise overflow-hidden rounded-[20px] sm:rounded-[26px] bg-card shadow-float" style={{ "--d": 2 } as CSSProperties}>
            <RowLink
              href="/entrar?next=%2Fpedidos"
              icon={<UserRound />}
              title="Entre na sua conta"
              hint="Guarde o histórico e peça de novo com um toque"
            />
          </div>
        }
      />
    </Page>
  );
}

/* --------------------------------- moldura --------------------------------- */

/**
 * Celular/tablet: uma coluna de 680px, como antes.
 * Computador (lg+): a página ocupa a largura útil, com a lista à esquerda e uma
 * coluna lateral fixa (resumo, "Como funciona") que acompanha a rolagem.
 */
function Page({ caption, aside, children }: { caption: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[680px] px-4 pb-12 pt-4 sm:px-6 sm:pt-5 md:pt-10 lg:max-w-[1120px] lg:px-10 lg:pt-12">
      <header className="px-1">
        <h1 className="text-[22px] sm:text-[28px] font-bold leading-tight tracking-[-0.03em] text-ink md:text-[32px] lg:text-[36px]">Pedidos</h1>
        <p className="mt-1 text-[13px] sm:text-[14px] text-fg-2 lg:text-[15px]">{caption}</p>
      </header>
      <div className="mt-4 sm:mt-5 grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5 lg:mt-8 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-8">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5">{children}</div>
        {aside && <aside className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5 lg:sticky lg:top-24">{aside}</aside>}
      </div>
    </div>
  );
}

function Label({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h2 id={id} className="px-1 text-[13px] sm:text-[14px] font-semibold text-fg-2">
      {children}
    </h2>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse items-center px-2 text-center first:pl-0 last:pr-0">
      <dt className="mt-0.5 text-[12px] sm:text-[12.5px] text-fg-2">{label}</dt>
      <dd className="truncate text-[16px] font-bold tabular-nums tracking-[-0.02em] text-ink sm:text-[22px]">{value}</dd>
    </div>
  );
}

/* ------------------------------ pedido ao vivo ------------------------------ */

function LiveCard({ order: o, d }: { order: Order; d: number }) {
  const service = kindOf(o) === "service";
  const madeToOrder = Boolean(o.leadTimeDays);
  const ahead = scheduledAhead(o);
  const booked = bookedSlot(o);
  const label = orderStatusLabel(o.status, o.mode, service, madeToOrder, ahead);
  return (
    <article
      className="rise relative overflow-hidden rounded-[20px] sm:rounded-[28px] bg-card p-3.5 shadow-float sm:p-6"
      style={{ "--d": d } as CSSProperties}
    >
      <div className="flex items-center gap-3">
        <StoreLogo name={o.store.name} logoUrl={o.store.logoUrl} color={o.store.brandColor} size={48} className="max-sm:!size-10" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[15px] sm:text-[16px] font-semibold text-ink">{o.store.name}</p>
          <p className="mt-0.5 text-[12.5px] sm:text-[13px] text-fg-2">
            {orderNumber(o.number)}
            {/* a hora do envio ao lado da hora marcada confundiria */}
            {!booked && <> · {hhmm(o.createdAt, o.tz)}</>}
            {o.mode && <> · {modeText(o)}</>}
            {!booked && orderSlotText(o) && <> · {isTimedSlot(o.preferredSlot) ? "para" : "prefere"} {orderSlotText(o)}</>}
          </p>
        </div>
        <span className={cn("inline-flex h-7 shrink-0 items-center gap-2 rounded-full px-3 text-[12px] font-semibold", booked && o.status === "NEW" ? "bg-amber-soft text-amber-deep" : "bg-mint-soft text-mint")}>
          {!(booked && o.status === "NEW") && <span className="live-pulse" aria-hidden />}
          {!booked ? "Ao vivo" : o.status === "NEW" ? "A confirmar" : label}
        </span>
      </div>

      <p className="mt-3.5 sm:mt-5 text-[18px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[26px]">
        {booked ? <span className="inline-block first-letter:uppercase">{slotText(booked, undefined, { tz: o.tz })}</span> : label}
      </p>
      {booked && o.professionalName && <p className="mt-0.5 text-[13px] text-fg-2 sm:text-[14px]">Com {o.professionalName}</p>}

      <OrderSteps status={o.status} mode={o.mode} service={service} waiting={ahead && !madeToOrder} className="mt-3" />

      <div className="mt-3.5 sm:mt-5 flex items-baseline justify-between gap-4 border-t border-line pt-3 sm:pt-4">
        <p className="min-w-0 truncate text-[13px] sm:text-[14px] text-fg-2">{itemsLine(o)}</p>
        <p className="shrink-0 text-[14px] sm:text-[15px] font-semibold tabular-nums text-ink">{orderTotalText(o, true)}</p>
      </div>

      <Link
        href={`/pedido/${o.id}`}
        className="mt-3 sm:mt-4 inline-flex h-11 sm:h-12 w-full items-center justify-center gap-1 rounded-full bg-ink text-[14.5px] sm:text-[15px] font-semibold text-on-ink transition-transform active:scale-[.98]"
      >
        Acompanhar pedido <ChevronRight className="size-4 sm:size-[18px]" />
      </Link>
    </article>
  );
}

/* ------------------------------ linha do histórico ------------------------------ */

function HistoryRow({ order: o, askReview }: { order: Order; askReview: boolean }) {
  const live = o.store.status === "ACTIVE";
  const app = o.channel === "APP";
  const cancelled = o.status === "CANCELLED";
  const service = kindOf(o) === "service";
  return (
    <li className={cn("group relative px-3.5 py-3 sm:px-5 sm:py-4", app && "transition-colors hover:bg-sunken/50")}>
      {/* a linha toda abre o pedido; os botões ficam por cima */}
      {app && (
        <Link href={`/pedido/${o.id}`} className="absolute inset-0" aria-label={`Detalhes do pedido ${orderNumber(o.number)} — ${o.store.name}`} />
      )}
      <div className="pointer-events-none relative flex gap-3 sm:gap-3.5">
        <StoreLogo
          name={o.store.name}
          logoUrl={o.store.logoUrl}
          color={o.store.brandColor}
          size={46}
          className={cn("shrink-0 max-sm:!size-10", !live && "grayscale")}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className={cn("truncate text-[14px] sm:text-[15.5px] font-semibold", live ? "text-ink" : "text-fg-2")}>{o.store.name}</p>
            <p className={cn("flex shrink-0 items-center text-[14px] sm:text-[15px] font-semibold tabular-nums", cancelled ? "text-fg-3 line-through" : "text-ink")}>
              {orderTotalText(o, true)}
              {app && <ChevronRight className="-mr-1 ml-0.5 size-4 self-center text-fg-3" />}
            </p>
          </div>
          <p className="mt-0.5 truncate text-[12.5px] sm:text-[13.5px] text-fg-2">{itemsLine(o)}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[12px] sm:text-[12.5px] text-fg-3">
            {app ? (
              <>
                {orderNumber(o.number)} · {hhmm(o.createdAt, o.tz)}
              </>
            ) : (
              <>
                <WhatsAppIcon className="size-3.5 text-[#25D366]" />
                Enviado às {hhmm(o.createdAt, o.tz)}
              </>
            )}
            {o.mode && <> · {modeText(o)}</>}
            {o.deliveryCharged == null && o.mode === "DELIVERY" && !cancelled && <> · + {service ? "deslocamento" : "entrega"}</>}
          </p>

          <div className="mt-2 sm:mt-3 flex flex-wrap items-center gap-x-1.5 gap-y-2.5 sm:flex-nowrap sm:gap-2">
            {app ? (
              <TagPill size="sm" muted={cancelled} className={cn("min-w-0", cancelled && "!border-coral/40 !text-coral")}>
                {orderStatusLabel(o.status, o.mode, service, Boolean(o.leadTimeDays), scheduledAhead(o))}
              </TagPill>
            ) : (
              <TagPill size="sm" muted>
                Pelo WhatsApp
              </TagPill>
            )}
            <span className="flex-1" />
            {live ? (
              <Link
                href={`/loja/${o.store.slug}?pedido=${o.id}`}
                className="hit pointer-events-auto relative ml-auto inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-ink px-3 text-[12.5px] sm:px-3.5 sm:text-[13px] font-semibold text-on-ink transition-transform active:scale-[.96]"
              >
                <RotateCcw className="size-3.5" strokeWidth={2.6} />
                Pedir de novo
              </Link>
            ) : (
              <span className="ml-auto shrink-0 text-[12px] sm:text-[12.5px] text-fg-3">Loja indisponível</span>
            )}
            <DeleteOrderButton orderId={o.id} className="pointer-events-auto relative -my-1 -mr-2 shrink-0" />
          </div>

          {askReview && <RateStrip orderId={o.id} slug={o.store.slug} name={o.store.name} />}
        </div>
      </div>
    </li>
  );
}

/** "Como foi?": cada estrela abre a avaliação da loja com a nota já marcada */
function RateStrip({ orderId, slug, name }: { orderId: string; slug: string; name: string }) {
  return (
    <div className="pointer-events-auto relative mt-2.5 sm:mt-3 flex items-center justify-between gap-3 rounded-[14px] bg-sunken/70 py-1 sm:py-1.5 pl-3 pr-1.5">
      <span className="min-w-0 truncate text-[12.5px] sm:text-[13px] text-fg-2">
        <b className="font-semibold text-ink">Como foi?</b>
      </span>
      <span className="flex shrink-0" role="group" aria-label={`Avaliar ${name}`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Link
            key={n}
            href={storeReviewHref(slug, orderId, n)}
            aria-label={`${n} estrela${n > 1 ? "s" : ""}`}
            className="hit-y group/star relative grid size-8 place-items-center rounded-full transition-transform duration-200 ease-spring hover:scale-125 active:scale-90"
          >
            <Star className="size-[18px] fill-transparent text-amber transition-colors group-hover/star:fill-amber" strokeWidth={2} />
          </Link>
        ))}
      </span>
    </div>
  );
}

/* ------------------------------- estados vazios ------------------------------- */

function EmptyHero({ title, text, signIn }: { title: string; text: string; signIn?: boolean }) {
  return (
    <MascotHero
      title={title}
      text={text}
      primary={{ href: "/", label: "Explorar lojas" }}
      secondary={signIn ? { href: "/entrar?next=%2Fpedidos", label: "Entrar" } : undefined}
    />
  );
}

function HowItWorks() {
  const steps = [
    { tag: "Escolha", title: "Monte a sacola numa loja da Região", caption: "com adicionais, observações e cupom" },
    { tag: "Envie", title: "Escolha Pix, cartão ou dinheiro", caption: "a loja recebe o pedido na hora pelo painel" },
    { tag: "Acompanhe", title: "Veja cada etapa ao vivo", caption: "e receba aviso no celular quando mudar" },
    { tag: "Repita", title: "Peça de novo com um toque", caption: "a sacola volta montada do jeito que foi" },
  ];
  return (
    <Card className="rise" title="Como funciona">
      <ul className="grid max-w-[460px] gap-4 sm:gap-5">
        {steps.map((s, i) => (
          <Insight key={s.tag} tag={s.tag} title={s.title} caption={s.caption} d={i + 1} className="lg:grid-cols-1 lg:gap-y-2" />
        ))}
      </ul>
    </Card>
  );
}
