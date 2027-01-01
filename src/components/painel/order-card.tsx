"use client";

import { useState } from "react";
import { Bike, CalendarClock, Check, MapPin, Store as StoreIcon } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { discountLabel, optionsText, orderDiscounts } from "@/lib/cart";
import { changeShort } from "@/lib/change-for";
import { splitChoiceNote } from "@/lib/choice-ask";
import { orderNumber } from "@/lib/constants";
import type { FailAnswer } from "@/lib/delivery-fail-text";
import { money } from "@/lib/format";
import { MINUTES_PER_DAY, acceptDayChoices, daysText, isDaysEta } from "@/lib/made-to-order";
import { needsWeighing } from "@/lib/measure";
import { shortNames } from "@/lib/order-details";
import { NO_CHOICE, unitParts, unitTitle } from "@/lib/order-units";
import type { BoardOrder } from "@/lib/orders";
import { isTimedSlot, orderSlotText } from "@/lib/preferred-slot";
import { orderTotalText } from "@/lib/price-type";
import { isScheduled, takesEta } from "@/lib/scheduled-order";
import { cn, whatsappLink } from "@/lib/utils";
import { byWeight } from "@/lib/weigh-view";
import { arrivedText } from "./courier/pickup-desk";
import { TroubleNote } from "./courier/trouble-note";
import { contactText, etaPrompt } from "./order-board-text";
import { FailBox, HelpStrip, askedHelp, refusedText, waitingFor } from "./order-dialog";
import { ETAS, PAY, payChangedText, pixBadge } from "./order-format";
import { TellButton, readyHref } from "./order-tell";
import { boardWords, leadEta, nextStep, whenText, type BoardWords } from "./order-words";

/** unidades que cabem no cartão; das outras sai só o nome */
const CARD_UNITS = 4;

/** letras de uma unidade em duas linhas do cartão; o que não couber vira "+3" */
const UNIT_ROOM = 72;

/** Item no cartão, em uma linha. O que vem mais de um ganha até duas por unidade ("Açaí 1 Tradicional, Granola") */
function CardItem({ it, lead }: { it: BoardOrder["items"][number]; lead: boolean }) {
  const { general, units } = unitParts(it);
  const note = splitChoiceNote(it.note);
  const shown = units.length > CARD_UNITS ? units.slice(0, CARD_UNITS - 1) : units;
  const more = units.slice(shown.length);
  return (
    <li className="min-w-0">
      <span className="block truncate">
        <b className="font-semibold tabular-nums">{it.qty}×</b> {it.name}
        {general.length > 0 && <span className="text-fg-2"> ({optionsText(general)})</span>}
        {it.answers?.[0] && <span className="text-fg-2"> · {it.answers[0].a}</span>}
        {note.choices.length > 0 && <span className="font-medium text-ink"> ({note.choices.map((c) => c.value).join(", ")})</span>}
        {note.rest && <span className="text-fg-3"> · {note.rest}</span>}
        {lead && it.leadDays && <span className="text-fg-3"> · sob encomenda</span>}
      </span>
      {shown.map((u) => (
        <span key={u.name} className="line-clamp-2 pl-5 text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere]">
          <b className="font-semibold text-ink">{unitTitle(u.name, it.qty)}</b> {shortNames(u.options.map((x) => x.name), UNIT_ROOM - unitTitle(u.name, it.qty).length) || NO_CHOICE}
        </span>
      ))}
      {more.length > 0 && <span className="block truncate pl-5 text-[13px] text-fg-2">+ {more.map((u) => u.name).join(", ")}</span>}
    </li>
  );
}

const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const SOLID = "bg-ink text-on-ink hover:opacity-90";
const LINE = "border-[1.5px] border-ink text-ink hover:bg-sunken/60";
const ACTION = "inline-flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-full px-4 text-[15px] font-semibold transition-[opacity,background-color,transform] active:scale-[.98] disabled:opacity-60";

