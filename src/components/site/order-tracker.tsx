"use client";

import { ReferralCard } from "@/components/site/referral/referral-card";
import type { ReferralOffer } from "@/lib/referral";
import { isTimedSlot, orderSlotText, slotText } from "@/lib/preferred-slot";
import type { StoreZone } from "@/lib/store-zone";
import { scheduleDue } from "@/lib/scheduled-order";
import { splitChoiceNote } from "@/lib/choice-ask";
import { answerText } from "@/lib/service-questions";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bike, Check, ChefHat, Clock, MapPin, PackageCheck, Phone, ReceiptText, RotateCcw, Stamp, Star, Store as StoreIcon, X } from "lucide-react";
import { daysText, etaText } from "@/lib/made-to-order";
import { cancelMyOrder } from "@/app/(site)/pedido/[id]/actions";
import { ORDER_PUSH } from "@/app/(site)/pedido/[id]/push-actions";
import { changeText } from "@/lib/change-for";
import { NO_SHOW, wasNoShow } from "@/lib/order-details";
import type { CustomerFail } from "@/lib/delivery-fail-text";
import { isPayWay, payChangeText, type PayChange } from "@/lib/door-payment-text";
import { ORDER_WAIT_ALERT_MIN, orderStatusLabel } from "@/lib/constants";
import { date, elapsedText, money } from "@/lib/format";
import { closedByHours, openState } from "@/lib/hours";
import { itemPriceText, orderTotalText, priceEstimate, showsSubtotal } from "@/lib/price-type";
import { discountLabel, orderDeliveryText, optionsText, orderDiscounts, quoteOnly } from "@/lib/cart";
import { cn, whatsappLink } from "@/lib/utils";
import { StoreLogo } from "@/components/brand/store-visuals";
import { WhatsAppIcon } from "@/components/site/icons";
import { runAction } from "@/lib/safe-action";
import { afterWindows } from "@/lib/sheet-history";
import type { SlotChange } from "@/lib/slot-change";
import type { OrderPixView } from "@/lib/order-pix";
import type { ItemMeasure } from "@/lib/measure";
import { unitParts } from "@/lib/order-units";
import { choicesOf, measureLine, openValueText } from "@/lib/weigh-view";
import { saveHref } from "@/app/(site)/pedido/[id]/guardar/links";
import { reminderText } from "@/components/site/cart/booking-texts";
import { OrderTrack } from "@/components/site/order-track";
import type { OrderTrackView } from "@/lib/track-text";
import { AccountInvite } from "@/components/site/account-invite";
import { OrderPixCard } from "@/components/site/order-pix-card";
import { IntakeInvite } from "@/components/site/intake-invite";
import { PackCard, packAhead, type PackView } from "@/components/site/slot/pack-card";
import { SlotCard } from "@/components/site/slot/slot-card";
import { servicesText, slotView, waitingSince } from "@/components/site/slot/view";
import { useSaveOnChange } from "@/components/pwa/offline-copy";
import { useSavedCopy } from "@/components/pwa/saved-copy-store";
import { PushButton, PushInvite, pushAsk, usePush } from "@/components/site/push-toggle";
import { orderHrefOutside } from "@/lib/notification-help";
import { nameTab, nudge, orderNews } from "@/components/site/order-news";
import { toast } from "@/components/ui/toast";

/* ==========================================================================
   Acompanhamento do pedido: linha do tempo que se atualiza sozinha
   (consulta /api/pedido/[id] a cada poucos segundos enquanto está em andamento).
   ========================================================================== */

type Snapshot = {
  status: string;
  etaMinutes: number | null;
  /** encomenda: prazo em dias (null = pronta entrega) */
  leadTimeDays?: number | null;
  /** pedido agendado: dia e hora combinados (null = para agora) */
  scheduledSlot?: string | null;
  /** atendimento marcado (o de agora: pode ter sido trocado em outro aparelho) */
  bookedSlot?: string | null;
  /** remarcar ou cancelar o horário por aqui (null = só falando com a loja) */
  change?: SlotChange | null;
  /** fuso da cidade da loja */
  tz: StoreZone;
  acceptedAt: string | null;
  readyAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancelReason: string | null;
  /** a loja já foi lembrada deste pedido parado */
  storeReminded?: boolean;
  /** Pix da loja pelo app (null = este pedido não tem) */
  pix?: OrderPixView | null;
  /** 6 números que o cliente diz a quem entrega (null = este pedido não tem, ou já terminou) */
  code?: string | null;
  /** entregue a outra pessoa: com quem ficou */
  leftWith?: string | null;
  /** a caminho: aviso de "chegando" e última posição (null = nada a mostrar) */
  track?: OrderTrackView | null;
  /** a entrega não deu certo, ou o pedido voltou para a loja (null = nada a mostrar; a cópia guardada antiga não tem) */
  fail?: CustomerFail | null;
  /** forma de pagamento de agora: pode mudar na entrega, com a tela aberta */
  payment?: string | null;
  changeFor?: number | null;
  /** mudou na entrega: qual era antes */
  payChange?: PayChange | null;
  /** as consultas do pacote deste pedido (null = não tem) */
  pack?: PackView | null;
  updatedAt: string;
};

/** A página refeita pode trazer uma situação mais nova que a da última consulta; a posição ela não traz, e a da tela continua */
export const newerSnapshot = (page: Snapshot, polled: Snapshot): Snapshot =>
  page.updatedAt > polled.updatedAt ? { ...page, track: page.track?.later && polled.track?.spot ? { ...page.track, spot: polled.track.spot } : page.track } : polled;
/** Nada mudou desde a última consulta? A posição de quem entrega e as consultas do pacote mudam sem mexer no pedido (updatedAt fica igual) */
export const sameSnapshot = (a: Snapshot, b: Snapshot) => a.updatedAt === b.updatedAt && JSON.stringify([a.track ?? null, a.pack ?? null]) === JSON.stringify([b.track ?? null, b.pack ?? null]);

