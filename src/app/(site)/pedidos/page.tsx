import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, RotateCcw, Star } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { OPEN_ORDER_STATUS, orderNumber, orderStatusLabel, type OrderStatus } from "@/lib/constants";
import { getUserOrders, ORDER_HISTORY_LIMIT } from "@/lib/orders";
import { db } from "@/lib/db";
import { localDayKey } from "@/lib/dates";
import { date, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StoreLogo } from "@/components/brand/store-visuals";
import { Emoji } from "@/components/brand/emoji";
import { WhatsAppIcon } from "@/components/site/icons";
import { IllustratedEmpty, pillButton } from "@/components/site/discovery/empty";
import { ClearOrdersButton, DeleteOrderButton } from "@/components/site/order-buttons";
import { LocalOrders } from "@/components/site/local-orders";

export const metadata: Metadata = { title: "Meus pedidos", robots: { index: false } };

type Order = Awaited<ReturnType<typeof getUserOrders>>[number];

/** "Hoje", "Ontem" ou "12 de dezembro" (fuso de Rinópolis) */
function dayLabel(d: Date) {
  const key = localDayKey(d);
  const now = new Date();
  if (key === localDayKey(now)) return "Hoje";
  if (key === localDayKey(new Date(now.getTime() - 86_400_000))) return "Ontem";
  return date(d, { day: "numeric", month: "long", ...(d.getUTCFullYear() !== now.getUTCFullYear() ? { year: "numeric" } : {}) });
}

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
    if (seen.has(o.storeId)) continue;
    seen.add(o.storeId);
    if (!reviewed.has(o.storeId) && o.store.status === "ACTIVE") askReview.add(o.id);
  }

  const groups: { label: string; items: Order[] }[] = [];
  for (const o of orders) {
    const label = dayLabel(o.createdAt);
    const last = groups[groups.length - 1];
    if (last?.label === label) last.items.push(o);
    else groups.push({ label, items: [o] });
  }

  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-6 sm:px-6">
      <header className="flex items-center gap-3 pt-4 md:pt-8">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-coral-soft md:size-14">
          <Emoji char="🧾" className="text-[26px] md:text-[30px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold leading-tight text-ink md:text-[28px]">Meus pedidos</h1>
          <p className="mt-0.5 text-[14px] text-fg-2">
            {orders.length
              ? `${orders.length} ${orders.length === 1 ? "pedido feito" : "pedidos feitos"} pelo app`
              : "Seus pedidos e o andamento de cada um ficam aqui"}
          </p>
        </div>
      </header>

      {orders.length === 0 ? (
        <IllustratedEmpty
          className="mt-2"
          emoji="🛍️"
          side={["🍕", "🧾"]}
          title="Nenhum pedido ainda"
          description="Monte a sacola numa loja e faça o pedido: você acompanha cada etapa por aqui e pede de novo com um toque."
          action={
            <Link href="/" className={pillButton("coral")}>
              Explorar lojas
            </Link>
          }
        />
      ) : (
        <>
          {groups.map((g, gi) => (
            <section key={g.label} className={cn(gi === 0 ? "mt-6" : "mt-8")}>
              <h2 className="mb-3 text-[15px] font-semibold text-fg-2">{g.label}</h2>
              <ul className="stagger grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {g.items.map((o) => (
                  <OrderCard key={o.id} order={o} askReview={askReview.has(o.id)} />
                ))}
              </ul>
            </section>
          ))}
          <footer className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-[13px] text-fg-3">
            <span>
              {orders.length >= ORDER_HISTORY_LIMIT ? `Mostrando os ${ORDER_HISTORY_LIMIT} pedidos mais recentes. ` : ""}
              Remover do histórico não cancela o pedido nem apaga o registro da loja.
            </span>
            <ClearOrdersButton />
          </footer>
        </>
      )}
      <LocalOrders exclude={orders.map((o) => o.id)} title="Feitos neste aparelho sem entrar na conta" />
    </div>
  );
}

function GuestOrders() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 pb-6 sm:px-6">
      <header className="flex items-center gap-3 pt-4 md:pt-8">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-coral-soft md:size-14">
          <Emoji char="🧾" className="text-[26px] md:text-[30px]" />
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-[22px] font-semibold leading-tight text-ink md:text-[28px]">Meus pedidos</h1>
          <p className="mt-0.5 text-[14px] text-fg-2">Pedidos feitos neste aparelho</p>
        </div>
      </header>
      <LocalOrders
        empty={
          <IllustratedEmpty
            className="mt-2"
            emoji="🛍️"
            side={["🍕", "🧾"]}
            title="Nenhum pedido neste aparelho"
            description="Faça um pedido numa loja e acompanhe por aqui. Entrando na conta, seus pedidos ficam salvos em qualquer aparelho."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Link href="/" className={pillButton("coral")}>
                  Explorar lojas
                </Link>
                <Link href="/entrar?next=/pedidos" className={pillButton("ghost")}>
                  Entrar
                </Link>
              </div>
            }
          />
        }
      />
      <p className="mt-8 text-[13px] text-fg-3">
        <Link href="/entrar?next=/pedidos" className="font-semibold text-coral hover:underline">
          Entre na sua conta
        </Link>{" "}
        para guardar o histórico em qualquer aparelho e pedir de novo com um toque.
      </p>
    </div>
  );
}

