"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import {
  Bell,
  BellOff,
  BellRing,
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
import {
  advanceOrderAction,
  cancelOrderAction,
  savePushSubscription,
  sendTestPush,
  setAcceptingOrders,
} from "@/app/painel/pedidos/actions";
import { CANCEL_REASONS, orderNextLabel, orderNumber, orderStatusLabel } from "@/lib/constants";
import type { BoardOrder } from "@/lib/orders";
import { date, money } from "@/lib/format";
import { cn, whatsappLink } from "@/lib/utils";
import { toast } from "@/components/ui/toast";
import { WhatsAppIcon } from "@/components/site/icons";
import { TagPill } from "@/app/(site)/perfil/parts";
import { useLocalStore } from "@/components/site/cart/local-store";
import {
  iosNeedsInstall,
  notificationsSupported,
  notify,
  playChime,
  pushSupported,
  soundBlocked,
  soundStore,
  subscribePush,
  unlockSound,
} from "./order-sound";

/* ==========================================================================
   Quadro de pedidos ao vivo: consulta o servidor a cada poucos segundos,
   toca um som (e repete) enquanto houver pedido novo sem resposta.
   ========================================================================== */

type Column = "NEW" | "ACCEPTED" | "READY";
const COLUMNS: { key: Column; title: string; short: string; empty: string; tone: string; icon: ReactNode }[] = [
  { key: "NEW", title: "Novos", short: "Novos", empty: "Nenhum pedido esperando.", tone: "bg-coral", icon: <Bell /> },
  { key: "ACCEPTED", title: "Em preparo", short: "Em preparo", empty: "Nada em preparo.", tone: "bg-amber", icon: <ChefHat /> },
  { key: "READY", title: "Prontos / a caminho", short: "Prontos", empty: "Nada pronto ou em entrega.", tone: "bg-mint", icon: <Bike /> },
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
  pushKey,
}: {
  initial: BoardOrder[];
  acceptingOrders: boolean;
  storeName: string;
  storeOpen: boolean;
  pushKey: string | null;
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
  // avisos com a tela bloqueada (push): "on" quando este aparelho está inscrito
  const [push, setPush] = useState<"off" | "on" | "ios">("off");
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
    const base = "Pedidos · Painel PedeRino";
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
      if (iosNeedsInstall()) setPush("ios");
      // já permitiu antes: renova a inscrição em silêncio (troca de chave, aparelho novo)
      else if (pushKey && pushSupported() && Notification.permission === "granted") void enablePush(false);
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

  async function enablePush(loud: boolean) {
    if (!pushKey || !pushSupported()) return false;
    try {
      const sub = await subscribePush(pushKey);
      if (!sub) return false;
      const res = await savePushSubscription(sub, navigator.userAgent);
      if (res.ok) setPush("on");
      else if (loud) toast.error(res.message);
      return res.ok;
    } catch {
      if (loud) toast.error("Este navegador não deixou ativar os avisos com a tela bloqueada.");
      return false;
    }
  }

  async function askNotifications() {
    unlockSound();
    if (!notificationsSupported()) return;
    const p = await Notification.requestPermission();
    setPerm(p);
    if (p !== "granted") return;
    const viaPush = await enablePush(true);
    toast.success(
      viaPush
        ? "Pronto! Pedido novo avisa neste aparelho mesmo com a tela bloqueada."
        : "Pronto! Você recebe um aviso mesmo com o painel em outra aba.",
    );
  }

  const [testing, startTest] = useTransition();
  function testPush() {
    startTest(async () => {
      const res = await sendTestPush();
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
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

  const pill =
    "inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-3.5 text-[14px] sm:px-4 font-semibold transition-[background-color,opacity,transform] active:scale-[.98] disabled:opacity-50 [&_svg]:size-[18px]";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {/* barra de controle */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={toggleAccepting}
          disabled={toggling}
          aria-pressed={accepting}
          className={cn(pill, "max-sm:w-full", accepting ? "bg-card text-ink shadow-float hover:bg-hover" : "bg-ink text-white hover:opacity-90")}
        >
          {accepting ? (
            <>
              <span className="live-pulse" aria-hidden />
              Recebendo pedidos
              <span className="ml-auto inline-flex items-center gap-1 pl-1 text-[12.5px] font-medium text-fg-3">
                <Pause className="!size-3.5" /> Pausar
              </span>
            </>
          ) : (
            <>
              <Pause /> Pedidos pausados
              <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[12.5px] text-ink">
                <Play className="!size-3" /> Retomar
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
          aria-pressed={sound}
          className={cn(pill, "bg-card text-ink shadow-float hover:bg-hover")}
          title={sound ? "Desligar o som" : "Ligar o som"}
        >
          {sound ? <Volume2 /> : <VolumeX className="text-fg-3" />}
          {sound ? "Som ligado" : "Som desligado"}
        </button>

        {perm !== "unsupported" && perm !== "granted" && (
          <button
            type="button"
            onClick={askNotifications}
            disabled={perm === "denied"}
            title={perm === "denied" ? "As notificações foram bloqueadas nas configurações do navegador." : undefined}
            className={cn(pill, "border-[1.5px] border-ink text-ink hover:bg-sunken/60")}
          >
            {perm === "denied" ? <BellOff /> : <Bell />}
            <span className="sm:hidden">{perm === "denied" ? "Avisos bloqueados" : "Ativar avisos"}</span>
            <span className="max-sm:hidden">{perm === "denied" ? "Notificações bloqueadas" : "Ativar notificações"}</span>
          </button>
        )}

        {perm === "granted" && push === "on" && (
          <button
            type="button"
            onClick={testPush}
            disabled={testing}
            title="Manda um aviso de teste para os aparelhos com avisos ativos"
            className={cn(pill, "bg-card text-ink shadow-float hover:bg-hover disabled:opacity-60")}
          >
            <BellRing />
            {testing ? "Enviando…" : "Testar aviso"}
          </button>
        )}

        {push === "ios" && (
          <span
            className={cn(pill, "cursor-help border-[1.5px] border-dashed border-line-2 text-fg-2")}
            title="No iPhone, os avisos com a tela bloqueada só funcionam com o PedeRino instalado: toque em Compartilhar → Adicionar à Tela de Início e abra por lá."
          >
            <Bell />
            <span className="sm:hidden">Instale para avisos</span>
            <span className="max-sm:hidden">iPhone: instale o app para receber avisos</span>
          </span>
        )}

        <span className={cn("ml-auto inline-flex items-center gap-1.5 px-1 text-[13px]", offline ? "font-medium text-danger" : "text-fg-3")}>
          {offline ? <span className="size-2 rounded-full bg-danger" /> : <span className="live-pulse" aria-hidden />}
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
          className="flex items-center gap-4 rounded-[24px] bg-card p-4 text-left shadow-float transition-transform active:scale-[.99] sm:p-5"
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink">
            <Volume2 className="size-[18px]" />
          </span>
          <span className="grid min-w-0 flex-1 gap-0.5 leading-snug">
            <b className="text-[15px] font-semibold text-ink">Toque aqui para liberar o som</b>
            <span className="text-[13px] text-fg-2">O navegador só toca o aviso de pedido novo depois de um toque na página.</span>
          </span>
        </button>
      )}

      {!storeOpen && (
        <div className="flex items-center gap-4 rounded-[24px] bg-card p-4 shadow-float sm:p-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-line-2 text-fg-2">
            <Clock className="size-[18px]" />
          </span>
          <p className="min-w-0 flex-1 text-[13.5px] leading-snug text-fg-2">
            <b className="block text-[15px] font-semibold text-ink">Sua loja ainda não está no ar</b>
            Ela está em análise ou suspensa. Os pedidos começam a chegar quando ela estiver ativa.
          </p>
        </div>
      )}

      {/* abas no celular */}
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1 lg:hidden" role="tablist" aria-label="Etapa">
        {COLUMNS.map((c) => (
          <button
            key={c.key}
            type="button"
            role="tab"
            aria-selected={tab === c.key}
            onClick={() => setTab(c.key)}
            className={cn(
              "inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-[14px] font-semibold transition-colors",
              tab === c.key ? "bg-ink text-white" : "bg-card text-fg-2 shadow-float hover:text-ink",
            )}
          >
            {c.short}
            <span
              className={cn(
                "grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[11px] font-bold tabular-nums",
                c.key === "NEW" && byCol.NEW.length ? "bg-coral text-white" : tab === c.key ? "bg-white/20" : "bg-sunken",
              )}
            >
              {byCol[c.key].length}
            </span>
          </button>
        ))}
      </div>

      {/* colunas */}
      <div className="grid items-start gap-5 lg:grid-cols-3">
        {COLUMNS.map((c) => (
          <section key={c.key} className={cn("grid grid-cols-[minmax(0,1fr)] gap-3", tab !== c.key && "max-lg:hidden")}>
            <h2 className="flex items-center gap-2 px-1 text-[18px] font-semibold tracking-[-0.01em] text-ink max-lg:sr-only">
              <span className={cn("size-2 rounded-full", c.tone)} aria-hidden />
              {c.title}
              <span className="text-[14px] font-medium tabular-nums text-fg-3">{byCol[c.key].length}</span>
            </h2>
            {byCol[c.key].length === 0 ? (
              <div className="grid justify-items-center gap-2 rounded-[24px] border-[1.5px] border-dashed border-line-2 px-5 py-10 text-center">
                <span className="grid size-11 place-items-center rounded-full border-[1.5px] border-line-2 text-fg-3 [&_svg]:size-[18px]">
                  {c.icon}
                </span>
                <p className="text-[13.5px] text-fg-3">{c.empty}</p>
              </div>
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
        <section className="rounded-[28px] bg-card px-4 py-2 shadow-float sm:px-5">
          <button
            type="button"
            onClick={() => setShowDone((v) => !v)}
            className="flex w-full items-center justify-between gap-3 py-3 text-left"
            aria-expanded={showDone}
          >
            <span className="min-w-0">
              <span className="block text-[16px] font-semibold tracking-[-0.01em] text-ink">Finalizados nas últimas horas</span>
              <span className="text-[13px] text-fg-3">
                {done.filter((o) => o.status === "COMPLETED").length} concluídos ·{" "}
                {done.filter((o) => o.status === "CANCELLED").length} cancelados
              </span>
            </span>
            <span className="inline-flex h-8 shrink-0 items-center rounded-full border-[1.5px] border-ink px-3 text-[12.5px] font-semibold text-ink">
              {showDone ? "Esconder" : "Mostrar"}
            </span>
          </button>
          {showDone && (
            <ul className="divide-y divide-line border-t border-line">
              {done.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(o.id)}
                    className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-[14px] px-2 py-3 text-left transition-colors hover:bg-hover"
                  >
                    <b className="w-14 shrink-0 text-[13.5px] font-semibold tabular-nums text-fg-2">{orderNumber(o.number)}</b>
                    <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium text-ink">{o.customerName}</span>
                    <TagPill size="sm" muted={o.status === "CANCELLED"} className="max-sm:hidden">
                      {orderStatusLabel(o.status, o.mode)}
                    </TagPill>
                    <span className="w-20 shrink-0 text-right text-[14px] font-semibold tabular-nums text-ink">{money(o.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <p className="px-1 text-[13px] leading-relaxed text-fg-3">
        Deixe esta tela aberta no computador ou celular do balcão. Pedidos mais antigos ficam no{" "}
        <Link href="/painel/pedidos/historico" className="font-semibold text-ink underline-offset-2 hover:underline">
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
    <article className={cn("rounded-[24px] bg-card p-4 shadow-float", o.status === "NEW" && "ring-2 ring-coral/70")}>
      <button type="button" onClick={onOpen} className="block w-full text-left">
        <div className="flex items-center gap-2">
          <b className="text-[17px] font-bold tracking-[-0.01em] tabular-nums text-ink">{orderNumber(o.number)}</b>
          <span className={cn("inline-flex items-center gap-1 text-[13px]", late ? "font-semibold text-coral" : "text-fg-3")}>
            <Clock className="size-3.5" /> {ago(o.createdAt, now)}
          </span>
          <TagPill size="sm" muted className="ml-auto gap-1 [&_svg]:size-3.5">
            {o.mode === "DELIVERY" ? <Bike /> : <StoreIcon />}
            {o.mode === "DELIVERY" ? "Entrega" : o.mode === "PICKUP" ? "Retirada" : "Combinar"}
          </TagPill>
        </div>
        <p className="mt-2 truncate text-[16px] font-semibold tracking-[-0.01em] text-ink">{o.customerName}</p>
        {o.mode === "DELIVERY" && o.address && <p className="truncate text-[13px] text-fg-2">{o.address}</p>}
        <ul className="mt-2.5 grid gap-1 text-[13.5px] text-fg">
          {shown.map((it, i) => (
            <li key={i} className="truncate">
              <b className="font-semibold tabular-nums">{it.qty}×</b> {it.name}
              {it.options.length > 0 && <span className="text-fg-2"> ({it.options.map((o) => o.name).join(", ")})</span>}
              {it.note && <span className="text-fg-3"> · {it.note}</span>}
            </li>
          ))}
          {more > 0 && (
            <li className="text-fg-3">
              + {more} {more === 1 ? "item" : "itens"}
            </li>
          )}
        </ul>
        <div className="mt-3 flex items-baseline justify-between gap-2 border-t border-line pt-3 text-[13px]">
          <span className="min-w-0 truncate text-fg-2">
            {o.payment ? PAY[o.payment] : "—"}
            {o.payment === "CASH" && o.changeFor ? ` · troco p/ ${money(o.changeFor)}` : ""}
          </span>
          <b className="text-[17px] font-bold tracking-[-0.01em] tabular-nums text-ink">{money(o.total)}</b>
        </div>
        {o.status === "ACCEPTED" && o.etaMinutes && (
          <p className="mt-1 text-[12.5px] text-fg-3">
            Aceito às {hhmm(o.acceptedAt)} · previsão {o.etaMinutes} min
          </p>
        )}
      </button>

      {o.status === "NEW" ? (
        <div className="mt-3.5 grid gap-2">
          <p className="px-1 text-[12px] font-medium text-fg-3">Aceitar com previsão de</p>
          <div className="grid grid-cols-4 gap-1.5">
            {ETAS.map((m) => (
              <button
                key={m}
                type="button"
                disabled={busy}
                onClick={() => run(m)}
                className="h-10 whitespace-nowrap rounded-full border-[1.5px] border-line-2 text-[13px] font-semibold text-ink transition-colors hover:border-ink disabled:opacity-50"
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
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-white transition-[opacity,transform] hover:opacity-90 active:scale-[.98] disabled:opacity-60"
          >
            <ChefHat className="size-[18px]" />
            {busy ? "Aceitando…" : "Aceitar pedido"}
          </button>
        </div>
      ) : (
        next && (
          <button
            type="button"
            disabled={busy}
            onClick={() => run()}
            className="mt-3.5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-ink text-[14px] font-semibold text-ink transition-[background-color,transform] hover:bg-sunken/60 active:scale-[.98] disabled:opacity-60"
          >
            <Check className="size-[18px]" />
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
    `Olá, ${o.customerName.split(" ")[0]}! Aqui é da loja, sobre o seu pedido ${orderNumber(o.number)} feito pelo PedeRino.`,
  );
  const phoneLabel = o.customerPhone.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3");

  // portal: o conteúdo do painel cria um contexto de empilhamento próprio,
  // e sem isso a barra de abas do celular ficaria por cima do rodapé do pedido
  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/35 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Pedido ${orderNumber(o.number)}`}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[92dvh] w-full max-w-[560px] flex-col overflow-hidden rounded-t-[28px] bg-bg shadow-2xl sm:rounded-[28px]"
      >
        <header className="flex items-start gap-3 px-5 pb-4 pt-6 sm:px-6">
          <div className="min-w-0 flex-1">
            <p className="text-[13.5px] font-medium text-fg-3">
              Pedido {orderNumber(o.number)} · {hhmm(o.createdAt)} ({ago(o.createdAt, now)})
            </p>
            <h2 className="mt-1 text-[26px] font-bold leading-tight tracking-[-0.03em] text-ink">{orderStatusLabel(o.status, o.mode)}</h2>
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

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 sm:px-6">
          <Box title="Cliente" icon={<UserRound className="size-4" />}>
            <p className="text-[16px] font-semibold tracking-[-0.01em] text-ink">{o.customerName}</p>
            <p className="text-[13px] text-fg-2">
              {phoneLabel}
              {!o.hasAccount && <span className="text-fg-3"> · pediu sem conta</span>}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {wa && (
                <a href={wa} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-ink px-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-sunken/60">
                  <WhatsAppIcon className="size-4 text-[#25D366]" /> WhatsApp
                </a>
              )}
              <a href={`tel:${o.customerPhone}`} className="inline-flex h-10 items-center gap-1.5 rounded-full border-[1.5px] border-ink px-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-sunken/60">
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
                  className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-full border-[1.5px] border-line-2 px-3.5 text-[13px] font-semibold text-ink transition-colors hover:border-ink"
                >
                  <MapPin className="size-4" /> Abrir no mapa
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
                    {it.options.map((o) => (
                      <span key={o.id || o.name} className="block text-[12.5px] text-fg-2">
                        {o.group ? `${o.group}: ` : ""}
                        <b className="font-semibold text-ink">{o.name}</b>
                        {o.price > 0 && ` (+${money(o.price)})`}
                      </span>
                    ))}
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
            <div className="mt-3 rounded-[24px] bg-card p-4 shadow-float ring-[1.5px] ring-coral/40 sm:p-5">
              <p className="text-[16px] font-semibold tracking-[-0.01em] text-ink">Por que vai cancelar?</p>
              <p className="text-[13px] text-fg-2">O cliente vê o motivo na tela do pedido.</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {[...CANCEL_REASONS, "Outro motivo"].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(r)}
                    className={cn(
                      "h-9 rounded-full px-3.5 text-[13px] font-semibold transition-colors",
                      reason === r ? "bg-ink text-white" : "border-[1.5px] border-line-2 text-fg-2 hover:border-ink hover:text-ink",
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
                    const ok = await onCancel(o, reason === "Outro motivo" ? custom.trim() : reason);
                    setBusy(false);
                    if (ok) setCancelling(false);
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
        </div>

        <footer className="flex flex-wrap items-center gap-2 border-t border-line bg-card px-5 py-3.5 sm:px-6">
          <a
            href={`/painel/pedidos/${o.id}/imprimir`}
            target="_blank"
            rel="noopener"
            className="inline-flex h-11 items-center gap-1.5 rounded-full border-[1.5px] border-ink px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-sunken/60"
          >
            <Printer className="size-4" /> Imprimir
          </a>
          {open && !cancelling && (
            <button type="button" onClick={() => setCancelling(true)} className="inline-flex h-11 items-center rounded-full px-3 text-[14px] font-semibold text-coral transition-colors hover:bg-coral-soft">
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
              className="ml-auto inline-flex h-11 items-center justify-center gap-1.5 rounded-full bg-ink px-5 max-sm:order-first max-sm:h-12 max-sm:w-full text-[14.5px] font-semibold text-white transition-[opacity,transform] hover:opacity-90 active:scale-[.98] disabled:opacity-60"
            >
              {o.status === "NEW" ? <ChefHat className="size-4" /> : <Check className="size-4" />}
              {next}
            </button>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}

function Box({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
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

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className={strong ? "font-semibold text-ink" : "text-fg-2"}>{label}</dt>
      <dd className={cn("text-right tabular-nums", strong ? "text-[15px] font-semibold text-ink" : "text-fg")}>{value}</dd>
    </div>
  );
}