type Item = {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  note: string;
  options: { id: string; group: string; name: string; price: number; per?: boolean; unit?: string }[];
  /** item que vem mais de um: todas as unidades, quando alguma ficou sem escolha */
  units?: string[];
  priceType?: string;
  /** por kg ou medida: quanto foi pedido e quanto deu */
  measure?: ItemMeasure;
  /** serviço: o que o cliente respondeu à loja */
  answers?: { q: string; a: string }[];
};

type OrderView = {
  id: string;
  number: string;
  createdAt: string;
  mode: string | null;
  items: Item[];
  subtotal: number;
  discount: number;
  loyaltyDiscount?: number;
  deliveryCharged: number | null;
  total: number;
  couponCode: string | null;
  dealTitle?: string | null;
  customerName: string;
  address: string;
  reference: string;
  payment: string | null;
  changeFor: number | null;
  store: {
    /** null = a página da loja não abre agora */
    href: string | null;
    name: string;
    logoUrl: string | null;
    brandColor: string;
    whatsapp: string | null;
    phone: string | null;
    address: string;
    openingHours: string;
  };
  /** loja de serviço: atendimento no local em vez de preparo e retirada */
  service?: boolean;
  /** dia e período preferidos, ou a hora marcada (o texto é montado aqui: "amanhã" vira "hoje" com a tela aberta) */
  preferredSlot?: string | null;
  slotMinutes?: number | null;
  professionalName?: string | null;
};

/** O relógio da tela só anda enquanto a hora muda algo nela: a espera pelo aceite, a hora de preparar, "hoje" e "amanhã" */
export const clockRuns = (o: { status: string; preferredSlot?: string | null }) => o.status === "NEW" || Boolean(o.preferredSlot);

const PAY: Record<string, string> = { PIX: "Pix", CARD: "Cartão", CASH: "Dinheiro" };
const OPEN = ["NEW", "ACCEPTED", "READY"];

/** quanto falta, em ms (negativo = já passou) */
const msUntil = (at: string) => new Date(at).getTime() - Date.now();

