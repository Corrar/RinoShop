"use client";

import { isScheduled } from "@/lib/scheduled-order";
import { splitChoiceNote } from "@/lib/choice-ask";
import { CONSULT } from "@/lib/monthly";
import { answerLabel } from "@/lib/service-questions";
import { googleCalendarLink } from "@/lib/calendar-feed";
import { leadBadge } from "@/lib/made-to-order";
import Link from "next/link";
import { Fragment, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BellRing, Bike, CalendarPlus, Check, Clock, MapPin, Pencil, Phone, ReceiptText, Store as StoreIcon, Trash2, Undo2, UserRound, X } from "lucide-react";
import { changeText } from "@/lib/change-for";
import { TroubleNote } from "./courier/trouble-note";
import { PickupDesk } from "@/components/painel/courier/pickup-desk";
import { orderNextLabel, orderNumber } from "@/lib/constants";
import { cancelReasons } from "@/lib/order-details";
import { failText, type FailAnswer, type FailReason } from "@/lib/delivery-fail-text";
import type { BoardOrder } from "@/lib/orders";
import { isTimedSlot, orderSlotText } from "@/lib/preferred-slot";
import { money } from "@/lib/format";
import { itemPriceText, orderTotalText, priceEstimate, showsSubtotal } from "@/lib/price-type";
import { byWeight, canReweigh, openValueText, optionPriceText } from "@/lib/weigh-view";
import { needsWeighing } from "@/lib/measure";
import { discountLabel, groupLabel, orderDeliveryText, orderDiscounts, type ChosenOption } from "@/lib/cart";
import { byGroup, unitParts, unitTitle } from "@/lib/order-units";
import { cn, whatsappLink } from "@/lib/utils";
import { askText, confirmedText } from "@/lib/handoff-text";
import { WhatsAppIcon } from "@/components/site/icons";
import { OrderTrack } from "@/components/site/order-track";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { useModal } from "@/components/ui/use-modal";
import { SITE, contactText } from "./order-board-text";
import { boardWords, leadEta, nextStep, stageTitle, type BoardWords } from "./order-words";
import { ReachSign, TellButton, readyHref, inviteHref } from "./order-tell";
import { PAY, ago, hhmm, payChangedText, pixBadge, itemTimeText } from "./order-format";
import { DELETE_ORDER_TEXT } from "@/lib/order-delete";
import { groupToSay } from "@/lib/variant-bag";
import { PrintOrderButton } from "./printer/print-order-button";

/* Diálogo do pedido no painel: itens, cliente, entrega, pagamento e ações */

/** O entregador está sem o código e espera a loja confirmar: o que ele contou (null = não pediu, ou já foi entregue) */
export const askedHelp = (o: Pick<BoardOrder, "status" | "handoff" | "courier">) =>
  o.status === "READY" && o.handoff?.waiting && o.handoff.asked ? askText(o.courier?.name ?? "O entregador", o.handoff.asked, o.handoff.leftWith) : null;

/** O entregador escolhido ainda não aceitou. Antes de a loja aceitar o pedido, ele nem recebeu: não há o que esperar */
export const waitingFor = (o: Pick<BoardOrder, "status" | "offer" | "courier">) =>
  (o.status === "ACCEPTED" || o.status === "READY") && o.offer?.waiting && o.courier && !o.courier.access ? `Esperando ${o.courier.name} aceitar` : null;

/** Quem foi escolhido não pode levar, e ainda não há outra pessoa */
export const refusedText = (o: Pick<BoardOrder, "status" | "offer" | "courier">) =>
  (o.status === "ACCEPTED" || o.status === "READY") && o.offer?.refusedBy && !o.courier ? `${o.offer.refusedBy} não pode levar este pedido. Escolha outra pessoa.` : null;

type Failed = Pick<BoardOrder, "status" | "fail" | "offer" | "courier">;
/** O pedido está de volta e ninguém foi escolhido ainda. Quem foi escolhido e não pode já tem a faixa dele (refusedText) */
const cameBack = (o: Failed) => o.status === "ACCEPTED" && o.fail?.state === "BACK" && !o.courier && !refusedText(o);
/** Quem entrega não conseguiu, e a loja tem algo a decidir: responder, ou o que fazer com o pedido que voltou */
export const failWaits = (o: Failed) => (o.status === "READY" && o.fail?.state === "WAITING") || cameBack(o);

const FAIL_CANCEL: Record<FailReason, string> = {
  NO_ANSWER: "Não conseguimos falar com o cliente",
  ADDRESS: "Não achamos o endereço",
  REFUSED: "O cliente não quis receber",
  OTHER: "A entrega não deu certo",
};
/** Motivos de cancelar: depois de "não consegui entregar", o que combina vem primeiro (e já marcado) */
export const failCancelReasons = (reason: FailReason | null, service: boolean): string[] => {
  const all = cancelReasons(service);
  return reason ? [FAIL_CANCEL[reason], ...all.filter((r) => r !== FAIL_CANCEL[reason])] : all;
};