/** O cartão do quadro: quem, para quando, o quê e quanto; embaixo, o passo de agora e a conversa com o cliente */
export function OrderCard({
  o,
  now,
  storeName,
  onOpen,
  onPick,
  onCancel,
  onFail,
  onAdvance,
  onFinish,
  service = false,
  words,
  saving,
}: {
  o: BoardOrder;
  now: number;
  storeName: string;
  /** confirmando pela pergunta do quadro */
  saving: boolean;
  /** loja de serviço: "No endereço" no lugar de entrega */
  service?: boolean;
  /** as palavras da loja; sem elas, as comuns */
  words?: BoardWords;
  onOpen: () => void;
  /** abre o pedido já na escolha de quem leva; sem ninguém para escolher, não vem */
  onPick?: () => void;
  /** abre o pedido já nos motivos de cancelar */
  onCancel: () => void;
  onFail: (o: BoardOrder, answer: FailAnswer) => Promise<void>;
  onAdvance: (o: BoardOrder, eta?: number | null) => Promise<boolean>;
  /** conclui direto do aceito */
  onFinish?: (o: BoardOrder, ask: boolean) => Promise<boolean>;
}) {
  const w = words ?? boardWords({ service });
  const [tapped, setBusy] = useState(false);
  const busy = tapped || saving;
  // encomenda: a previsão é em dias (já vem marcada com o prazo do produto)
  const lead = o.leadTimeDays ?? null;
  // previsão escolhida antes de aceitar (tocar no tempo só marca; quem aceita é o botão)
  const [eta, setEta] = useState<number | null>(leadEta(o));
  const etaChoices = lead ? acceptDayChoices(lead).map((d) => d * MINUTES_PER_DAY) : ETAS;
  const etaChip = (m: number) => (isDaysEta(m) ? daysText(m / MINUTES_PER_DAY) : `${m} min`);
  const slot = orderSlotText(o);
  // com hora marcada ou para outro dia não há previsão a escolher; em serviço, o dia que o cliente pediu já basta
  const withEta = o.status === "NEW" && takesEta(o, new Date(now)) && !(service && slot);
  const when = whenText(o, w, now);
  const shown = o.items.slice(0, 3);
  const more = o.items.length - shown.length;
  // desconto da promoção sem o do cartão fidelidade, que tem linha própria no detalhe
  const dealOff = o.discount - orderDiscounts(o).loyalty;
  const step = nextStep(o, w, now);
  const help = askedHelp(o);
  const waiting = waitingFor(o);
  const refused = refusedText(o);
  const changed = payChangedText(o, now);
  const returning = o.status === "READY" && o.fail?.state === "RETURN";
  const tell = readyHref(o, storeName, service);
  const chat = tell ? null : whatsappLink(o.customerPhone, contactText(o, storeName, w.one));
  const arriving = o.status === "READY" && !help && !o.fail && Boolean(o.track?.arrivingAt);
  const mode = o.mode === "DELIVERY" ? (service ? "No endereço" : "Entrega") : o.mode === "PICKUP" && !service ? "Retirada" : null;
  const first = o.customerName.trim().split(/\s+/)[0];

  async function run(work: () => Promise<unknown>) {
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
    }
  }
  const answer = (a: FailAnswer) => run(() => onFail(o, a));
  const go = () => run(() => (step?.to === "COMPLETED" && o.status === "ACCEPTED" && onFinish ? onFinish(o, Boolean(step.ask)) : onAdvance(o, (withEta && eta) || undefined)));

  const label = returning ? "Recebi de volta" : help ? "Confirmar entrega" : withEta && eta && step ? `${lead ? step.label : "Aceitar"} · ${etaChip(eta)}` : step?.label;
  const strong = returning || Boolean(help) || Boolean(step?.strong);

  return (
    <article className={cn("rounded-[24px] bg-card p-4 shadow-float", o.status === "NEW" && "ring-[1.5px] ring-coral/60")}>
      <button type="button" onClick={onOpen} className="block w-full text-left">
        <span className="flex items-baseline gap-3">
          <b className="min-w-0 flex-1 truncate text-[17px] font-semibold tracking-[-0.01em] text-ink">{o.customerName}</b>
          <b className="shrink-0 text-[17px] font-bold tracking-[-0.01em] tabular-nums text-ink">{orderTotalText(o, true)}</b>
        </span>
        {slot && (
          <span className="mt-1 flex items-start gap-1.5 text-[14.5px] font-semibold leading-snug text-ink">
            <CalendarClock className="mt-0.5 size-4 shrink-0" aria-hidden />
            {/* o período pedido ainda é só preferência: a loja confirma ao aceitar */}
            <span className="min-w-0 break-words">{o.status === "NEW" && !isTimedSlot(o.preferredSlot) ? `Prefere ${slot}` : upper(slot)}</span>
          </span>
        )}
        <span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[13px] text-fg-2">
          <span className="tabular-nums">{orderNumber(o.number)}</span>
          {when && (
            <span className={cn(when.late && "font-semibold text-coral")} role={when.late && o.status === "ACCEPTED" ? "status" : undefined}>
              {when.text}
            </span>
          )}
          {mode && (
            <span className="inline-flex items-center gap-1">
              {o.mode === "DELIVERY" ? <Bike className="size-3.5" aria-hidden /> : <StoreIcon className="size-3.5" aria-hidden />} {mode}
            </span>
          )}
          {lead && !w.preorder && <span>Encomenda</span>}
          {isScheduled(o) && <span>Agendado</span>}
          {o.movedAt && <span className="font-semibold text-ink">Remarcado</span>}
        </span>
        {o.mode === "DELIVERY" && o.address && (
          <span className="mt-1 flex items-center gap-1 text-[13px] text-fg-2">
            <MapPin className="size-3.5 shrink-0" aria-hidden /> <span className="min-w-0 truncate">{o.address}</span>
          </span>
        )}
        {o.courier && (
          <span className="mt-1 flex items-start gap-1 text-[13px] font-medium leading-snug text-ink">
            <Bike className="mt-0.5 size-3.5 shrink-0" aria-hidden /> <span className="min-w-0 break-words">{o.courier.access === "gone" ? `${o.courier.name} está sem acesso. Escolha quem leva` : arriving ? `${o.courier.name} está chegando` : (waiting ?? arrivedText(o) ?? `Com ${o.courier.name}${o.offer?.packed ? ". Pronto para buscar" : ""}`)}</span>
          </span>
        )}
      </button>
      {/* fora do botão: uma lista dentro dele não é lida como lista. O toque abre o pedido do mesmo jeito */}
      <div onClick={onOpen} className="cursor-pointer">
        <ul className="mt-2.5 grid gap-1 text-[14px] text-fg">
          {shown.map((it, i) => (
            <CardItem key={i} it={it} lead={Boolean(lead) && !w.preorder} />
          ))}
          {more > 0 && (
            <li className="text-fg-3">
              + {more} {more === 1 ? "item" : "itens"}
            </li>
          )}
        </ul>
        {o.pix ? (
          // Pix pelo app: o selo diz em que pé está o pagamento
          <p className={cn("mt-2 text-[13px] font-semibold", o.pix.state === "PAID" ? "text-mint" : o.pix.state === "CLAIMED" || o.pix.state === "CANCELLED" ? "text-amber-deep" : "text-fg-2")}>{pixBadge(o.pix)}</p>
        ) : (
          o.payment && (
            <p className="mt-2 text-[13px] text-fg-2">
              {PAY[o.payment]}
              {o.payment === "CASH" && o.changeFor ? (changeShort(o) ? ", troco a combinar" : `, troco para ${money(o.changeFor)}`) : ""}
            </p>
          )
        )}
        {o.dealTitle && dealOff > 0 && (
          // sem isto, a soma dos itens não bate com o total e a loja estranha
          <p className="mt-1 flex justify-between gap-2 text-[12.5px] leading-snug text-fg-2">
            <span className="min-w-0 truncate">{discountLabel(o)}</span>
            <span className="shrink-0 tabular-nums">−{money(dealOff)}</span>
          </p>
        )}
        {changed && <p className="mt-1 text-[12.5px] font-medium leading-snug text-amber-deep">{changed}</p>}
        {o.status === "ACCEPTED" && needsWeighing(o.items) && <p className="mt-1 text-[12.5px] text-fg-3">Valor aproximado, falta {byWeight(o.items) ? "pesar" : "medir"}</p>}
      </div>

      {refused && <HelpStrip text={refused} onPick={onPick} className="mt-3.5" />}
      <FailBox o={o} busy={busy} onAnswer={answer} onPick={onPick} onCancel={onCancel} className="mt-3.5" />
      <TroubleNote o={o} className="mt-3.5" />
      {help && !returning && <HelpStrip text={help} className="mt-3.5" />}
      {tell && <TellButton href={tell} className="mt-3.5 w-full" />}

      {withEta && (
        <div className="mt-3.5 flex items-center gap-1.5">
          <span id={`eta-${o.id}`} className="shrink-0 pr-0.5 text-[13px] text-fg-2">
            {etaPrompt({ lead: Boolean(lead), mode: o.mode, service })}
          </span>
          <div role="group" aria-labelledby={`eta-${o.id}`} className="grid min-w-0 flex-1 grid-cols-4 gap-1">
            {etaChoices.map((m) => (
              <button
                key={m}
                type="button"
                disabled={busy}
                aria-pressed={eta === m}
                onClick={() => setEta((v) => (v === m ? null : m))}
                className={cn(
                  "h-11 whitespace-nowrap rounded-full border-[1.5px] text-[13px] font-semibold transition-colors disabled:opacity-50",
                  eta === m ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink",
                )}
              >
                {etaChip(m)}
              </button>
            ))}
          </div>
        </div>
      )}

      {(label || chat) && (
        <div className={cn("flex gap-2", withEta || tell ? "mt-2" : "mt-3.5")}>
          {label && (
            <button type="button" disabled={busy} onClick={returning ? () => answer("BACK") : go} className={cn(ACTION, strong ? SOLID : LINE)}>
              <Check className="size-[18px] shrink-0" aria-hidden />
              <span className="truncate">{busy ? (o.status === "NEW" ? "Aceitando…" : "Salvando…") : label}</span>
            </button>
          )}
          {chat && (
            <a
              href={chat}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={label ? `WhatsApp de ${first}` : undefined}
              title={`WhatsApp de ${first}`}
              className={cn("inline-flex h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-mint-soft text-[14px] font-semibold text-ink transition-[filter,transform] hover:brightness-95 active:scale-[.98]", label ? "w-12" : "flex-1")}
            >
              <WhatsAppIcon className="size-5 text-mint" /> {!label && `Falar com ${first}`}
            </a>
          )}
        </div>
      )}
      {returning && (
        <button type="button" disabled={busy} onClick={() => answer("RETRY")} className="mt-1 inline-flex min-h-11 w-full items-center justify-center rounded-full text-[14px] font-semibold text-fg-2 transition-colors hover:bg-hover disabled:opacity-60">
          Tentar de novo
        </button>
      )}
    </article>
  );
}
