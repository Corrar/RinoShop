import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ChevronRight, RotateCcw, Star, UserRound } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { OPEN_ORDER_STATUS, orderNumber, orderStatusLabel, type OrderStatus } from "@/lib/constants";
import { getUserOrders, ORDER_HISTORY_LIMIT } from "@/lib/orders";
import { db } from "@/lib/db";
import { localDayKey } from "@/lib/dates";
import { date, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StoreLogo } from "@/components/brand/store-visuals";
import { Mascot } from "@/components/brand/mascot";
import { WhatsAppIcon } from "@/components/site/icons";
import { ClearOrdersButton, DeleteOrderButton } from "@/components/site/order-buttons";
import { LocalOrders } from "@/components/site/local-orders";
import { Card, Insight, RowLink, TagPill } from "@/app/(site)/perfil/parts";

export const metadata: Metadata = { title: "Meus pedidos", robots: { index: false } };

/* Pedidos no estilo das telas de configurações do app de referência (o mesmo do Perfil):
   título forte, cartões brancos agrupados por dia, pílulas com contorno, o pedido em
   andamento em destaque com barra de etapas, e o Rino nos estados vazios. */

type Order = Awaited<ReturnType<typeof getUserOrders>>[number];

/** "Hoje", "Ontem" ou "12 de dezembro" (fuso de Rinópolis) */
function dayLabel(d: Date) {
  const key = localDayKey(d);
  const now = new Date();
  if (key === localDayKey(now)) return "Hoje";
  if (key === localDayKey(new Date(now.getTime() - 86_400_000))) return "Ontem";
  return date(d, { day: "numeric", month: "long", ...(d.getUTCFullYear() !== now.getUTCFullYear() ? { year: "numeric" } : {}) });
}

const isOpen = (o: Order) => o.channel === "APP" && OPEN_ORDER_STATUS.includes(o.status as OrderStatus);
const hhmm = (d: Date) => date(d, { hour: "2-digit", minute: "2-digit" });
const itemsLine = (o: Order) => o.items.map((it) => `${it.qty}× ${it.name}`).join(", ");

/* ---------------------------------- página --------------------------------- */

export default async function OrdersPage() {
  const user = await getCurrentUser();
  if (!user) return <GuestOrders />;
  const orders = await getUserOrders(user.id);

  // "Avalie": no pedido mais recente de cada loja (ativa) que a pessoa ainda não avaliou
  const storeIds = [...new Set(orders.map((o) => o.storeId))];
  const reviewed = storeIds.length
    ? new Set(
        (
          await db.review.findMany({ where: { userId: user.id, storeId: { in: storeIds } }, select: { storeId: true } })
        ).map((r) => r.storeId),
      )
    : new Set<string>();
  const askReview = new Set<string>();
  const seen = new Set<string>();
  for (const o of orders) {
    if (seen.has(o.storeId) || isOpen(o)) continue;
    seen.add(o.storeId);
    if (!reviewed.has(o.storeId) && o.store.status === "ACTIVE") askReview.add(o.id);
  }

  const live = orders.filter(isOpen);
  const past = orders.filter((o) => !isOpen(o));
  const groups: { label: string; items: Order[] }[] = [];
  for (const o of past) {
    const label = dayLabel(o.createdAt);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(o);
    else groups.push({ label, items: [o] });
  }

  const done = orders.filter((o) => o.status !== "CANCELLED");
  const spent = done.reduce((s, o) => s + o.total, 0);

  return (
    <Page
      caption={
        orders.length
          ? `${orders.length} ${orders.length === 1 ? "pedido feito" : "pedidos feitos"} pela sua conta`
          : "Seus pedidos e o andamento de cada um ficam aqui"
      }
    >
      {orders.length === 0 ? (
        <>
          <EmptyHero title="Nenhum pedido ainda" text="Monte a sacola numa loja e faça o pedido: você acompanha cada etapa por aqui e pede de novo com um toque." />
          <HowItWorks />
        </>
      ) : (
        <>
          {live.length > 0 && (
            <section className="grid gap-3" aria-labelledby="andamento">
              <Label id="andamento">Em andamento</Label>
              {live.map((o, i) => (
                <LiveCard key={o.id} order={o} d={i} />
              ))}
            </section>
          )}

          {done.length > 1 && (
            <Card className="rise" title="Seu resumo" caption="Somando os pedidos que não foram cancelados.">
              <dl className="grid grid-cols-3 divide-x divide-line">
                <Stat label={done.length === 1 ? "pedido" : "pedidos"} value={String(done.length)} />
                <Stat label="no total" value={money(spent)} />
                <Stat label={storeIds.length === 1 ? "loja" : "lojas"} value={String(storeIds.length)} />
              </dl>
            </Card>
          )}

          {groups.map((g, gi) => (
            <section key={g.label} className="grid gap-2" aria-label={g.label}>
              <Label>{g.label}</Label>
              <ul
                className="rise divide-y divide-line overflow-hidden rounded-[26px] bg-card shadow-float"
                style={{ "--d": gi + 1 } as CSSProperties}
              >
                {g.items.map((o) => (
                  <HistoryRow key={o.id} order={o} askReview={askReview.has(o.id)} />
                ))}
              </ul>
            </section>
          ))}

          {past.length > 0 && (
            <footer className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 pt-1 text-[12.5px] leading-snug text-fg-3">
              <span className="max-w-[440px]">
                {orders.length >= ORDER_HISTORY_LIMIT ? `Mostrando os ${ORDER_HISTORY_LIMIT} pedidos mais recentes. ` : ""}
                Remover do histórico não cancela o pedido nem apaga o registro da loja.
              </span>
              <ClearOrdersButton />
            </footer>
          )}
        </>
      )}
      <LocalOrders exclude={orders.map((o) => o.id)} title="Feitos neste aparelho sem entrar na conta" />
    </Page>
  );
}