export function OrderTracker({
  order,
  initial,
  token,
  pushKey,
  renderedAt,
  askReview = false,
  reviewNeedsLogin = false,
  stampOffer = null,
  accountInvite = null,
  invite = null,
  intake = false,
  mine = false,
  mailed = false,
}: {
  order: OrderView;
  initial: Snapshot;
  token: string | null;
  pushKey: string | null;
  /** hora em que o servidor montou a tela (ms) */
  renderedAt: number;
  /** pedir avaliação quando o pedido terminar (loja ativa, pessoa ainda não avaliou) */
  askReview?: boolean;
  /** sem login: a estrela leva para entrar antes de avaliar */
  reviewNeedsLogin?: boolean;
  /** pedido sem conta que vale selo no cartão fidelidade da loja */
  stampOffer?: { goal: number; label: string } | null;
  /** pedido sem conta e sem selo a oferecer: convite para guardar ("logged" = quem vê já entrou) */
  accountInvite?: "guest" | "logged" | null;
  /** "Indique um amigo": aparece quando o pedido termina */
  invite?: ReferralOffer | null;
  /** consulta que a pessoa pode adiantar, respondendo a ficha */
  intake?: boolean;
  /** o pedido é da conta de quem vê */
  mine?: boolean;
  /** o pedido é da conta de quem vê, e ela recebe as mudanças por e-mail quando não há aparelho com avisos */
  mailed?: boolean;
}) {
  const [polled, setSnap] = useState(initial);
  const snap = newerSnapshot(initial, polled);
  // a página diz que há posição, sem trazê-la: a primeira consulta vai já
  const soon = useRef(Boolean(initial.track?.later));
  useSaveOnChange(snap.updatedAt);
  // cópia guardada, sem internet: a situação é a da última visita, não dá para dizer que a loja ainda não viu
  const old = useSavedCopy() !== null;
  const tz = snap.tz;
  const time = (iso: string | null) => (iso ? date(iso, { hour: "2-digit", minute: "2-digit", timeZone: tz }) : null);
  const [pending, start] = useTransition();
  // relógio da tela: mostra o aviso de "loja ainda não viu" sem esperar outra resposta
  const [now, setNow] = useState(renderedAt);
  const router = useRouter();
  const open = OPEN.includes(snap.status);
  const push = usePush({ id: order.id, token, pushKey, actions: ORDER_PUSH, auto: true, mine });
  // desligados: o convite no alto; ligados (ou sem como ligar agora): só o controle pequeno
  const invitePush = pushAsk(push.state) !== null;
  // entregue mas o Pix ainda não foi confirmado: continua consultando para mostrar a confirmação da loja
  const pixPending = snap.pix?.state === "PAY" || snap.pix?.state === "CLAIMED";
  // com consulta do pacote por vir a loja ainda pode remarcar, mesmo com o pedido concluído: consulta, só que com calma
  const calm = !open && !pixPending;
  const live = !calm || packAhead(snap.pack, new Date(now), tz).length > 0;
  const delivery = order.mode === "DELIVERY";
  const off = orderDiscounts(order);
  // cancelado não vai mais ser pesado: a frase do valor aproximado não vale
  const openValue = snap.status === "CANCELLED" && order.items.every((i) => !i.priceType || i.priceType === "ABOUT") ? null : openValueText(order.items);
  // vendido por peso: os itens e o total vêm da página, e a consulta só diz que algo mudou
  const measured = order.items.some((i) => i.measure);
  // atendimento marcado: enquanto o pedido anda, o horário fica num cartão no alto, com remarcar e cancelar
  const booked = !snap.scheduledSlot && isTimedSlot(order.preferredSlot) ? (snap.bookedSlot ?? order.preferredSlot!) : null;
  const slotCard = booked !== null && open;
  const shownSlot = order.preferredSlot ?? null;
  const shownAt = useRef(initial.updatedAt);
  const shownStatus = useRef(initial.status);
  useEffect(() => {
    shownAt.current = initial.updatedAt;
    shownStatus.current = initial.status;
  }, [initial.updatedAt, initial.status]);

  // Vindo da sacola, o Next rola até o início do segmento e o cabeçalho fixo cobre o número
  // do pedido. A tela de acompanhamento sempre abre no topo.
  useEffect(() => {
    const id = requestAnimationFrame(() => window.scrollTo({ top: 0 }));
    return () => cancelAnimationFrame(id);
  }, []);

  const ticking = clockRuns({ status: snap.status, preferredSlot: order.preferredSlot });
  useEffect(() => {
    if (!ticking) return;
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const t = window.setInterval(tick, 20_000);
    // em segundo plano o celular para os relógios da página
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [ticking]);

  // no minuto em que o prazo vence, remarcar e cancelar saem da tela sem esperar o relógio de 20 s
  const until = slotCard ? snap.change?.until : undefined;
  useEffect(() => {
    if (!until) return;
    const left = msUntil(until);
    if (left < 0) return;
    const t = window.setTimeout(() => setNow(Date.now()), left + 50);
    return () => window.clearTimeout(t);
  }, [until]);

  useEffect(() => {
    if (!live) return;
    let stop = false;
    let timer: number | undefined;
    // cada ciclo novo aposenta o anterior: voltar à aba com uma consulta no ar não deixa dois rodando
    let gen = 0;
    const url = `/api/pedido/${order.id}${token ? `?t=${encodeURIComponent(token)}` : ""}`;
    const tick = async () => {
      const run = ++gen;
      soon.current = false;
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch(url, { cache: "no-store" });
          if (r.ok) {
            const next = (await r.json()) as Snapshot;
            if (!stop && run === gen) {
              setSnap((prev) => (sameSnapshot(prev, next) ? prev : next));
              // a loja pesou: a página busca o peso e o total certos (depois de uma resposta boa: sem rede, o refresh vira navegação)
              // o horário trocado em outro aparelho muda também quem atende, que vem da página
              // o horário aceito pode ganhar o convite para adiantar a ficha, que também vem da página
              if ((measured && shownAt.current !== next.updatedAt) || (next.bookedSlot && (next.bookedSlot !== shownSlot || next.status !== shownStatus.current))) router.refresh();
            }
          }
        } catch {
          /* sem rede: tenta de novo no próximo ciclo */
        }
      }
      if (!stop && run === gen) timer = window.setTimeout(tick, calm ? 30_000 : 8000);
    };
    timer = window.setTimeout(tick, soon.current ? 0 : calm ? 30_000 : 8000);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        window.clearTimeout(timer);
        void tick();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [live, calm, order.id, token, measured, shownSlot, router]);

  /** o pedido de agora, sem esperar o próximo ciclo */
  async function reload() {
    try {
      const res = await fetch(`/api/pedido/${order.id}${token ? `?t=${encodeURIComponent(token)}` : ""}`, { cache: "no-store" });
      if (res.ok) setSnap((await res.json()) as Snapshot);
    } catch {
      /* sem rede: o ciclo de 8 s atualiza */
    }
  }

  /** o cliente cancelou: mostra já, sem esperar o próximo ciclo */
  function cancelled() {
    // pedido que a loja não chegou a aceitar não tem Pix a pagar: o cartão do código some junto
    setSnap((s) => ({ ...s, status: "CANCELLED", cancelledBy: "CUSTOMER", cancelledAt: new Date().toISOString(), pix: null }));
    afterWindows(() => router.refresh());
  }

  // encomenda: a loja ainda vai fazer (ou buscar); a previsão é uma data, não minutos
  const lead = snap.leadTimeDays ?? null;
  // não deu certo: enquanto a loja resolve, a previsão e o "chegando" de antes não valem
  const fail = open ? (snap.fail ?? null) : null;
  const goingBack = fail !== null && fail.state !== "WAITING";
  const eta = snap.status === "ACCEPTED" ? etaText(snap.acceptedAt, snap.etaMinutes, tz) : null;
  // agendado: a loja confirma quando abrir e prepara na hora combinada
  const scheduled = snap.scheduledSlot ?? null;
  const due = scheduled !== null && scheduleDue({ preferredSlot: scheduled, tz }, new Date(now));
  // hora marcada de serviço também vale mais que uma previsão em minutos
  const timed = isTimedSlot(order.preferredSlot);
  const slotWhen = orderSlotText({ preferredSlot: booked ?? order.preferredSlot ?? null, slotMinutes: order.slotMinutes, professionalName: order.professionalName, tz }, new Date(now));
  const when = goingBack ? null : scheduled ? slotText(scheduled, new Date(now), { tz }) : timed ? slotWhen : null;
  const onTheWay = snap.status === "READY" && delivery;
  const track = onTheWay && !goingBack && snap.track ? { ...snap.track, arrivingAt: fail ? null : snap.track.arrivingAt } : null;
  // a consulta traz a forma de agora; a página só sabe a de quando abriu
  const pay = snap.payment === undefined ? { payment: order.payment, changeFor: order.changeFor } : { payment: snap.payment, changeFor: snap.changeFor ?? null };
  const paidOtherWay = snap.status !== "CANCELLED" && snap.payChange && isPayWay(pay.payment) && snap.payChange.from !== pay.payment ? `O pagamento mudou ${payChangeText(snap.payChange.from, pay.payment)}.` : null;
  const codeCard = open && snap.code ? <CodeCard code={snap.code} strong={onTheWay && !goingBack} /> : null;
  const steps: { key: string; label: string; at: string | null; icon: typeof Bike; hint?: string; note?: string }[] = [
    { key: "NEW", label: lead ? "Encomenda enviada" : scheduled ? "Pedido agendado enviado" : "Pedido enviado", at: order.createdAt, icon: ReceiptText },
    {
      key: "ACCEPTED",
      label: goingBack ? "Loja aceitou o pedido" : slotCard ? (snap.status === "NEW" ? "A loja confirma o horário" : "Horário confirmado") : lead ? "A loja confirmou e está preparando" : order.service || (scheduled && !due) ? "Loja confirmou o pedido" : "Loja aceitou e está preparando",
      at: snap.acceptedAt,
      icon: lead ? PackageCheck : order.service ? Clock : ChefHat,
      hint: slotCard ? undefined : when && !lead ? `Para ${when}` : eta && !goingBack ? `Previsão: ${eta}` : undefined,
    },
    {
      key: "READY",
      label: track?.arrivingAt ? "Quem entrega está chegando" : delivery ? (order.service ? "Profissional a caminho" : "Saiu para entrega") : order.service ? "Pronto para atender você" : "Pronto para retirar",
      at: track?.arrivingAt ?? snap.readyAt,
      icon: delivery ? Bike : StoreIcon,
    },
    { key: "COMPLETED", label: order.service ? "Concluído" : delivery ? "Entregue" : "Retirado", at: snap.completedAt, icon: Check, note: snap.status === "COMPLETED" && snap.leftWith ? `Ficou com: ${snap.leftWith}` : undefined },
  ];
  const waiting = waitingSince({ createdAt: order.createdAt, updatedAt: snap.updatedAt, change: snap.change });
  const waitedMin = Math.floor((now - new Date(waiting.at).getTime()) / 60_000);
  // fechada pelo horário, a loja só vê quando abrir, e o servidor também não lembra ela até lá (sem alarme)
  const shop = openState(order.store.openingHours, new Date(now), tz);
  const closed = closedByHours({ open: shop.open, openLabel: shop.label });
  const stalled = !old && snap.status === "NEW" && waitedMin >= ORDER_WAIT_ALERT_MIN && !lead && !closed && (!scheduled || due);
  const order_ = ["NEW", "ACCEPTED", "READY", "COMPLETED"];
  const current = order_.indexOf(snap.status);

  const waText = `Olá! Sobre o meu pedido ${order.number} feito pelo Vitraa (${order.customerName}).`;
  const wa = whatsappLink(order.store.whatsapp, waText);
  const slotInfo = slotCard ? slotView({ slot: booked, minutes: order.slotMinutes, status: snap.status, change: snap.change, tz }, new Date(now)) : null;
  const waSlot = whatsappLink(order.store.whatsapp, `Olá! Quero falar sobre o meu horário de ${slotText(booked, new Date(now), { professional: order.professionalName, tz })} (pedido ${order.number}, ${order.customerName}).`);
  const waNudge = whatsappLink(
    order.store.whatsapp,
    `Olá! Fiz o pedido ${order.number} pelo Vitraa há ${elapsedText(waitedMin)} (${order.customerName}) e ainda aparece como não aceito. Vocês conseguem conferir no painel?`,
  );

  // o WhatsApp aparece uma vez só: no cartão do horário quando é com a loja que se resolve; senão, embaixo
  const waInCard = Boolean(slotInfo?.contact && waSlot && !stalled && !old);
  const bottomRow = !slotCard || (wa && !waInCard) || order.store.phone || (open && pushKey && !invitePush);
  // a loja anotou a falta: não foi ela que cancelou, e não há Pix a devolver se ninguém disse que pagou
  const noShow = wasNoShow(snap);
  const statusLabel = noShow ? NO_SHOW : orderStatusLabel(snap.status, order.mode, order.service, Boolean(lead), scheduled !== null && !due);

  // a loja mudou o pedido com a página aberta: a aba, um aviso na tela e um toque curto. Nunca ao abrir a página
  const tab = `${statusLabel} · Pedido ${order.number} · Vitraa`;
  const seen = useRef(snap.status);
  const onStatus = useEffectEvent((before: string) => {
    nameTab(tab);
    const news = orderNews(before, { status: snap.status, cancelledBy: snap.cancelledBy, cancelReason: snap.cancelReason, mode: order.mode, service: order.service, lead: Boolean(lead), booked: slotCard });
    if (!news || document.visibilityState !== "visible") return;
    toast(news.text, news.good ? "success" : "info");
    nudge();
  });
  useEffect(() => {
    const before = seen.current;
    seen.current = snap.status;
    if (before !== snap.status) onStatus(before);
  }, [snap.status]);

  const logo = <StoreLogo name={order.store.name} logoUrl={order.store.logoUrl} color={order.store.brandColor} size={52} className="max-sm:!size-11" />;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5">
      {/* cabeçalho */}
      <header className="flex items-center gap-3">
        {order.store.href ? (
          <Link href={order.store.href} className="press shrink-0" aria-label={`Abrir a loja ${order.store.name}`}>
            {logo}
          </Link>
        ) : (
          logo
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[12px] sm:text-[12.5px] font-semibold uppercase tracking-[.08em] text-fg-3">Pedido {order.number}</p>
          <h1 className="truncate text-[18px] sm:text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink md:text-[26px]">
            {order.store.name}
          </h1>
          <p className="text-[12.5px] sm:text-[13px] text-fg-2">Feito {date(order.createdAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: tz })}</p>
        </div>
      </header>

      {slotInfo && booked && (
        <SlotCard
          orderId={order.id}
          token={token}
          slot={booked}
          minutes={order.slotMinutes}
          view={slotInfo}
          professional={order.professionalName}
          services={servicesText(order.items)}
          status={snap.status}
          statusLabel={statusLabel}
          change={snap.change}
          tz={tz}
          now={new Date(now)}
          wa={stalled ? null : waSlot}
          readOnly={old}
          onMoved={() => afterWindows(() => router.refresh())}
          onCancelled={cancelled}
          onStale={() => void reload()}
        />
      )}

      {snap.pack && <PackCard pack={snap.pack} now={new Date(now)} tz={tz} />}

      {intake && open && !old && <IntakeInvite orderId={order.id} token={token} />}

      {fail && <FailCard fail={fail} wa={wa} phone={order.store.phone} />}

      {/* a caminho, é a primeira coisa que a pessoa procura; antes disso, o Pix e os avisos vêm primeiro */}
      {onTheWay && codeCard}

      {/* antes do Pix: é o que explica um código Pix que aparece de repente */}
      {paidOtherWay && (
        <p role="status" className="flex items-start gap-2.5 rounded-[20px] sm:rounded-[22px] bg-card p-3.5 sm:p-5 text-[13.5px] sm:text-[14px] leading-snug text-fg-2 shadow-float">
          <ReceiptText aria-hidden className="mt-0.5 size-4 shrink-0 text-fg-3" />
          <span>
            <b className="font-semibold text-ink">{paidOtherWay}</b> Se não foi você, fale com a loja.
          </span>
        </p>
      )}

      {/* status */}
      {snap.pix && pixPending && (
        <OrderPixCard
          pix={snap.pix}
          orderId={order.id}
          token={token}
          onClaimed={() => setSnap((s) => (s.pix ? { ...s, pix: { ...s.pix, state: "CLAIMED" } } : s))}
          onRefused={() => {
            // o valor mudou (a loja corrigiu o peso): código, itens e total certos já
            void reload();
            router.refresh();
          }}
        />
      )}

      {open && pushKey && invitePush && <PushInvite push={push} strong href={orderHrefOutside(order.id, token)} saved={!accountInvite && !stampOffer} email={mailed && !slotCard && snap.status !== "READY"} reminder={slotCard ? reminderText({ slot: booked, confirmed: snap.status !== "NEW", tz }, new Date(now)) : undefined} />}

      {!onTheWay && codeCard}

      <section className="rounded-[20px] sm:rounded-[22px] bg-card p-3.5 sm:p-5 shadow-float" aria-live="polite">
        {snap.status === "CANCELLED" ? (
          <div className="flex items-start gap-3">
            <span className="grid size-10 sm:size-11 shrink-0 place-items-center rounded-full bg-coral-soft text-coral">
              <X className="size-[18px] sm:size-5" strokeWidth={2.6} />
            </span>
            <div>
              <p className="text-[18px] font-semibold text-ink">{noShow ? NO_SHOW : "Pedido cancelado"}</p>
              <p className="mt-0.5 text-[12.5px] sm:text-[13.5px] text-fg-2">
                {noShow ? "Você não compareceu no horário marcado. Se não foi isso, fale com a loja." : snap.cancelledBy === "CUSTOMER" ? "Você cancelou este pedido." : `A loja cancelou${snap.cancelReason ? `: ${snap.cancelReason}` : "."}`}
                {snap.cancelledAt && !noShow && <> · {time(snap.cancelledAt)}</>}
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <p className="text-[18px] sm:text-[19px] font-semibold tracking-[-0.01em] text-ink">{goingBack ? (fail.state === "BACK" ? "De volta à loja" : "Voltando para a loja") : slotCard ? "Andamento" : statusLabel}</p>
              {open && <span className="live-pulse mr-1" role="img" aria-label="Atualizando ao vivo" title="Atualizando ao vivo" />}
            </div>
            {snap.status === "NEW" && !stalled && (
              <p className="mt-1 text-[12.5px] sm:text-[13.5px] text-fg-2">
                {waiting.moved
                  ? `A loja recebeu o seu novo horário e ${closed ? "confirma quando abrir" : "vai confirmar"}.`
                  : lead
                    ? `A loja confirma a encomenda assim que puder (se estiver fechada, quando abrir). Depois disso, fica pronta em até ${daysText(lead)}.`
                    : scheduled
                      ? `Seu pedido está agendado para ${slotText(scheduled, new Date(now), { tz })}. A loja confirma quando abrir.`
                      : closed
                        ? "A loja está fechada agora e confirma quando abrir."
                        : "A loja já recebeu e vai confirmar em instantes."}
              </p>
            )}
            {stalled && (
              <p className="mt-4 flex items-start gap-2.5 rounded-[14px] bg-amber-soft p-3 sm:p-3.5 text-[12.5px] sm:text-[13.5px] leading-snug text-fg" role="status">
                <Clock className="mt-px size-4 shrink-0 text-amber-deep" />
                <span>
                  <b className="font-semibold text-ink">{waiting.moved ? "A loja ainda não viu seu novo horário." : "A loja ainda não viu seu pedido."}</b> Ele chegou há {elapsedText(waitedMin)} e{" "}
                  {snap.storeReminded ? "já avisamos a loja de novo" : "estamos avisando a loja de novo"}.{wa && " Se preferir, chame no WhatsApp."}
                </span>
              </p>
            )}
            <ol className="mt-4 sm:mt-5 grid gap-0">
              {steps.map((s, i) => {
                const done = i <= current;
                const active = i === current && open;
                const Icon = s.icon;
                return (
                  <li key={s.key} className="relative flex gap-3 pb-4 last:pb-0 sm:pb-5">
                    {i < steps.length - 1 && (
                      <span
                        aria-hidden
                        className={cn("absolute left-[17px] top-9 h-[calc(100%-28px)] w-0.5 rounded-full", i < current ? "bg-mint" : "bg-line-2")}
                      />
                    )}
                    <span
                      className={cn(
                        "relative grid size-9 shrink-0 place-items-center rounded-full transition-colors",
                        done ? "bg-mint text-white" : "bg-sunken text-fg-3",
                        active && "ring-4 ring-mint/20",
                      )}
                    >
                      <Icon className="size-4 sm:size-[18px]" strokeWidth={2.2} />
                    </span>
                    <div className="min-w-0 pt-1.5">
                      <p className={cn("text-[14px] sm:text-[14.5px] font-medium", done ? "text-ink" : "text-fg-3")}>{s.label}</p>
                      {done && s.at && <p className="text-[12px] sm:text-[12.5px] text-fg-2">{time(s.at)}</p>}
                      {s.note && <p className="mt-0.5 break-words text-[13px] sm:text-[13.5px] font-medium text-ink">{s.note}</p>}
                      {s.hint && <p className="mt-0.5 inline-flex items-center gap-1 text-[12px] sm:text-[12.5px] font-medium text-mint"><Clock className="size-3.5" />{s.hint}</p>}
                    </div>
                  </li>
                );
              })}
            </ol>
            {/* o "chegando" já está no passo acima: aqui, só a posição */}
            {track && <OrderTrack track={{ ...track, arrivingAt: null }} tz={tz} order={{ orderId: order.id, token }} className="mt-4 sm:mt-5" />}
            {stampOffer && <StampOffer href={saveHref(order.id, token)} offer={stampOffer} />}
            {snap.status === "COMPLETED" && askReview && <RateCard orderId={order.id} token={token} storeName={order.store.name} needsLogin={reviewNeedsLogin} />}
            {!stampOffer && accountInvite && <AccountInvite orderId={order.id} token={token} loggedIn={accountInvite === "logged"} className="mt-4 sm:mt-5" />}
            {snap.status === "COMPLETED" && invite && <ReferralCard offer={invite} className="mt-4 bg-sunken/70 shadow-none" />}
          </>
        )}

        {bottomRow && (
          <div className="mt-4 sm:mt-5 flex flex-wrap gap-2 border-t border-line pt-3.5 sm:pt-4">
            {wa && !waInCard && (
              <a
                href={stalled && waNudge ? waNudge : wa}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(
                  "hit relative press inline-flex h-9 sm:h-10 items-center gap-2 rounded-full px-4 text-[13px] sm:text-[13.5px] font-semibold",
                  stalled ? "bg-ink text-on-ink hover:bg-ink/90" : "bg-sunken text-ink hover:bg-raised",
                )}
              >
                <WhatsAppIcon className="size-4 text-[#25D366]" /> {stalled ? "Chamar a loja" : "Falar com a loja"}
              </a>
            )}
            {order.store.phone && (
              <a
                href={`tel:${order.store.phone.replace(/\D/g, "")}`}
                className="hit relative press inline-flex h-9 sm:h-10 items-center gap-2 rounded-full bg-sunken px-4 text-[13px] sm:text-[13.5px] font-semibold text-ink hover:bg-raised"
              >
                <Phone className="size-4" /> Ligar
              </a>
            )}
            {open && pushKey && !invitePush && <PushButton push={push} />}
            {snap.status === "NEW" && !slotCard && (
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (!confirm(`Cancelar este pedido? A loja ainda não ${order.service ? "confirmou" : "começou a preparar"}.`)) return;
                  start(async () => {
                    // runAction mostra o aviso (sucesso ou erro) e nunca joga a tela no erro
                    const r = await runAction(() => cancelMyOrder(order.id, token));
                    if (!r) return;
                    if (r.ok) {
                      cancelled();
                    } else {
                      // a loja mudou o pedido antes: mostra o status de agora, sem esperar o próximo ciclo
                      await reload();
                    }
                  })
                }}
                className="hit relative press ml-auto inline-flex h-9 sm:h-10 items-center gap-1.5 rounded-full px-4 text-[13px] sm:text-[13.5px] font-semibold text-coral hover:bg-coral-soft disabled:opacity-50"
              >
                Cancelar pedido
              </button>
            )}
          </div>
        )}
      </section>

      {snap.pix && !pixPending && !(noShow && !snap.pix.paid) && <OrderPixCard pix={snap.pix} orderId={order.id} token={token} onClaimed={() => undefined} onRefused={() => undefined} />}

      {/* detalhes */}
      <section className="rounded-[20px] sm:rounded-[22px] bg-card p-3.5 sm:p-5 shadow-float">
        <h2 className="text-[15px] sm:text-[16px] font-semibold text-ink">Resumo</h2>
        <ul className="mt-3 grid gap-2.5">
          {order.items.map((it, i) => {
            const { general, units } = unitParts({ ...it, options: choicesOf(it.options) });
            return (
            <li key={`${it.productId}-${i}`} className="flex items-start gap-3 text-[13px] sm:text-[14px]">
              <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-[6px] bg-sunken px-1 text-[12px] sm:text-[12.5px] font-semibold tabular-nums text-fg-2">
                {it.qty}
              </span>
              <span className="min-w-0 flex-1">
                <span className="text-fg">{it.name}</span>
                {it.measure && <span className="block text-[12px] sm:text-[12.5px] font-medium text-ink">{measureLine(it.measure)}</span>}
                {general.length > 0 && <span className="block text-[12px] sm:text-[12.5px] text-fg-2">{optionsText(general)}</span>}
                {units.map((u) => (
                  <span key={u.name} className="mt-1 block text-[12px] sm:text-[12.5px] leading-snug text-fg-2">
                    <b className="block font-semibold text-ink">{u.name}</b>
                    {optionsText(u.options) || "Sem escolhas"}
                  </span>
                ))}
                {it.answers?.map((a) => (
                  <span key={a.q} className="block text-[12px] sm:text-[12.5px] text-fg-2">
                    {answerText(a)}
                  </span>
                ))}
                {splitChoiceNote(it.note).choices.map((c) => (
                  <span key={c.key} className="block text-[12px] sm:text-[12.5px] text-fg-2">
                    {c.key}: {c.value}
                  </span>
                ))}
                {splitChoiceNote(it.note).rest && <span className="block text-[12px] sm:text-[12.5px] text-fg-3">Obs.: {splitChoiceNote(it.note).rest}</span>}
              </span>
              <span className="shrink-0 tabular-nums text-fg-2">{itemPriceText(it)}</span>
            </li>
            );
          })}
        </ul>
        <dl className="mt-4 grid gap-1.5 border-t border-line pt-3 text-[12.5px] sm:text-[13.5px]">
          {showsSubtotal(order.subtotal, priceEstimate(order.items.map((i) => i.priceType))) && <Row label="Subtotal" value={money(order.subtotal)} />}
          {off.items > 0 && <Row label={discountLabel(order)} value={`-${money(off.items)}`} tone="mint" />}
          {off.loyalty > 0 && <Row label="Prêmio do cartão fidelidade" value={`-${money(off.loyalty)}`} tone="mint" />}
          {delivery && <Row label={order.service ? "Deslocamento" : "Entrega"} value={orderDeliveryText(order, off.delivery, order.couponCode)} />}
          <Row label="Total" value={orderTotalText(order)} strong />
        </dl>
        {openValue && <p className="mt-1.5 text-right text-[12px] sm:text-[12.5px] leading-snug text-fg-2">{openValue.customer}</p>}
        <div className="mt-4 grid gap-2 rounded-[16px] bg-sunken p-3 sm:p-3.5 text-[12.5px] sm:text-[13.5px] text-fg">
          <p className="flex items-start gap-2">
            {delivery ? <MapPin className="mt-0.5 size-4 shrink-0 text-fg-3" /> : <StoreIcon className="mt-0.5 size-4 shrink-0 text-fg-3" />}
            <span>
              {delivery ? (
                <>
                  {order.service ? "Atendimento em" : "Entrega em"} <b className="font-medium">{order.address}</b>
                  {order.reference && <span className="text-fg-2"> · {order.reference}</span>}
                </>
              ) : order.mode === "PICKUP" ? (
                <>{order.service ? "Atendimento no local" : "Retirada na loja"}{order.store.address && <span className="text-fg-2"> · {order.store.address}</span>}</>
              ) : (
                "Recebimento combinado com a loja"
              )}
            </span>
          </p>
          {slotWhen && !slotCard && (
            <p className="flex items-start gap-2">
              <Clock className="mt-0.5 size-4 shrink-0 text-fg-3" />
              <span>
                {timed ? (
                  <>
                    {scheduled ? "Agendado para" : "Marcado para"} <b className="font-medium">{slotWhen}</b>
                  </>
                ) : (
                  <>
                    Você prefere <b className="font-medium">{slotWhen}</b>
                    <span className="text-fg-2"> · a loja confirma com você</span>
                  </>
                )}
              </span>
            </p>
          )}
          {pay.payment ? (
            <p className="flex items-start gap-2">
              <ReceiptText className="mt-0.5 size-4 shrink-0 text-fg-3" />
              <span>
                Pagamento: <b className="font-medium">{PAY[pay.payment] ?? pay.payment}</b>, direto para a loja
                {pay.payment === "CASH" && ` · ${changeText({ ...pay, total: order.total })}`}
              </span>
            </p>
          ) : (
            quoteOnly(order.items) && (
              <p className="flex items-start gap-2">
                <ReceiptText className="mt-0.5 size-4 shrink-0 text-fg-3" />
                <span>
                  Pagamento: <b className="font-medium">a combinar</b> com a loja, junto com o orçamento
                </span>
              </p>
            )
          )}
        </div>
      </section>

      <p className="text-center text-[12px] sm:text-[12.5px] text-fg-3">
        Guarde este link: é por ele que você acompanha o pedido{token ? " (também fica em Meus pedidos neste aparelho)" : ""}.
      </p>
    </div>
  );
}

