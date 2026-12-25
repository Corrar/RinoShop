"use client";

import { ReferralCard } from "@/components/site/referral/referral-card";
import type { ReferralOffer } from "@/lib/referral";
import { slotText } from "@/lib/preferred-slot";
import type { StoreZone } from "@/lib/store-zone";
import { scheduleDue } from "@/lib/scheduled-order";
import { splitChoiceNote } from "@/lib/choice-ask";
import { answerText } from "@/lib/service-questions";
import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, BellRing, Bike, Check, ChefHat, Clock, MapPin, PackageCheck, Phone, ReceiptText, Stamp, Star, Store as StoreIcon, X } from "lucide-react";
import { daysText, etaText } from "@/lib/made-to-order";
import { amIWatching, cancelMyOrder, unwatchMyOrder, watchMyOrder } from "@/app/(site)/pedido/[id]/actions";
import { currentPushEndpoint, iosNeedsInstall, pushSupported, subscribePush } from "@/components/painel/order-sound";
import { ORDER_WAIT_ALERT_MIN, orderStatusLabel } from "@/lib/constants";
import { date, elapsedText, money } from "@/lib/format";
import { itemPriceText, orderTotalText } from "@/lib/price-type";
import { orderDeliveryText, orderDiscounts, quoteOnly } from "@/lib/cart";
import { cn, whatsappLink } from "@/lib/utils";
import { StoreLogo } from "@/components/brand/store-visuals";
import { WhatsAppIcon } from "@/components/site/icons";
import { toast } from "@/components/ui/toast";
import { runAction } from "@/lib/safe-action";
import type { OrderPixView } from "@/lib/order-pix";
import { saveHref } from "@/app/(site)/pedido/[id]/guardar/links";
import { AccountInvite } from "@/components/site/account-invite";
import { OrderPixCard } from "@/components/site/order-pix-card";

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
  updatedAt: string;
};

type Item = {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  note: string;
  options: { name: string }[];
  priceType?: string;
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
  customerName: string;
  address: string;
  reference: string;
  payment: string | null;
  changeFor: number | null;
  store: {
    slug: string;
    name: string;
    logoUrl: string | null;
    brandColor: string;
    whatsapp: string | null;
    phone: string | null;
    address: string;
  };
  /** loja de serviço: atendimento no local em vez de preparo e retirada */
  service?: boolean;
  /** serviço: dia e período preferidos, já por extenso ("sexta, 18/12, à tarde") */
  preferredWhen?: string;
  /** hora marcada (e não só a preferência) */
  preferredTimed?: boolean;
};

