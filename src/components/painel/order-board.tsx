"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  Bell,
  BellOff,
  Bike,
  Check,
  ChefHat,
  Clock,
  MapPin,
  Pause,
  Phone,
  Play,
  Printer,
  ReceiptText,
  Store as StoreIcon,
  UserRound,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { advanceOrderAction, cancelOrderAction, setAcceptingOrders } from "@/app/painel/pedidos/actions";
import { CANCEL_REASONS, orderNextLabel, orderNumber, orderStatusLabel } from "@/lib/constants";
import type { BoardOrder } from "@/lib/orders";
import { date, money } from "@/lib/format";
import { cn, whatsappLink } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { WhatsAppIcon } from "@/components/site/icons";
import { useLocalStore } from "@/components/site/cart/local-store";
import { notificationsSupported, notify, playChime, soundBlocked, soundStore, unlockSound } from "./order-sound";

/* ==========================================================================
   Quadro de pedidos ao vivo: consulta o servidor a cada poucos segundos,
   toca um som (e repete) enquanto houver pedido novo sem resposta.
   ========================================================================== */

type Column = "NEW" | "ACCEPTED" | "READY";
const COLUMNS: { key: Column; title: string; empty: string; tone: string }[] = [
  { key: "NEW", title: "Novos", empty: "Nenhum pedido esperando.", tone: "bg-coral" },
  { key: "ACCEPTED", title: "Em preparo", empty: "Nada em preparo.", tone: "bg-amber" },
  { key: "READY", title: "Prontos / a caminho", empty: "Nada pronto ou em entrega.", tone: "bg-mint" },
];
const ETAS = [15, 30, 45, 60];
const PAY: Record<string, string> = { PIX: "Pix", CARD: "Cartão", CASH: "Dinheiro" };
const POLL_VISIBLE = 6000;
const POLL_HIDDEN = 12000;
const REPEAT_MS = 25000;

const minutesSince = (iso: string, now: number) => Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
function ago(iso: string, now: number) {
  const m = minutesSince(iso, now);
  if (m < 1) return "agora";
  if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60);
  return `há ${h}h${m % 60 ? String(m % 60).padStart(2, "0") : ""}`;
}
const hhmm = (iso: string | null) => (iso ? date(iso, { hour: "2-digit", minute: "2-digit" }) : "");