function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: "mint" }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={cn(strong ? "font-semibold text-ink" : "text-fg-2")}>{label}</dt>
      <dd className={cn("tabular-nums", strong ? "text-[14px] sm:text-[15.5px] font-semibold text-ink" : tone === "mint" ? "text-mint" : "text-fg")}>{value}</dd>
    </div>
  );
}

/**
 * Pedido feito sem conta numa loja com cartão fidelidade: entrar guarda o pedido e vale o selo.
 * Link comum (<a>), sem pré-carregamento: o destino depende do login.
 */
function StampOffer({ href, offer }: { href: string; offer: { goal: number; label: string } }) {
  return (
    <a href={href} className="press mt-4 sm:mt-5 flex items-center gap-3 rounded-[14px] bg-coral-soft py-3 pl-3.5 pr-3">
      <Stamp className="size-[18px] sm:size-5 shrink-0 text-coral" />
      <span className="min-w-0 flex-1 text-[12.5px] sm:text-[13.5px] leading-snug text-fg-2">
        <b className="block font-semibold text-ink">Este pedido vale 1 selo</b>
        Junte {offer.goal} e ganhe {offer.label}.
      </span>
      <span className="shrink-0 rounded-full bg-ink px-3.5 py-2 text-[12.5px] sm:text-[13px] font-semibold text-on-ink">Guardar</span>
    </a>
  );
}