const PAY: Record<string, string> = { PIX: "Pix", CARD: "Cartão", CASH: "Dinheiro" };
const OPEN = ["NEW", "ACCEPTED", "READY"];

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
}) {
  const [snap, setSnap] = useState(initial);
  const tz = snap.tz;
  const time = (iso: string | null) => (iso ? date(iso, { hour: "2-digit", minute: "2-digit", timeZone: tz }) : null);
  const [pending, start] = useTransition();
  // relógio da tela: mostra o aviso de "loja ainda não viu" sem esperar outra resposta
  const [now, setNow] = useState(renderedAt);
  const router = useRouter();
  const open = OPEN.includes(snap.status);
  // entregue mas o Pix ainda não foi confirmado: continua consultando para mostrar a confirmação da loja
  const pixPending = snap.pix?.state === "PAY" || snap.pix?.state === "CLAIMED";
  const live = open || pixPending;
  const delivery = order.mode === "DELIVERY";
  const off = orderDiscounts(order);

  // Vindo da sacola, o Next rola até o início do segmento e o cabeçalho fixo cobre o número
  // do pedido. A tela de acompanhamento sempre abre no topo.
  useEffect(() => {
    const id = requestAnimationFrame(() => window.scrollTo({ top: 0 }));
    return () => cancelAnimationFrame(id);
  }, []);

  // enquanto espera o aceite, o relógio anda a cada 20 s
  useEffect(() => {
    // agendado: também depois do aceite, para virar "Em preparo" na hora certa
    if (snap.status !== "NEW" && !(snap.status === "ACCEPTED" && snap.scheduledSlot)) return;
    const first = window.setTimeout(() => setNow(Date.now()), 0);
    const t = window.setInterval(() => setNow(Date.now()), 20_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(t);
    };
  }, [snap.status, snap.scheduledSlot]);

  useEffect(() => {
    if (!live) return;
    let stop = false;
    let timer: number | undefined;
    // cada ciclo novo aposenta o anterior: voltar à aba com uma consulta no ar não deixa dois rodando
    let gen = 0;
    const url = `/api/pedido/${order.id}${token ? `?t=${encodeURIComponent(token)}` : ""}`;
    const tick = async () => {
      const run = ++gen;
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch(url, { cache: "no-store" });
          if (r.ok) {
            const next = (await r.json()) as Snapshot;
            if (!stop && run === gen) setSnap((prev) => (prev.updatedAt === next.updatedAt ? prev : next));
          }
        } catch {
          /* sem rede: tenta de novo no próximo ciclo */
        }
      }
      if (!stop && run === gen) timer = window.setTimeout(tick, 8000);
    };
    timer = window.setTimeout(tick, 8000);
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
  }, [live, order.id, token]);

  // encomenda: a loja providencia com o fornecedor; a previsão é uma data, não minutos
  const lead = snap.leadTimeDays ?? null;
  const eta = snap.status === "ACCEPTED" ? etaText(snap.acceptedAt, snap.etaMinutes, tz) : null;
  // agendado: a loja confirma quando abrir e prepara na hora combinada
  const scheduled = snap.scheduledSlot ?? null;
  const due = scheduled !== null && scheduleDue({ preferredSlot: scheduled, tz }, new Date(now));
  const steps = [
    { key: "NEW", label: lead ? "Encomenda enviada" : scheduled ? "Pedido agendado enviado" : "Pedido enviado", at: order.createdAt, icon: ReceiptText },
    {
      key: "ACCEPTED",
      label: lead ? "Loja confirmou e está providenciando" : order.service || (scheduled && !due) ? "Loja confirmou o pedido" : "Loja aceitou e está preparando",
      at: snap.acceptedAt,
      icon: lead ? PackageCheck : order.service ? Clock : ChefHat,
      hint: eta ? `Previsão: ${eta}` : scheduled ? `Para ${slotText(scheduled, new Date(now), { tz })}` : undefined,
    },
    {
      key: "READY",
      label: delivery ? (order.service ? "Profissional a caminho" : "Saiu para entrega") : lead ? "Chegou! Pronto para retirar" : order.service ? "Pronto para atender você" : "Pronto para retirar",
      at: snap.readyAt,
      icon: delivery ? Bike : StoreIcon,
    },
    { key: "COMPLETED", label: order.service ? "Concluído" : delivery ? "Entregue" : "Retirado", at: snap.completedAt, icon: Check },
  ];
  const waitedMin = Math.floor((now - new Date(order.createdAt).getTime()) / 60_000);
  // encomenda pode ter sido feita com a loja fechada: ela confirma quando abrir (sem alarme)
  const stalled = snap.status === "NEW" && waitedMin >= ORDER_WAIT_ALERT_MIN && !lead && (!scheduled || due);
  const order_ = ["NEW", "ACCEPTED", "READY", "COMPLETED"];
  const current = order_.indexOf(snap.status);

  const waText = `Olá! Sobre o meu pedido ${order.number} feito pelo Vitraa (${order.customerName}).`;
  const wa = whatsappLink(order.store.whatsapp, waText);
  const waNudge = whatsappLink(
    order.store.whatsapp,
    `Olá! Fiz o pedido ${order.number} pelo Vitraa há ${elapsedText(waitedMin)} (${order.customerName}) e ainda aparece como não aceito. Vocês conseguem conferir no painel?`,
  );

  return (
    <div className="grid gap-5">
      {/* cabeçalho */}
      <header className="flex items-center gap-3">
        <Link href={`/loja/${order.store.slug}`} className="press shrink-0">
          <StoreLogo name={order.store.name} logoUrl={order.store.logoUrl} color={order.store.brandColor} size={52} />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-[12.5px] font-semibold uppercase tracking-[.08em] text-fg-3">Pedido {order.number}</p>
          <h1 className="truncate text-[22px] font-semibold leading-tight tracking-[-0.02em] text-ink md:text-[26px]">
            {order.store.name}
          </h1>
          <p className="text-[13px] text-fg-2">Feito {date(order.createdAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: tz })}</p>
        </div>
      </header>

      {/* status */}
      {snap.pix && pixPending && (
        <OrderPixCard
          pix={snap.pix}
          orderId={order.id}
          token={token}
          onClaimed={() => setSnap((s) => (s.pix ? { ...s, pix: { ...s.pix, state: "CLAIMED" } } : s))}
        />
      )}

      <section className="rounded-[22px] bg-card p-5 shadow-float" aria-live="polite">
        {snap.status === "CANCELLED" ? (
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-coral-soft text-coral">
              <X className="size-5" strokeWidth={2.6} />
            </span>
            <div>
              <p className="text-[18px] font-semibold text-ink">Pedido cancelado</p>
              <p className="mt-0.5 text-[13.5px] text-fg-2">
                {snap.cancelledBy === "CUSTOMER" ? "Você cancelou este pedido." : `A loja cancelou${snap.cancelReason ? `: ${snap.cancelReason}` : "."}`}
                {snap.cancelledAt && <> · {time(snap.cancelledAt)}</>}
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3">
              <p className="text-[19px] font-semibold tracking-[-0.01em] text-ink">{orderStatusLabel(snap.status, order.mode, order.service, Boolean(lead), scheduled !== null && !due)}</p>
              {open && <span className="live-pulse mr-1" role="img" aria-label="Atualizando ao vivo" title="Atualizando ao vivo" />}
            </div>
            {snap.status === "NEW" && !stalled && (
              <p className="mt-1 text-[13.5px] text-fg-2">
                {lead
                  ? `A loja confirma a encomenda assim que puder (se estiver fechada, quando abrir). Depois disso, fica pronta em até ${daysText(lead)}.`
                  : scheduled
                    ? `Seu pedido está agendado para ${slotText(scheduled, new Date(now), { tz })}. A loja confirma quando abrir.`
                    : "A loja já recebeu e vai confirmar em instantes."}
              </p>
            )}
            {stalled && (
              <p className="mt-4 flex items-start gap-2.5 rounded-[14px] bg-[#FFF4DB] p-3.5 text-[13.5px] leading-snug text-fg" role="status">
                <Clock className="mt-px size-4 shrink-0 text-[#b7791f]" />
                <span>
                  <b className="font-semibold text-ink">A loja ainda não viu seu pedido.</b> Ele chegou há {elapsedText(waitedMin)} e{" "}
                  {snap.storeReminded ? "já avisamos a loja de novo" : "estamos avisando a loja de novo"}. Se preferir, chame no WhatsApp.
                </span>
              </p>
            )}
            <ol className="mt-5 grid gap-0">
              {steps.map((s, i) => {
                const done = i <= current;
                const active = i === current && open;
                const Icon = s.icon;
                return (
                  <li key={s.key} className="relative flex gap-3 pb-5 last:pb-0">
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
                      <Icon className="size-[18px]" strokeWidth={2.2} />
                    </span>
                    <div className="min-w-0 pt-1.5">
                      <p className={cn("text-[14.5px] font-medium", done ? "text-ink" : "text-fg-3")}>{s.label}</p>
                      {done && s.at && <p className="text-[12.5px] text-fg-2">{time(s.at)}</p>}
                      {s.hint && <p className="mt-0.5 inline-flex items-center gap-1 text-[12.5px] font-medium text-mint"><Clock className="size-3.5" />{s.hint}</p>}
                    </div>
                  </li>
                );
              })}
            </ol>
            {stampOffer && <StampOffer href={saveHref(order.id, token)} offer={stampOffer} />}
            {snap.status === "COMPLETED" && askReview && <RateCard orderId={order.id} token={token} storeName={order.store.name} needsLogin={reviewNeedsLogin} />}
            {!stampOffer && accountInvite && <AccountInvite orderId={order.id} token={token} loggedIn={accountInvite === "logged"} className="mt-5" />}
            {snap.status === "COMPLETED" && invite && <ReferralCard offer={invite} className="mt-4 bg-sunken/70 shadow-none" />}
          </>
        )}

        <div className="mt-5 flex flex-wrap gap-2 border-t border-line pt-4">
          {wa && (
            <a
              href={stalled && waNudge ? waNudge : wa}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                "press inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13.5px] font-semibold",
                stalled ? "bg-ink text-on-ink hover:bg-ink/90" : "bg-sunken text-ink hover:bg-raised",
              )}
            >
              <WhatsAppIcon className="size-4 text-[#25D366]" /> {stalled ? "Chamar a loja" : "Falar com a loja"}
            </a>
          )}
          {order.store.phone && (
            <a
              href={`tel:${order.store.phone.replace(/\D/g, "")}`}
              className="press inline-flex h-10 items-center gap-2 rounded-full bg-sunken px-4 text-[13.5px] font-semibold text-ink hover:bg-raised"
            >
              <Phone className="size-4" /> Ligar
            </a>
          )}
          {open && pushKey && <PushToggle orderId={order.id} token={token} pushKey={pushKey} />}
          {snap.status === "NEW" && (
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (!confirm("Cancelar este pedido? A loja ainda não começou a preparar.")) return;
                start(async () => {
                  // runAction mostra o aviso (sucesso ou erro) e nunca joga a tela no erro
                  const r = await runAction(() => cancelMyOrder(order.id, token));
                  if (!r) return;
                  if (r.ok) {
                    setSnap((s) => ({ ...s, status: "CANCELLED", cancelledBy: "CUSTOMER", cancelledAt: new Date().toISOString() }));
                    router.refresh();
                  } else {
                    // a loja mudou o pedido antes: mostra o status de agora, sem esperar o próximo ciclo
                    try {
                      const res = await fetch(`/api/pedido/${order.id}${token ? `?t=${encodeURIComponent(token)}` : ""}`, { cache: "no-store" });
                      if (res.ok) setSnap((await res.json()) as Snapshot);
                    } catch {
                      /* sem rede: o ciclo de 8 s atualiza */
                    }
                  }
                })
              }}
              className="press ml-auto inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-semibold text-coral hover:bg-coral-soft disabled:opacity-50"
            >
              Cancelar pedido
            </button>
          )}
        </div>
      </section>

      {snap.pix && !pixPending && <OrderPixCard pix={snap.pix} orderId={order.id} token={token} onClaimed={() => undefined} />}

      {/* detalhes */}
      <section className="rounded-[22px] bg-card p-5 shadow-float">
        <h2 className="text-[16px] font-semibold text-ink">Resumo</h2>
        <ul className="mt-3 grid gap-2.5">
          {order.items.map((it, i) => (
            <li key={`${it.productId}-${i}`} className="flex items-start gap-3 text-[14px]">
              <span className="grid h-6 min-w-6 shrink-0 place-items-center rounded-[6px] bg-sunken px-1 text-[12.5px] font-semibold tabular-nums text-fg-2">
                {it.qty}
              </span>
              <span className="min-w-0 flex-1">
                <span className="text-fg">{it.name}</span>
                {it.options.length > 0 && (
                  <span className="block text-[12.5px] text-fg-2">{it.options.map((o) => o.name).join(", ")}</span>
                )}
                {it.answers?.map((a) => (
                  <span key={a.q} className="block text-[12.5px] text-fg-2">
                    {answerText(a)}
                  </span>
                ))}
                {splitChoiceNote(it.note).choices.map((c) => (
                  <span key={c.key} className="block text-[12.5px] text-fg-2">
                    {c.key}: {c.value}
                  </span>
                ))}
                {splitChoiceNote(it.note).rest && <span className="block text-[12.5px] text-fg-3">Obs.: {splitChoiceNote(it.note).rest}</span>}
              </span>
              <span className="shrink-0 tabular-nums text-fg-2">{itemPriceText(it)}</span>
            </li>
          ))}
        </ul>
        <dl className="mt-4 grid gap-1.5 border-t border-line pt-3 text-[13.5px]">
          <Row label="Subtotal" value={money(order.subtotal)} />
          {off.items > 0 && <Row label={`Desconto${order.couponCode ? ` (${order.couponCode})` : ""}`} value={`-${money(off.items)}`} tone="mint" />}
          {off.loyalty > 0 && <Row label="Prêmio do cartão fidelidade" value={`-${money(off.loyalty)}`} tone="mint" />}
          {delivery && <Row label={order.service ? "Deslocamento" : "Entrega"} value={orderDeliveryText(order, off.delivery, order.couponCode)} />}
          <Row label="Total" value={orderTotalText(order)} strong />
          {order.items.some((i) => i.priceType) && (
            <p className="text-right text-[12.5px] leading-snug text-fg-2">O valor final a loja confirma com você.</p>
          )}
        </dl>
        <div className="mt-4 grid gap-2 rounded-[16px] bg-sunken p-3.5 text-[13.5px] text-fg">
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
          {order.preferredWhen && (
            <p className="flex items-start gap-2">
              <Clock className="mt-0.5 size-4 shrink-0 text-fg-3" />
              <span>
                {order.preferredTimed ? (
                  <>
                    {scheduled ? "Agendado para" : "Marcado para"} <b className="font-medium">{order.preferredWhen}</b>
                  </>
                ) : (
                  <>
                    Você prefere <b className="font-medium">{order.preferredWhen}</b>
                    <span className="text-fg-2"> · a loja confirma com você</span>
                  </>
                )}
              </span>
            </p>
          )}
          {order.payment ? (
            <p className="flex items-start gap-2">
              <ReceiptText className="mt-0.5 size-4 shrink-0 text-fg-3" />
              <span>
                Pagamento: <b className="font-medium">{PAY[order.payment] ?? order.payment}</b>, direto para a loja
                {order.payment === "CASH" && (order.changeFor ? ` (troco para ${money(order.changeFor)})` : " (sem troco)")}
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

      <p className="text-center text-[12.5px] text-fg-3">
        Guarde este link: é por ele que você acompanha o pedido{token ? " (também fica em Meus pedidos neste aparelho)" : ""}.
      </p>
    </div>
  );
}