export function OrderBoard({
  initial,
  acceptingOrders,
  storeName,
  storeOpen,
}: {
  initial: BoardOrder[];
  acceptingOrders: boolean;
  storeName: string;
  storeOpen: boolean;
}) {
  const router = useRouter();
  const [orders, setOrders] = useState(initial);
  const [accepting, setAccepting] = useState(acceptingOrders);
  const [now, setNow] = useState(() => Date.now());
  const [offline, setOffline] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Column>("NEW");
  const [showDone, setShowDone] = useState(false);
  const sound = useLocalStore(soundStore);
  const [blocked, setBlocked] = useState(false);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  const seen = useRef(new Set(initial.map((o) => o.id)));
  const lastChime = useRef(0);

  const newOrders = orders.filter((o) => o.status === "NEW");

  /* ------------------------------ atualização ------------------------------ */
  const refresh = useCallback(async () => {
    try {
      const r = await fetch("/api/painel/pedidos", { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      const data = (await r.json()) as { orders: BoardOrder[]; acceptingOrders: boolean };
      setOffline(false);
      setOrders(data.orders);
      setAccepting(data.acceptingOrders);
      const fresh = data.orders.filter((o) => o.status === "NEW" && !seen.current.has(o.id));
      for (const o of data.orders) seen.current.add(o.id);
      if (fresh.length) {
        playChime();
        lastChime.current = Date.now();
        const first = fresh[0];
        const title = fresh.length > 1 ? `${fresh.length} pedidos novos` : `Novo pedido ${orderNumber(first.number)}`;
        toast.success(`${title} — ${first.customerName}, ${money(first.total)}`);
        if (document.visibilityState !== "visible")
          void notify(title, `${first.customerName} · ${money(first.total)} · ${first.mode === "DELIVERY" ? "Entrega" : "Retirada"}`);
        router.refresh(); // contador do menu
      }
    } catch {
      setOffline(true);
    }
  }, [router]);

  useEffect(() => {
    let timer: number | undefined;
    let stop = false;
    const loop = async () => {
      await refresh();
      if (!stop) timer = window.setTimeout(loop, document.visibilityState === "visible" ? POLL_VISIBLE : POLL_HIDDEN);
    };
    timer = window.setTimeout(loop, POLL_VISIBLE);
    const onVis = () => {
      if (document.visibilityState === "visible") {
        window.clearTimeout(timer);
        void loop();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh]);

  // relógio (tempo de espera nos cartões) + alarme repetido enquanto houver pedido novo
  const hasNew = newOrders.length > 0;
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(Date.now());
      setBlocked(soundBlocked());
      if (hasNew && Date.now() - lastChime.current > REPEAT_MS) {
        playChime();
        lastChime.current = Date.now();
      }
    }, 5000);
    return () => window.clearInterval(id);
  }, [hasNew]);

  // título da aba pisca a contagem de novos
  useEffect(() => {
    const base = "Pedidos · Painel RinoShop";
    document.title = hasNew ? `(${newOrders.length}) Novo pedido! · ${storeName}` : base;
    return () => {
      document.title = base;
    };
  }, [hasNew, newOrders.length, storeName]);

  // estado inicial de som/notificação (só existe no navegador)
  useEffect(() => {
    const unlock = () => {
      unlockSound();
      window.setTimeout(() => setBlocked(soundBlocked()), 50);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    const id = window.setTimeout(() => {
      setBlocked(soundBlocked());
      setPerm(notificationsSupported() ? Notification.permission : "unsupported");
    }, 0);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  /* --------------------------------- ações --------------------------------- */
  const patch = (id: string, data: Partial<BoardOrder>) => setOrders((list) => list.map((o) => (o.id === id ? { ...o, ...data } : o)));

  async function advance(o: BoardOrder, eta?: number | null) {
    const res = await advanceOrderAction({ orderId: o.id, from: o.status, eta: eta ?? null });
    if (!res.ok) {
      toast.error(res.message);
      void refresh();
      return false;
    }
    const at = new Date().toISOString();
    patch(o.id, {
      status: res.status as BoardOrder["status"],
      ...(res.status === "ACCEPTED" ? { acceptedAt: at, etaMinutes: eta ?? o.etaMinutes } : {}),
      ...(res.status === "READY" ? { readyAt: at } : {}),
      ...(res.status === "COMPLETED" ? { completedAt: at } : {}),
    });
    router.refresh();
    return true;
  }

  async function cancel(o: BoardOrder, reason: string) {
    const res = await cancelOrderAction({ orderId: o.id, reason });
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    patch(o.id, { status: "CANCELLED", cancelledAt: new Date().toISOString(), cancelledBy: "STORE", cancelReason: reason });
    toast.success(res.message);
    router.refresh();
    return true;
  }

  const [toggling, startToggle] = useTransition();
  function toggleAccepting() {
    const next = !accepting;
    if (!next && !confirm("Pausar os pedidos pelo app? Os clientes verão o aviso “Pedidos pausados” na sua loja.")) return;
    startToggle(async () => {
      const res = await setAcceptingOrders(next);
      if (res.ok) {
        setAccepting(next);
        toast.success(res.message);
      } else toast.error(res.message);
    });
  }

  async function askNotifications() {
    unlockSound();
    if (!notificationsSupported()) return;
    const p = await Notification.requestPermission();
    setPerm(p);
    if (p === "granted") toast.success("Pronto! Você recebe um aviso mesmo com o painel em outra aba.");
  }

  const byCol = useMemo(() => {
    const m: Record<Column, BoardOrder[]> = { NEW: [], ACCEPTED: [], READY: [] };
    for (const o of orders) if (o.status in m) m[o.status as Column].push(o);
    // mais antigo primeiro: quem espera há mais tempo fica no topo
    for (const k of Object.keys(m) as Column[]) m[k].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return m;
  }, [orders]);
  const done = orders.filter((o) => o.status === "COMPLETED" || o.status === "CANCELLED");
  const sel = orders.find((o) => o.id === selected) ?? null;

  return (
    <div className="grid gap-4">
      {/* barra de controle */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={toggleAccepting}
          disabled={toggling}
          aria-pressed={accepting}
          className={cn(
            "inline-flex h-10 items-center gap-2 rounded-full px-4 text-[13.5px] font-semibold transition-colors disabled:opacity-60",
            accepting ? "bg-mint-soft text-[#2e7d4f] hover:brightness-[.98]" : "bg-[#FFF4DB] text-[#8a5a00] hover:brightness-[.98]",
          )}
        >
          {accepting ? (
            <>
              <span className="relative flex size-2.5">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-mint opacity-60" />
                <span className="relative inline-flex size-2.5 rounded-full bg-mint" />
              </span>
              Recebendo pedidos
              <Pause className="size-4 opacity-70" />
            </>
          ) : (
            <>
              <Pause className="size-4" /> Pedidos pausados
              <span className="inline-flex items-center gap-1 rounded-full bg-white/70 px-2 py-0.5 text-[12px]">
                <Play className="size-3" /> Retomar
              </span>
            </>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            unlockSound();
            soundStore.set(!sound);
            if (!sound) window.setTimeout(playChime, 60);
          }}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-card px-4 text-[13.5px] font-medium text-ink shadow-float hover:bg-hover"
          title={sound ? "Desligar o som" : "Ligar o som"}
        >
          {sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4 text-fg-3" />}
          {sound ? "Som ligado" : "Som desligado"}
        </button>

        {perm !== "unsupported" && perm !== "granted" && (
          <button
            type="button"
            onClick={askNotifications}
            disabled={perm === "denied"}
            title={perm === "denied" ? "As notificações foram bloqueadas nas configurações do navegador." : undefined}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-card px-4 text-[13.5px] font-medium text-ink shadow-float hover:bg-hover disabled:opacity-50"
          >
            {perm === "denied" ? <BellOff className="size-4" /> : <Bell className="size-4" />}
            {perm === "denied" ? "Notificações bloqueadas" : "Ativar notificações"}
          </button>
        )}

        <span className={cn("ml-auto inline-flex items-center gap-1.5 text-[12.5px]", offline ? "text-danger" : "text-fg-3")}>
          <span className={cn("size-1.5 rounded-full", offline ? "bg-danger" : "bg-mint")} />
          {offline ? "Sem conexão — tentando de novo…" : "Atualiza sozinho"}
        </span>
      </div>

      {sound && blocked && (
        <button
          type="button"
          onClick={() => {
            unlockSound();
            window.setTimeout(() => {
              setBlocked(soundBlocked());
              playChime();
            }, 60);
          }}
          className="flex items-center gap-3 rounded-[16px] bg-[#FFF4DB] px-4 py-3 text-left text-[13.5px] text-[#6b4a00]"
        >
          <Volume2 className="size-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <b className="font-semibold">Toque aqui para liberar o som.</b> O navegador só toca o aviso de pedido novo depois de um toque
            na página.
          </span>
        </button>
      )}

      {!storeOpen && (
        <p className="rounded-[16px] bg-sunken px-4 py-3 text-[13.5px] text-fg-2">
          Sua loja ainda não está publicada no app (em análise ou suspensa). Os pedidos começam a chegar quando ela estiver ativa.
        </p>
      )}

      {/* abas no celular */}
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:hidden" role="tablist" aria-label="Etapa">
        {COLUMNS.map((c) => (
          <button
            key={c.key}
            type="button"
            role="tab"
            aria-selected={tab === c.key}
            onClick={() => setTab(c.key)}
            className={cn(
              "inline-flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-[13.5px] font-medium transition-colors",
              tab === c.key ? "bg-ink text-white" : "bg-card text-fg-2 shadow-float",
            )}
          >
            {c.title}
            <span
              className={cn(
                "grid h-5 min-w-5 place-items-center rounded-full px-1 text-[11px] font-bold tabular-nums",
                c.key === "NEW" && byCol.NEW.length ? "bg-coral text-white" : tab === c.key ? "bg-white/20" : "bg-sunken",
              )}
            >
              {byCol[c.key].length}
            </span>
          </button>
        ))}
      </div>

      {/* colunas */}
      <div className="grid items-start gap-4 lg:grid-cols-3">
        {COLUMNS.map((c) => (
          <section key={c.key} className={cn("grid gap-3 rounded-[22px] bg-sunken/60 p-3", tab !== c.key && "max-lg:hidden")}>
            <h2 className="flex items-center gap-2 px-1 text-[14px] font-semibold text-ink">
              <span className={cn("size-2 rounded-full", c.tone)} />
              {c.title}
              <span className="text-fg-3">{byCol[c.key].length}</span>
            </h2>
            {byCol[c.key].length === 0 ? (
              <p className="rounded-[16px] border border-dashed border-line-2 px-4 py-8 text-center text-[13px] text-fg-3">{c.empty}</p>
            ) : (
              byCol[c.key].map((o) => (
                <OrderCard key={o.id} o={o} now={now} onOpen={() => setSelected(o.id)} onAdvance={advance} />
              ))
            )}
          </section>
        ))}
      </div>

      {/* finalizados */}
      {done.length > 0 && (
        <section className="rounded-[22px] bg-card p-4 shadow-float">
          <button
            type="button"
            onClick={() => setShowDone((v) => !v)}
            className="flex w-full items-center justify-between gap-3 text-left"
            aria-expanded={showDone}
          >
            <span className="text-[14.5px] font-semibold text-ink">
              Finalizados nas últimas horas <span className="font-normal text-fg-3">· {done.length}</span>
            </span>
            <span className="text-[13px] font-medium text-coral">{showDone ? "Esconder" : "Mostrar"}</span>
          </button>
          {showDone && (
            <ul className="mt-3 divide-y divide-line">
              {done.map((o) => (
                <li key={o.id}>
                  <button type="button" onClick={() => setSelected(o.id)} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-hover">
                    <b className="w-14 shrink-0 text-[13px] font-semibold tabular-nums text-fg-2">{orderNumber(o.number)}</b>
                    <span className="min-w-0 flex-1 truncate text-[14px] text-ink">{o.customerName}</span>
                    <span className={cn("shrink-0 text-[12.5px] font-medium", o.status === "CANCELLED" ? "text-coral" : "text-mint")}>
                      {orderStatusLabel(o.status, o.mode)}
                    </span>
                    <span className="w-20 shrink-0 text-right text-[13px] tabular-nums text-fg-2">{money(o.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <p className="text-[12.5px] text-fg-3">
        Deixe esta tela aberta no computador ou celular do balcão. Pedidos mais antigos ficam no{" "}
        <Link href="/painel/pedidos/historico" className="font-medium text-coral hover:underline">
          Histórico
        </Link>
        .
      </p>

      {sel && <OrderDialog o={sel} now={now} onClose={() => setSelected(null)} onAdvance={advance} onCancel={cancel} />}
    </div>
  );
}

/* --------------------------------- cartão --------------------------------- */

function OrderCard({
  o,
  now,
  onOpen,
  onAdvance,
}: {
  o: BoardOrder;
  now: number;
  onOpen: () => void;
  onAdvance: (o: BoardOrder, eta?: number | null) => Promise<boolean>;
}) {
  const [busy, setBusy] = useState(false);
  const wait = minutesSince(o.createdAt, now);
  const late = o.status === "NEW" ? wait >= 5 : o.status === "ACCEPTED" && o.etaMinutes ? minutesSince(o.acceptedAt ?? o.createdAt, now) > o.etaMinutes : false;
  const shown = o.items.slice(0, 3);
  const more = o.items.length - shown.length;
  const next = orderNextLabel(o.status, o.mode);

  async function run(eta?: number) {
    setBusy(true);
    await onAdvance(o, eta);
    setBusy(false);
  }

  return (
    <article className={cn("rounded-[18px] bg-card p-3.5 shadow-float", o.status === "NEW" && "ring-2 ring-coral/70")}>
      <button type="button" onClick={onOpen} className="block w-full text-left">
        <div className="flex items-center gap-2">
          <b className="text-[15px] font-bold tabular-nums text-ink">{orderNumber(o.number)}</b>
          <span className={cn("inline-flex items-center gap-1 text-[12.5px]", late ? "font-semibold text-coral" : "text-fg-3")}>
            <Clock className="size-3.5" /> {ago(o.createdAt, now)}
          </span>
          <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-sunken px-2 py-0.5 text-[11.5px] font-medium text-fg-2">
            {o.mode === "DELIVERY" ? <Bike className="size-3.5" /> : <StoreIcon className="size-3.5" />}
            {o.mode === "DELIVERY" ? "Entrega" : o.mode === "PICKUP" ? "Retirada" : "Combinar"}
          </span>
        </div>
        <p className="mt-1.5 truncate text-[14.5px] font-semibold text-ink">{o.customerName}</p>
        {o.mode === "DELIVERY" && o.address && <p className="truncate text-[12.5px] text-fg-2">{o.address}</p>}
        <ul className="mt-2 grid gap-0.5 text-[13px] text-fg">
          {shown.map((it, i) => (
            <li key={i} className="truncate">
              <b className="font-semibold tabular-nums">{it.qty}×</b> {it.name}
              {it.note && <span className="text-fg-3"> · {it.note}</span>}
            </li>
          ))}
          {more > 0 && <li className="text-fg-3">+ {more} {more === 1 ? "item" : "itens"}</li>}
        </ul>
        <div className="mt-2 flex items-baseline justify-between gap-2 border-t border-line pt-2 text-[13px]">
          <span className="text-fg-2">
            {o.payment ? PAY[o.payment] : "—"}
            {o.payment === "CASH" && o.changeFor ? ` · troco p/ ${money(o.changeFor)}` : ""}
          </span>
          <b className="text-[15px] font-semibold tabular-nums text-ink">{money(o.total)}</b>
        </div>
        {o.status === "ACCEPTED" && o.etaMinutes && (
          <p className="mt-1 text-[12px] text-fg-3">
            Aceito às {hhmm(o.acceptedAt)} · previsão {o.etaMinutes} min
          </p>
        )}
      </button>

      {o.status === "NEW" ? (
        <div className="mt-3 grid gap-2">
          <div className="grid grid-cols-4 gap-1.5">
            {ETAS.map((m) => (
              <button
                key={m}
                type="button"
                disabled={busy}
                onClick={() => run(m)}
                className="h-9 rounded-full bg-sunken text-[12.5px] font-semibold text-ink transition-colors hover:bg-raised disabled:opacity-50"
                title={`Aceitar com previsão de ${m} minutos`}
              >
                {m} min
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => run()}
            className="h-10 rounded-full bg-coral text-[14px] font-semibold text-white transition-[filter] hover:brightness-95 disabled:opacity-60"
          >
            {busy ? "Aceitando…" : "Aceitar pedido"}
          </button>
        </div>
      ) : (
        next && (
          <button
            type="button"
            disabled={busy}
            onClick={() => run()}
            className="mt-3 h-10 w-full rounded-full bg-ink text-[13.5px] font-semibold text-white transition-[filter] hover:brightness-110 disabled:opacity-60"
          >
            {busy ? "Salvando…" : next}
          </button>
        )
      )}
    </article>
  );
}

/* --------------------------------- detalhe --------------------------------- */

function OrderDialog({
  o,
  now,
  onClose,
  onAdvance,
  onCancel,
}: {
  o: BoardOrder;
  now: number;
  onClose: () => void;
  onAdvance: (o: BoardOrder, eta?: number | null) => Promise<boolean>;
  onCancel: (o: BoardOrder, reason: string) => Promise<boolean>;
}) {
  const [busy, setBusy] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState<string>(CANCEL_REASONS[0]);
  const [custom, setCustom] = useState("");
  const open = o.status === "NEW" || o.status === "ACCEPTED" || o.status === "READY";
  const next = orderNextLabel(o.status, o.mode);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  const wa = whatsappLink(
    o.customerPhone,
    `Olá, ${o.customerName.split(" ")[0]}! Aqui é da loja, sobre o seu pedido ${orderNumber(o.number)} feito pelo RinoShop.`,
  );
  const phoneLabel = o.customerPhone.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Pedido ${orderNumber(o.number)}`}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-[560px] flex-col overflow-hidden rounded-t-[26px] bg-bg shadow-2xl sm:rounded-[26px]"
      >
        <header className="flex items-start gap-3 px-5 pb-3 pt-5">
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold uppercase tracking-[.08em] text-fg-3">
              Pedido {orderNumber(o.number)} · {hhmm(o.createdAt)} ({ago(o.createdAt, now)})
            </p>
            <h2 className="mt-0.5 text-[20px] font-semibold tracking-[-0.02em] text-ink">{orderStatusLabel(o.status, o.mode)}</h2>
            {o.status === "CANCELLED" && o.cancelReason && (
              <p className="text-[13px] text-coral">
                {o.cancelledBy === "CUSTOMER" ? "Cancelado pelo cliente" : `Motivo: ${o.cancelReason}`}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-fg-2 hover:bg-raised">
            <X className="size-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
          <Box title="Cliente" icon={<UserRound className="size-4" />}>
            <p className="text-[15px] font-semibold text-ink">{o.customerName}</p>
            <p className="text-[13px] text-fg-2">
              {phoneLabel}
              {!o.hasAccount && <span className="text-fg-3"> · pediu sem conta</span>}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {wa && (
                <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-card px-3.5 text-[13px] font-semibold text-ink shadow-float hover:bg-hover">
                  <WhatsAppIcon className="size-4 text-[#25D366]" /> WhatsApp
                </a>
              )}
              <a href={`tel:${o.customerPhone}`} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-card px-3.5 text-[13px] font-semibold text-ink shadow-float hover:bg-hover">
                <Phone className="size-4" /> Ligar
              </a>
            </div>
          </Box>

          <Box
            title={o.mode === "DELIVERY" ? "Entrega" : o.mode === "PICKUP" ? "Retirada no balcão" : "Recebimento"}
            icon={o.mode === "DELIVERY" ? <MapPin className="size-4" /> : <StoreIcon className="size-4" />}
          >
            {o.mode === "DELIVERY" ? (
              <>
                <p className="text-[14.5px] text-ink">{o.address}</p>
                {o.reference && <p className="text-[13px] text-fg-2">Ref.: {o.reference}</p>}
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${o.address}, Rinópolis - SP`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1.5 inline-flex text-[13px] font-semibold text-coral hover:underline"
                >
                  Abrir no mapa
                </a>
              </>
            ) : (
              <p className="text-[14px] text-fg-2">{o.mode === "PICKUP" ? "O cliente vem buscar na loja." : "Combine com o cliente."}</p>
            )}
          </Box>

          <Box title="Itens" icon={<ReceiptText className="size-4" />}>
            <ul className="grid gap-2">
              {o.items.map((it, i) => (
                <li key={i} className="flex items-start gap-2.5 text-[14px]">
                  <b className="w-7 shrink-0 font-bold tabular-nums text-ink">{it.qty}×</b>
                  <span className="min-w-0 flex-1">
                    <span className="text-ink">{it.name}</span>
                    {it.note && <span className="block text-[12.5px] font-medium text-[#8a5a00]">Obs.: {it.note}</span>}
                  </span>
                  <span className="tabular-nums text-fg-2">{money(it.qty * it.unitPrice)}</span>
                </li>
              ))}
            </ul>
            <dl className="mt-3 grid gap-1 border-t border-line pt-2.5 text-[13.5px]">
              <Line label="Subtotal" value={money(o.subtotal)} />
              {o.discount > 0 && <Line label={`Desconto${o.couponCode ? ` (${o.couponCode})` : ""}`} value={`-${money(o.discount)}`} />}
              {o.mode === "DELIVERY" && (
                <Line label="Entrega" value={o.deliveryCharged == null ? "a combinar" : o.deliveryCharged === 0 ? "grátis" : money(o.deliveryCharged)} />
              )}
              <Line label="Total" value={money(o.total)} strong />
              <Line
                label="Pagamento"
                value={`${o.payment ? PAY[o.payment] : "—"}${o.payment === "CASH" ? (o.changeFor ? ` · troco para ${money(o.changeFor)}` : " · sem troco") : ""}`}
              />
            </dl>
          </Box>

          {cancelling && (
            <div className="mt-3 rounded-[18px] bg-coral-soft p-4">
              <p className="text-[14px] font-semibold text-ink">Por que vai cancelar?</p>
              <p className="text-[12.5px] text-fg-2">O cliente vê o motivo na tela do pedido.</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {[...CANCEL_REASONS, "Outro motivo"].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(r)}
                    className={cn(
                      "rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-colors",
                      reason === r ? "bg-ink text-white" : "bg-card text-fg shadow-float hover:bg-hover",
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
                  className="mt-2.5 h-10 w-full rounded-[12px] border border-line-2 bg-card px-3 text-[14px] outline-none focus:border-fg-3"
                />
              )}
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={busy || (reason === "Outro motivo" && custom.trim().length < 3)}
                  onClick={async () => {
                    setBusy(true);
                    const ok = await onCancel(o, reason === "Outro motivo" ? custom.trim() : reason);
                    setBusy(false);
                    if (ok) setCancelling(false);
                  }}
                  className="h-10 rounded-full bg-coral px-4 text-[13.5px] font-semibold text-white disabled:opacity-50"
                >
                  Confirmar cancelamento
                </button>
                <button type="button" onClick={() => setCancelling(false)} className="h-10 rounded-full px-4 text-[13.5px] font-semibold text-fg-2 hover:bg-hover">
                  Voltar
                </button>
              </div>
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t border-line bg-card px-5 py-3">
          <a
            href={`/painel/pedidos/${o.id}/imprimir`}
            target="_blank"
            rel="noopener"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-sunken px-4 text-[13.5px] font-semibold text-ink hover:bg-raised"
          >
            <Printer className="size-4" /> Imprimir
          </a>
          {open && !cancelling && (
            <button type="button" onClick={() => setCancelling(true)} className="inline-flex h-10 items-center rounded-full px-3 text-[13.5px] font-semibold text-coral hover:bg-coral-soft">
              Cancelar pedido
            </button>
          )}
          {open && next && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await onAdvance(o);
                setBusy(false);
              }}
              className={cn(
                "ml-auto inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-[14px] font-semibold text-white transition-[filter] disabled:opacity-60",
                o.status === "NEW" ? "bg-coral hover:brightness-95" : "bg-ink hover:brightness-110",
              )}
            >
              {o.status === "NEW" ? <ChefHat className="size-4" /> : <Check className="size-4" />}
              {next}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}

function Box({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-3 rounded-[18px] bg-card p-4 shadow-float first:mt-0">
      <h3 className="mb-2 flex items-center gap-1.5 text-[12.5px] font-semibold uppercase tracking-[.06em] text-fg-3">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={strong ? "font-semibold text-ink" : "text-fg-2"}>{label}</dt>
      <dd className={cn("text-right tabular-nums", strong ? "text-[15px] font-semibold text-ink" : "text-fg")}>{value}</dd>
    </div>
  );
}