/**
 * "Como foi?" quando o pedido termina: cada estrela passa por /pedido/[id]/avaliar, que pede login
 * se preciso, liga o pedido feito sem conta e abre a avaliação da loja com a nota marcada.
 * Link comum (<a>), sem pré-carregamento: a rota liga o pedido à conta.
 */
function RateCard({ orderId, token, storeName, needsLogin }: { orderId: string; token: string | null; storeName: string; needsLogin: boolean }) {
  const href = (n: number) => `/pedido/${orderId}/avaliar?${new URLSearchParams({ ...(token ? { t: token } : {}), nota: String(n) })}`;
  return (
    <div className="mt-4 sm:mt-5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[14px] bg-sunken/70 py-2 pl-3.5 pr-1.5">
      <p className="min-w-0 text-[12.5px] sm:text-[13.5px] leading-snug text-fg-2">
        <b className="font-semibold text-ink">Como foi?</b> {needsLogin ? "Entre na sua conta e dê sua nota." : "Sua nota ajuda outros clientes."}
      </p>
      <span className="flex shrink-0" role="group" aria-label={`Avaliar ${storeName}`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <a
            key={n}
            href={href(n)}
            aria-label={`${n} estrela${n > 1 ? "s" : ""}`}
            className="hit-y group/star relative grid size-9 place-items-center rounded-full transition-transform duration-200 ease-spring hover:scale-125 active:scale-90"
          >
            <Star className="size-5 fill-transparent text-amber transition-colors group-hover/star:fill-amber" strokeWidth={2} />
          </a>
        ))}
      </span>
    </div>
  );
}