const stripButton = "inline-flex min-h-11 flex-auto items-center justify-center gap-1.5 rounded-full border-[1.5px] border-amber-deep px-3.5 py-1.5 text-[14px] font-semibold leading-tight transition-transform active:scale-[.98] disabled:opacity-60";

/** "Não consegui entregar" no cartão e no pedido aberto. Sem nada a mostrar, não aparece. `children`: mais atalhos na faixa que espera resposta */
export function FailBox({ o, busy, onAnswer, onPick, onCancel, className, children }: { o: BoardOrder; busy: boolean; onAnswer: (a: FailAnswer) => void; onPick?: () => void; onCancel: () => void; className?: string; children?: ReactNode }) {
  const { fail } = o;
  if (!fail) return null;
  if (cameBack(o))
    return (
      <HelpStrip text="O pedido voltou para a loja" className={className}>
        {onPick && (
          <button type="button" onClick={onPick} className={stripButton}>
            Escolher quem leva
          </button>
        )}
        <button type="button" onClick={onCancel} className={stripButton}>
          Cancelar pedido
        </button>
      </HelpStrip>
    );
  if (o.status !== "READY") return null;
  if (fail.state === "WAITING")
    return (
      <HelpStrip text={failText(o.courier?.name ?? "Quem entrega", fail)} className={className}>
        <button type="button" disabled={busy} onClick={() => onAnswer("RETRY")} className={stripButton}>
          Tentar de novo
        </button>
        <button type="button" disabled={busy} onClick={() => onAnswer("RETURN")} className={stripButton}>
          Pedir para voltar
        </button>
        {children}
      </HelpStrip>
    );
  const returning = fail.state === "RETURN";
  return (
    <p role="status" className={cn("flex items-center gap-2 text-[13.5px] font-medium leading-snug text-fg-2", className)}>
      {returning ? <Undo2 className="size-4 shrink-0" aria-hidden /> : <Bike className="size-4 shrink-0" aria-hidden />}
      {returning ? "Voltando para a loja" : "Tentando de novo"}
    </p>
  );
}

/** Faixa de destaque do pedido que espera a loja (no cartão e no pedido aberto). `onPick`: atalho para escolher quem leva; `children`: outros botões */
export const HelpStrip = ({ text, className, onPick, children }: { text: string; className?: string; onPick?: () => void; children?: ReactNode }) => (
  <div className={cn("rounded-[14px] bg-amber-soft p-3 text-amber-deep", className)}>
    <p role="status" className="flex items-start gap-2 text-[14px] font-semibold leading-snug">
      <BellRing className="mt-px size-4 shrink-0" aria-hidden /> <span className="min-w-0 [overflow-wrap:anywhere]">{text}</span>
    </p>
    {onPick && (
      <button type="button" onClick={onPick} className="mt-2.5 inline-flex h-11 w-full items-center justify-center rounded-full border-[1.5px] border-amber-deep px-4 text-[14px] font-semibold transition-transform active:scale-[.98]">
        Escolher quem leva
      </button>
    )}
    {children && <div className="mt-2.5 flex flex-wrap gap-2">{children}</div>}
  </div>
);