function OrderCard({ order: o, askReview }: { order: Order; askReview: boolean }) {
  const live = o.store.status === "ACTIVE";
  const app = o.channel === "APP";
  const open = app && OPEN_ORDER_STATUS.includes(o.status as OrderStatus);
  const canReorder = live;
  const shown = o.items.slice(0, 3);
  const more = o.items.length - shown.length;
  const time = date(o.createdAt, { hour: "2-digit", minute: "2-digit" });
  return (
    <li className="lift flex flex-col rounded-[20px] bg-card shadow-float p-4">
      <div className="flex items-start gap-3">
        {live ? (
          <Link href={`/loja/${o.store.slug}`} className="press shrink-0">
            <StoreLogo name={o.store.name} logoUrl={o.store.logoUrl} color={o.store.brandColor} size={44} />
          </Link>
        ) : (
          <StoreLogo name={o.store.name} logoUrl={o.store.logoUrl} color={o.store.brandColor} size={44} className="grayscale" />
        )}
        <div className="min-w-0 flex-1">
          {live ? (
            <Link href={`/loja/${o.store.slug}`} className="block truncate text-[15.5px] font-semibold text-ink hover:underline">
              {o.store.name}
            </Link>
          ) : (
            <span className="block truncate text-[15.5px] font-semibold text-fg-2">{o.store.name}</span>
          )}
          <span className="mt-0.5 flex items-center gap-1.5 text-[12.5px] text-fg-2">
            {app ? <>{orderNumber(o.number)} · {time}</> : <><WhatsAppIcon className="size-3.5 text-[#25D366]" />Enviado às {time}</>}
            {o.mode && <> · {o.mode === "DELIVERY" ? "Entrega" : "Retirada"}</>}
          </span>
        </div>
        {!open && <DeleteOrderButton orderId={o.id} className="-mr-2 -mt-1.5" />}
      </div>

      {app && (
        <Link
          href={`/pedido/${o.id}`}
          className={cn(
            "mt-3 flex items-center justify-between gap-2 rounded-[14px] px-3 py-2.5 text-[13.5px] font-semibold transition-colors",
            open ? "bg-mint-soft text-mint hover:brightness-[.98]" : o.status === "CANCELLED" ? "bg-coral-soft text-coral" : "bg-sunken text-fg-2 hover:bg-raised",
          )}
        >
          <span className="inline-flex items-center gap-2">
            {open && <span className="size-2 animate-pulse rounded-full bg-mint" />}
            {orderStatusLabel(o.status, o.mode)}
          </span>
          <span className="inline-flex items-center gap-0.5 text-[12.5px]">
            {open ? "Acompanhar" : "Detalhes"} <ChevronRight className="size-4" />
          </span>
        </Link>
      )}

      <ul className="mt-3 grid gap-1.5 border-t border-line pt-3 text-[14px]">
        {shown.map((it, i) => (
          <li key={`${it.productId}-${i}`} className="flex min-w-0 items-baseline gap-2">
            <span className="grid h-5 min-w-5 shrink-0 place-items-center rounded-[5px] bg-sunken px-1 text-[12px] font-semibold tabular-nums text-fg-2">
              {it.qty}
            </span>
            <span className="truncate text-fg">{it.name}</span>
          </li>
        ))}
        {more > 0 && (
          <li className="pl-7 text-[13px] text-fg-3">
            + {more} {more === 1 ? "item" : "itens"}
          </li>
        )}
      </ul>

      {askReview && <RateStrip slug={o.store.slug} name={o.store.name} />}

      <div className="mt-auto flex items-center justify-between gap-3 pt-4">
        <span className="text-[13px] text-fg-2">
          Total <b className="ml-0.5 text-[15px] font-semibold text-ink">{money(o.total)}</b>
          {o.deliveryCharged == null && o.mode === "DELIVERY" && <span className="text-fg-3"> + entrega</span>}
        </span>
        {canReorder ? (
          <Link
            href={`/loja/${o.store.slug}?pedido=${o.id}`}
            className="press inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-coral px-3.5 text-[14px] font-semibold text-white transition-colors hover:brightness-95"
          >
            <RotateCcw className="size-4" strokeWidth={2.4} />
            Pedir de novo
          </Link>
        ) : (
          <span className="shrink-0 rounded-[14px] bg-sunken px-3 py-2 text-[12.5px] font-medium text-fg-2">
            {live ? "Loja sem pedidos pelo app" : "Loja indisponível"}
          </span>
        )}
      </div>
    </li>
  );
}

/** "Como foi seu pedido?": cada estrela abre a avaliação da loja com a nota já marcada */
function RateStrip({ slug, name }: { slug: string; name: string }) {
  return (
    <div className="mt-4 flex items-center justify-between gap-3 rounded-[10px] bg-[#FFF8E6] px-3 py-2.5">
      <span className="min-w-0 text-[13px] leading-snug text-[#6b4a00]">
        <b className="font-semibold">Como foi?</b> Avalie a <span className="font-medium">{name}</span>
      </span>
      <span className="flex shrink-0" role="group" aria-label={`Avaliar ${name}`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Link
            key={n}
            href={`/loja/${slug}?nota=${n}#avaliacoes`}
            aria-label={`${n} estrela${n > 1 ? "s" : ""}`}
            className="group/star grid size-7 place-items-center rounded-full transition-transform duration-200 ease-spring hover:scale-125 active:scale-90"
          >
            <Star className="size-[18px] fill-transparent text-amber transition-colors group-hover/star:fill-amber" strokeWidth={2} />
          </Link>
        ))}
      </span>
    </div>
  );
}