/** A entrega não deu certo por enquanto: o que houve e como falar com a loja */
function FailCard({ fail, wa, phone }: { fail: CustomerFail; wa: string | null; phone: string | null }) {
  const reach = Boolean(wa || phone);
  const solve = "A loja vai resolver com você.";
  const [title, text] =
    fail.state === "BACK"
      ? ["O pedido voltou para a loja", "Fale com a loja para combinar."]
      : fail.state === "RETURN"
        ? ["O pedido está voltando para a loja", "Fale com a loja para combinar."]
        : fail.reason === "NO_ANSWER"
          ? ["Quem entrega não conseguiu falar com você", "Atenda o telefone ou fale com a loja."]
          : fail.reason === "ADDRESS"
            ? ["Quem entrega não achou o endereço", "Fale com a loja para explicar onde fica."]
            : ["A entrega não deu certo por enquanto", solve];
  const button = "press inline-flex min-h-11 flex-auto items-center justify-center gap-2 rounded-full px-4 py-1.5 text-[14px] font-semibold leading-tight";
  return (
    <section className="rounded-[20px] sm:rounded-[22px] bg-amber-soft p-4 sm:p-5 text-amber-deep shadow-float">
      <div role="status" className="flex items-start gap-2.5">
        {fail.state === "WAITING" ? <Bike aria-hidden className="mt-0.5 size-5 shrink-0" /> : <RotateCcw aria-hidden className="mt-0.5 size-5 shrink-0" />}
        <div className="min-w-0">
          <p className="text-[17px] sm:text-[18px] font-semibold leading-snug tracking-[-0.01em] text-balance">{title}</p>
          <p className="mt-0.5 text-[14px] leading-snug">{reach ? text : solve}</p>
        </div>
      </div>
      {reach && (
        <div className="mt-3 flex flex-wrap gap-2">
          {wa && (
            <a href={wa} target="_blank" rel="noopener noreferrer" className={cn(button, "bg-ink text-on-ink")}>
              <WhatsAppIcon className="size-4 text-[#25D366]" /> Falar com a loja
            </a>
          )}
          {phone && (
            <a href={`tel:${phone.replace(/\D/g, "")}`} className={cn(button, "border-[1.5px] border-amber-deep")}>
              <Phone className="size-4" /> Ligar
            </a>
          )}
        </div>
      )}
    </section>
  );
}