function GuestOrders() {
  return (
    <Page caption="Pedidos feitos neste aparelho">
      <LocalOrders
        title="Neste aparelho"
        empty={
          <>
            <EmptyHero
              title="Nenhum pedido por aqui"
              text="Faça um pedido numa loja e acompanhe cada etapa por aqui. Entrando na conta, seu histórico fica salvo em qualquer aparelho."
              signIn
            />
            <HowItWorks />
          </>
        }
        after={
          <div className="rise overflow-hidden rounded-[26px] bg-card shadow-float" style={{ "--d": 2 } as CSSProperties}>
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

function Page({ caption, children }: { caption: string; children: ReactNode }) {
  return (
    <div className="mx-auto grid max-w-[680px] gap-5 px-4 pb-12 pt-5 sm:px-6 md:pt-10">
      <header className="px-1">
        <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-ink md:text-[32px]">Pedidos</h1>
        <p className="mt-1 text-[14px] text-fg-2">{caption}</p>
      </header>
      {children}
    </div>
  );
}

function Label({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <h2 id={id} className="px-1 text-[14px] font-semibold text-fg-2">
      {children}
    </h2>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col-reverse items-center px-2 text-center first:pl-0 last:pr-0">
      <dt className="mt-0.5 text-[12.5px] text-fg-2">{label}</dt>
      <dd className="truncate text-[19px] font-bold tabular-nums tracking-[-0.02em] text-ink sm:text-[22px]">{value}</dd>
    </div>
  );
}

/* ------------------------------ pedido ao vivo ------------------------------ */

function LiveCard({ order: o, d }: { order: Order; d: number }) {
  const delivery = o.mode === "DELIVERY";
  const steps = ["Enviado", "Em preparo", delivery ? "A caminho" : "Pronto", delivery ? "Entregue" : "Retirado"];
  const at = o.status === "NEW" ? 0 : o.status === "ACCEPTED" ? 1 : 2;
  return (
    <article
      className="rise relative overflow-hidden rounded-[28px] bg-card p-5 shadow-float sm:p-6"
      style={{ "--d": d } as CSSProperties}
    >
      <div className="flex items-center gap-3">
        <StoreLogo name={o.store.name} logoUrl={o.store.logoUrl} color={o.store.brandColor} size={48} />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-[16px] font-semibold text-ink">{o.store.name}</p>
          <p className="mt-0.5 text-[13px] text-fg-2">
            {orderNumber(o.number)} · {hhmm(o.createdAt)}
            {o.mode && <> · {delivery ? "Entrega" : "Retirada"}</>}
          </p>
        </div>
        <span className="inline-flex h-7 shrink-0 items-center gap-2 rounded-full bg-mint-soft px-3 text-[12px] font-semibold text-mint">
          <span className="live-pulse" aria-hidden />
          Ao vivo
        </span>
      </div>

      <p className="mt-5 text-[24px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[26px]">
        {orderStatusLabel(o.status, o.mode)}
      </p>

      <ol className="mt-3 grid grid-cols-4 gap-1.5" aria-label={`Etapa ${at + 1} de ${steps.length}`}>
        {steps.map((s, i) => (
          <li key={s} aria-current={i === at ? "step" : undefined}>
            <span className="block h-[6px] overflow-hidden rounded-full bg-sunken">
              {i <= at && (
                <span
                  className={cn("grow-x block h-full rounded-full", i === at ? "bg-mint" : "bg-ink")}
                  style={{ "--d": i } as CSSProperties}
                />
              )}
            </span>
            <span className={cn("mt-1.5 block truncate text-[11.5px]", i === at ? "font-semibold text-ink" : "text-fg-3")}>{s}</span>
          </li>
        ))}
      </ol>

      <div className="mt-5 flex items-baseline justify-between gap-4 border-t border-line pt-4">
        <p className="min-w-0 truncate text-[14px] text-fg-2">{itemsLine(o)}</p>
        <p className="shrink-0 text-[15px] font-semibold tabular-nums text-ink">{money(o.total)}</p>
      </div>

      <Link
        href={`/pedido/${o.id}`}
        className="mt-4 inline-flex h-12 w-full items-center justify-center gap-1 rounded-full bg-ink text-[15px] font-semibold text-white transition-transform active:scale-[.98]"
      >
        Acompanhar pedido <ChevronRight className="size-[18px]" />
      </Link>
    </article>
  );
}

/* ------------------------------ linha do histórico ------------------------------ */

function HistoryRow({ order: o, askReview }: { order: Order; askReview: boolean }) {
  const live = o.store.status === "ACTIVE";
  const app = o.channel === "APP";
  const cancelled = o.status === "CANCELLED";
  return (
    <li className={cn("group relative px-4 py-4 sm:px-5", app && "transition-colors hover:bg-sunken/50")}>
      {/* a linha toda abre o pedido; os botões ficam por cima */}
      {app && (
        <Link href={`/pedido/${o.id}`} className="absolute inset-0" aria-label={`Detalhes do pedido ${orderNumber(o.number)} — ${o.store.name}`} />
      )}
      <div className="pointer-events-none relative flex gap-3.5">
        <StoreLogo
          name={o.store.name}
          logoUrl={o.store.logoUrl}
          color={o.store.brandColor}
          size={46}
          className={cn("shrink-0", !live && "grayscale")}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className={cn("truncate text-[15.5px] font-semibold", live ? "text-ink" : "text-fg-2")}>{o.store.name}</p>
            <p className={cn("flex shrink-0 items-center text-[15px] font-semibold tabular-nums", cancelled ? "text-fg-3 line-through" : "text-ink")}>
              {money(o.total)}
              {app && <ChevronRight className="-mr-1 ml-0.5 size-4 self-center text-fg-3" />}
            </p>
          </div>
          <p className="mt-0.5 truncate text-[13.5px] text-fg-2">{itemsLine(o)}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-fg-3">
            {app ? (
              <>
                {orderNumber(o.number)} · {hhmm(o.createdAt)}
              </>
            ) : (
              <>
                <WhatsAppIcon className="size-3.5 text-[#25D366]" />
                Enviado às {hhmm(o.createdAt)}
              </>
            )}
            {o.mode && <> · {o.mode === "DELIVERY" ? "Entrega" : "Retirada"}</>}
            {o.deliveryCharged == null && o.mode === "DELIVERY" && !cancelled && <> · + entrega</>}
          </p>

          <div className="mt-3 flex items-center gap-1.5 sm:gap-2">
            {app ? (
              <TagPill size="sm" muted={cancelled} className={cn("min-w-0", cancelled && "!border-coral/40 !text-coral")}>
                {orderStatusLabel(o.status, o.mode)}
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
                className="pointer-events-auto relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-ink px-3 text-[13px] sm:px-3.5 font-semibold text-white transition-transform active:scale-[.96]"
              >
                <RotateCcw className="size-3.5" strokeWidth={2.6} />
                Pedir de novo
              </Link>
            ) : (
              <span className="shrink-0 text-[12.5px] text-fg-3">Loja indisponível</span>
            )}
            <DeleteOrderButton orderId={o.id} className="pointer-events-auto relative -my-1 -mr-2 shrink-0" />
          </div>

          {askReview && <RateStrip slug={o.store.slug} name={o.store.name} />}
        </div>
      </div>
    </li>
  );
}

/** "Como foi?": cada estrela abre a avaliação da loja com a nota já marcada */
function RateStrip({ slug, name }: { slug: string; name: string }) {
  return (
    <div className="pointer-events-auto relative mt-3 flex items-center justify-between gap-3 rounded-[14px] bg-sunken/70 py-1.5 pl-3 pr-1.5">
      <span className="min-w-0 truncate text-[13px] text-fg-2">
        <b className="font-semibold text-ink">Como foi?</b> Avalie a loja
      </span>
      <span className="flex shrink-0" role="group" aria-label={`Avaliar ${name}`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Link
            key={n}
            href={`/loja/${slug}?nota=${n}#avaliacoes`}
            aria-label={`${n} estrela${n > 1 ? "s" : ""}`}
            className="group/star grid size-8 place-items-center rounded-full transition-transform duration-200 ease-spring hover:scale-125 active:scale-90"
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
    <section className="rise relative overflow-hidden rounded-[28px] bg-card px-5 pb-6 pt-7 text-center shadow-float sm:px-8 sm:pb-8">
      <div aria-hidden className="dots pointer-events-none absolute inset-x-0 top-0 h-28 opacity-60 [mask-image:linear-gradient(#000,transparent)]" />
      <span className="relative inline-block">
        <Mascot priority className="w-[128px] drop-shadow-[0_14px_14px_rgb(120_40_10/.18)] sm:w-[148px]" />
      </span>
      <h2 className="relative mt-4 text-[24px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[28px]">{title}</h2>
      <p className="relative mx-auto mt-1.5 max-w-[360px] text-pretty text-[14.5px] leading-snug text-fg-2">{text}</p>
      <div className={cn("relative mx-auto mt-6 grid gap-2.5", signIn ? "max-w-[440px] sm:grid-cols-2" : "max-w-[260px]")}>
        <Link
          href="/"
          className="inline-flex h-12 items-center justify-center rounded-full bg-ink text-[15px] font-semibold text-white transition-transform active:scale-[.97]"
        >
          Explorar lojas
        </Link>
        {signIn && (
          <Link
            href="/entrar?next=%2Fpedidos"
            className="inline-flex h-12 items-center justify-center rounded-full bg-sunken text-[15px] font-semibold text-ink transition-[background-color,transform] hover:bg-raised active:scale-[.97]"
          >
            Entrar
          </Link>
        )}
      </div>
    </section>
  );
}

function HowItWorks() {
  const steps = [
    { tag: "Escolha", title: "Monte a sacola numa loja da cidade", caption: "com adicionais, observações e cupom" },
    { tag: "Envie", title: "Escolha Pix, cartão ou dinheiro", caption: "a loja recebe o pedido na hora pelo painel" },
    { tag: "Acompanhe", title: "Veja cada etapa ao vivo", caption: "e receba aviso no celular quando mudar" },
    { tag: "Repita", title: "Peça de novo com um toque", caption: "a sacola volta montada do jeito que foi" },
  ];
  return (
    <Card className="rise" title="Como funciona">
      <ul className="grid max-w-[460px] gap-5">
        {steps.map((s, i) => (
          <Insight key={s.tag} tag={s.tag} title={s.title} caption={s.caption} d={i + 1} />
        ))}
      </ul>
    </Card>
  );
}
