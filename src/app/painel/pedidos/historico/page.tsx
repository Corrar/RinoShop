import { isScheduled } from "@/lib/scheduled-order";
import type { Metadata } from "next";
import Link from "next/link";
import { Bike, Printer, ReceiptText, Search, ShoppingBag, Store as StoreIcon, Trash2, X } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { countNewOrders, searchStoreOrders } from "@/lib/orders";
import { enrollmentTab } from "@/lib/queries/enrollment-tab";
import { countNewQuotes } from "@/lib/quotes";
import { orderNumber, orderStatusLabel } from "@/lib/constants";
import { date } from "@/lib/format";
import { orderTotalText } from "@/lib/price-type";
import { confirmedText } from "@/lib/handoff-text";
import { cn } from "@/lib/utils";
import { storeKindOf } from "@/lib/verticals";
import { SURFACE } from "@/components/painel/surface";
import { OrdersHeader } from "@/components/painel/orders-tabs";
import { HISTORY_LIMIT, historyLimitNote, payChangedText } from "@/components/painel/order-format";
import { ActionButton } from "@/components/painel/confirm-button";
import { deleteOrderAction } from "@/app/painel/pedidos/actions";
import { DELETE_ORDER_TEXT } from "@/lib/order-delete";

export const metadata: Metadata = { title: "Histórico de pedidos" };

const PAY: Record<string, string> = { PIX: "Pix", CARD: "Cartão", CASH: "Dinheiro" };
const MODE: Record<string, string> = { DELIVERY: "Entrega", PICKUP: "Retirada" };
const SERVICE_MODE: Record<string, string> = { DELIVERY: "No endereço", PICKUP: "No local" };