/** Os 6 números, em 3 + 3, que o cliente diz na entrega. `strong`: a caminho, quando ele vai precisar */
function CodeCard({ code, strong }: { code: string; strong: boolean }) {
  const digits = (
    <>
      <span aria-hidden className="inline-flex gap-[.34em]">
        <span>{code.slice(0, 3)}</span>
        <span>{code.slice(3)}</span>
      </span>
      {/* número a número: "042" lido como quarenta e dois não serve */}
      <span className="sr-only">{code.split("").join(", ")}</span>
    </>
  );
  if (strong)
    return (
      <section aria-labelledby="codigo-entrega" className="rounded-[20px] sm:rounded-[22px] bg-ink p-4 sm:p-5 text-center text-on-ink shadow-float">
        <h2 id="codigo-entrega" className="text-[15px] font-semibold">Código de entrega</h2>
        <p className="my-3 pl-[.05em] text-[clamp(40px,14vw,68px)] font-semibold leading-none tracking-[.05em] tabular-nums whitespace-nowrap">{digits}</p>
        <p className="text-[15px] font-medium leading-snug text-balance">Diga só quando o pedido estiver na sua mão.</p>
        <p className="mt-1 text-[13px] leading-snug opacity-80">Se quem entregar não pedir, está tudo certo.</p>
      </section>
    );
  return (
    <section aria-labelledby="codigo-entrega" className="flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-[20px] sm:rounded-[22px] bg-card p-3.5 sm:p-5 shadow-float">
      <div className="min-w-0 flex-[1_1_170px]">
        <h2 id="codigo-entrega" className="text-[15px] sm:text-[16px] font-semibold text-ink">Código de entrega</h2>
        <p className="mt-0.5 text-[13px] leading-snug text-balance text-fg-2">Diga só quando o pedido estiver na sua mão.</p>
        <p className="mt-0.5 text-[12.5px] leading-snug text-fg-3">Se quem entregar não pedir, está tudo certo.</p>
      </div>
      <p className="shrink-0 whitespace-nowrap text-[30px] font-semibold leading-none tracking-[.05em] tabular-nums text-ink">{digits}</p>
    </section>
  );
}
