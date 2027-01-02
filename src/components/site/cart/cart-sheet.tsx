"use client";

import { canSchedule, scheduleDays, slotInstant } from "@/lib/scheduled-order";
import { onSaleAt, saleText } from "@/lib/sale-hours";
import { allMadeToOrder, daysText, orderLeadDays } from "@/lib/made-to-order";
import { catalogWord, emptyBagHint } from "@/lib/verticals";
import { closedByHours, neverOpens } from "@/lib/hours";
import { notePlaceholder } from "@/lib/verticals";
import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { placeOrder } from "@/app/(site)/loja/[slug]/actions";
import { track } from "@/components/site/track";
import type { BlockReason } from "@/lib/funnel";
import { Banknote, CalendarCheck, Check, ChevronRight, CreditCard, Loader2, MapPin, Moon, PackageCheck, PauseCircle, Plus, QrCode, ShoppingBag } from "lucide-react";
import { sayAxes } from "@/lib/variant-bag";
import { buildOrderMessage, cardPlace, CHECKOUT_FIELDS, checkoutDataTag, checkoutGapText, checkoutNeighborhood, couponToSend, FIRST_ORDER_ONLY_MESSAGE, nothingPriced, quoteOnly, timeSlotGap, validateCheckout, type CheckoutErrors, type CheckoutGap, type PaymentMethod } from "@/lib/cart";
import { CART_OPEN_PARAM } from "@/lib/cart-reminder-rules";
import { reloadIfNewVersion } from "@/lib/safe-action";
import { centsToInput, parseMoney } from "@/lib/format";
import { estimateText } from "@/lib/price-type";
import { isTimedSlot, periodOver, SLOT_PERIODS, slotDay, slotDays, slotText, type SlotPeriod } from "@/lib/preferred-slot";
import { bookingMinutes, bookingTooLong } from "@/lib/booking";
import { durationText } from "@/lib/service-questions";
import { slotLine } from "@/components/site/slot/view";
import { buttonClass } from "@/components/ui/button";
import type { StoreZone } from "@/lib/store-zone";
import { DayCalendar } from "./day-calendar";
import { TimeSlotPicker, type TimeDay, type TimePro } from "./time-slot-picker";
import { cn, whatsappLink } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { Sheet, SheetHeader } from "@/components/site/store/sheet";
import { useStorePage } from "./cart-context";
import { CartLineRow, lineMaxQty, TotalsList } from "./cart-ui";
import { weighVerb } from "@/components/site/store/by-amount";
import { DealHint, DealSlotNote } from "@/components/site/store/deal-card";
import { giftMarks, payPerk } from "@/components/site/store/deal-view";
import type { DayAvailability } from "@/lib/service-agenda";
import { rememberOrder, trackingHref } from "./my-orders";
import { orderNumber } from "@/lib/constants";
import { servedCityByName, servedCityBySlug } from "@/lib/served-cities";
import { useLocalStore } from "./local-store";
import { addressMetaStore, addressStore, checkoutAddressParts, saveAddress, streetOk, type AddressParts } from "../address-store";
import { useAccountId } from "../account-context";
import { useCity } from "../city-context";
import { Block, ModeCard, CouponBlock, LoyaltyBlock, TextField, NeighborhoodField } from "./checkout-fields";
import { deliveryCityNote, keptDataText, payHint, sentCity } from "./checkout-texts";
import { bagConfirms, bagSlotText, changeRuleText, placedBooking } from "./booking-texts";
import { AlertsHint, alertsSample, alertsSteps, askAlerts, connectAlerts, useAlertsLine } from "./order-alerts";
import { orderPushKey } from "@/app/(site)/pedido/[id]/actions";
import { ORDER_PUSH } from "@/app/(site)/pedido/[id]/push-actions";
import { newKey, pendingKey, setPendingKey } from "./order-key";
import { placedOutcome, type PlacedOutcome } from "./placed-outcome";
import { PlacedView, type Placed, type SkipRef } from "./placed-view";
import { periodIssue, schedulePick } from "./schedule-pick";
import { savedCopy } from "@/components/pwa/saved-copy-store";
import { useNow } from "./use-now";
import { orderButtonLabel } from "@/lib/order-whatsapp";
import { WhatsAppIcon } from "@/components/site/icons";

/* ==========================================================================
   Sacola: itens, entrega/retirada, cupom, dados, pagamento, totais e
   "Enviar pedido pelo WhatsApp": o pedido entra no painel da loja e o WhatsApp da
   loja abre com a mensagem pronta (sem WhatsApp cadastrado, "Fazer pedido").
   ========================================================================== */

/** quanto a sacola segura aberta enquanto o pedido é enviado; internet muito lenta não prende ninguém */
const SEND_LOCK_MS = 20_000;
/** sem resposta da agenda nesse tempo, mostra "Tentar de novo" */
const AGENDA_TIMEOUT_MS = 15_000;
/** sacola aberta de um dia para o outro */
const DAY_GONE = "O dia que você escolheu já passou. Escolha outro.";

export function CartSheet() {
  const { cartOpen, closeCart, store } = useStorePage();
  const titleId = useId();
  // pedido sendo enviado: fechar agora esconderia a confirmação e o WhatsApp
  const [locked, setLocked] = useState(false);
  // na tela que pede para ativar os avisos, fechar segue para o pedido enviado e o WhatsApp da loja
  const skipRef = useRef<(() => void) | null>(null);
  return (
    <Sheet open={cartOpen} onClose={() => (skipRef.current ?? closeCart)()} onStep={() => Boolean(skipRef.current && (skipRef.current(), true))} labelledBy={titleId} size="md" busy={locked}>
      <CartBody titleId={titleId} key={store.id} locked={locked} onLock={setLocked} skipRef={skipRef} />
    </Sheet>
  );
}

const PAYMENTS: { id: PaymentMethod; label: string; icon: typeof QrCode }[] = [
  { id: "PIX", label: "Pix", icon: QrCode },
  { id: "CARD", label: "Cartão", icon: CreditCard },
  { id: "CASH", label: "Dinheiro", icon: Banknote },
];

/** O horário escolhido, por inteiro: "Qua, 30/12 · 11:00 às 12:00 · com Ana" */
function PickedSlot({ slot, tz, at, minutes, professional }: { slot: string | null; tz: StoreZone; at: number; minutes?: number; professional?: string | null }) {
  return (
    <p role="status" className="mt-3 flex items-center gap-2.5 rounded-[18px] bg-mint-soft px-3.5 py-3 text-[14px] font-semibold leading-snug text-ink tabular-nums">
      <CalendarCheck className="size-[18px] shrink-0 text-mint" strokeWidth={2.2} aria-hidden />
      {slotLine(slot, { now: new Date(at), tz, minutes, professional })}
    </p>
  );
}