function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: "mint" }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={cn(strong ? "font-semibold text-ink" : "text-fg-2")}>{label}</dt>
      <dd className={cn("tabular-nums", strong ? "text-[15.5px] font-semibold text-ink" : tone === "mint" ? "text-mint" : "text-fg")}>{value}</dd>
    </div>
  );
}

/** "Avisar no celular": push quando a loja aceitar, despachar ou cancelar */
function PushToggle({ orderId, token, pushKey }: { orderId: string; token: string | null; pushKey: string }) {
  const [state, setState] = useState<"hidden" | "off" | "on" | "busy">("hidden");

  useEffect(() => {
    let alive = true;
    if (!pushSupported() && !iosNeedsInstall()) return;
    void (async () => {
      const endpoint = await currentPushEndpoint();
      const on = endpoint ? await amIWatching(orderId, endpoint).catch(() => false) : false;
      if (alive) setState(on ? "on" : "off");
    })();
    return () => {
      alive = false;
    };
  }, [orderId]);

  if (state === "hidden") return null;
  const on = state === "on";

  const toggle = async () => {
    if (iosNeedsInstall()) {
      toast("No iPhone, toque em Compartilhar › Adicionar à Tela de Início e abra o Vitraa por lá para receber avisos.");
      return;
    }
    setState("busy");
    try {
      if (on) {
        const endpoint = await currentPushEndpoint();
        if (endpoint) await unwatchMyOrder(orderId, endpoint);
        setState("off");
        toast.success("Avisos deste pedido desligados.");
        return;
      }
      const perm = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
      if (perm !== "granted") {
        toast.error("Avisos bloqueados no navegador. Libere as notificações do site para ativar.");
        setState("off");
        return;
      }
      const sub = await subscribePush(pushKey);
      if (!sub) {
        toast.error("Este aparelho não aceitou os avisos. A página continua se atualizando sozinha.");
        setState("off");
        return;
      }
      const r = await watchMyOrder(orderId, token, sub);
      if (r.ok) toast.success(r.message);
      else toast.error(r.message);
      setState(r.ok ? "on" : "off");
    } catch {
      toast.error("Não deu para ativar os avisos agora.");
      setState(on ? "on" : "off");
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={state === "busy"}
      aria-pressed={on}
      className={cn(
        "press inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13.5px] font-semibold disabled:opacity-60",
        on ? "bg-mint-soft text-mint hover:bg-mint-soft/80" : "bg-sunken text-ink hover:bg-raised",
      )}
    >
      {on ? <BellRing className="size-4" /> : <Bell className="size-4" />}
      {on ? "Avisos ligados" : "Avisar no celular"}
    </button>
  );
}

/**
 * Pedido feito sem conta numa loja com cartão fidelidade: entrar guarda o pedido e vale o selo.
 * Link comum (<a>), sem pré-carregamento: o destino depende do login.
 */
function StampOffer({ href, offer }: { href: string; offer: { goal: number; label: string } }) {
  return (
    <a href={href} className="press mt-5 flex items-center gap-3 rounded-[14px] bg-coral-soft py-3 pl-3.5 pr-3">
      <Stamp className="size-5 shrink-0 text-coral" />
      <span className="min-w-0 flex-1 text-[13.5px] leading-snug text-fg-2">
        <b className="block font-semibold text-ink">Este pedido vale 1 selo</b>
        Junte {offer.goal} e ganhe {offer.label}.
      </span>
      <span className="shrink-0 rounded-full bg-ink px-3.5 py-2 text-[13px] font-semibold text-on-ink">Guardar</span>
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
    <div className="mt-5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-[14px] bg-sunken/70 py-2 pl-3.5 pr-1.5">
      <p className="min-w-0 text-[13.5px] leading-snug text-fg-2">
        <b className="font-semibold text-ink">Como foi?</b> {needsLogin ? "Entre na sua conta e dê sua nota." : "Sua nota ajuda outros clientes."}
      </p>
      <span className="flex shrink-0" role="group" aria-label={`Avaliar ${storeName}`}>
        {[1, 2, 3, 4, 5].map((n) => (
          <a
            key={n}
            href={href(n)}
            aria-label={`${n} estrela${n > 1 ? "s" : ""}`}
            className="group/star grid size-9 place-items-center rounded-full transition-transform duration-200 ease-spring hover:scale-125 active:scale-90"
          >
            <Star className="size-5 fill-transparent text-amber transition-colors group-hover/star:fill-amber" strokeWidth={2} />
          </a>
        ))}
      </span>
    </div>
  );
}
