import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, Printer, ReceiptText, Search, Trash2, X } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { countNewOrders, searchStoreOrders, type BoardOrder } from "@/lib/orders";
import { enrollmentTab } from "@/lib/queries/enrollment-tab";
import { quotesTab, storeBoardWords } from "@/lib/queries/order-area";
import { optionsText } from "@/lib/cart";
import { orderNumber } from "@/lib/constants";
import { date } from "@/lib/format";
import { orderSlotText, parseSlot, PERIOD_HOURS, SLOT_PERIODS, slotDay } from "@/lib/preferred-slot";
import { orderTotalText } from "@/lib/price-type";
import { confirmedText } from "@/lib/handoff-text";
import { cn, whatsappLink } from "@/lib/utils";
import { WhatsAppIcon } from "@/components/site/icons";
import { SURFACE } from "@/components/painel/surface";
import { OrdersHeader } from "@/components/painel/orders-tabs";
import { contactText } from "@/components/painel/order-board-text";
import { HISTORY_LIMIT, PAY, historyLimitNote, payChangedText } from "@/components/painel/order-format";
import { noneOf, stageTitle, type BoardWords } from "@/components/painel/order-words";
import { ActionButton } from "@/components/painel/confirm-button";
import { deleteOrderAction } from "@/app/painel/pedidos/actions";
import { DELETE_ORDER_TEXT } from "@/lib/order-delete";

export const metadata: Metadata = { title: "Histórico de pedidos" };

/** O dia e a hora combinados e, sem combinado, os de quando o pedido chegou: quem marca hora procura pelo dia do atendimento */
function whenOf(o: BoardOrder): { day: string; time: string; sort: string } {
  const slot = parseSlot(o.preferredSlot);
  const made = date(o.createdAt, { hour: "2-digit", minute: "2-digit", timeZone: o.tz });
  if (!slot) return { day: slotDay(new Date(o.createdAt), 0, o.tz), time: made, sort: made };
  if (slot.time !== undefined) return { day: slot.day, time: slot.time, sort: slot.time };
  return { day: slot.day, time: SLOT_PERIODS.find((p) => p.id === slot.period)!.label, sort: `${String(PERIOD_HOURS[slot.period][0]).padStart(2, "0")}:00` };
}

/** "Amanhã", "Hoje", "Ontem", "seg., 28/12" e, de outro ano, com o ano */
function dayTitle(day: string, o: BoardOrder, now: Date): string {
  if (day === slotDay(now, 1, o.tz)) return "Amanhã";
  if (day === slotDay(now, 0, o.tz)) return "Hoje";
  if (day === slotDay(now, -1, o.tz)) return "Ontem";
  const year = day.slice(0, 4) === slotDay(now, 0, o.tz).slice(0, 4) ? {} : { year: "numeric" as const };
  const text = date(`${day}T12:00:00Z`, { weekday: "short", day: "2-digit", month: "2-digit", ...year, timeZone: "UTC" });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export default async function OrderHistoryPage({ searchParams }: PageProps<"/painel/pedidos/historico">) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 60) : "";
  const { store } = await requireMerchant();
  const [orders, newCount, newQuotes, enrollments, words] = await Promise.all([searchStoreOrders(store.id, q, HISTORY_LIMIT), countNewOrders(store.id), quotesTab(store), enrollmentTab(store.id), storeBoardWords(store)]);
  const now = new Date();
  const cut = historyLimitNote(orders.length, q);
  const days: { day: string; list: BoardOrder[] }[] = [];
  const sorted = orders.map((o) => ({ o, ...whenOf(o) })).sort((a, b) => b.day.localeCompare(a.day) || b.sort.localeCompare(a.sort));
  for (const { o, day } of sorted) {
    if (days.at(-1)?.day === day) days.at(-1)!.list.push(o);
    else days.push({ day, list: [o] });
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:gap-6">
      <OrdersHeader active="historico" newCount={newCount} newQuotes={newQuotes} enrollments={enrollments} />

      {(orders.length > 0 || q) && (
        <form action="/painel/pedidos/historico" className="relative max-w-[520px]" role="search">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-fg-3" aria-hidden />
          <input
            name="q"
            defaultValue={q}
            enterKeyHint="search"
            placeholder="Nome, número ou telefone"
            aria-label="Buscar pedido"
            className="h-12 w-full rounded-full bg-card pl-11 pr-12 text-[16px] text-ink shadow-float outline-none placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink"
          />
          {q && (
            <Link href="/painel/pedidos/historico" aria-label="Limpar busca" className="absolute right-0.5 top-0.5 grid size-11 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg">
              <X className="size-4" aria-hidden />
            </Link>
          )}
        </form>
      )}

      {orders.length === 0 ? (
        <section className={cn(SURFACE, "grid justify-items-center gap-1.5 px-6 py-9 text-center")}>
          <ReceiptText className="size-6 text-fg-3" aria-hidden />
          <p className="text-[16px] font-semibold tracking-[-0.01em] text-ink">{q ? "Nenhum pedido encontrado" : `${noneOf(words)} ainda`}</p>
          <p className="max-w-sm text-[13.5px] leading-snug text-fg-2">{q ? `Nada com “${q}”. Tente só parte do nome.` : "O que passar pela loja fica guardado aqui."}</p>
        </section>
      ) : (
        <>
          {days.map(({ day, list }) => (
            <section key={day} className="grid grid-cols-[minmax(0,1fr)] gap-2">
              <h2 className="px-1 text-[14px] font-semibold text-fg-2">{dayTitle(day, list[0], now)}</h2>
              <ul className={cn(SURFACE, "divide-y divide-line overflow-hidden")}>
                {list.map((o) => (
                  <HistoryRow key={o.id} o={o} words={words} storeName={store.name} now={now} />
                ))}
              </ul>
            </section>
          ))}
          {cut && <p className="px-1 text-[13px] leading-relaxed text-fg-3">{cut}</p>}
        </>
      )}
    </div>
  );
}