export function OrderDialog({
  o,
  now,
  onClose,
  onAdvance,
  onCancel,
  onPixPaid,
  onReweigh,
  onDelete,
  couriers = [],
  callCourier,
  onCourier,
  onPacked,
  printHref,
  slug,
  storeName,
  logoUrl,
  cnpj,
  storeCity,
  service = false,
  visitWord = CONSULT[0],
  saving = false,
  picking = false,
  stopping = false,
  onFail,
  words,
  paper = true,
  onFinish,
}: {
  storeCity: string;
  /** as palavras da loja; sem elas, as comuns */
  words?: BoardWords;
  /** a loja usa impressora */
  paper?: boolean;
  /** conclui direto do aceito; `ask`: antes da hora combinada, pergunta */
  onFinish?: (o: BoardOrder, ask: boolean) => Promise<boolean>;
  /** loja de serviço: atendimento no endereço ou no local */
  service?: boolean;
  /** "consulta", "corte": cada vez do serviço por mês */
  visitWord?: string;
  o: BoardOrder;
  now: number;
  /** confirmando a entrega pela pergunta do quadro */
  saving?: boolean;
  /** aberto pelo atalho "Escolher quem leva": já mostra a escolha */
  picking?: boolean;
  /** aberto pelo atalho "Cancelar pedido": já mostra os motivos */
  stopping?: boolean;
  /** responde a quem não conseguiu entregar */
  onFail?: (o: BoardOrder, answer: FailAnswer) => Promise<void>;
  onClose: () => void;
  onAdvance: (o: BoardOrder, eta?: number | null) => Promise<boolean>;
  onCancel: (o: BoardOrder, reason: string) => Promise<boolean>;
  /** confirma (ou desfaz) o Pix recebido pelo app */
  onPixPaid: (o: BoardOrder, paid: boolean) => Promise<boolean>;
  /** abre "Quanto pesou?" para corrigir um pedido que já está pronto */
  onReweigh?: (o: BoardOrder) => void;
  /** apaga o pedido de vez (pedidos de teste) */
  onDelete?: (o: BoardOrder) => Promise<boolean>;
  /** entregadores da equipe; sem nenhum, a escolha só aparece se o pedido ficou com quem perdeu o acesso */
  /** `until`: contratado por dia, "até 1h" */
  couriers?: { id: string; name: string; until?: string; pause?: string }[];
  /** loja na rede de motoboys, só para o dono: chamar alguém quando não há entregador */
  callCourier?: string;
  onCourier?: (o: BoardOrder, courierId: string | null) => Promise<void>;
  /** avisa quem entrega que está pronto para buscar */
  onPacked?: (o: BoardOrder, packed: boolean) => Promise<void>;
  slug: string;
  storeName: string;
  logoUrl?: string | null;
  cnpj?: string | null;
  /** endereço da comanda (muda na página da equipe) */
  printHref: string;
}) {
  // evento pronto no Google Agenda (pedido cancelado não vai para a agenda)
  const calendarHref =
    o.status === "CANCELLED"
      ? null
      : googleCalendarLink(
          { ...o, customerName: o.customerName ?? "", customerPhone: o.customerPhone ?? "", address: o.address ?? "" },
          `${SITE}/painel/pedidos`,
        );
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const reasons = failCancelReasons(o.fail?.reason ?? null, service);
  /** null = não escolheu ainda: vale o primeiro da lista, que muda se o pedido voltar com a janela aberta */
  const [picked, setPicked] = useState<string | null>(null);
  const reason = picked ?? reasons[0];
  const [custom, setCustom] = useState("");
  const open = o.status === "NEW" || o.status === "ACCEPTED" || o.status === "READY";
  const off = orderDiscounts(o);
  const w = words ?? boardWords({ service });
  const help = askedHelp(o);
  const waiting = waitingFor(o);
  const changed = payChangedText(o, now);
  const refused = refusedText(o);
  const canPick = Boolean(onCourier && open && (couriers.length > 0 || o.courier || callCourier));
  const confirmed = o.status === "COMPLETED" && o.handoff ? confirmedText(o.handoff) : null;
  const returning = o.status === "READY" && o.fail?.state === "RETURN";
  const step = nextStep(o, w, now, true);
  const next = help ? "Confirmar entrega" : step?.label;
  const direct = o.status === "ACCEPTED" && step?.to === "COMPLETED" && onFinish;
  /** concluir é o passo principal; avisar que é a vez (ou que saiu) fica ao lado da conversa */
  const call = direct ? (o.mode === "DELIVERY" ? "Estou a caminho" : "Avisar que é a vez") : null;
  /** loja sem entregador no pedido: quem já levou não precisa passar por "pronto" */
  const skip = !service && o.status === "ACCEPTED" && !o.courierId && !o.fail && !needsWeighing(o.items) && onFinish;
  // cancelado não vai mais ser pesado
  const openValue = o.status === "CANCELLED" && needsWeighing(o.items) ? null : openValueText(o.items);

  const box = useRef<HTMLDivElement>(null);
  // com a pergunta de cancelar ou de apagar aberta, o Esc e o Voltar do celular fecham só a pergunta
  useModal(box, () => (cancelling ? setCancelling(false) : deleting ? setDeleting(false) : onClose()));
  const people = useRef<HTMLDivElement>(null);
  // depois do useModal, que põe o foco na janela
  useEffect(() => {
    if (picking) reveal(people.current);
  }, [picking]);
  // depois de a janela entrar no histórico: o Voltar do celular fecha primeiro a pergunta
  useEffect(() => {
    if (!stopping) return;
    const id = window.setTimeout(() => setCancelling(true), 0);
    return () => window.clearTimeout(id);
  }, [stopping]);
  useBackToClose(cancelling || deleting, () => {
    setCancelling(false);
    setDeleting(false);
  });

  const wa = whatsappLink(o.customerPhone, contactText(o, storeName, w.one));
  const tell = readyHref(o, storeName, service);
  const invite = inviteHref(o, storeName, service);
  async function answer(a: FailAnswer) {
    setBusy(true);
    try {
      await onFail?.(o, a);
    } finally {
      setBusy(false);
    }
  }
  async function hold(work: () => Promise<unknown> | undefined) {
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
    }
  }
  const phoneLabel = o.customerPhone.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");

  // portal: o conteúdo do painel cria um contexto de empilhamento próprio,
  // e sem isso a barra de abas do celular ficaria por cima do rodapé do pedido
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" onClick={onClose}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={`Pedido ${orderNumber(o.number)}`}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-[560px] flex-col overflow-hidden rounded-t-[28px] bg-bg shadow-2xl outline-none sm:rounded-[28px]"
      >
        <header className="flex items-start gap-3 px-5 pb-4 pt-6 sm:px-6">
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-medium text-fg-3">
              Pedido {orderNumber(o.number)} · {hhmm(o.createdAt, o.tz)} ({ago(o.createdAt, now, o.tz)})
            </p>
            <h2 className="mt-1 text-[26px] font-bold leading-tight tracking-[-0.03em] text-ink">{stageTitle(o, w)}</h2>
            {o.status === "CANCELLED" && o.cancelReason && (
              <p className="mt-0.5 text-[13.5px] font-medium text-coral">
                {o.cancelledBy === "CUSTOMER" ? "Cancelado pelo cliente" : `Motivo: ${o.cancelReason}`}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-ink transition-colors hover:border-ink">
            <X className="size-5" />
          </button>
        </header>

        {/* fora da rolagem: é o que a loja veio resolver */}
        {help && <HelpStrip text={help} className="mx-5 mb-4 sm:mx-6" />}
        {refused && <HelpStrip text={refused} onPick={canPick ? () => reveal(people.current) : undefined} className="mx-5 mb-4 sm:mx-6" />}

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 sm:px-6">
          {/* dentro da rolagem: com letra grande, os botões não podem espremer o resto do pedido */}
          <FailBox o={o} busy={busy || saving} onAnswer={answer} onPick={canPick ? () => reveal(people.current) : undefined} onCancel={() => setCancelling(true)} className="mb-3">
            {wa && (
              <a href={wa} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp do cliente" className={stripButton}>
                <WhatsAppIcon className="size-4" /> WhatsApp
              </a>
            )}
            <a href={`tel:${o.customerPhone}`} aria-label="Ligar para o cliente" className={stripButton}>
              <Phone className="size-4" /> Ligar
            </a>
            <button type="button" disabled={busy || saving} onClick={() => answer("BACK")} className="inline-flex min-h-11 w-full items-center justify-center px-3 text-[14px] font-semibold underline underline-offset-2 disabled:opacity-60">
              O pedido já voltou
            </button>
          </FailBox>
          {returning && (
            <div className="-mt-1 mb-3 flex flex-wrap gap-2">
              <button type="button" disabled={busy || saving} onClick={() => answer("RETRY")} className={quiet}>
                Tentar de novo
              </button>
              <button type="button" disabled={busy || saving} onClick={() => void onAdvance(o)} className={quiet}>
                {orderNextLabel(o.status, o.mode, service)}
              </button>
            </div>
          )}
          <Box title="Cliente" icon={<UserRound className="size-4" />}>
            <p className="text-[16px] font-semibold tracking-[-0.01em] text-ink">{o.customerName}</p>
            <p className="text-[13px] text-fg-2">
              {phoneLabel}
              {!o.hasAccount && <span className="text-fg-3"> · pediu sem conta</span>}
            </p>
            {open && <ReachSign reach={o.reach} className="mt-1" />}
            {invite && <p className="mt-1 text-[13px] leading-snug text-fg-2">Mande o link: o cliente toca em Ativar avisos e recebe o resto sozinho.</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {tell && <TellButton href={tell} />}
              {invite && <TellButton href={invite} label="Mandar link dos avisos" />}
              {wa && !tell && (
                <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-1.5 rounded-full border-[1.5px] border-ink px-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-sunken/60">
                  <WhatsAppIcon className="size-4 text-[#25D366]" /> WhatsApp
                </a>
              )}
              <a href={`tel:${o.customerPhone}`} className="inline-flex h-11 items-center gap-1.5 rounded-full border-[1.5px] border-ink px-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-sunken/60">
                <Phone className="size-4" /> Ligar
              </a>
              {call && (
                <button type="button" disabled={busy || saving} onClick={() => void hold(() => onAdvance(o))} className="inline-flex h-11 items-center gap-1.5 rounded-full border-[1.5px] border-line-2 px-4 text-[13.5px] font-semibold text-ink transition-colors hover:border-ink disabled:opacity-60">
                  <BellRing className="size-4" /> {call}
                </button>
              )}
            </div>
          </Box>

          {orderSlotText(o) && (
            <Box title={isScheduled(o) ? "Pedido agendado para" : isTimedSlot(o.preferredSlot) ? "Horário marcado" : "Quando o cliente prefere"} icon={<Clock className="size-4" />}>
              <p className="text-[14.5px] font-medium text-ink first-letter:uppercase">{orderSlotText(o)}</p>
              {o.status === "NEW" && (
                <p className="text-[13px] text-fg-2">{isScheduled(o) ? "O cliente pediu com a loja fechada. Aceite para confirmar este horário." : isTimedSlot(o.preferredSlot) ? "O horário fica reservado até você responder." : "É uma preferência. Ao aceitar, combine a hora com o cliente."}</p>
              )}
              {calendarHref && (
                <a
                  href={calendarHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-line-2 px-4 text-[13.5px] font-semibold text-ink transition-colors hover:border-ink"
                >
                  <CalendarPlus className="size-4" /> Adicionar ao Google Agenda
                </a>
              )}
            </Box>
          )}

          {o.mode && <Box
            title={
              o.mode === "DELIVERY"
                ? service
                  ? "Atendimento no endereço do cliente"
                  : "Entrega"
                : o.mode === "PICKUP"
                  ? service
                    ? "Atendimento no local"
                    : "Retirada no balcão"
                  : "Recebimento"
            }
            icon={o.mode === "DELIVERY" ? <MapPin className="size-4" /> : <StoreIcon className="size-4" />}
          >
            {o.mode === "DELIVERY" ? (
              <>
                <p className="text-[14.5px] text-ink">{o.address}</p>
                {o.reference && <p className="text-[13px] text-fg-2">Ref.: {o.reference}</p>}
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${o.address}, ${storeCity}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-full border-[1.5px] border-line-2 px-3.5 text-[13px] font-semibold text-ink transition-colors hover:border-ink"
                >
                  <MapPin className="size-4" /> Abrir no mapa
                </a>
                {canPick && onCourier && (
                  <div ref={people} tabIndex={-1} role="group" aria-labelledby="quem-leva" className="mt-4 scroll-my-5 outline-none border-t border-line pt-3">
                    <p id="quem-leva" className="text-[13.5px] font-semibold text-ink">
                      Quem leva
                    </p>
                    {waiting && <p role="status" className="mt-1 text-[13px] text-fg-2">{waiting}. Não precisa esperar: você pode seguir com o pedido ou trocar.</p>}
                    {o.courier?.access && (
                      <p className="mt-1 text-[13px] text-fg-2">
                        {o.courier.access === "ending"
                          ? `O prazo de ${o.courier.name} acabou, mas ainda dá para terminar esta entrega.`
                          : `${o.courier.name} não tem mais acesso às entregas. Escolha outra pessoa.`}
                      </p>
                    )}
                    {couriers.length === 0 && callCourier && (
                      <p className="mt-0.5 text-[13px] leading-snug text-fg-2">
                        Ninguém para entregar agora.{" "}
                        <Link href={callCourier} className="inline-flex min-h-8 items-center font-semibold text-ink underline underline-offset-2">
                          Chamar motoboy
                        </Link>
                      </p>
                    )}
                    <div className={cn("mt-2 flex flex-wrap gap-1.5", !couriers.length && !o.courier && "hidden")}>
                      {[...couriers, { id: null, name: "Ninguém ainda", until: undefined, pause: undefined }].map((c) => (
                        <button
                          key={c.id ?? "ninguem"}
                          type="button"
                          disabled={busy}
                          aria-pressed={o.courierId === c.id}
                          onClick={async () => {
                            if (o.courierId === c.id) return;
                            setBusy(true);
                            try {
                              await onCourier(o, c.id);
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className={cn(
                            "h-10 max-w-full truncate rounded-full px-4 text-[13.5px] font-semibold transition-colors disabled:opacity-60",
                            o.courierId === c.id ? "bg-ink text-on-ink" : "border-[1.5px] border-line-2 text-fg-2 hover:border-ink hover:text-ink",
                          )}
                        >
                          {c.name}
                          {(c.pause || c.until) && <span className="font-normal opacity-75"> · {c.pause ?? c.until}</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <TroubleNote o={o} className="mt-3" />
                {onPacked && <PickupDesk o={o} onPacked={onPacked} />}
                {!open && o.courier && <p className="mt-2 text-[13px] text-fg-2">Entregador: {o.courier.name}</p>}
                {confirmed && <p className="mt-1 text-[13px] text-fg-2">{confirmed}</p>}
                {o.status === "READY" && o.track && <OrderTrack track={o.track} tz={o.tz} feed={`/api/painel/pedidos/${o.id}/posicao`} className="mt-4" />}
              </>
            ) : (
              <p className="text-[14px] text-fg-2">{o.mode === "PICKUP" ? (service ? "O cliente vem até você." : "O cliente vem buscar na loja.") : "Combine com o cliente."}</p>
            )}
          </Box>}

          <Box title="Itens" icon={<ReceiptText className="size-4" />}>
            <ul className="grid gap-2">
              {o.items.map((it, i) => (
                <li key={i} className="flex flex-wrap items-start gap-x-2.5 text-[14px]">
                  <b className="w-7 shrink-0 font-bold tabular-nums text-ink">{it.qty}×</b>
                  <span className="min-w-0 flex-1">
                    <span className="text-ink">{it.name}</span>
                    <ItemChoices it={it} />
                    {it.answers?.map((a) => (
                      <span key={a.q} className="block text-[12.5px] text-fg-2">
                        {answerLabel(a.q)} <b className="font-semibold text-ink">{a.a}</b>
                      </span>
                    ))}
                    {it.durationMin && <span className="block text-[12.5px] text-fg-2">{itemTimeText(it, visitWord)}</span>}
                    {splitChoiceNote(it.note).choices.map((c) => (
                      <span key={c.key} className="block text-[12.5px] text-fg-2">
                        {c.key}: <b className="font-semibold text-ink">{c.value}</b>
                      </span>
                    ))}
                    {splitChoiceNote(it.note).rest && <span className="block text-[12.5px] font-medium text-amber-deep">Obs.: {splitChoiceNote(it.note).rest}</span>}
                    {it.leadDays && <span className="block text-[12.5px] font-medium text-fg-2">{leadBadge(it.leadDays)}</span>}
                  </span>
                  <span className="shrink-0 tabular-nums text-fg-2">{itemPriceText(it)}</span>
                  <UnitBoxes it={it} />
                </li>
              ))}
            </ul>
            <dl className="mt-3 grid gap-1 border-t border-line pt-2.5 text-[13.5px]">
              {showsSubtotal(o.subtotal, priceEstimate(o.items.map((i) => i.priceType))) && <Line label="Subtotal" value={money(o.subtotal)} />}
              {off.items > 0 && <Line label={discountLabel(o)} value={`-${money(off.items)}`} />}
              {off.loyalty > 0 && <Line label="Prêmio do cartão fidelidade" value={`-${money(off.loyalty)}`} />}
              {o.mode === "DELIVERY" && <Line label={service ? "Deslocamento" : "Entrega"} value={orderDeliveryText(o, off.delivery, o.couponCode)} />}
              {o.gift && <Line label={`Brinde${o.couponCode ? ` (${o.couponCode})` : ""}`} value={o.gift} />}
              <Line label="Total" value={orderTotalText(o)} strong />
              <Line
                label="Pagamento"
                value={`${o.payment ? PAY[o.payment] : "A combinar"}${o.payment === "CASH" ? ` · ${changeText(o)}` : ""}`}
              />
            </dl>
            {changed && (
              <p className="mt-2 text-[13px] font-medium leading-snug text-amber-deep">
                {changed}.{o.payment === "PIX" && !o.pix && o.status !== "CANCELLED" && " Confira no app do banco se o Pix caiu."}
              </p>
            )}
            {openValue && <p className="mt-2 text-[12.5px] font-medium leading-snug text-amber-deep">{openValue.store}</p>}
            {onReweigh && canReweigh(o) && (
              <button
                type="button"
                disabled={busy}
                onClick={() => onReweigh(o)}
                className="mt-3 inline-flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-line-2 px-4 text-[13.5px] font-semibold text-ink transition-colors hover:border-ink disabled:opacity-60"
              >
                <Pencil className="size-4" /> {byWeight(o.items) ? "Corrigir o peso" : "Corrigir a medida"}
              </button>
            )}
            {o.pix && (
              <div
                className={cn(
                  "mt-3 flex flex-wrap items-center gap-2 rounded-[14px] p-3 text-[13px]",
                  o.pix.state === "PAID" ? "bg-mint-soft" : o.pix.state === "CLAIMED" || o.pix.state === "CANCELLED" ? "bg-amber-soft" : "bg-sunken",
                )}
              >
                <p className="min-w-[160px] flex-1 leading-snug">
                  <b className={cn("font-semibold", o.pix.state === "PAID" ? "text-mint" : "text-ink")}>{pixBadge(o.pix)}</b>
                  <span className="block text-fg-2">
                    {o.pix.state === "WAITING"
                      ? o.pix.weighing && o.status !== "NEW"
                        ? "O cliente vê o código Pix depois que você pesar e fechar o valor."
                        : "O cliente vê o código Pix depois que você aceitar."
                      : o.pix.state === "PAY"
                        ? "O cliente paga direto na sua chave. Confira no app do banco antes de confirmar."
                        : o.pix.state === "CLAIMED"
                          ? "Confira no app do banco se o valor caiu e confirme."
                          : o.pix.state === "PAID"
                            ? "O cliente já vê o pagamento confirmado."
                            : "Pedido cancelado: se o cliente pagou o Pix, devolva o valor pelo app do banco."}
                  </span>
                </p>
                {(o.pix.state === "PAY" || o.pix.state === "CLAIMED" || o.pix.state === "PAID") && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        await onPixPaid(o, o.pix?.state !== "PAID");
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className={cn(
                      "h-10 shrink-0 rounded-full px-4 text-[13.5px] font-semibold transition-opacity hover:opacity-90 disabled:opacity-50",
                      o.pix.state === "PAID" ? "text-fg-2 hover:bg-hover" : "bg-ink text-on-ink",
                    )}
                  >
                    {o.pix.state === "PAID" ? "Desfazer" : "Confirmar Pix recebido"}
                  </button>
                )}
              </div>
            )}
          </Box>

          {cancelling && (
            <div ref={reveal} tabIndex={-1} role="group" aria-labelledby="por-que-cancelar" className="mt-3 rounded-[24px] bg-card p-4 shadow-float outline-none ring-[1.5px] ring-coral/40 sm:p-5">
              <p id="por-que-cancelar" className="text-[16px] font-semibold tracking-[-0.01em] text-ink">Por que vai cancelar?</p>
              <p className="text-[13px] text-fg-2">O cliente vê o motivo na tela do pedido.</p>
              {(o.pix?.state === "CLAIMED" || o.pix?.state === "PAID" || o.pix?.state === "PAY") && (
                <p className="mt-2 rounded-[12px] bg-amber-soft p-2.5 text-[13px] font-medium leading-snug text-amber-deep">
                  {o.pix.state === "PAY"
                    ? "O cliente já viu o código Pix: confira no app do banco se ele pagou e, se pagou, devolva o valor."
                    : "Este pedido tem Pix pago ou avisado: devolva o valor ao cliente pelo app do banco."}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-1.5">
                {[...reasons, "Outro motivo"].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setPicked(r)}
                    className={cn(
                      "min-h-9 rounded-full px-3.5 py-1 text-[13px] font-semibold leading-tight transition-colors",
                      reason === r ? "bg-ink text-on-ink" : "border-[1.5px] border-line-2 text-fg-2 hover:border-ink hover:text-ink",
                    )}
                  >
                    {r}
                  </button>
                ))}
              </div>
              {reason === "Outro motivo" && (
                <input
                  value={custom}
                  onChange={(e) => setCustom(e.target.value.slice(0, 160))}
                  placeholder="Escreva o motivo"
                  className="mt-3 h-11 w-full rounded-full border-[1.5px] border-line-2 bg-card px-4 text-[14.5px] outline-none focus:border-ink"
                />
              )}
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={busy || (reason === "Outro motivo" && custom.trim().length < 3)}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const ok = await onCancel(o, reason === "Outro motivo" ? custom.trim() : reason);
                      if (ok) setCancelling(false);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="h-11 rounded-full bg-coral px-5 text-[14px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  Confirmar cancelamento
                </button>
                <button type="button" onClick={() => setCancelling(false)} className="h-11 rounded-full px-4 text-[14px] font-semibold text-fg-2 hover:bg-hover">
                  Voltar
                </button>
              </div>
            </div>
          )}

          {skip && !cancelling && !deleting && (
            <button type="button" disabled={busy || saving} onClick={() => void hold(() => skip(o, true))} className="mx-auto mt-4 flex min-h-11 items-center gap-1.5 rounded-full px-4 text-[14px] font-semibold text-fg-2 transition-colors hover:bg-hover hover:text-ink disabled:opacity-60">
              <Check className="size-4" aria-hidden /> O cliente já levou: concluir
            </button>
          )}
          {onDelete && !cancelling && !deleting && (
            <button
              type="button"
              onClick={() => setDeleting(true)}
              className="mx-auto mt-4 flex h-11 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-semibold text-fg-3 transition-colors hover:bg-coral-soft hover:text-coral"
            >
              <Trash2 className="size-4" /> Apagar pedido
            </button>
          )}

          {onDelete && deleting && (
            <div ref={reveal} tabIndex={-1} role="alertdialog" aria-label={DELETE_ORDER_TEXT.title} className="mt-3 rounded-[24px] bg-card p-4 shadow-float outline-none ring-[1.5px] ring-coral/40 sm:p-5">
              <p className="text-[16px] font-semibold tracking-[-0.01em] text-ink">{DELETE_ORDER_TEXT.title}</p>
              <p className="mt-1 text-[13.5px] leading-snug text-fg-2">{DELETE_ORDER_TEXT.body}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const ok = await onDelete(o);
                      if (!ok) setDeleting(false);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full bg-coral px-5 text-[14px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <Trash2 className="size-4" /> {DELETE_ORDER_TEXT.confirm}
                </button>
                <button type="button" onClick={() => setDeleting(false)} className="h-11 rounded-full px-4 text-[14px] font-semibold text-fg-2 hover:bg-hover">
                  Voltar
                </button>
              </div>
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t border-line bg-card px-5 py-3.5 sm:px-6">
          {paper && <PrintOrderButton o={o} slug={slug} storeName={storeName} service={service} logoUrl={logoUrl} cnpj={cnpj} href={printHref} />}
          {open && !cancelling && (
            <button type="button" onClick={() => setCancelling(true)} className="inline-flex h-11 items-center rounded-full px-3 text-[14px] font-semibold text-coral transition-colors hover:bg-coral-soft">
              Cancelar pedido
            </button>
          )}
          {open && next && (
            <button
              type="button"
              disabled={busy || saving}
              // encomenda aceita pelo detalhe: previsão = prazo do produto (o quadro permite ajustar)
              onClick={() => void hold(async () => (returning ? onFail?.(o, "BACK") : direct ? direct(o, Boolean(step?.ask)) : onAdvance(o, o.status === "NEW" ? leadEta(o) : null)))}
              className={cn(
                "ml-auto inline-flex h-11 items-center justify-center gap-1.5 rounded-full px-5 max-sm:order-first max-sm:h-12 max-sm:w-full text-[14.5px] font-semibold transition-[opacity,transform] active:scale-[.98] disabled:opacity-60",
                // esperando a resposta da loja, ou sem ninguém para levar, seguir não é o mais provável
                failWaits(o) ? "border-[1.5px] border-ink text-ink hover:bg-sunken/60" : "bg-ink text-on-ink hover:opacity-90",
              )}
            >
<Check className="size-4" aria-hidden />
              {returning ? "Recebi de volta" : next}
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}

const quiet = "inline-flex min-h-11 flex-auto items-center justify-center rounded-full border-[1.5px] border-line-2 px-4 py-1.5 text-[14px] font-semibold leading-tight text-ink transition-colors hover:border-ink disabled:opacity-60";

/**
 * Pergunta que nasce no fim da rolagem, atrás do rodapé: leva a tela e o foco até ela. Fora do componente: ref
 * criada a cada render roda de novo a cada render, e puxava a tela de volta enquanto a loja lia o pedido.
 */
export const reveal = (el: HTMLElement | null) => {
  el?.focus({ preventScroll: true });
  el?.scrollIntoView({ block: "nearest", behavior: "smooth" });
};

export function Box({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-3 rounded-[24px] bg-card p-4 shadow-float first:mt-0 sm:p-5">
      <h3 className="mb-2.5 flex items-center gap-1.5 text-[13px] font-medium text-fg-3">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Uma ou mais escolhas do mesmo grupo: "Complementos: Granola, Paçoca (+R$ 2,00)" */
function Choices({ of, measure }: { of: ChosenOption[]; measure: BoardOrder["items"][number]["measure"] }) {
  const group = of[0].group && groupToSay({ name: of[0].name, group: groupLabel(of[0].group, of[0].unit) });
  return (
    <span className="block text-[12.5px] text-fg-2">
      {group ? `${group}: ` : ""}
      {of.map((o, i) => (
        <Fragment key={o.id || o.name}>
          {i > 0 && ", "}
          <b className="font-semibold text-ink">{o.name}</b>
          {optionPriceText(o, measure) && ` (${optionPriceText(o, measure)})`}
        </Fragment>
      ))}
    </span>
  );
}

/** As escolhas do item todo */
const ItemChoices = ({ it }: { it: BoardOrder["items"][number] }) => unitParts(it).general.map((o) => <Choices key={o.id || o.name} of={[o]} measure={it.measure} />);

/** O que vem mais de um ganha um quadro por unidade, na largura toda: quem monta não mistura */
function UnitBoxes({ it }: { it: BoardOrder["items"][number] }) {
  const { units } = unitParts(it);
  if (!units.length) return null;
  return (
    <div className="mt-2 grid basis-full gap-2 sm:grid-cols-2">
      {units.map((u) => (
        <div key={u.name} className="rounded-[12px] bg-sunken px-3 py-2">
          <b className="block text-[13.5px] font-bold text-ink">{unitTitle(u.name, it.qty)}</b>
          {u.options.length ? byGroup(u.options, (o) => o.group).map((g) => <Choices key={g.group} of={g.options} measure={it.measure} />) : <span className="block text-[12.5px] text-fg-2">Sem escolhas</span>}
        </div>
      ))}
    </div>
  );
}

export function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={strong ? "font-semibold text-ink" : "text-fg-2"}>{label}</dt>
      <dd className={cn("text-right tabular-nums", strong ? "text-[15px] font-semibold text-ink" : "text-fg")}>{value}</dd>
    </div>
  );
}
