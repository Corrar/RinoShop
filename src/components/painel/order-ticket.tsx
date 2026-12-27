import { isScheduled } from "@/lib/scheduled-order";
import { splitChoiceNote } from "@/lib/choice-ask";
import { answerLabel } from "@/lib/service-questions";
import type { BoardOrder } from "@/lib/orders";
import { isTimedSlot, orderSlotDateText } from "@/lib/preferred-slot";
import { changePair } from "@/lib/change-for";
import { orderNumber, orderStatusLabel } from "@/lib/constants";
import { date, money } from "@/lib/format";
import { itemPriceText, orderTotalText, priceEstimate, showsSubtotal } from "@/lib/price-type";
import { leadBadge } from "@/lib/made-to-order";
import { optionText } from "@/lib/printer/ticket";
import { isMeasurePart, needsWeighing } from "@/lib/measure";
import { byWeight } from "@/lib/weigh-view";
import { PrintButton } from "./print-button";
import { orderDeliveryText, orderDiscounts } from "@/lib/cart";

const PAY: Record<string, string> = { PIX: "Pix", CARD: "Cartão", CASH: "Dinheiro" };

/** Comanda para impressora térmica (58/80 mm) ou A4: painel do dono e página da equipe */
export function OrderTicket({ o, storeName, service }: { o: BoardOrder; storeName: string; service: boolean }) {
  const off = orderDiscounts(o);
  const change = changePair(o);
  const phone = o.customerPhone.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");

  return (
    <div className="grid justify-items-center gap-4">
      <PrintButton />
      <article className="print-area w-full max-w-[320px] rounded-[12px] bg-white p-5 font-mono text-[12.5px] leading-snug text-black shadow-float">
        <header className="border-b border-dashed border-black pb-2 text-center">
          <p className="text-[15px] font-bold">{storeName}</p>
          <p>Pedido pelo Vitraa</p>
        </header>
        <div className="border-b border-dashed border-black py-2 text-center">
          <p className="text-[22px] font-bold">{orderNumber(o.number)}</p>
          <p>{date(o.createdAt, { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: o.tz })}</p>
          <p className="font-bold uppercase">{o.mode === "DELIVERY" ? (service ? "No endereço do cliente" : "Entrega") : o.mode === "PICKUP" ? (service ? "No local" : "Retirada") : "Combinar"}</p>
          {orderSlotDateText(o) && (
            <p className="font-bold">
              {isScheduled(o) ? "AGENDADO PARA" : isTimedSlot(o.preferredSlot) ? "MARCADO" : "PREFERE"}: {orderSlotDateText(o).toUpperCase()}
            </p>
          )}
          {o.status === "CANCELLED" && <p className="font-bold">*** CANCELADO ***</p>}
        </div>
        <ul className="grid gap-1 border-b border-dashed border-black py-2">
          {o.items.map((it, i) => (
            <li key={i}>
              <div className="flex justify-between gap-2">
                <span>
                  <b>{it.qty}x</b> {it.name}
                </span>
                <span className="shrink-0">{itemPriceText(it)}</span>
              </div>
              {it.leadDays ? <p className="pl-4 font-bold">{leadBadge(it.leadDays)}</p> : null}
              {it.options.map((o) => (
                // quanto é (por kg ou medida) não é adicional: sai em destaque, sem o "+"
                <p key={o.id || o.name} className={isMeasurePart(o.id) ? "pl-4 font-bold" : "pl-4"}>
                  {isMeasurePart(o.id) ? "" : "+ "}
                  {optionText(o)}
                </p>
              ))}
              {it.answers?.map((a) => (
                <p key={a.q} className="pl-4">
                  {answerLabel(a.q)} <b>{a.a}</b>
                </p>
              ))}
              {splitChoiceNote(it.note).choices.map((c) => (
                <p key={c.key} className="pl-4">
                  {c.key}: <b>{c.value}</b>
                </p>
              ))}
              {splitChoiceNote(it.note).rest && <p className="pl-4 font-bold">OBS: {splitChoiceNote(it.note).rest}</p>}
            </li>
          ))}
        </ul>
        <div className="border-b border-dashed border-black py-2">
        <dl className="grid gap-0.5">
          {showsSubtotal(o.subtotal, priceEstimate(o.items.map((i) => i.priceType))) && (
            <div className="flex justify-between"><dt>Subtotal</dt><dd>{money(o.subtotal)}</dd></div>
          )}
          {off.items > 0 && <div className="flex justify-between"><dt>Desconto{o.couponCode ? ` ${o.couponCode}` : ""}</dt><dd>-{money(off.items)}</dd></div>}
          {off.loyalty > 0 && <div className="flex justify-between"><dt>Prêmio do cartão fidelidade</dt><dd>-{money(off.loyalty)}</dd></div>}
          {o.mode === "DELIVERY" && (
            <div className="flex justify-between gap-2">
              <dt>Entrega</dt>
              <dd className="text-right">{orderDeliveryText(o, off.delivery, o.couponCode)}</dd>
            </div>
          )}
          {o.gift && (
            <div className="flex justify-between gap-2 font-bold">
              <dt>BRINDE{o.couponCode ? ` ${o.couponCode}` : ""}</dt>
              <dd className="text-right">{o.gift}</dd>
            </div>
          )}
          <div className="flex justify-between text-[15px] font-bold"><dt>TOTAL</dt><dd>{orderTotalText(o)}</dd></div>
          <div className="flex justify-between">
            <dt>Pagamento</dt>
            <dd>{o.payment ? PAY[o.payment] : "A combinar"}</dd>
          </div>
          {o.payment === "CASH" && <div className="flex justify-between gap-2"><dt>{change[0]}</dt><dd className="text-right">{change[1]}</dd></div>}
        </dl>
        {needsWeighing(o.items) && <p className="mt-0.5">Valor aproximado: falta {byWeight(o.items) ? "pesar" : "medir"}</p>}
        </div>
        <div className="py-2">
          <p className="font-bold">{o.customerName}</p>
          <p>{phone}</p>
          {o.mode === "DELIVERY" && (
            <>
              <p className="mt-1">{o.address}</p>
              {o.reference && <p>Ref.: {o.reference}</p>}
            </>
          )}
        </div>
        <p className="border-t border-dashed border-black pt-2 text-center">Status: {orderStatusLabel(o.status, o.mode, service, Boolean(o.leadTimeDays), isScheduled(o))}</p>
      </article>
    </div>
  );
}