const ROW_BUTTON = "inline-flex h-11 items-center gap-1.5 rounded-full border-[1.5px] border-line-2 px-3 text-[13.5px] sm:px-4 font-semibold text-ink transition-colors hover:border-ink";

/** Uma linha por pedido; o toque abre itens, pagamento e o que dá para fazer com ele */
function HistoryRow({ o, words, storeName, now }: { o: BoardOrder; words: BoardWords; storeName: string; now: Date }) {
  const changed = payChangedText(o, now.getTime());
  const chat = whatsappLink(o.customerPhone, contactText(o, storeName, words.one));
  const slot = orderSlotText(o);
  const place = o.mode === "DELIVERY" ? (words.service ? "No endereço" : "Entrega") : o.mode === "PICKUP" ? (words.service ? "No local" : "Retirada") : null;
  // com dia marcado, a linha mostra o dele: aqui fica quando o pedido chegou
  const made = slot && `pedido em ${date(o.createdAt, { day: "2-digit", month: "2-digit", timeZone: o.tz })}`;
  const facts = [orderNumber(o.number), slot, made, place, o.payment && PAY[o.payment]].filter(Boolean).join(" · ");
  return (
    <li>
      <details className="group">
        <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 px-4 py-3 transition-colors hover:bg-hover sm:px-5 [&::-webkit-details-marker]:hidden">
          <span className="grid min-w-0 flex-1 gap-0.5">
            <b className={cn("truncate text-[15.5px] font-semibold tracking-[-0.01em]", o.status === "CANCELLED" ? "text-fg-2" : "text-ink")}>{o.customerName}</b>
            <span className="flex min-w-0 items-center gap-2 text-[13px] text-fg-2">
              {/* concluído é o normal: só o que fugiu disso leva selo */}
              {o.status !== "COMPLETED" && (
                <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-sunken px-2 py-0.5 text-[12px] font-semibold text-fg-2">
                  {o.status !== "CANCELLED" && <span className="size-1.5 rounded-full bg-amber" aria-hidden />}
                  {o.status === "NEW" ? (words.female ? "Nova" : "Novo") : o.status === "ACCEPTED" && words.preorder ? "Para fazer" : stageTitle(o, words)}
                </span>
              )}
              <span className="truncate">
                {whenOf(o).time} · {o.items.map((i) => (i.qty > 1 ? `${i.qty}× ${i.name}` : i.name)).join(", ")}
              </span>
            </span>
          </span>
          <b className={cn("shrink-0 text-[15.5px] font-semibold tabular-nums", o.status === "CANCELLED" ? "text-fg-3 line-through" : "text-ink")}>{orderTotalText(o, true)}</b>
          <ChevronDown className="size-4 shrink-0 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="grid gap-3 px-4 pb-4 pt-1 sm:px-5">
          <p className="text-[13px] leading-snug text-fg-2">{facts}</p>
          <ul className="grid gap-1 text-[14px] text-fg">
            {o.items.map((i, k) => (
              <li key={k} className="[overflow-wrap:anywhere]">
                <b className="font-semibold tabular-nums">{i.qty}×</b> {i.name}
                {i.options.length > 0 && <span className="text-fg-2"> ({optionsText(i.options)})</span>}
              </li>
            ))}
          </ul>
          {changed && <p className="text-[13px] leading-snug text-fg-2">{changed}</p>}
          {o.status === "COMPLETED" && o.handoff?.via && <p className="text-[13px] leading-snug text-fg-2">{confirmedText(o.handoff)}</p>}
          <div className="flex flex-wrap items-center gap-2">
            {chat && (
              <a href={chat} target="_blank" rel="noopener noreferrer" className={ROW_BUTTON}>
                <WhatsAppIcon className="size-4 text-mint" /> WhatsApp
              </a>
            )}
            <Link href={`/painel/pedidos/${o.id}/imprimir`} target="_blank" aria-label={`Ver comanda do pedido ${orderNumber(o.number)}`} className={ROW_BUTTON}>
              <Printer className="size-4" aria-hidden /> Comanda
            </Link>
            <ActionButton
              action={deleteOrderAction.bind(null, { orderId: o.id })}
              confirm={`${DELETE_ORDER_TEXT.title}\n\n${DELETE_ORDER_TEXT.body}`}
              title={`Apagar pedido ${orderNumber(o.number)}`}
              size="icon"
              className="ml-auto !size-11 shrink-0 text-fg-3 hover:bg-coral-soft hover:text-coral"
            >
              <Trash2 className="size-4" />
            </ActionButton>
          </div>
        </div>
      </details>
    </li>
  );
}
