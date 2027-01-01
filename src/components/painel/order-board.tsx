"use client";

import { steadyTimeout } from "@/lib/steady";
import { isScheduled, orderLate, scheduleDue, slotLead, takesEta } from "@/lib/scheduled-order";
import { splitChoiceNote } from "@/lib/choice-ask";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Bell, BellOff, BellRing, Bike, CalendarCheck, Check, ChefHat, Clock, PackageCheck, Pause, Play, Store as StoreIcon, Volume2, VolumeX } from "lucide-react";
import { MINUTES_PER_DAY, acceptDayChoices, daysText, etaText, isDaysEta } from "@/lib/made-to-order";
import { advanceOrderAction, answerFailAction, assignCourierAction, cancelOrderAction, deleteOrderAction, packedAction, savePushSubscription, sendTestPush, setAcceptingOrders, setPixPaidAction, weighOrderAction } from "@/app/painel/pedidos/actions";
import { changeShort } from "@/lib/change-for";
import { orderNextLabel, orderNumber, orderStatusLabel } from "@/lib/constants";
import type { FailAnswer } from "@/lib/delivery-fail-text";
import type { OrderReach } from "@/lib/order-reach";
import type { BoardOrder } from "@/lib/orders";
import { discountLabel, optionsText, orderDiscounts } from "@/lib/cart";
import { shortNames } from "@/lib/order-details";
import { NO_CHOICE, unitParts, unitTitle } from "@/lib/order-units";
import type { StoreZone } from "@/lib/store-zone";
import { orderSlotText } from "@/lib/preferred-slot";
import { money } from "@/lib/format";
import { orderTotalText } from "@/lib/price-type";
import { GlassTabs } from "@/components/ui/glass";
import { cn, whatsappLink } from "@/lib/utils";
import { dismissOthers, toast } from "@/components/ui/toast";
import { reloadIfNewVersion, reportActionFailure, runAction } from "@/lib/safe-action";
import { needsWeighing } from "@/lib/measure";
import { byWeight, canReweigh } from "@/lib/weigh-view";
import { TagPill } from "@/app/(site)/perfil/parts";
import { useLocalStore } from "@/components/site/cart/local-store";
import type { EnrollmentDesk } from "@/lib/enrollments";
import type { QuoteDesk } from "@/lib/queries/quote-desk";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { dropOpenParam } from "./back-to-close";
import { titleOnLeave } from "./board-open";
import { boardOrder, boardTitle, bookedNote, etaPrompt, keepTitle, readyMessage, tellHref, toldText } from "./order-board-text";
import { ReachSign, TellButton, readyHref } from "./order-tell";
import { raiseSeen } from "./order-seen";
import { calledStore, dueToCall } from "./prep-call";
import { pollOutcome } from "./poll-outcome";
import { feedOrders } from "./printer/state";
import { onOpenOrder } from "./printer/open-here";
import { PrinterPill } from "./printer/printer-pill";
import { announceEnrollment, seedEnrollments } from "./enrollments-alert";
import { announceQuote, seedQuotes } from "./quotes-alert";
import { iosNeedsInstall, notificationsSupported, notify, playChime, pushSupported, soundBlocked, soundStore, subscribePush, unlockSound } from "./order-sound";
import { ETAS, PAY, ago, doneSummary, hhmm, payChangedText, pixBadge, pixToCheck } from "./order-format";
import { NotifyHelp } from "./notify-help";
import { AskWindow } from "./addons/window";
import { FailBox, HelpStrip, OrderDialog, askedHelp, failWaits, refusedText, waitingFor } from "./order-dialog";
import { RidersNow } from "./courier/riders-now";
import { newTroubles, TroubleNote } from "./courier/trouble-note";
import { arrivedText } from "./courier/pickup-desk";
import { OrderWeighDialog, type WeighResult } from "./order-weigh-dialog";
import { PauseDialog } from "./pause-dialog";
import { resumeText } from "@/lib/order-pause";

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
/** serviço não prepara nada antes: a coluna do meio é de quem já está confirmado */
const SERVICE_COLUMNS = COLUMNS.map((c) => (c.key === "ACCEPTED" ? { ...c, title: "Confirmados", short: "Confirmados", empty: "Nenhum atendimento confirmado.", icon: <CalendarCheck /> } : c));
// cada ciclo é leve: o servidor só manda a lista quando algo mudou (versão)
const POLL_VISIBLE = 8000;
const POLL_HIDDEN = 15000;
// com aviso na tela bloqueada (push) ligado, a aba escondida pode esperar mais
const POLL_HIDDEN_PUSH = 30000;
const REPEAT_MS = 25000;
const noSubscribe = () => () => {};

/** Quem entrega acabou de dizer que não conseguiu, ou está voltando com o pedido: concluir agora seria engano */
const notDelivered = (o: Pick<BoardOrder, "fail">) => o.fail?.state === "WAITING" || o.fail?.state === "RETURN";
/** Concluir pela loja pula o código do cliente: pergunta antes só se um entregador está com o pedido e não pediu ajuda */
export const asksBeforeDone = (o: Pick<BoardOrder, "status" | "courier" | "handoff" | "fail">) => Boolean(o.status === "READY" && o.courier && (notDelivered(o) || (o.handoff?.waiting && !o.handoff.asked)));

/** O pedido depois da resposta da loja, antes de o servidor confirmar */
export const failPatch = (o: BoardOrder, answer: FailAnswer): Partial<BoardOrder> => ({
  fail: o.fail && { ...o.fail, state: answer },
  ...(answer === "RETRY" ? {} : { track: null }),
  ...(answer === "BACK" ? { status: "ACCEPTED", readyAt: null, courierId: null, courier: null, offer: null } : {}),
});

/** Relatos que ainda não tocaram neste quadro; `rung` já sai com eles. Corrigir o motivo não é outro relato */
export function newFails(orders: readonly BoardOrder[], rung: Set<string>): BoardOrder[] {
  return orders.filter((o) => {
    const key = `${o.id}:${o.fail?.tries}`;
    if (o.status !== "READY" || o.fail?.state !== "WAITING" || rung.has(key)) return false;
    rung.add(key);
    return true;
  });
}