function CartBody({ titleId, locked, onLock, skipRef }: { titleId: string; locked: boolean; onLock: (v: boolean) => void; skipRef: SkipRef }) {
  const ctx = useStorePage();
  const { store, lines, totals, mode, modes, customer, setCustomer, productsById, cartOpen } = ctx;
  const closeCart = () => {
    if (!locked) ctx.closeCart();
  };
  // a pessoa ainda vê a sacola? fechada ou desmontada, a confirmação do pedido sai num aviso
  const onScreen = useRef(false);
  useEffect(() => {
    onScreen.current = cartOpen;
    return () => {
      onScreen.current = false;
    };
  }, [cartOpen]);
  useEffect(() => () => onLock(false), [onLock]);
  // encomenda: maior prazo entre os itens da sacola
  const leadDays = orderLeadDays(lines.map((l) => ({ leadDays: productsById.get(l.productId)?.leadTimeDays })));
  const saved = useLocalStore(addressStore);
  const accountId = useAccountId();
  const showcase = useCity();
  const addressCity = useLocalStore(addressMetaStore).city;
  // sem rua não há endereço de outra cidade para avisar
  const streetCity = customer.address.trim() ? servedCityBySlug(addressCity) : null;
  const cityNote = deliveryCityNote(store, showcase, streetCity);
  // endereço antigo (só texto) vira a "rua" até o cliente separar as partes
  const parts: AddressParts = checkoutAddressParts(saved, customer);
  // rua digitada aqui é da cidade da loja; número, bairro e complemento não mudam de que cidade ela é
  const setPart = (k: keyof AddressParts, v: string) =>
    saveAddress({ ...parts, [k]: v }, accountId, k === "street" ? (servedCityByName(store.city, store.state)?.slug ?? "") : undefined);
  const [tried, setTried] = useState(false);
  // avisos do pedido, ligados no mesmo toque do envio
  const alertsRow = useAlertsLine();
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [placed, setPlaced] = useState<Placed | null>(null);
  const [changeText, setChangeText] = useState(() => centsToInput(customer.changeFor));
  // serviço: dia e período preferidos (opcional; a loja confirma com o cliente)
  const [slotDayPick, setSlotDayPick] = useState<string | null>(null);
  const [slotPeriod, setSlotPeriod] = useState<SlotPeriod>("ANY");
  // a hora de agora, e não só a de quando a sacola abriu: à meia-noite "Hoje" é outro dia, e o período que acabou
  // deixa de valer (o servidor confere no envio)
  const [openedAt] = useState(() => Date.now());
  const at = useNow() ?? openedAt;
  const today = slotDay(new Date(at), 0, store.tz);
  const slotChoices = useMemo(() => slotDays(new Date(`${today}T12:00:00Z`), store.tz), [today, store.tz]);
  // agenda do prestador: períodos fechados ou lotados (null = sem agenda ou ainda não carregou)
  const [agenda, setAgenda] = useState<DayAvailability[] | null>(null);
  // períodos que a loja fechou na Agenda, mesmo sem vagas contadas
  const [shut, setShut] = useState<readonly string[]>([]);
  // muda para buscar as vagas de novo (o servidor recusou: lotou, ou a loja mudou algo)
  const [agendaTick, setAgendaTick] = useState(0);
  // horário marcado: só os serviços com duração ocupam a agenda (a soma é o tempo do atendimento)
  // (porte grande, pelo longo: as opções escolhidas somam tempo)
  // pedido só de orçamento (projeto, laudo…): sem preço, não pergunta forma de pagamento
  const onlyQuote = quoteOnly(lines);
  // o que a loja ainda faz para fechar o total ("pesar"); null = o total já está certo
  const weigh = weighVerb(lines);
  // a escolha fica guardada no aparelho e vale para todas as lojas: aqui só conta se esta aceita.
  // Loja com uma forma só já vem marcada
  const { payment } = ctx;
  // loja com WhatsApp: o mesmo toque cria o pedido e abre o WhatsApp dela com a mensagem pronta
  const viaWhatsApp = Boolean(whatsappLink(store.whatsapp));
  const bookMinutes = bookingMinutes(lines.map((l) => ({ durationMin: l.durationMin, qty: l.qty, options: l.chosen, measure: l.measure })));
  // a página já sabe se a loja marca horário: sem piscar a agenda por período até a rota responder
  const [timeMode, setTimeMode] = useState(Boolean(store.timeBooking));
  const [timePros, setTimePros] = useState<TimePro[]>([]);
  /** a última lista que chegou, de qual busca e de qual profissional */
  const [timeData, setTimeData] = useState<{ req: string; pro: string | null; days: TimeDay[] } | null>(null);
  const [timePro, setTimePro] = useState<string | null>(null);
  const [timePick, setTimePick] = useState<string | null>(null);
  // a busca que falhou (rede, limite por minuto): vale só para ela, uma busca nova já começa limpa
  const agendaReq = `${store.slug}|${today}|${agendaTick}|${bookMinutes}|${timePro ?? ""}`;
  const [failedReq, setFailedReq] = useState<string | null>(null);
  const agendaFailed = failedReq === agendaReq;
  useEffect(() => {
    if (store.kind !== "service") return;
    let alive = true;
    const ctrl = new AbortController();
    const timeout = window.setTimeout(() => ctrl.abort(), AGENDA_TIMEOUT_MS);
    const q = bookMinutes > 0 ? `?min=${bookMinutes}${timePro ? `&pro=${encodeURIComponent(timePro)}` : ""}` : "";
    fetch(`/api/loja/${store.slug}/agenda${q}`, { cache: "no-store", signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { agenda?: boolean; mode?: string; pros?: TimePro[]; days?: (DayAvailability & TimeDay)[]; closed?: string[] } | null) => {
        if (!alive) return;
        if (!d) return setFailedReq(agendaReq);
        const time = d.mode === "time";
        const pros = time && Array.isArray(d.pros) ? d.pros : [];
        setTimeMode(time);
        setTimePros(pros);
        // a profissional escolhida saiu da agenda da loja: volta para "Sem preferência" e busca de novo
        if (timePro && !pros.some((p) => p.id === timePro)) {
          setTimePro(null);
          return;
        }
        setTimeData(time ? { req: agendaReq, pro: timePro, days: d.agenda && Array.isArray(d.days) ? d.days : [] } : null);
        setAgenda(!time && d.agenda && Array.isArray(d.days) ? d.days : null);
        setShut(Array.isArray(d.closed) ? d.closed : []);
      })
      // sem rede: com horário marcado, o seletor oferece tentar de novo; por período, fica livre e o
      // servidor confere no envio
      .catch(() => {
        if (alive) setFailedReq(agendaReq);
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      alive = false;
      window.clearTimeout(timeout);
      ctrl.abort();
    };
  }, [store.kind, store.slug, agendaReq, bookMinutes, timePro]);
  // trocou de profissional: os horários da outra não valem. Ficam na tela, sem toque, até chegarem os novos
  const timeDays = timeData && timeData.pro === timePro ? timeData.days : null;
  const timeShown = agendaFailed ? timeDays : (timeData?.days ?? null);
  // a sacola tem serviço com duração e a loja marca horário: o horário é obrigatório
  const useTime = store.kind === "service" && timeMode && bookMinutes > 0;
  const alertsFor = { mode, service: store.kind === "service", booked: useTime };
  const timeOk = Boolean(slotDayPick && timePick && timeDays?.find((d) => d.day === slotDayPick)?.times.includes(timePick));
  const timeFull = useTime && Array.isArray(timeDays) && timeDays.length > 0 && timeDays.every((d) => d.times.length === 0);
  // os horários são os da profissional escolhida: se ela está lotada, outra ainda pode ter vaga
  const canSwitchPro = Boolean(timePro) && timePros.length > 1;
  // mais tempo do que cabe num turno da loja: nenhum dia vai ter horário, e o motivo é outro
  const timeLong = useTime && bookingTooLong(bookMinutes, store.openingHours);
  const timeFullText = timeLong
    ? `Esse atendimento leva ${durationText(bookMinutes).replace("≈ ", "cerca de ")}, mais do que a loja atende num turno. Tire algum item ou combine pelo WhatsApp.`
    : canSwitchPro
      ? "Sem horário livre com essa pessoa nos próximos dias. Escolha outra ou “Sem preferência”."
      : "Não há horário livre nos próximos dias. Fale com a loja pelo WhatsApp.";
  // "Hoje, Manhã" depois do meio-dia: o período já passou
  const slotState = (day: string, period: SlotPeriod) =>
    periodOver(day, period, new Date(at), store.tz) ? "past" : shut.includes(`${day}|${period}`) ? "closed" : (agenda?.find((d) => d.day === day)?.periods[period] ?? "free");
  const dayOpen = (day: string) => SLOT_PERIODS.some((p) => slotState(day, p.id) === "free");
  // nenhuma vaga nos próximos dias
  const agendaFull = Boolean(agenda) && !slotChoices.some((d) => dayOpen(d.day));
  // o período escolhido lotou ou a loja não atende: a escolha não vai no pedido
  const slotOk = slotDayPick ? slotState(slotDayPick, slotPeriod) === "free" : true;
  // o dia escolhido virou ontem: avisa e pede outro, em vez de mandar o pedido sem preferência
  const slotIssue = periodIssue({ onScreen: store.kind === "service" && !useTime, day: slotDayPick, today, free: slotOk });
  const dayGone = slotIssue === "gone";
  // loja fechada (pelo horário) que aceita agendar: o cliente escolhe um horário em que ela abre.
  // Se ela abrir com a sacola na tela, a escolha feita continua valendo até o cliente trocar.
  const paused = !store.acceptingOrders;
  const closedNow = closedByHours(store);
  const agendable = !onlyQuote && !paused && canSchedule({ kind: store.kind, acceptsScheduled: Boolean(store.acceptsScheduled), hasMadeToOrder: leadDays !== null });
  const scheduleChoices = agendable && (closedNow || timePick) ? scheduleDays(store.openingHours, new Date(at), (when) => lines.every((l) => onSaleAt(l.windows, when, store.tz)), store.tz) : [];
  const scheduling = scheduleChoices.length > 0;
  const { shown: scheduleDay, ok: scheduleOk } = schedulePick(scheduleChoices, slotDayPick, timePick);
  const scheduledSlot = scheduleOk ? `${slotDayPick}|${timePick}` : null;
  const preferredSlot =
    store.kind !== "service"
      ? scheduledSlot
      : useTime
        ? timeOk
          ? `${slotDayPick}|${timePick}`
          : null
        : slotDayPick && slotOk
          ? `${slotDayPick}|${slotPeriod}`
          : null;
  // promoção do dia: vale pelo dia e hora do pedido. Sem a sacola aberta, volta a valer a hora de agora
  const { setDealSlot } = ctx;
  useEffect(() => {
    setDealSlot(preferredSlot);
    return () => setDealSlot(null);
  }, [preferredSlot, setDealSlot]);
  // horário livre, no local e com preço: entra confirmado, sem esperar a loja (o servidor confere no envio)
  const confirms = bagConfirms({ auto: store.autoBooking, timed: useTime, mode, leadDays, lines });
  const timeProName = useTime && timePro ? (timePros.find((p) => p.id === timePro)?.name ?? null) : null;
  const pending = lines.find((l) => l.needsAnswers);
  // sabor, cor… que a loja não teria como adivinhar
  const undecided = lines.find((l) => l.needsChoice);
  // a escolha obrigatória acabou com o item já na sacola
  const outOf = lines.find((l) => l.needsOptions);
  // a loja trocou "por unidade" por kg (ou o contrário): a quantidade que aparece não foi o cliente que escolheu
  const unsure = lines.find((l) => l.needsAmount);
  // fora do dia ou horário de venda (agendando, o seletor já só mostra horas em que todos são vendidos)
  const offSale = scheduling ? undefined : lines.find((l) => productsById.get(l.productId)?.offHours);
  // promoção "compre e leve": em cada item levado, por quanto ele sai
  const marks = giftMarks(ctx.deals, lines, totals);
  const bodyRef = useRef<HTMLDivElement>(null);
  // nada com preço na sacola: cupom e prêmio não têm o que descontar, então nem aparecem nem vão no pedido
  const unpriced = nothingPriced(lines);
  const rewardApplied = ctx.reward.applied && !unpriced;

  const checkout = () =>
    validateCheckout({
      lines,
      modes,
      mode,
      name: customer.name,
      phone: customer.phone,
      // a rua vem do campo Rua: número ou complemento sozinhos não são endereço
      address: streetOk(parts.street) ? customer.address : "",
      // "Outro bairro (digitar)" vale; fora da lista só não vale na loja que entrega só nos bairros dela
      neighborhood: checkoutNeighborhood(parts.neighborhood, store.cityNeighborhoods, store.deliveryZones.length > 0 && store.deliveryZonesOnly),
      neighborhoods: store.cityNeighborhoods,
      served: ctx.deliveryServed,
      payment: onlyQuote ? null : payment,
      changeFor: !onlyQuote && payment === "CASH" ? customer.changeFor : null,
      total: totals.total,
    });
  const issues = checkout();
  // vermelho nos campos só depois de tentar enviar
  const errors: CheckoutErrors = tried ? issues : {};
  // encomenda (todos os itens) entra mesmo com a loja fechada: ela confirma quando abrir
  const noDays = neverOpens(store.openingHours);
  const onlyMadeToOrder = !noDays && allMadeToOrder(lines.map((l) => ({ leadDays: productsById.get(l.productId)?.leadTimeDays })));
  // horário marcado também entra com a loja fechada: o horário é para depois; e o pedido só de orçamento
  const closed = closedNow && !onlyMadeToOrder && !useTime && !onlyQuote && !scheduling;

  const sendLabel = orderButtonLabel({ sending: false, paused: false, closed: false, onlyQuote, viaWhatsApp, openLabel: "", scheduled: scheduling, confirms });

  // horário: conferido à parte da validação (as mesmas condições valem no envio)
  const noTime = useTime && !timeOk;
  const noSchedule = scheduling && !scheduleOk;
  const noPeriod = Boolean(agenda) && !slotDayPick;
  const badPeriod = slotIssue !== null;
  // agenda sem nenhuma vaga: não há o que escolher (o próprio bloco explica)
  const slotGap = timeSlotGap({ noTime, full: timeFull, tooLong: timeLong, canSwitch: canSwitchPro }) || noSchedule || (noPeriod && !agendaFull) || badPeriod;
  const gaps: Partial<Record<CheckoutGap, unknown>> = { ...issues, slot: slotGap };
  const filled: Partial<Record<CheckoutGap, boolean>> = {
    name: Boolean(customer.name.trim()),
    phone: Boolean(customer.phone.trim()),
    address: Boolean(parts.street.trim()),
    neighborhood: Boolean(parts.neighborhood.trim()),
    slot: badPeriod,
  };
  // "Falta: seu nome e WhatsApp", acima do botão; só quando a loja pode receber o pedido
  const gapText = closed || paused || sending ? null : checkoutGapText(gaps, filled, store.kind === "service");

  /** Rola até o campo e põe o cursor nele (envio com erro e a linha "Falta: …") */
  function goToField(field: CheckoutGap) {
    const el = bodyRef.current?.querySelector<HTMLElement>(`[data-field="${field}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    // o campo de texto vem antes: em "Outro bairro" ele fica depois da lista
    (el?.querySelector<HTMLElement>("input:not([disabled])") ?? el?.querySelector<HTMLElement>("select, button:not([disabled])"))?.focus({ preventScroll: true });
  }
  const goToGap = () => {
    const first = [...CHECKOUT_FIELDS, "slot" as const].find((k) => gaps[k]);
    if (first) goToField(first);
  };

  /** funil do primeiro pedido (admin): onde o envio travou */
  const blocked = (reason: BlockReason) => track({ storeId: store.id, type: "CHECKOUT_BLOCK", source: store.source, refId: reason });
  // loja fechada desliga o botão de enviar (send() nem roda): a trava conta quando a sacola com
  // itens aparece com a loja fechada. A rota conta 1 por pessoa e loja a cada 30 min.
  const hasLines = lines.length > 0;
  useEffect(() => {
    if (closed && hasLines) track({ storeId: store.id, type: "CHECKOUT_BLOCK", source: store.source, refId: "fechada" });
  }, [closed, hasLines, store.id, store.source]);

  async function send() {
    if (sending) return;
    setTried(true);
    track({ storeId: store.id, type: "CHECKOUT_TRY", source: store.source });
    const errs = checkout();
    const first = CHECKOUT_FIELDS.find((k) => errs[k]);
    if (first) {
      blocked(`campo:${first}`);
      goToField(first);
      // o texto fica no fim de uma lista comprida, fora da tela
      if (first === "items") toast.error(errs.items!);
      return;
    }
    // cupom de uso único sem conta: avisa aqui em vez de o servidor recusar o pedido
    if (totals.coupon?.needsLogin && !rewardApplied) {
      bodyRef.current?.querySelector<HTMLElement>('[data-field="coupon"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error(`${totals.coupon.reason ?? "Este cupom vale uma vez por cliente. Entre na sua conta para usar."} Ou tire o cupom.`);
      blocked("cupom");
      return;
    }
    // cupom de uso único que a pessoa já usou aqui: o servidor recusaria o pedido inteiro
    if (totals.coupon?.used && !rewardApplied) {
      bodyRef.current?.querySelector<HTMLElement>('[data-field="coupon"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error(`${totals.coupon.reason} Tire o cupom para enviar.`);
      blocked("cupom");
      return;
    }
    // boas-vindas para quem já comprou: o servidor recusaria o pedido inteiro
    if (totals.coupon?.notFirst && !rewardApplied) {
      bodyRef.current?.querySelector<HTMLElement>('[data-field="coupon"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error(`${FIRST_ORDER_ONLY_MESSAGE} Tire o cupom para enviar.`);
      blocked("cupom");
      return;
    }
    if (pending) {
      bodyRef.current?.querySelector<HTMLElement>('[data-field="items"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error(`Responda as perguntas de ${pending.name} antes de enviar.`);
      blocked("perguntas");
      return;
    }
    if (outOf) {
      const items = bodyRef.current?.querySelector<HTMLElement>('[data-field="items"]');
      (items?.querySelector<HTMLElement>("[data-choice]") ?? items)?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error(`${outOf.needsOptions}. Escolha de novo em ${outOf.name} para enviar.`);
      blocked("perguntas");
      return;
    }
    if (unsure) {
      const items = bodyRef.current?.querySelector<HTMLElement>('[data-field="items"]');
      (items?.querySelector<HTMLElement>("[data-amount]") ?? items)?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error(`${unsure.name} mudou na loja. Confira a quantidade antes de enviar.`);
      blocked("perguntas");
      return;
    }
    if (undecided) {
      const items = bodyRef.current?.querySelector<HTMLElement>('[data-field="items"]');
      (items?.querySelector<HTMLElement>("[data-choice]") ?? items)?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error(`Falta uma escolha em ${undecided.name}: ${undecided.needsChoice}`);
      blocked("perguntas");
      return;
    }
    if (offSale) {
      bodyRef.current?.querySelector<HTMLElement>('[data-field="items"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error(`${offSale.name}: a loja só vende ${saleText(offSale.windows)}. Tire da sacola para enviar agora.`);
      blocked("horario");
      return;
    }
    // horário marcado: sem dia e hora o pedido não entra
    if (noTime) {
      bodyRef.current?.querySelector<HTMLElement>('[data-field="slot"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error(
        timeFull || timeLong
          ? timeFullText
          : timeDays === null
            ? agendaFailed
              ? "Não deu para buscar os horários. Toque em “Tentar de novo” e escolha um."
              : "Ainda estamos buscando os horários livres. Só um instante."
            : "Escolha o dia e o horário do atendimento.",
      );
      blocked("horario");
      return;
    }
    if (noSchedule) {
      bodyRef.current?.querySelector<HTMLElement>('[data-field="slot"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error("Escolha o horário do pedido.");
      blocked("horario");
      return;
    }
    // loja com agenda: o dia e o período entram na contagem das vagas, então são obrigatórios
    if (noPeriod) {
      bodyRef.current?.querySelector<HTMLElement>('[data-field="slot"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error(agendaFull ? "A agenda da loja está cheia nos próximos dias. Fale com a loja pelo WhatsApp." : "Escolha o dia e o período do atendimento.");
      blocked("horario");
      return;
    }
    if (badPeriod) {
      bodyRef.current?.querySelector<HTMLElement>('[data-field="slot"]')?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.error(dayGone ? DAY_GONE : "Esse período não está disponível. Escolha outro dia ou horário.");
      blocked("horario");
      return;
    }
    if (paused) {
      toast.error("A loja pausou os pedidos pelo app por enquanto.");
      blocked("pausada");
      // o lojista pode ter voltado antes da hora (ou a pausa não tem hora): confere, e o próximo toque já envia
      if (savedCopy() === null) router.refresh();
      return;
    }
    if (closed) {
      toast.error(`A loja está fechada agora. ${store.openLabel}. Seu carrinho fica guardado.`);
      blocked("fechada");
      return;
    }
    // mesma chave enquanto o servidor não confirmar: dois toques, ou o app fechado no meio do envio = um pedido
    const idemKey = pendingKey(store.id) || newKey();
    setPendingKey(store.id, idemKey);
    // a promoção do dia não soma com cupom: ele fica na sacola para outro pedido
    const sentCoupon = totals.deal ? null : couponToSend(ctx.cart?.coupon, { rewardApplied, unpriced });
    // a mensagem usa os itens como estão agora (antes de limpar a sacola)
    const paid = onlyQuote ? null : payment;
    const draft = { lines, totals, mode, payment: paid, changeFor: paid === "CASH" ? customer.changeFor : null };
    // pedido criado: mostra a confirmação aqui ou, com a sacola já fechada, num aviso com o link
    const confirmPlaced = (p: Placed & { outcome: PlacedOutcome }) => {
      if (onScreen.current) return setPlaced(p);
      if (p.outcome.live) toast.success(p.outcome.toast, { href: p.href, label: "Acompanhar pedido" });
      else toast(p.outcome.toast, "info", { href: p.href, label: "Ver pedido" });
    };
    // a pergunta do navegador só sai dentro do toque; o envio segue ao lado, sem esperar a resposta
    const answer = alertsRow ? askAlerts(idemKey) : null;
    let reloading = false;
    setSending(true);
    onLock(true);
    const slow = window.setTimeout(() => {
      onLock(false);
      if (onScreen.current) toast("A internet está lenta, mas seu pedido continua sendo enviado. Se fechar a sacola, avisamos por aqui quando ele chegar.");
    }, SEND_LOCK_MS);
    try {
      const res = await placeOrder({
        idemKey,
        storeId: store.id,
        lines: lines.map((l) => ({ productId: l.productId, qty: l.qty, note: l.note, options: l.options ?? [], ...(l.measure ? { amount: l.measure.asked, unit: l.measure.unit } : {}), ...(l.answers ? { answers: l.answers } : {}), ...(l.steps ? { steps: l.steps } : {}) })),
        mode,
        coupon: sentCoupon,
        useReward: rewardApplied,
        neighborhood: mode === "DELIVERY" ? parts.neighborhood : "",
        customer: { name: customer.name, phone: customer.phone, address: customer.address, reference: customer.reference },
        payment: paid,
        changeFor: draft.changeFor,
        expectedTotal: totals.total,
        ...(useTime ? { expectedMinutes: bookMinutes } : {}),
        ...(lines.some((l) => l.monthly) ? { expectedVisits: lines.reduce((n, l) => n + (l.monthly?.visits ?? 0), 0) } : {}),
        preferredSlot,
        professionalId: useTime ? timePro : null,
        // com conta, o endereço da entrega fica guardado na conta (endereços salvos)
        ...(mode === "DELIVERY" && accountId ? { addressParts: { street: parts.street, number: parts.number, neighborhood: parts.neighborhood, reference: parts.reference } } : {}),
      });
      if (!res.ok) {
        blocked("recusado");
        // chave de outra conta (entrou/saiu no meio): a próxima tentativa usa uma nova
        if (res.message === "Pedido inválido.") setPendingKey(store.id, null);
        // boas-vindas recusado pelo servidor (ex.: o WhatsApp já tem pedido na loja, e a vitrine só
        // conhece a conta): tira o cupom para o total ficar certo, em vez de ele seguir "valendo"
        if (res.message.startsWith(FIRST_ORDER_ONLY_MESSAGE)) {
          ctx.removeCoupon();
          toast.error(`${FIRST_ORDER_ONLY_MESSAGE} Tiramos o cupom da sacola: confira o total e envie de novo.`);
        } else toast.error(res.message);
        // a recusa pode vir de algo que mudou na loja (vaga que lotou, pergunta nova): busca de novo
        setAgendaTick((t) => t + 1);
        router.refresh();
        return;
      }
      setPendingKey(store.id, null);
      if (mode === "DELIVERY" && accountId) addressMetaStore.set((m) => ({ ...m, owner: accountId }));
      rememberOrder({
        id: res.orderId,
        token: res.token,
        number: res.number,
        storeName: store.name,
        storeSlug: store.slug,
        total: res.total,
        estimate: draft.totals.estimate,
        tz: store.tz,
        ...(isTimedSlot(preferredSlot) && !res.changed ? { scheduledFor: slotInstant(preferredSlot, store.tz)!.getTime() } : {}),
        // a conta é a que o servidor gravou: a sessão da página aberta pode ter vencido
        ...(res.linked ? { account: accountId ?? "conta" } : {}),
      });
      const href = trackingHref({ id: res.orderId, token: res.token });
      // sem conta: a tela do pedido enviado convida a criar uma
      const order = { id: res.orderId, token: res.token };
      const guest = res.linked || accountId || store.loggedIn ? null : order;
      // o primeiro envio pode ter chegado (a resposta se perdeu), a sacola pode ter mudado depois e a loja pode já
      // ter aceitado ou cancelado: a tela diz o que aconteceu com o pedido que ela recebeu
      const booked = useTime && preferredSlot && !res.changed ? preferredSlot : null;
      const outcome = placedOutcome({
        status: res.status,
        changed: res.changed,
        auto: res.auto,
        when: booked && slotText(booked, undefined, { professional: timeProName, tz: store.tz }),
        storeName: store.name,
        number: orderNumber(res.number),
      });
      const sample = alertsSample(alertsFor);
      const alerts = answer && outcome.live ? connectAlerts({ answer, order, pushKey: orderPushKey, actions: ORDER_PUSH }) : null;
      const bookedTexts = booked && outcome.live ? placedBooking({ slot: booked, hours: store.changeHours, confirmed: !outcome.waiting, tz: store.tz }) : undefined;
      if (!outcome.openWhatsApp) {
        confirmPlaced({ number: res.number, href, order, guest, alerts, sample, linked: res.linked, whatsapp: null, outcome, booked: bookedTexts });
        if (!outcome.keepBag) ctx.clearSent(ctx.cart && { ...ctx.cart, coupon: sentCoupon });
        return;
      }
      const message = buildOrderMessage({
        storeName: store.name,
        lines: draft.lines.map((l) => ({ ...l, chosen: sayAxes(productsById.get(l.productId)?.options, l.chosen) })),
        totals: draft.totals,
        mode: draft.mode,
        customer: { name: customer.name, address: customer.address, city: sentCity(store, showcase, streetCity), reference: customer.reference },
        payment: draft.payment,
        changeFor: draft.changeFor,
        storeClosed: closedNow,
        preferredSlot,
        slotExtra: useTime ? { minutes: bookMinutes, professional: timeProName } : undefined,
        placed: { number: orderNumber(res.number), url: `${window.location.origin}${href}`, panelUrl: `${window.location.origin}/painel/pedidos` },
        kind: store.kind,
        serviceKind: store.serviceKind,
        tz: store.tz,
      });
      confirmPlaced({ number: res.number, href, order, guest, alerts, sample, linked: res.linked, whatsapp: whatsappLink(store.whatsapp, message), outcome, booked: bookedTexts, autoOpen: true, scheduledWhen: slotText(scheduledSlot, undefined, { tz: store.tz }) || undefined });
      // `ctx` é o do momento do envio: o que a pessoa pôs na sacola depois continua lá
      ctx.clearSent(ctx.cart && { ...ctx.cart, coupon: sentCoupon });
    } catch (e) {
      // versão nova no ar: recarrega e a sacola abre de novo sozinha (os itens e a chave do envio ficam no aparelho)
      reloading = reloadIfNewVersion(e, onScreen.current ? CART_OPEN_PARAM : undefined);
      if (!reloading) toast.error(`Sem conexão: o pedido ainda não foi enviado. Sua sacola está guardada. Quando a internet voltar, toque em “${sendLabel}” de novo.`);
    } finally {
      window.clearTimeout(slow);
      if (!reloading) {
        onLock(false);
        setSending(false);
      }
    }
  }

  // o envio com os itens da última tela: ver submit()
  const sendNow = useRef(send);
  useLayoutEffect(() => {
    sendNow.current = send;
  });

  /** Observação digitada sem tocar em "Salvar" entra no pedido: guarda antes e envia com ela. */
  function submit() {
    const open = bodyRef.current?.querySelectorAll<HTMLFormElement>("form[data-note]") ?? [];
    if (open.length > 0 && !sending) flushSync(() => open.forEach((f) => f.requestSubmit()));
    void sendNow.current();
  }

  if (placed) return <PlacedView titleId={titleId} placed={placed} skipRef={skipRef} onBack={() => setPlaced(null)} />;

  if (!lines.length) {
    return (
      <>
        <SheetHeader title="Sua sacola" titleId={titleId} eyebrow={store.name} onClose={closeCart} />
        <div className="grid justify-items-center gap-2 px-6 pb-8 pt-8 sm:pb-10 sm:pt-10 text-center">
          <span className="relative mb-2 grid size-16 sm:size-20 place-items-center rounded-full bg-sunken">
            <ShoppingBag className="size-9 text-fg-3" strokeWidth={2} />
            <i className="absolute -right-1 -top-1 grid size-7 place-items-center rounded-full bg-coral text-[12.5px] sm:text-[13px] font-bold text-white">0</i>
          </span>
          <p className="text-[16px] sm:text-[18px] font-semibold text-ink">Sua sacola está vazia</p>
          <p className="max-w-[280px] text-[13px] sm:text-[14px] text-fg-2">{emptyBagHint(store.kind)}</p>
          <button
            type="button"
            onClick={closeCart}
            className="mt-4 h-11 rounded-[8px] px-6 text-[14px] font-semibold bg-ink text-on-ink transition-colors hover:bg-ink/90"
          >
            Ver {catalogWord(store.kind)}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <SheetHeader title={onlyQuote ? "Pedido de orçamento" : "Sua sacola"} titleId={titleId} eyebrow={store.name} onClose={closeCart} busy={locked} />
      <div ref={bodyRef} className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5 sm:px-5 sm:pb-6">
        {closed && (
          <p className="mt-4 flex items-start gap-2.5 rounded-[14px] bg-lavender-soft p-3 sm:p-3.5 text-[12.5px] sm:text-[13.5px] leading-snug text-fg">
            <Moon className="mt-px size-4 shrink-0 text-lavender" />
            <span>
              <b className="font-semibold text-ink">Loja fechada agora.</b> {store.openLabel}. Monte a sacola e envie quando ela
              abrir: o carrinho fica guardado.
              {leadDays && !noDays && " Itens sob encomenda podem ir agora: tire os de pronta entrega e envie só a encomenda."}
            </span>
          </p>
        )}

        {closedNow && !closed && !paused && (
          <p className="mt-4 flex items-start gap-2.5 rounded-[14px] bg-lavender-soft p-3 sm:p-3.5 text-[12.5px] sm:text-[13.5px] leading-snug text-fg">
            <Moon className="mt-px size-4 shrink-0 text-lavender" />
            {onlyQuote ? (
              <span>
                <b className="font-semibold text-ink">Loja fechada agora, mas o orçamento pode ir.</b> Envie agora: a loja responde
                quando abrir ({store.openLabel.toLowerCase()}).
              </span>
            ) : scheduling ? (
              <span>
                <b className="font-semibold text-ink">Loja fechada agora, mas você já pode agendar.</b> Escolha o horário e envie: a
                loja confirma quando abrir ({store.openLabel.toLowerCase()}).
              </span>
            ) : useTime ? (
              <span>
                <b className="font-semibold text-ink">Loja fechada agora, mas dá para marcar.</b>{" "}
                {confirms
                  ? "Escolha o dia e o horário: a confirmação sai na hora."
                  : `Escolha o dia e o horário e envie: a loja confirma quando abrir (${store.openLabel.toLowerCase()}).`}
              </span>
            ) : (
              <span>
                <b className="font-semibold text-ink">Loja fechada agora, mas encomenda pode.</b> Envie agora: a loja confirma o prazo
                quando abrir ({store.openLabel.toLowerCase()}).
              </span>
            )}
          </p>
        )}

        {paused && (
          <p className="mt-4 flex items-start gap-2.5 rounded-[14px] bg-amber-soft p-3 sm:p-3.5 text-[12.5px] sm:text-[13.5px] leading-snug text-fg">
            <PauseCircle className="mt-px size-4 shrink-0 text-amber-deep" />
            <span>
              <b className="font-semibold text-ink">Pedidos pausados</b> — {store.name} pausou os pedidos pelo app por agora
              {store.pausedLabel ? ` (${store.pausedLabel})` : ""}. Você pode montar a sacola e enviar quando voltar.
            </span>
          </p>
        )}

        {/* ITENS */}
        <Block field="items" error={issues.items}>
          {/* enviando: os itens ficam como foram no pedido (mudar agora não chegaria à loja) */}
          <fieldset disabled={sending} className="min-w-0">
            <ul className="divide-y divide-line">
              {lines.map((l) => (
                <CartLineRow
                  notePlaceholder={notePlaceholder(store.kind, true, store.sweets)}
                  single={store.kind === "service"}
                  key={l.key}
                  line={l}
                  product={productsById.get(l.productId)}
                  maxQty={lineMaxQty(lines, l, productsById.get(l.productId))}
                  color={store.brandColor}
                  onQty={(q) => ctx.setQty(l.key, q)}
                  onAmount={(a) => ctx.setAmount(l.key, a)}
                  onEdit={() => ctx.openEdit(l.key)}
                  mark={marks.get(l.key)}
                  onNote={(n) => ctx.setNote(l.key, n)}
                  onAnswer={() => {
                    // tira o item sem resposta e abre a ficha para o cliente responder
                    ctx.setQty(l.key, 0);
                    ctx.closeCart();
                    ctx.openProduct(l.productId);
                  }}
                />
              ))}
            </ul>
          </fieldset>
          <button
            type="button"
            onClick={closeCart}
            disabled={locked}
            className="hit relative mt-1 inline-flex h-9 sm:h-10 items-center gap-1.5 px-0.5 text-[13px] sm:text-[14px] font-semibold text-coral hover:underline disabled:opacity-40"
          >
            <Plus className="size-4" /> Adicionar mais itens
          </button>
          {/* perto dos itens e do "Adicionar", onde dá para resolver */}
          <DealHint confirm className="mt-1.5" />
        </Block>

        {/* loja fechada: a sacola fica guardada e o checkout só aparece quando ela abrir */}
        {closed ? (
          <div className="mt-5 sm:mt-6 rounded-[18px] bg-card p-3 sm:p-4 shadow-float">
            <p className="text-[14px] sm:text-[15px] font-semibold text-ink">Sua sacola está guardada</p>
            <p className="mt-1 text-[12.5px] sm:text-[13.5px] leading-relaxed text-fg-2">
              Os itens ficam salvos neste aparelho. Quando a loja abrir ({store.openLabel.toLowerCase()}), volte aqui para
              escolher entrega, cupom e pagamento e enviar o pedido.
            </p>
          </div>
        ) : (
          <>
        {/* PEDIDO AGENDADO */}
        {scheduleDay && (
          <Block field="slot" title="Para quando?" hint={mode === "DELIVERY" ? "Horário para a loja entregar." : "Horário para o pedido ficar pronto."}>
            <TimeSlotPicker
              purpose="pedido"
              pros={[]}
              pro={null}
              onPro={() => undefined}
              today={today}
              days={scheduleChoices}
              day={scheduleDay.day}
              onDay={(d) => {
                setSlotDayPick(d);
                setTimePick(null);
              }}
              time={scheduleOk ? timePick : null}
              onTime={(t, d) => {
                setSlotDayPick(d);
                setTimePick(t);
              }}
            />
            {scheduledSlot && <PickedSlot slot={scheduledSlot} tz={store.tz} at={at} />}
            <DealSlotNote />
            {!closedNow && (
              <button type="button" onClick={() => setTimePick(null)} className="hit relative mt-2 inline-flex h-9 sm:h-10 items-center text-[13px] sm:text-[14px] font-semibold text-coral hover:underline">
                A loja já abriu: pedir para agora
              </button>
            )}
          </Block>
        )}

        {/* ENTREGA / RETIRADA */}
        <Block title={store.kind === "service" ? "Onde vai ser o atendimento?" : "Como você quer receber?"} field="mode" error={errors.mode}>
          {modes.length ? (
            <div className={cn("grid gap-2", modes.length > 1 && "grid-cols-2")} role="radiogroup" aria-label={store.kind === "service" ? "Onde vai ser o atendimento" : "Entrega ou retirada"}>
              {modes.map((m) => (
                <ModeCard key={m} m={m} active={mode === m} onSelect={() => ctx.setMode(m)} leadDays={leadDays} />
              ))}
            </div>
          ) : (
            <p className="rounded-[14px] bg-sunken p-3 sm:p-3.5 text-[12.5px] sm:text-[13.5px] text-fg-2">{store.kind === "service" ? "Combine com a loja onde vai ser o atendimento." : "Combine a entrega ou retirada direto com a loja."}</p>
          )}
        </Block>

        {/* DADOS */}
        <Block title={mode === "DELIVERY" ? "Seus dados e endereço" : "Seus dados"} tag={checkoutDataTag(issues, filled)}>
          <div className="grid gap-3">
            <TextField
              field="name"
              label="Seu nome"
              value={customer.name}
              onChange={(v) => setCustomer({ name: v })}
              placeholder="Como devemos te chamar?"
              autoComplete="name"
              error={errors.name}
              maxLength={80}
            />
            <TextField
              field="phone"
              label="Seu WhatsApp"
              value={customer.phone}
              onChange={(v) => setCustomer({ phone: v.replace(/[^\d()\s+-]/g, "").slice(0, 20) })}
              placeholder="(18) 99876-5432"
              autoComplete="tel-national"
              inputMode="tel"
              error={errors.phone}
              maxLength={20}
            />
            {mode === "DELIVERY" && (
              <>
                <p className={cn("flex items-start gap-2 text-[12.5px] sm:text-[13px] leading-snug", cityNote.warn ? "rounded-[14px] bg-amber-soft p-3 text-fg" : "text-fg-2")}>
                  <MapPin className={cn("mt-px size-4 shrink-0", cityNote.warn && "text-amber-deep")} aria-hidden />
                  <span>{cityNote.text}</span>
                </p>
                <div className="grid grid-cols-[minmax(0,1fr)_96px] items-start gap-2.5">
                  <TextField
                    field="address"
                    label="Rua"
                    value={parts.street}
                    onChange={(v) => setPart("street", v)}
                    placeholder="Ex.: Rua Tiradentes"
                    autoComplete="address-line1"
                    error={errors.address}
                    maxLength={120}
                  />
                  <TextField
                    field="number"
                    label="Número"
                    value={parts.number}
                    onChange={(v) => setPart("number", v)}
                    placeholder="s/n"
                    maxLength={12}
                  />
                </div>
                <NeighborhoodField value={parts.neighborhood} onChange={(v) => setPart("neighborhood", v)} error={errors.neighborhood} />
                <TextField
                  field="reference"
                  label="Complemento / referência (opcional)"
                  value={parts.reference}
                  onChange={(v) => setPart("reference", v)}
                  placeholder="Ex.: casa azul, próximo à praça"
                  maxLength={140}
                />
              </>
            )}
            <p className="text-[12px] sm:text-[12.5px] text-fg-2">{keptDataText(Boolean(accountId), mode)}</p>
          </div>
        </Block>

        {/* CUPOM */}
        {!unpriced && (
          <>
            <LoyaltyBlock />
            <CouponBlock />
          </>
        )}

        {/* SERVIÇO: HORÁRIO MARCADO */}
        {useTime && (
          <Block
            field="slot"
            title={bagSlotText(lines, true)}
            hint={timeFull || timeLong ? undefined : `Leva ${durationText(bookMinutes).replace("≈ ", "cerca de ")}. Toque num dia com ponto verde.`}
          >
            <TimeSlotPicker
              pros={timePros}
              pro={timePro}
              onPro={(id) => {
                setTimePro(id);
                setTimePick(null);
              }}
              days={timeShown}
              day={slotDayPick}
              onDay={(d) => {
                setSlotDayPick(d);
                setTimePick(null);
              }}
              time={timePick}
              onTime={(t, d) => {
                setSlotDayPick(d);
                setTimePick(t);
              }}
              today={today}
              busy={timeData !== null && timeData.req !== agendaReq && !agendaFailed}
              failed={agendaFailed}
              onRetry={() => setAgendaTick((t) => t + 1)}
              full={
                <>
                  {/* o botão já diz para falar com a loja */}
                  <p>{timeLong || !viaWhatsApp ? timeFullText : "Não há horário livre nos próximos dias."}</p>
                  {viaWhatsApp && (
                    <a href={whatsappLink(store.whatsapp)!} target="_blank" rel="noopener noreferrer" className={buttonClass("ink", "md", "hit relative")}>
                      <WhatsAppIcon className="size-4" /> Falar com a loja
                    </a>
                  )}
                </>
              }
            />
            {/* loja que não ligou nada na agenda: nada muda na sacola dela */}
            {timeOk && <PickedSlot slot={preferredSlot} tz={store.tz} at={at} minutes={bookMinutes} professional={timeProName} />}
            <DealSlotNote />
            {(store.autoBooking || store.changeHours) && !timeFull && !timeLong && (
              <p className={cn("flex items-start gap-2 text-[12.5px] sm:text-[13px] leading-snug text-fg-2", timeOk ? "mt-2 px-1" : "mt-3")}>
                {!timeOk && <CalendarCheck className={cn("mt-px size-4 shrink-0", confirms ? "text-mint" : "text-fg-3")} strokeWidth={2.2} aria-hidden />}
                <span>
                  <b className="font-semibold text-ink">{confirms ? "Confirma na hora." : "A loja confirma com você."}</b>{" "}
                  {changeRuleText({ hours: store.changeHours, slot: timeOk ? preferredSlot : null, tz: store.tz }, new Date(at))}
                </span>
              </p>
            )}
          </Block>
        )}

        {/* SERVIÇO: QUANDO PREFERE (também na loja com horário marcado, se nada na sacola tem duração) */}
        {store.kind === "service" && !useTime && (
          <Block
            field="slot"
            error={dayGone ? DAY_GONE : undefined}
            title={bagSlotText(lines, false)}
            hint={
              agendaFull
                ? "A agenda está cheia nos próximos dias. Fale com a loja pelo WhatsApp."
                : agenda
                  ? "Escolha um dia e um período com vaga. A loja confirma com você."
                  : "Opcional. A loja confirma o dia e o horário com você."
            }
          >
            {/* com agenda não existe "tanto faz": o pedido precisa ocupar uma vaga */}
            {!agenda && (
              <button
                type="button"
                aria-pressed={slotDayPick === null}
                onClick={() => setSlotDayPick(null)}
                className={cn(
                  "hit-y relative mb-3 flex h-10 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-semibold transition-[background-color,box-shadow,transform] duration-200 active:scale-[.97] motion-reduce:transition-none",
                  slotDayPick === null ? "bg-ink text-on-ink" : "bg-card text-ink ring-1 ring-inset ring-line-2 hover:bg-hover",
                )}
              >
                Tanto faz o dia
              </button>
            )}
            {!agendaFull && (
              <DayCalendar
                label="Dia preferido"
                startFolded={!agenda}
                days={slotChoices.map((d) => ({ day: d.day, free: dayOpen(d.day) }))}
                day={dayGone ? null : slotDayPick}
                onDay={(d) => {
                  setSlotDayPick(d);
                  // cai no primeiro período com vaga daquele dia
                  if (slotState(d, slotPeriod) !== "free") setSlotPeriod(SLOT_PERIODS.find((p) => slotState(d, p.id) === "free")?.id ?? "ANY");
                }}
                today={today}
              />
            )}
            {slotDayPick && !dayGone && (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Período preferido">
                {SLOT_PERIODS.map((p) => {
                  const active = slotPeriod === p.id;
                  const state = slotState(slotDayPick, p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={state !== "free"}
                      onClick={() => setSlotPeriod(p.id)}
                      className={cn(
                        "hit-y relative min-h-10 rounded-[14px] border px-2 py-1 text-[13px] sm:text-[13.5px] font-semibold leading-tight transition-[background-color,border-color,transform] duration-200 active:scale-[.97]",
                        active && state === "free" ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-fg hover:border-fg-3/60",
                        state !== "free" && "cursor-not-allowed border-line bg-sunken text-fg-3 hover:border-line",
                      )}
                    >
                      {p.label}
                      {state !== "free" && (
                        <span className="block text-[11.5px] font-normal">{state === "full" ? "Lotado" : state === "past" ? "Já passou" : "Não atende"}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
            <DealSlotNote />
          </Block>
        )}

        {/* PAGAMENTO (o pedido só de orçamento combina depois, com o valor) */}
        {!onlyQuote && (
        <Block title="Pagamento" field="payment" error={errors.payment} hint={payHint(store, payment)}>
          <div className={cn("grid gap-2", ["grid-cols-1", "grid-cols-2", "grid-cols-3"][store.payments.length - 1])} role="radiogroup" aria-label="Forma de pagamento">
            {PAYMENTS.filter((p) => store.payments.includes(p.id)).map((p) => {
              const active = payment === p.id;
              const perk = payPerk(p.id, ctx.deals, lines, totals, mode);
              return (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setCustomer({ payment: p.id })}
                  className={cn(
                    "relative flex h-[70px] sm:h-[76px] flex-col items-center justify-center rounded-[12px] border text-[13px] sm:text-[14px] font-semibold transition-[background-color,border-color,box-shadow,transform] duration-200 active:scale-[.97]",
                    active ? "border-ink bg-card text-ink shadow-[inset_0_0_0_1px_var(--color-ink)]" : "border-line-2 bg-card text-fg hover:border-fg-3/60",
                  )}
                >
                  {active && (
                    <i className="absolute right-2 top-2 grid size-4 place-items-center rounded-full bg-ink" aria-hidden>
                      <Check className="size-2.5 text-on-ink" strokeWidth={4} />
                    </i>
                  )}
                  <p.icon className={cn("mb-1 sm:mb-1.5 size-[17px] sm:size-5", active ? "text-ink" : "text-fg-2")} strokeWidth={2} />
                  {p.label}
                  {/* a linha de baixo existe em todos para os nomes ficarem na mesma altura */}
                  <span className={cn("mt-0.5 h-[14px] text-[11px] leading-[14px]", perk ? "font-semibold tabular-nums text-mint-deep" : "font-medium text-fg-2")}>
                    {perk ? (
                      <>
                        <span className="sr-only">promoção: </span>
                        {perk}
                      </>
                    ) : p.id === "CARD" ? cardPlace(mode, store.kind) : p.id === "PIX" && store.pixEnabled ? "pelo app" : ""}
                  </span>
                </button>
              );
            })}
          </div>
          {payment === "PIX" && store.pixEnabled && (
            <p className="mt-3 rounded-[14px] bg-sunken p-3 sm:p-3.5 text-[12.5px] sm:text-[13px] leading-snug text-fg-2">
              {weigh
                ? `O Pix aparece aqui no app quando a loja ${weigh} e o total ficar certo. O dinheiro vai direto para a loja.`
                : "Você paga aqui no app quando a loja aceitar. O dinheiro vai direto para a loja."}
            </p>
          )}
          {payment === "CASH" && (
            <div data-field="changeFor" className="mt-3 rounded-[14px] bg-sunken p-3 sm:p-3.5">
              <label className="text-[12.5px] sm:text-[13px] font-medium text-fg-2" htmlFor="rs-change">
                Troco para quanto?
              </label>
              <div className="mt-2 flex items-center gap-2">
                <div className="relative min-w-0 flex-1">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[13px] sm:text-[14px] text-fg-3">R$</span>
                  <input
                    id="rs-change"
                    inputMode="decimal"
                    value={changeText}
                    onChange={(e) => {
                      const v = e.target.value.replace(/[^\d,.]/g, "").slice(0, 10);
                      setChangeText(v);
                      setCustomer({ changeFor: parseMoney(v) || null });
                    }}
                    placeholder="100,00"
                    aria-invalid={Boolean(errors.changeFor)}
                    aria-describedby={errors.changeFor ? "rs-change-erro" : undefined}
                    className="h-11 w-full rounded-[18px] bg-card shadow-float pl-10 pr-3 text-[15px] tabular-nums text-ink outline-none focus:ring-[1.5px] focus:ring-ink aria-[invalid=true]:border-danger"
                  />
                </div>
                <button
                  type="button"
                  aria-pressed={!customer.changeFor}
                  onClick={() => {
                    setChangeText("");
                    setCustomer({ changeFor: null });
                  }}
                  className={cn(
                    "h-11 shrink-0 rounded-[8px] border px-3.5 text-[13px] font-semibold transition-colors",
                    !customer.changeFor ? "border-mint bg-mint-soft text-mint" : "border-line-2 bg-card text-fg-2 hover:bg-hover",
                  )}
                >
                  Sem troco
                </button>
              </div>
              {errors.changeFor && <p id="rs-change-erro" className="mt-1.5 text-xs text-danger">{errors.changeFor}</p>}
            </div>
          )}
        </Block>
        )}
          </>
        )}

        {leadDays && (
          <p className="mt-5 sm:mt-6 flex items-start gap-2.5 rounded-[14px] border-[1.5px] border-line-2 p-3 sm:p-3.5 text-[12.5px] sm:text-[13px] leading-snug text-fg-2">
            <PackageCheck className="mt-px size-4 shrink-0 text-ink" strokeWidth={2.2} aria-hidden />
            <span>
              <b className="font-semibold text-ink">Tem item sob encomenda.</b> A loja prepara depois que confirmar o pedido e ele fica
              pronto em até {daysText(leadDays)}. Você acompanha tudo por aqui.
            </span>
          </p>
        )}


        {/* TOTAIS */}
        <div className="mt-5 sm:mt-6 rounded-[14px] border border-line-2 bg-card p-3 sm:p-4">
          <TotalsList totals={totals} mode={mode} kind={store.kind} feeHint={ctx.feeHint} weigh={weigh} />
        </div>
        {!closed && (
        <p className="mx-auto mt-3 max-w-[420px] text-center text-[12px] leading-relaxed text-fg-2">
          {confirms
            ? `${store.name} recebe o aviso na hora e você acompanha tudo por aqui.`
            : viaWhatsApp
            ? `${store.name} recebe o pedido na hora, e o WhatsApp da loja abre com a mensagem pronta: é só tocar em Enviar.`
            : `${store.name} recebe o pedido na hora e você acompanha cada etapa por aqui.`}{" "}
          Ao enviar, você concorda
          com os <Link href="/termos" className="underline">termos de uso</Link> e a{" "}
          <Link href="/privacidade" className="underline">política de privacidade</Link>.
        </p>
        )}
      </div>

      {/* ENVIAR */}
      <div className="shrink-0 border-t border-line bg-card px-4 py-2.5 sm:px-5 sm:py-3">
        {/* sem aria-live: muda a cada tecla e o leitor de tela falaria por cima da digitação */}
        {gapText && (
          <button
            type="button"
            onClick={goToGap}
            className="hit relative mb-2.5 flex min-h-9 sm:min-h-11 w-full items-center gap-2 rounded-[14px] bg-sunken px-3.5 py-2 text-left text-[13px] sm:text-[13.5px] font-medium leading-snug text-ink transition-colors hover:bg-raised"
          >
            <span className="min-w-0 flex-1">{gapText}</span>
            <span className="sr-only">. Ir para o campo</span>
            <ChevronRight className="size-4 shrink-0 text-coral" strokeWidth={2.4} aria-hidden />
          </button>
        )}
        {/* uma linha por vez: enquanto falta algo no pedido, é isso que importa */}
        {!gapText && !closed && !paused && alertsRow === "ask" && (
          <AlertsHint steps={alertsSteps(alertsFor)} />
        )}
        <button
          type="button"
          onClick={submit}
          disabled={sending || closed}
          aria-busy={sending}
          className={cn(
            "flex h-12 sm:h-[56px] w-full items-center justify-between gap-3 rounded-full pl-5 pr-2 text-[15px] sm:text-[15.5px] font-semibold max-[359px]:gap-2 max-[359px]:pl-4 max-[359px]:pr-1.5 max-[359px]:text-[14px] transition-[background-color,transform] duration-200 active:scale-[.99]",
            sending && "cursor-wait",
            closed && "cursor-not-allowed active:scale-100",
            paused || closed ? "bg-raised text-fg-2" : "bg-ink text-on-ink hover:bg-ink/90",
          )}
        >
          <span className="inline-flex min-w-0 items-center gap-2 sm:gap-2.5">
            {sending ? (
              <Loader2 className="size-[18px] sm:size-5 shrink-0 animate-spin" />
            ) : confirms && !paused && !closed ? (
              <CalendarCheck className="size-[18px] sm:size-5 shrink-0" strokeWidth={2} />
            ) : viaWhatsApp && !paused && !closed ? (
              <WhatsAppIcon className="size-[18px] sm:size-5 shrink-0" />
            ) : (
              <ShoppingBag className="size-[18px] sm:size-5 shrink-0" strokeWidth={2} />
            )}
            <span className="line-clamp-2 text-left leading-tight">{orderButtonLabel({ sending, paused, closed, onlyQuote, viaWhatsApp, openLabel: store.openLabel, scheduled: scheduling, confirms })}</span>
          </span>
          <span className={cn("shrink-0 rounded-full px-3 py-1.5 max-[359px]:px-2.5 sm:px-3.5 sm:py-2 tabular-nums", paused || closed ? "" : "bg-on-ink/15")}>
            {estimateText(totals.total, totals.estimate, true)}
          </span>
        </button>
      </div>
    </>
  );
}