export default async function OrderHistoryPage({ searchParams }: PageProps<"/painel/pedidos/historico">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 60) : "";
  const { store } = await requireMerchant();
  const [orders, newCount, newQuotes, enrollments] = await Promise.all([searchStoreOrders(store.id, q, HISTORY_LIMIT), countNewOrders(store.id), countNewQuotes(store.id), enrollmentTab(store.id)]);
  // loja de serviço: as mesmas palavras do quadro e da tela do cliente
  const service = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service";
  const modes = service ? SERVICE_MODE : MODE;
  const now = new Date().getTime();
  const cut = historyLimitNote(orders.length, q);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <OrdersHeader active="historico" newCount={newCount} newQuotes={newQuotes} enrollments={enrollments} />

      <form action="/painel/pedidos/historico" className="relative max-w-[520px]" role="search">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-fg-3" />
        <input
          name="q"
          defaultValue={q}
          placeholder="#0042, Maria ou 99876…"
          aria-label="Buscar pedido"
          className="h-12 w-full rounded-full bg-card pl-11 pr-11 text-[15px] text-ink shadow-float outline-none placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink"
        />
        {q && (
          <Link
            href="/painel/pedidos/historico"
            aria-label="Limpar busca"
            className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg"
          >
            <X className="size-4" />
          </Link>
        )}
      </form>

      {orders.length === 0 ? (
        <section className={cn(SURFACE, "grid justify-items-center gap-1.5 px-6 py-12 text-center")}>
          <span className="grid size-12 place-items-center rounded-full border-[1.5px] border-line-2 text-fg-2">
            {q ? <Search className="size-5" /> : <ReceiptText className="size-5" />}
          </span>
          <p className="mt-2 text-[18px] font-semibold tracking-[-0.01em] text-ink">
            {q ? "Nenhum pedido encontrado" : "Nenhum pedido ainda"}
          </p>
          <p className="max-w-sm text-[14px] text-fg-2">
            {q ? `Nada com “${q}”. Confira o número ou tente parte do nome.` : "Os pedidos feitos pelo app ficam guardados aqui."}
          </p>
          {q && (
            <Link
              href="/painel/pedidos/historico"
              className="mt-3 inline-flex h-11 items-center rounded-full border-[1.5px] border-ink px-5 text-[14.5px] font-semibold text-ink hover:bg-sunken/60"
            >
              Ver todos
            </Link>
          )}
        </section>
      ) : (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <h2 className="flex items-baseline gap-2 px-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">
            {q ? "Resultados" : "Mais recentes"}
            <span className="text-[14px] font-medium tabular-nums text-fg-3">{orders.length}</span>
          </h2>
          <ul className={cn(SURFACE, "divide-y divide-line px-4 sm:px-5")}>
            {orders.map((o) => (
              <li key={o.id} className="flex items-center gap-3.5 py-3.5">
                <span className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-ink max-sm:hidden [&_svg]:size-[18px]">
                  {o.mode === "DELIVERY" ? <Bike /> : o.mode === "PICKUP" ? <StoreIcon /> : <ShoppingBag />}
                </span>
                <div className="grid grid-cols-[minmax(0,1fr)] min-w-0 flex-1 gap-0.5">
                  <p className="flex min-w-0 items-baseline gap-2">
                    <b className="shrink-0 text-[13.5px] font-semibold tabular-nums text-fg-2">{orderNumber(o.number)}</b>
                    <span className="truncate text-[15.5px] font-semibold tracking-[-0.01em] text-ink">{o.customerName}</span>
                  </p>
                  <p className="truncate text-[13px] text-fg-3">
                    {date(o.createdAt, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: o.tz })}
                    {" · "}
                    {(o.mode && modes[o.mode]) || "Combinar"}
                    {" · "}
                    {o.payment ? PAY[o.payment] : "A combinar"}
                  </p>
                  {o.payChange && <p className="text-[13px] leading-snug text-fg-3">{payChangedText(o, now)}</p>}
                  {o.status === "COMPLETED" && o.handoff?.via && <p className="text-[13px] leading-snug text-fg-3">{confirmedText(o.handoff)}</p>}
                  <span className="mt-1 sm:hidden">
                    <StatusPill status={o.status} label={orderStatusLabel(o.status, o.mode, service, Boolean(o.leadTimeDays), isScheduled(o))} />
                  </span>
                </div>
                <span className="max-sm:hidden">
                  <StatusPill status={o.status} label={orderStatusLabel(o.status, o.mode, service, Boolean(o.leadTimeDays), isScheduled(o))} />
                </span>
                <div className="grid shrink-0 justify-items-end gap-1.5">
                  <b className="text-[15.5px] font-semibold tabular-nums text-ink">{orderTotalText(o, true)}</b>
                  <Link
                    href={`/painel/pedidos/${o.id}/imprimir`}
                    target="_blank"
                    aria-label={`Ver comanda do pedido ${orderNumber(o.number)}`}
                    className="hit relative inline-flex h-8 items-center gap-1.5 rounded-full border-[1.5px] border-ink px-3 text-[12.5px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink max-sm:size-8 max-sm:justify-center max-sm:px-0"
                  >
                    <Printer className="size-3.5" />
                    <span className="max-sm:hidden">Comanda</span>
                  </Link>
                </div>
                <ActionButton
                  action={deleteOrderAction.bind(null, { orderId: o.id })}
                  confirm={`${DELETE_ORDER_TEXT.title}\n\n${DELETE_ORDER_TEXT.body}`}
                  title={`Apagar pedido ${orderNumber(o.number)}`}
                  size="icon"
                  className="size-10 shrink-0 text-fg-3 hover:bg-coral-soft hover:text-coral"
                >
                  <Trash2 className="size-4" />
                </ActionButton>
              </li>
            ))}
          </ul>
          {cut && <p className="px-1 text-[13px] leading-relaxed text-fg-3">{cut}</p>}
        </section>
      )}
    </div>
  );
}

/** Situação do pedido: concluído (contorno escuro), cancelado (cinza) ou em andamento (ponto âmbar) */
function StatusPill({ status, label }: { status: string; label: string }) {
  const done = status === "COMPLETED";
  const cancelled = status === "CANCELLED";
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-2.5 text-[11.5px] font-semibold",
        cancelled ? "border-line-2 text-fg-3" : "border-ink text-ink",
      )}
    >
      {!done && !cancelled && <span className="size-1.5 rounded-full bg-amber" aria-hidden />}
      {done && <span className="size-1.5 rounded-full bg-mint" aria-hidden />}
      {label}
    </span>
  );
}