export function OrderBoard({
  initial,
  acceptingOrders,
  pausedUntil = null,
  tz,
  slug,
  storeName,
  logoUrl,
  cnpj,
  storeOpen,
  pushKey,
  renderedAt,
  storeCity = "Rinópolis - SP",
  service = false,
  visitWord,
  openId = null,
  startTab,
  couriers = [],
  callCourier,
  team,
  quotes,
  enrollments,
  doors = 0,
}: {
  /** motoboys que chegaram e esperam a conferência na porta quando a página foi montada: mudou, a faixa e o menu atualizam */
  doors?: number;
  /** orçamentos da loja quando a página foi montada: o quadro também avisa quando chega um */
  quotes: QuoteDesk;
  enrollments: EnrollmentDesk;
  /** entregadores da equipe (com acesso aceito): escolhidos no pedido de entrega */
  couriers?: { id: string; name: string; until?: string; pause?: string }[];
  /** loja na rede de motoboys, só para o dono: "Chamar motoboy" no pedido sem entregador */
  callCourier?: string;
  /** página da equipe (/equipe/<loja>): o atendente usa o mesmo quadro, sem apagar pedido nem ver o histórico */
  team?: string;
  /** pedido a abrir ao carregar (veio do toque no aviso) */
  openId?: string | null;
  initial: BoardOrder[];
  acceptingOrders: boolean;
  /** fuso da cidade da loja */
  tz: StoreZone;
  /** pausa com hora marcada (ISO): o quadro mostra "volta às 14:40" */
  pausedUntil?: string | null;
  /** endereço da loja: divide com o aviso das outras telas o último pedido visto */
  slug: string;
  storeName: string;
  /** logo e CNPJ da loja, para o papel */
  logoUrl?: string | null;
  cnpj?: string | null;
  storeOpen: boolean;
  pushKey: string | null;
  renderedAt: number;
  /** "Piacatu - SP": completa o endereço no link do mapa */
  storeCity?: string;
  /** aba aberta no celular (?aba=…); sem ela, Novos */
  startTab?: "NEW" | "ACCEPTED" | "READY";
  /** loja de serviço: "No endereço" e "No local" no lugar de entrega e retirada */
  service?: boolean;
  /** "consulta", "corte": cada vez do serviço por mês */
  visitWord?: string;
}) {
  const router = useRouter();
  const [orders, setOrders] = useState(initial);
  const [accepting, setAccepting] = useState(acceptingOrders);
  const [until, setUntil] = useState(pausedUntil);
  const [choosingPause, setChoosingPause] = useState(false);
  const [now, setNow] = useState(renderedAt);
  const [offline, setOffline] = useState(false);
  const [selected, setSelected] = useState<string | null>(() => (openId && initial.some((o) => o.id === openId) ? openId : null));
  const [tab, setTab] = useState<Column>(() => {
    const o = openId ? initial.find((x) => x.id === openId) : undefined;
    return o && (o.status === "ACCEPTED" || o.status === "READY") ? o.status : (startTab ?? "NEW");
  });
  const [showDone, setShowDone] = useState(false);
  const sound = useLocalStore(soundStore);
  const [blocked, setBlocked] = useState(false);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("default");
  /** passo a passo aberto: instalar no iPhone ou liberar avisos bloqueados */
  const [help, setHelp] = useState<"ios" | "denied" | null>(null);
  // avisos com a tela bloqueada (push): "on" quando este aparelho está inscrito
  const [push, setPush] = useState<"off" | "on" | "ios">("off");
  const lastDoors = useRef(doors);
  const seen = useRef(new Set(initial.map((o) => o.id)));
  const rung = useRef<Set<string> | null>(null);
  /** quem já chegou para buscar e já foi avisado neste quadro */
  const troubled = useRef(new Set<string>());
  const came = useRef(new Set(initial.flatMap((o) => (arrivedText(o) ? [`${o.id} ${o.courierId}`] : []))));
  const lastChime = useRef(0);
  const version = useRef<string | null>(null);
  /** cada busca tem um número: resposta que não é da última busca (ou é de antes de uma ação) não vale */
  const request = useRef(0);
  const pushOn = useRef(false);
  const quotesVersion = useRef(quotes.quotesVersion);
  const enrollmentsVersion = useRef(enrollments.enrollmentsVersion);
  useEffect(() => {
    quotesVersion.current = quotes.quotesVersion;
  }, [quotes.quotesVersion]);
  useEffect(() => seedQuotes(slug, quotes.newestQuote), [slug, quotes.newestQuote]);
  useEffect(() => {
    enrollmentsVersion.current = enrollments.enrollmentsVersion;
  }, [enrollments.enrollmentsVersion]);
  useEffect(() => seedEnrollments(slug, enrollments.newestEnrollment), [slug, enrollments.newestEnrollment]);
  useEffect(() => {
    pushOn.current = push === "on";
  }, [push]);

  const home = team ? `/equipe/${team}` : "/painel/pedidos";
  const newOrders = orders.filter((o) => o.status === "NEW");

  // aberto pelo link (?pedido=) o quadro já vem no HTML do servidor, que não tem document nem histórico:
  // a janela do pedido só entra depois de montar no aparelho
  const mounted = useSyncExternalStore(noSubscribe, () => true, () => false);
  const sel = (mounted && orders.find((o) => o.id === selected)) || null;
  /** pedido aberto em "Quanto pesou?" (some sozinho se outro aparelho pesou, cancelou ou o cliente pagou) */
  const [weighing, setWeighing] = useState<{ id: string; status: string } | null>(null);
  const toWeigh = orders.find((o) => o.id === weighing?.id && o.status === weighing.status && ((o.status === "ACCEPTED" && needsWeighing(o.items)) || canReweigh(o))) ?? null;
  /** "Concluir sem o código?" (some sozinha se o entregador digitou o código ou pediu ajuda enquanto isso) */
  const [doubt, setDoubt] = useState<string | null>(null);
  const inDoubt = orders.find((o) => o.id === doubt && asksBeforeDone(o)) ?? null;
  /** respondeu que sim: o botão do pedido fica travado até o servidor gravar */
  const [saving, setSaving] = useState<string | null>(null);
  const closeWeigh = useCallback(() => setWeighing(null), []);
  /** aberto pelo atalho "Escolher quem leva" */
  const [picking, setPicking] = useState(false);
  /** aberto pelo atalho "Cancelar pedido" do que voltou */
  const [stopping, setStopping] = useState(false);
  const closeOrder = useCallback(() => {
    setSelected(null);
    setPicking(false);
    setStopping(false);
  }, []);
  const closePause = useCallback(() => setChoosingPause(false), []);
  const isOpen = sel !== null;
  /** pedido aberto agora: a resposta de uma ação pode chegar com outro já na tela */
  const openNow = useRef<string | null>(null);
  const selId = sel?.id ?? null;
  useEffect(() => {
    openNow.current = selId;
    if (selId) dismissOthers(selId);
  }, [selId]);
  useEffect(() => {
    if (isOpen) dropOpenParam();
  }, [isOpen]);
  useBackToClose(isOpen, closeOrder);
  useBackToClose(choosingPause, closePause);

  /* ------------------------------ atualização ------------------------------ */
  const refresh = useCallback(async () => {
    const mine = ++request.current;
    try {
      const q = new URLSearchParams();
      if (team) q.set("equipe", team);
      if (version.current) q.set("v", version.current);
      const r = await fetch(`/api/painel/pedidos?${q}`, { cache: "no-store" });
      const outcome = pollOutcome(r.status);
      if (outcome === "signed-out" || outcome === "no-access") {
        // não é a internet: a página leva para Entrar (ou para fora do quadro, se saiu da equipe)
        if (mine === request.current) router.refresh();
        return;
      }
      if (outcome === "retry") throw new Error(String(r.status));
      const data = (await r.json()) as QuoteDesk & EnrollmentDesk & { unchanged?: true; doors: number; version?: string; orders: BoardOrder[]; acceptingOrders: boolean; pausedUntil?: string | null };
      if (mine !== request.current) return;
      setOffline(false);
      version.current = data.version ?? null;
      if (data.unchanged) return;
      setOrders(data.orders);
      setAccepting(data.acceptingOrders);
      setUntil(data.pausedUntil ?? null);
      const fresh = data.orders.filter((o) => o.status === "NEW" && !seen.current.has(o.id));
      for (const o of data.orders) seen.current.add(o.id);
      if (fresh.length) {
        playChime();
        lastChime.current = Date.now();
        const first = fresh[0];
        const title = fresh.length > 1 ? `${fresh.length} pedidos novos` : `Novo pedido ${orderNumber(first.number)}`;
        toast.success(`${title} — ${first.customerName}, ${orderTotalText(first, true)}`);
        if (document.visibilityState !== "visible")
          void notify(title, `${first.customerName} · ${orderTotalText(first, true)} · ${first.mode === "DELIVERY" ? (service ? "No endereço" : "Entrega") : service ? "No local" : "Retirada"}`, home);
      }
      // não conseguiram entregar: toca uma vez. Com a tela escondida, quem avisa é o push do servidor
      const failed = newFails(data.orders, rung.current!);
      if (failed.length) {
        if (!fresh.length) playChime();
        for (const o of failed) toast(`Pedido ${orderNumber(o.number)}: ${o.courier?.name ?? "quem entrega"} não conseguiu entregar. Responda no pedido.`);
      }
      // chegou para buscar: um recado por pessoa, mesmo que leve vários pedidos
      const here = data.orders.filter((o) => arrivedText(o) && !came.current.has(`${o.id} ${o.courierId}`));
      came.current = new Set(data.orders.flatMap((o) => (arrivedText(o) ? [`${o.id} ${o.courierId}`] : [])));
      if (here.length && !fresh.length && !failed.length) playChime();
      for (const text of new Set(here.map((o) => arrivedText(o)!))) toast(`${text}.`);
      const troubles = newTroubles(data.orders, troubled.current);
      if (troubles.length && !fresh.length && !failed.length && !here.length) playChime();
      for (const text of troubles) toast(`${text}.`);
      // orçamento toca uma vez, sem o alarme repetido de pedido
      announceQuote(slug, data.newestQuote, team);
      announceEnrollment(slug, data.newestEnrollment, team);
      const quotesMoved = data.quotesVersion !== quotesVersion.current;
      quotesVersion.current = data.quotesVersion;
      const enrollmentsMoved = data.enrollmentsVersion !== enrollmentsVersion.current;
      enrollmentsVersion.current = data.enrollmentsVersion;
      const doorsMoved = data.doors !== lastDoors.current;
      lastDoors.current = data.doors;
      if (fresh.length || quotesMoved || enrollmentsMoved || doorsMoved) router.refresh(); // contadores do menu e das abas
    } catch {
      if (mine === request.current) setOffline(true);
    }
  }, [router, service, slug, team, home]);

  // o que já estava na tela quando ela abriu não toca
  useEffect(() => {
    if (rung.current) return;
    rung.current = new Set();
    newFails(initial, rung.current);
    newTroubles(initial, troubled.current);
  }, [initial]);

  // aviso tocado com o papel saindo: a janela abre aqui, sem recarregar. O pedido pode ter acabado de chegar
  useEffect(
    () =>
      onOpenOrder(home, (id) => {
        setSelected(id);
        void refresh();
      }),
    [home, refresh],
  );

  // o que o quadro já mostrou não toca de novo ao sair para outra tela do painel
  useEffect(() => raiseSeen(slug, orders.map((o) => o.number)), [slug, orders]);

  // a impressão automática usa esta mesma lista
  useEffect(() => feedOrders(slug, orders), [slug, orders]);

  useEffect(() => {
    // com a janela escondida também: o pedido precisa aparecer e sair na impressora
    let cancel = () => {};
    let stop = false;
    // voltar para a aba começa um ciclo novo e aposenta o anterior, mesmo com a busca dele no meio
    let gen = 0;
    const loop = async () => {
      const run = ++gen;
      await refresh();
      const hidden = document.visibilityState !== "visible";
      if (!stop && run === gen) cancel = steadyTimeout(loop, !hidden ? POLL_VISIBLE : pushOn.current ? POLL_HIDDEN_PUSH : POLL_HIDDEN);
    };
    cancel = steadyTimeout(loop, POLL_VISIBLE);
    const onVis = () => {
      if (document.visibilityState === "visible") {
        cancel();
        void loop();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop = true;
      cancel();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh]);

  // agendado que chegou na hora de preparar: toca uma vez e avisa
  useEffect(() => {
    const store = calledStore(slug);
    const before = store.get();
    const { ring, called } = dueToCall(orders.filter((o) => o.fail?.state !== "BACK"), before, now);
    if (called !== before) store.set(called);
    for (const o of ring) {
      playChime();
      const text = `Hora de preparar o pedido ${orderNumber(o.number)} (${orderSlotText(o)})`;
      toast.success(text);
      if (document.visibilityState !== "visible") void notify(text, o.customerName ?? "", home);
    }
  }, [orders, now, home, slug]);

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

  // título da aba com a contagem de novos. router.refresh() regrava o da página, então o título é vigiado:
  // na aba escondida, onde ele mais importa, um relógio demoraria a corrigir
  useEffect(() => {
    const { base, mine } = boardTitle(newOrders.length, storeName, Boolean(team));
    document.title = mine;
    const watch = new MutationObserver(() => {
      const back = keepTitle(document.title, mine, base);
      if (back) document.title = back;
    });
    watch.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => {
      watch.disconnect();
      document.title = titleOnLeave(document.title, mine, base);
    };
  }, [newOrders.length, storeName, team]);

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
  const patch = (id: string, data: Partial<BoardOrder>) => {
    request.current++; // busca que saiu antes da ação traria o pedido como era
    setOrders((list) => list.map((o) => (o.id === id ? { ...o, ...data } : o)));
  };

  /** Aviso verde com a mensagem pronta para o cliente. Com outro pedido aberto vai sem o botão, que pareceria ser dele */
  function toastStep(o: BoardOrder, text: string, wa: string | null) {
    const other = openNow.current !== null && openNow.current !== o.id;
    toast.success(text, wa && !other ? { href: wa, label: "Avisar pelo WhatsApp", newTab: true, only: true, of: o.id } : undefined);
  }

  /** Pedido andou: diz se o cliente foi avisado; se ele não recebe, a mensagem pronta fica a um toque */
  function confirmStep(o: BoardOrder, told: OrderReach, later = false) {
    const wa = told === null && !later ? tellHref(o, storeName, { service }) : null;
    toastStep(o, toldText(o, told, { service, later }), wa);
  }

  // nunca lança erro: falha de rede, erro no servidor ou versão nova depois de um deploy
  // viram aviso (ou recarregam a página) e o botão destrava
  async function advance(o: BoardOrder, eta?: number | null, sure = false) {
    if (!sure && asksBeforeDone(o)) {
      setDoubt(o.id);
      return false;
    }
    // vendido por peso: "Pronto" passa por "Quanto pesou?", e é a pesagem que leva o pedido para Pronto
    if (o.status === "ACCEPTED" && needsWeighing(o.items)) {
      setWeighing({ id: o.id, status: o.status });
      return false;
    }
    let res: Awaited<ReturnType<typeof advanceOrderAction>>;
    try {
      res = await advanceOrderAction({ orderId: o.id, from: o.status, eta: eta ?? null, seen: { slot: o.preferredSlot, pro: o.professionalName } });
    } catch (e) {
      reportActionFailure(e);
      version.current = null;
      void refresh();
      return false;
    }
    if (!res.ok) {
      toast.error(res.message);
      version.current = null; // busca a lista inteira de novo
      void refresh();
      return false;
    }
    const at = new Date().toISOString();
    patch(o.id, {
      status: res.status as BoardOrder["status"],
      ...(res.status === "ACCEPTED" ? { acceptedAt: at, etaMinutes: eta ?? o.etaMinutes } : {}),
      ...(res.status === "READY" ? { readyAt: at } : {}),
      fail: null,
      ...(res.status === "COMPLETED" ? { completedAt: at, handoff: o.handoff && { ...o.handoff, waiting: false, via: "STORE" as const } } : {}),
    });
    void refresh(); // o que só o servidor sabe (código Pix liberado, previsão) entra no detalhe aberto sem esperar o ciclo
    if (res.status === "ACCEPTED" || res.status === "READY") {
      const told = res.told ?? null;
      const moved = { ...o, status: res.status, ...(res.status === "ACCEPTED" ? { acceptedAt: at, etaMinutes: eta ?? o.etaMinutes } : {}) } as BoardOrder;
      // o aceite comum não vai por e-mail, mas o Pronto vai: a loja não precisa mandar nada
      confirmStep(moved, told, !told && res.status === "ACCEPTED" && o.reach === "email");
    }
    router.refresh();
    return true;
  }

  async function answerDoubt(o: BoardOrder, yes: boolean) {
    setDoubt(null);
    if (!yes) return;
    setSaving(o.id);
    try {
      await advance(o, null, true);
    } finally {
      setSaving(null);
    }
  }

  // peso confirmado (ou corrigido): o que a janela não resolve sozinha vira aviso, e o quadro busca de novo
  async function weigh(o: BoardOrder, weights: { index: number; amount: number }[], confirmed: boolean): Promise<WeighResult> {
    let res: Awaited<ReturnType<typeof weighOrderAction>>;
    try {
      res = await weighOrderAction({ orderId: o.id, weights, confirmed, from: o.status });
    } catch (e) {
      if (reloadIfNewVersion(e)) return { ok: false };
      return { ok: false, message: "Sem conexão agora. O número continua aqui: toque de novo para confirmar." };
    }
    if (!res.ok && res.code === "TOO_MUCH") return { ok: false, ask: true };
    if (!res.ok && res.code === "INVALID") return { ok: false, message: res.message };
    version.current = null;
    // espera a lista nova: a janela fecha já com o total certo atrás dela
    await refresh();
    if (!res.ok) {
      toast.error(res.message);
      closeWeigh();
      return { ok: false };
    }
    // ninguém avisou o cliente: a mensagem pronta fica a um toque
    const wa = !res.told && res.totalText ? whatsappLink(o.customerPhone, readyMessage(o, storeName, { total: res.totalText, service })) : null;
    toastStep(o, res.message, wa);
    router.refresh();
    return { ok: true };
  }

  async function cancel(o: BoardOrder, reason: string) {
    let res: Awaited<ReturnType<typeof cancelOrderAction>>;
    try {
      res = await cancelOrderAction({ orderId: o.id, reason });
    } catch (e) {
      reportActionFailure(e);
      return false;
    }
    if (!res.ok) {
      toast.error(res.message);
      return false;
    }
    patch(o.id, { status: "CANCELLED", cancelledAt: new Date().toISOString(), cancelledBy: "STORE", cancelReason: reason });
    void refresh(); // a caixa do Pix passa a falar da devolução sem esperar o ciclo
    confirmStep({ ...o, status: "CANCELLED", cancelReason: reason }, res.told ?? null);
    router.refresh();
    return true;
  }

  // apagar de vez (pedidos de teste): sai do quadro na hora; os outros aparelhos veem na próxima busca
  async function remove(o: BoardOrder) {
    const res = await runAction(() => deleteOrderAction({ orderId: o.id }));
    if (!res?.ok) return false;
    request.current++;
    setOrders((list) => list.filter((x) => x.id !== o.id));
    version.current = null;
    closeOrder();
    return true;
  }

  // lojista confere o Pix no app do banco e confirma (ou desfaz) aqui
  async function markPix(o: BoardOrder, paid: boolean) {
    const res = await runAction(() => setPixPaidAction({ orderId: o.id, paid }));
    version.current = null; // busca o estado do Pix de novo
    void refresh();
    return Boolean(res?.ok);
  }

  // quem leva a entrega (null = ninguém)
  async function pickCourier(o: BoardOrder, courierId: string | null) {
    const res = await runAction(() => assignCourierAction({ orderId: o.id, courierId }));
    // o que o entregador anterior contou não vale para o novo
    if (res?.ok) patch(o.id, { courierId, courier: couriers.flatMap((c) => (c.id === courierId ? [{ name: c.name }] : []))[0] ?? null, handoff: o.handoff && { ...o.handoff, asked: null, leftWith: null }, track: null, offer: null, fail: o.fail?.state === "BACK" ? o.fail : null });
    version.current = null;
    void refresh();
  }

  // pronto para buscar: quem entrega recebe o aviso
  async function markPacked(o: BoardOrder, packed: boolean) {
    const res = await runAction(() => packedAction({ orderId: o.id, packed }));
    if (res?.ok) patch(o.id, { offer: o.offer && { ...o.offer, packed: packed || undefined } });
    version.current = null;
    void refresh();
  }

  // quem entrega não conseguiu: a resposta aparece na hora, e volta atrás se o servidor não aceitar
  async function answerFail(o: BoardOrder, answer: FailAnswer) {
    patch(o.id, failPatch(o, answer));
    const res = await runAction(() => answerFailAction({ orderId: o.id, answer }));
    if (!res?.ok) patch(o.id, { fail: o.fail, track: o.track, status: o.status, readyAt: o.readyAt, courierId: o.courierId, courier: o.courier, offer: o.offer });
    version.current = null;
    void refresh();
    if (res?.ok) router.refresh();
  }

  const [toggling, startToggle] = useTransition();
  function toggleAccepting() {
    // pausar: escolhe por quanto tempo antes (a pausa com hora volta sozinha)
    if (accepting) setChoosingPause(true);
    else applyAccepting(true, null);
  }
  function applyAccepting(next: boolean, minutes: number | null) {
    setChoosingPause(false);
    startToggle(async () => {
      // runAction mostra o aviso de sucesso ou de erro e nunca derruba o quadro
      const res = await runAction(() => setAcceptingOrders(next, minutes, team));
      if (res?.ok) {
        setAccepting(next);
        setUntil(res.pausedUntil ?? null);
        version.current = null;
      }
    });
  }
  const pausedLabel = !accepting && until ? resumeText({ acceptingOrders: false, pausedUntil: new Date(until) }, new Date(now), tz) : null;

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
      await runAction(() => sendTestPush(team));
    });
  }

  const byCol = useMemo(() => {
    const m: Record<Column, BoardOrder[]> = { NEW: [], ACCEPTED: [], READY: [] };
    for (const o of orders) if (o.status in m) m[o.status as Column].push(o);
    for (const k of Object.keys(m) as Column[]) m[k].sort((a, b) => boardOrder(a) - boardOrder(b));
    return m;
  }, [orders]);
  const columns = service ? SERVICE_COLUMNS : COLUMNS;
  const done = orders.filter((o) => o.status === "COMPLETED" || o.status === "CANCELLED");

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
          className={cn(pill, "max-sm:w-full", accepting ? "bg-card text-ink shadow-float hover:bg-hover" : "theme-ink bg-ink text-on-ink hover:opacity-90")}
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
              {pausedLabel && <span className="text-[12.5px] font-medium text-white/75">· {pausedLabel}</span>}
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
            // som ligado mas travado pelo navegador: o toque só libera (não desliga)
            if (sound && blocked) {
              window.setTimeout(() => {
                setBlocked(soundBlocked());
                playChime();
              }, 60);
              return;
            }
            soundStore.set(!sound);
            if (!sound) window.setTimeout(playChime, 60);
          }}
          aria-pressed={sound && !blocked}
          className={cn(
            pill,
            sound && blocked ? "border-[1.5px] border-ink text-ink hover:bg-sunken/60" : "bg-card text-ink shadow-float hover:bg-hover",
          )}
          title={
            sound && blocked
              ? "O navegador só toca o aviso de pedido novo depois de um toque na página"
              : sound
                ? "Desligar o som"
                : "Ligar o som"
          }
        >
          {sound && !blocked ? <Volume2 /> : <VolumeX className={sound ? undefined : "text-fg-3"} />}
          {sound && blocked ? "Toque para liberar o som" : sound ? "Som ligado" : "Som desligado"}
        </button>

        {perm !== "unsupported" && perm !== "granted" && (
          <button
            type="button"
            // bloqueado: o navegador não pergunta de novo; o toque explica como liberar
            onClick={perm === "denied" ? () => setHelp(help === "denied" ? null : "denied") : askNotifications}
            aria-expanded={perm === "denied" ? help === "denied" : undefined}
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
          <button
            type="button"
            onClick={() => setHelp(help === "ios" ? null : "ios")}
            aria-expanded={help === "ios"}
            className={cn(pill, "border-[1.5px] border-ink text-ink hover:bg-sunken/60")}
          >
            <Bell />
            <span className="sm:hidden">Como receber avisos</span>
            <span className="max-sm:hidden">iPhone: como receber avisos de pedido</span>
          </button>
        )}

        <PrinterPill slug={slug} team={team} className={pill} />

        <span className={cn("ml-auto inline-flex items-center gap-1.5 px-1 text-[13px]", offline ? "font-medium text-danger" : "text-fg-3")}>
          {offline ? <span className="size-2 rounded-full bg-danger" /> : <span className="live-pulse" aria-hidden />}
          {offline ? "Sem conexão — tentando de novo…" : "Atualiza sozinho"}
        </span>
      </div>

      {help && <NotifyHelp kind={help} onClose={() => setHelp(null)} />}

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

      <RidersNow couriers={couriers} orders={orders} onOpen={setSelected} />

      {/* abas no celular */}
      <GlassTabs
        label="Etapa"
        fill
        className="lg:hidden"
        value={tab}
        onSelect={(k) => setTab(k as Column)}
        items={columns.map((c) => ({ key: c.key, label: c.short, count: byCol[c.key].length, alert: c.key === "NEW" || byCol[c.key].some((o) => askedHelp(o) || refusedText(o) || failWaits(o)) }))}
      />

      {/* colunas */}
      <div className="grid items-start gap-5 lg:grid-cols-3">
        {columns.map((c) => (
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
                <OrderCard
                  key={o.id} o={o} now={now} service={service} storeName={storeName} saving={saving === o.id}
                  onOpen={() => setSelected(o.id)}
                  onPick={
                    couriers.length > 0 || callCourier
                      ? () => {
                          setPicking(true);
                          setSelected(o.id);
                        }
                      : undefined
                  }
                  onCancel={() => {
                    setStopping(true);
                    setSelected(o.id);
                  }}
                  onFail={answerFail}
                  onAdvance={advance}
                />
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
              <span className="block text-[16px] font-semibold tracking-[-0.01em] text-ink">Finalizados</span>
              <span className="text-[13px] text-fg-3">
                {doneSummary(done)}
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
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14.5px] font-medium text-ink">{o.customerName}</span>
                      {/* o Pix a conferir segura o pedido aqui por dias: a linha diz por quê */}
                      {(o.pix?.state === "CLAIMED" || pixToCheck(o)) && <span className="block truncate text-[12.5px] font-semibold text-amber-deep">{o.pix?.state === "CLAIMED" ? pixBadge(o.pix) : "Confira se o Pix caiu"}</span>}
                    </span>
                    <TagPill size="sm" muted={o.status === "CANCELLED"} className="max-sm:hidden">
                      {orderStatusLabel(o.status, o.mode, service, Boolean(o.leadTimeDays), isScheduled(o))}
                    </TagPill>
                    <span className="w-20 shrink-0 text-right text-[14px] font-semibold tabular-nums text-ink">{orderTotalText(o, true)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <p className="px-1 text-[13px] leading-relaxed text-fg-3">
        Deixe esta tela aberta no computador ou celular do balcão.
        {!team && (
          <>
            {" "}
            Pedidos mais antigos ficam no{" "}
            <Link href="/painel/pedidos/historico" className="font-semibold text-ink underline-offset-2 hover:underline">
              Histórico
            </Link>
            .
          </>
        )}
      </p>

      {choosingPause && <PauseDialog onClose={closePause} onPick={(m) => applyAccepting(false, m)} />}
      {sel && <OrderDialog o={sel} now={now} saving={saving === sel.id} picking={picking} stopping={stopping} onFail={answerFail} storeCity={storeCity} service={service} visitWord={visitWord} onClose={closeOrder} onAdvance={advance} onCancel={cancel} onPixPaid={markPix} onReweigh={(x) => setWeighing({ id: x.id, status: x.status })} onDelete={team ? undefined : remove} couriers={couriers} callCourier={callCourier} onCourier={pickCourier} onPacked={markPacked} slug={slug} storeName={storeName} logoUrl={logoUrl} cnpj={cnpj} printHref={team ? `/equipe/${team}/pedido/${sel.id}/imprimir` : `/painel/pedidos/${sel.id}/imprimir`} />}
      {toWeigh && <OrderWeighDialog key={`${toWeigh.id}-${toWeigh.status}`} o={toWeigh} onClose={closeWeigh} onConfirm={(w, confirmed) => weigh(toWeigh, w, confirmed)} />}
      {inDoubt && (
        <AskWindow
          title={notDelivered(inDoubt) ? "O pedido foi entregue?" : "Concluir sem o código?"}
          text={notDelivered(inDoubt) ? `${inDoubt.courier?.name} avisou que não conseguiu entregar. Confirme só se você sabe que o pedido chegou ao cliente. Fica gravado que a loja confirmou.` : `${inDoubt.courier?.name} está com este pedido e ainda não digitou o código do cliente. Confirme só se você sabe que ele chegou. Fica gravado que a loja confirmou.`}
          yes="Sim, foi entregue"
          onAnswer={(yes) => void answerDoubt(inDoubt, yes)}
        />
      )}
    </div>
  );
}

/* --------------------------------- cartão --------------------------------- */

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

export function OrderCard({
  o,
  now,
  storeName,
  onOpen,
  onPick,
  onCancel,
  onFail,
  onAdvance,
  service = false,
  saving,
}: {
  o: BoardOrder;
  now: number;
  storeName: string;
  /** confirmando a entrega pela pergunta do quadro */
  saving: boolean;
  /** loja de serviço: "No endereço" e "No local" no lugar de entrega e retirada */
  service?: boolean;
  /** quem levaria não está mais na equipe */
  onOpen: () => void;
  /** abre o pedido já na escolha de quem leva; sem ninguém para escolher, não vem */
  onPick?: () => void;
  /** abre o pedido já nos motivos de cancelar */
  onCancel: () => void;
  onFail: (o: BoardOrder, answer: FailAnswer) => Promise<void>;
  onAdvance: (o: BoardOrder, eta?: number | null) => Promise<boolean>;
}) {
  const [tapped, setBusy] = useState(false);
  const busy = tapped || saving;
  // encomenda: a previsão é em dias (já vem marcada com o prazo do produto)
  const lead = o.leadTimeDays ?? null;
  // previsão escolhida antes de aceitar (tocar no tempo só marca; quem aceita é o botão)
  const [eta, setEta] = useState<number | null>(lead ? lead * MINUTES_PER_DAY : null);
  const etaChoices = lead ? acceptDayChoices(lead).map((d) => d * MINUTES_PER_DAY) : ETAS;
  const etaChip = (m: number) => (isDaysEta(m) ? daysText(m / MINUTES_PER_DAY) : `${m} min`);
  // agendado: não atrasa pela hora do pedido, e sim pela hora combinada
  const scheduled = isScheduled(o);
  // voltou para a loja: a previsão e a hora de preparar eram da primeira saída
  const back = o.status === "ACCEPTED" && o.fail?.state === "BACK";
  const due = !back && scheduled && scheduleDue(o, new Date(now));
  const late = !back && orderLate(o, new Date(now));
  // atendimento confirmado: vale a situação dele, não há quanto tempo o pedido chegou
  const booked = bookedNote(o, new Date(now));
  // com hora marcada ou para outro dia não há previsão a escolher
  const withEta = takesEta(o, new Date(now));
  const shown = o.items.slice(0, 3);
  const more = o.items.length - shown.length;
  // desconto da promoção sem o do cartão fidelidade, que tem linha própria no detalhe
  const dealOff = o.discount - orderDiscounts(o).loyalty;
  const timed = service && Boolean(o.preferredSlot);
  const next = orderNextLabel(o.status, o.mode, service, timed);
  const help = askedHelp(o);
  const waiting = waitingFor(o);
  const refused = refusedText(o);
  const changed = payChangedText(o, now);
  const returning = o.status === "READY" && o.fail?.state === "RETURN";
  const tell = readyHref(o, storeName, service);
  const arriving = o.status === "READY" && !help && !o.fail && Boolean(o.track?.arrivingAt);

  async function answer(a: FailAnswer) {
    setBusy(true);
    try {
      await onFail(o, a);
    } finally {
      setBusy(false);
    }
  }
  async function run(eta?: number) {
    setBusy(true);
    try {
      await onAdvance(o, eta);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className={cn("rounded-[24px] bg-card p-4 shadow-float", o.status === "NEW" && "ring-2 ring-coral/70")}>
      <button type="button" onClick={onOpen} className="block w-full text-left">
        <div className="flex items-center gap-2">
          <b className="text-[17px] font-bold tracking-[-0.01em] tabular-nums text-ink">{orderNumber(o.number)}</b>
          <span className={cn("inline-flex min-w-0 items-center gap-1 text-[13px]", late ? "font-semibold text-coral" : "text-fg-3")}>
            {booked && !booked.late ? <CalendarCheck className="size-3.5 shrink-0 text-mint" /> : <Clock className="size-3.5 shrink-0" />}
            {/* uma linha só: em coluna estreita sobra "Confirmado" */}
            <span className="h-5 overflow-hidden leading-5">{booked ? booked.text : ago(o.movedAt ?? o.createdAt, now, o.tz)}</span>
          </span>
          <TagPill size="sm" muted className="ml-auto shrink-0 gap-1 [&_svg]:size-3.5">
            {o.mode === "DELIVERY" ? <Bike /> : <StoreIcon />}
            {o.mode === "DELIVERY" ? (service ? "No endereço" : "Entrega") : o.mode === "PICKUP" ? (service ? "No local" : "Retirada") : "Combinar"}
          </TagPill>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-[16px] font-semibold tracking-[-0.01em] text-ink">{o.customerName}</p>
          {o.movedAt && (
            <TagPill size="sm" className="shrink-0">
              Remarcado
            </TagPill>
          )}
          {lead && (
            <TagPill size="sm" className="shrink-0 gap-1 [&_svg]:size-3.5">
              <PackageCheck /> Encomenda
            </TagPill>
          )}
          {scheduled && (
            <TagPill size="sm" className="shrink-0 gap-1 [&_svg]:size-3.5">
              <Clock /> Agendado
            </TagPill>
          )}
          <ReachSign reach={o.reach} iconOnly />
        </div>
        {o.mode === "DELIVERY" && o.address && <p className="truncate text-[13px] text-fg-2">{o.address}</p>}
        {o.courier && (
          <p className="mt-0.5 flex items-start gap-1 text-[13px] font-medium leading-snug text-ink">
            <Bike className="mt-0.5 size-3.5 shrink-0" /> <span className="min-w-0 break-words">{o.courier.access === "gone" ? `${o.courier.name} está sem acesso. Escolha quem leva` : arriving ? `${o.courier.name} está chegando` : (waiting ?? arrivedText(o) ?? `Com ${o.courier.name}${o.offer?.packed ? ". Pronto para buscar" : ""}`)}</span>
          </p>
        )}
        {orderSlotText(o) && (
          <p className="mt-0.5 flex items-start gap-1 text-[13px] font-medium leading-snug text-ink">
            <Clock className="mt-0.5 size-3.5 shrink-0" /> <span className="min-w-0 break-words">{slotLead(o)} {orderSlotText(o)}</span>
          </p>
        )}
        <ul className="mt-2.5 grid gap-1 text-[13.5px] text-fg">
          {shown.map((it, i) => (
            <CardItem key={i} it={it} lead={Boolean(lead)} />
          ))}
          {more > 0 && (
            <li className="text-fg-3">
              + {more} {more === 1 ? "item" : "itens"}
            </li>
          )}
        </ul>
        <div className="mt-3 flex items-baseline justify-between gap-2 border-t border-line pt-3 text-[13px]">
          <span className="min-w-0 truncate text-fg-2">
            {o.pix ? (
              // Pix pelo app: o selo diz em que pé está o pagamento
              <span className={cn("font-semibold", o.pix.state === "PAID" ? "text-mint" : o.pix.state === "CLAIMED" || o.pix.state === "CANCELLED" ? "text-amber-deep" : "text-fg-2")}>
                {pixBadge(o.pix)}
              </span>
            ) : (
              <>
                {o.payment ? PAY[o.payment] : "A combinar"}
                {o.payment === "CASH" && o.changeFor ? (changeShort(o) ? " · troco a combinar" : ` · troco p/ ${money(o.changeFor)}`) : ""}
              </>
            )}
          </span>
          <b className="text-[17px] font-bold tracking-[-0.01em] tabular-nums text-ink">{orderTotalText(o, true)}</b>
        </div>
        {o.dealTitle && dealOff > 0 && (
          // sem isto, a soma dos itens não bate com o total e a loja estranha
          <p className="mt-1 flex justify-between gap-2 text-[12.5px] leading-snug text-fg-2">
            <span className="min-w-0 truncate">{discountLabel(o)}</span>
            <span className="shrink-0 tabular-nums">−{money(dealOff)}</span>
          </p>
        )}
        {changed && <p className="mt-1 text-[12.5px] font-medium leading-snug text-amber-deep">{changed}</p>}
        {o.status === "ACCEPTED" && needsWeighing(o.items) && <p className="mt-1 text-[12.5px] text-fg-3">Valor aproximado · falta {byWeight(o.items) ? "pesar" : "medir"}</p>}
        {o.status === "ACCEPTED" && !back && scheduled && (
          <p className={cn("mt-1 text-[12.5px]", due ? "font-semibold text-coral" : "text-fg-3")} role={due ? "status" : undefined}>
            {due ? (late ? "Passou da hora combinada" : "Hora de preparar") : "Avisamos você 45 min antes"}
          </p>
        )}
        {o.status === "ACCEPTED" && !back && o.etaMinutes && withEta && (
          <p className={cn("mt-1 text-[12.5px]", late ? "font-semibold text-coral" : "text-fg-3")}>
            {isDaysEta(o.etaMinutes)
              ? `Aceito ${ago(o.acceptedAt ?? o.createdAt, now, o.tz)} · previsão ${etaText(o.acceptedAt, o.etaMinutes, o.tz)}${late ? " (passou do prazo)" : ""}`
              : `Aceito às ${hhmm(o.acceptedAt, o.tz)} · previsão ${o.etaMinutes} min`}
          </p>
        )}
      </button>

      {refused && <HelpStrip text={refused} onPick={onPick} className="mt-3.5" />}
      <FailBox o={o} busy={busy} onAnswer={answer} onPick={onPick} onCancel={onCancel} className="mt-3.5" />
      <TroubleNote o={o} className="mt-3.5" />

      {tell && <TellButton href={tell} className="mt-3.5 w-full" />}

      {o.status === "NEW" ? (
        <div className="mt-3.5 grid gap-2">
          {withEta && (<>
          <p id={`eta-${o.id}`} className="px-1 text-[12px] font-medium text-fg-3">
            {etaPrompt({ lead: Boolean(lead), mode: o.mode, service })}
          </p>
          <div role="group" aria-labelledby={`eta-${o.id}`} className="grid grid-cols-4 gap-1.5">
            {etaChoices.map((m) => (
              <button
                key={m}
                type="button"
                disabled={busy}
                aria-pressed={eta === m}
                onClick={() => setEta((v) => (v === m ? null : m))}
                className={cn(
                  "h-10 whitespace-nowrap rounded-full border-[1.5px] text-[13px] font-semibold transition-colors disabled:opacity-50",
                  eta === m ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink",
                )}
              >
                {etaChip(m)}
              </button>
            ))}
          </div>
          </>)}
          <button
            type="button"
            disabled={busy}
            onClick={() => run((withEta && eta) || undefined)}
            className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-on-ink transition-[opacity,transform] hover:opacity-90 active:scale-[.98] disabled:opacity-60"
          >
            {lead ? <PackageCheck className="size-[18px]" /> : timed ? <CalendarCheck className="size-[18px]" /> : service ? <Check className="size-[18px]" /> : <ChefHat className="size-[18px]" />}
            {busy ? "Aceitando…" : withEta && eta ? `${lead ? "Aceitar encomenda" : "Aceitar"} · ${etaChip(eta)}` : scheduled && !timed ? "Aceitar agendamento" : next}
          </button>
        </div>
      ) : returning ? (
        <div className="mt-2.5 grid gap-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => answer("BACK")}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-on-ink transition-[opacity,transform] hover:opacity-90 active:scale-[.98] disabled:opacity-60"
          >
            <Check className="size-[18px]" />
            {busy ? "Salvando…" : "Recebi de volta"}
          </button>
          <button type="button" disabled={busy} onClick={() => answer("RETRY")} className="inline-flex min-h-11 w-full items-center justify-center rounded-full text-[14px] font-semibold text-fg-2 transition-colors hover:bg-hover disabled:opacity-60">
            Tentar de novo
          </button>
        </div>
      ) : help ? (
        <>
          <HelpStrip text={help} className="mt-3.5" />
          <button
            type="button"
            disabled={busy}
            onClick={() => run()}
            className="mt-2 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-semibold text-on-ink transition-[opacity,transform] hover:opacity-90 active:scale-[.98] disabled:opacity-60"
          >
            <Check className="size-[18px]" />
            {busy ? "Salvando…" : "Confirmar entrega"}
          </button>
        </>
      ) : (
        next && (
          <button
            type="button"
            disabled={busy}
            onClick={() => run()}
            className={cn(tell ? "mt-2" : "mt-3.5", "inline-flex h-11 w-full items-center justify-center gap-2 rounded-full border-[1.5px] border-ink text-[14px] font-semibold text-ink transition-[background-color,transform] hover:bg-sunken/60 active:scale-[.98] disabled:opacity-60")}
          >
            <Check className="size-[18px]" />
            {busy ? "Salvando…" : next}
          </button>
        )
      )}
    </article>
  );
}
