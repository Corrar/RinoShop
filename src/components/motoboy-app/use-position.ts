"use client";

import { useEffect, useSyncExternalStore } from "react";
import { distanceKm } from "@/lib/distance";
import { failureMessage, isNewVersionError } from "@/lib/safe-action";
import { createGps, type Gps } from "./gps";

/* A posição do entregador, só do pedido em que ele ligou e só com a tela aberta. Um envio por página,
   mesmo com vários cartões. Nada fica guardado no aparelho nem em log: o último ponto vive na memória. */

/** entre um envio e outro, parado (e entre duas tentativas, sem internet) */
export const SEND_EVERY_MS = 15_000;
/** andando: este tempo e esta distância, o que vier depois */
export const MOVING_EVERY_MS = 5_000;
const MOVED_M = 25;
/** GPS quieto há este tempo (parado, o celular não avisa): pede uma leitura nova, a tempo do próximo envio */
export const QUIET_MS = 12_000;
/** leitura mais velha que isto não vai: o cliente veria um lugar de antes como se fosse de agora */
export const STALE_FIX_MS = QUIET_MS;
/** erro em metros que já não ajuda o cliente a achar ninguém (o servidor recusa acima disso) */
export const MAX_ERROR_M = 500;

export type Fix = { lat: number; lng: number; accuracy: number; /** hora da leitura, em ms */ at: number };
export type Reply = "ok" | "stop" | "retry";
type ActionResult = { ok: boolean; message: string };
export type IssueKind = "denied" | "unsupported" | "no_gps" | "rough" | "offline" | "refused";
export type ShareState = {
  /** pedido que está usando o GPS desta página */
  orderId: string | null;
  /** o servidor já sabe que está ligado */
  live: boolean;
  /** último envio que chegou */
  sentAt: number | null;
  issue: { orderId: string; kind: IssueKind; text?: string } | null;
  /** desligado aqui, mas o servidor ainda não soube (sem internet) */
  unsaved: string | null;
  /** ligado no servidor, mas o navegador vai perguntar de novo: espera o toque */
  waiting: string | null;
};

type Moment = { visible: boolean; fixAt: number | null; sentFixAt: number | null; sentAt: number | null; busy: boolean; now: number; urgent: boolean; /** andou o bastante desde o último envio */ moved: boolean };

/** Em quantos ms enviar (0 = agora; null = nada a enviar) */
export function nextSend({ visible, fixAt, sentFixAt, sentAt, busy, now, urgent, moved }: Moment): number | null {
  if (!visible || busy || fixAt === null || fixAt === sentFixAt || now - fixAt > STALE_FIX_MS) return null;
  return urgent || sentAt === null ? 0 : Math.max(0, sentAt + (moved ? MOVING_EVERY_MS : SEND_EVERY_MS) - now);
}

/** Só a recusa da nossa rota para tudo: a página de uma rede de hotel não desliga nada */
export function replyOf(status: number, body: unknown): Reply {
  const b = body as { ok?: unknown; error?: unknown } | null;
  if (status === 200 && b?.ok === true) return "ok";
  return (status === 401 && b?.error === "unauthorized") || (status === 409 && b?.error === "stopped") ? "stop" : "retry";
}

/** O que o compartilhamento usa do navegador e do servidor (trocado por peças de mentira no teste) */
export type SharerEnv = {
  supported: () => boolean;
  permission: () => Promise<"granted" | "prompt" | "denied">;
  visible: () => boolean;
  now: () => number;
  watch: (ok: (f: Fix) => void, fail: (code: number) => void) => number;
  unwatch: (id: number) => void;
  /** pede uma leitura nova; ela chega pelo `watch` */
  fresh: () => void;
  /** a tela apareceu, sumiu, ou a internet voltou */
  listen: (wake: () => void) => void;
  /** null = não chegou ao servidor */
  start: (orderId: string) => Promise<ActionResult | null>;
  stop: (orderId: string) => Promise<ActionResult | null>;
  send: (orderId: string, fix: Fix) => Promise<Reply>;
};

export const OFF: ShareState = { orderId: null, live: false, sentAt: null, issue: null, unsaved: null, waiting: null };
const DENIED = 1;

export function createSharer(env: SharerEnv) {
  type Run = { orderId: string; needStart: boolean; onServer: boolean };
  let state = OFF;
  let run: Run | null = null;
  let watchId: number | null = null;
  /** a última vez que o GPS foi chamado */
  let askedAt = 0;
  let asked = false;
  let fix: Fix | null = null;
  let sentFixAt: number | null = null;
  /** o último ponto que chegou; null = nenhum, ou a última tentativa falhou */
  let sent: Fix | null = null;
  let triedAt: number | null = null;
  let busy = false;
  let urgent = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let listening = false;
  let resuming: string | null = null;
  let wanting: string | null = null;
  // desligados nesta página: a lista pode demorar a saber, e isso não religa sozinho
  const ended = new Set<string>();
  const listeners = new Set<() => void>();
  // ligar e desligar chegam ao servidor na ordem dos toques
  let line: Promise<unknown> = Promise.resolve();
  const inLine = <T,>(fn: () => Promise<T>) => {
    const p = line.then(fn);
    line = p.catch(() => {});
    return p;
  };

  function set(patch: Partial<ShareState>) {
    if ((Object.keys(patch) as (keyof ShareState)[]).every((k) => state[k] === patch[k])) return;
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  }
  function issue(orderId: string, kind: IssueKind, text?: string) {
    if (state.issue?.orderId === orderId && state.issue.kind === kind) return;
    set({ issue: { orderId, kind, ...(text ? { text } : {}) } });
  }

  function unwatch() {
    clearTimeout(timer);
    if (watchId !== null) env.unwatch(watchId);
    watchId = null;
  }
  function watch() {
    unwatch();
    askedAt = env.now();
    asked = false;
    watchId = env.watch(onFix, onFail);
    plan();
  }
  function ask() {
    askedAt = env.now();
    asked = true;
    env.fresh();
    plan();
  }
  /** solta o GPS e esquece o ponto */
  function release() {
    unwatch();
    run = null;
    fix = sent = null;
    sentFixAt = triedAt = null;
    busy = urgent = false;
    set({ orderId: null, live: false, sentAt: null });
  }

  function onFix(f: Fix) {
    if (!run) return;
    if (!(f.accuracy <= MAX_ERROR_M)) return issue(run.orderId, "rough");
    // a mesma leitura de novo, ou uma mais velha
    if (fix && f.at <= fix.at) return;
    if (env.now() - f.at > STALE_FIX_MS) return asked ? undefined : ask();
    fix = f;
    if (state.issue?.kind === "no_gps" || state.issue?.kind === "rough") set({ issue: null });
    plan();
  }
  function onFail(code: number) {
    if (!run) return;
    const { orderId, onServer } = run;
    if (code !== DENIED) return issue(orderId, "no_gps");
    release();
    issue(orderId, "denied");
    if (onServer) {
      ended.add(orderId);
      void tellStop(orderId);
    }
  }

  /** o salto dentro do erro do próprio GPS não é andar */
  const hasMoved = () => Boolean(fix && sent && distanceKm(sent, fix) * 1000 >= Math.max(MOVED_M, fix.accuracy));

  function plan() {
    clearTimeout(timer);
    if (!run || !env.visible()) return;
    const now = env.now();
    const wait = nextSend({ visible: true, fixAt: fix?.at ?? null, sentFixAt, sentAt: triedAt, busy, now, urgent, moved: hasMoved() });
    if (wait === 0) return void send(run, fix!);
    // contado também do envio: a leitura nova chega pouco antes do próximo
    const quietAt = Math.max(askedAt, fix?.at ?? 0, triedAt ?? 0) + QUIET_MS;
    timer = setTimeout(() => (env.now() >= quietAt ? ask() : plan()), Math.max(0, Math.min(wait ?? Infinity, quietAt - now)));
  }

  async function send(mine: Run, f: Fix) {
    busy = true;
    urgent = false;
    triedAt = env.now();
    let reply: Reply = "ok";
    let text: string | undefined;
    if (mine.needStart) {
      mine.onServer = true;
      const r = await inLine(async () => (run === mine ? env.start(mine.orderId) : null)).catch(() => null);
      if (r?.ok) mine.needStart = false;
      else {
        reply = r ? "stop" : "retry";
        text = r?.message;
      }
    }
    if (run !== mine) return;
    if (reply === "ok") {
      triedAt = env.now(); // o "ligar" pode ter demorado
      set({ live: true });
      reply = await env.send(mine.orderId, f).catch(() => "retry" as const);
    }
    if (run !== mine) return;
    busy = false;
    if (reply === "stop") {
      ended.add(mine.orderId);
      release();
      return issue(mine.orderId, "refused", text);
    }
    if (reply === "ok") {
      sentFixAt = f.at;
      sent = f;
      set({ sentAt: env.now(), ...(state.issue?.kind === "offline" ? { issue: null } : {}) });
    } else {
      sent = null;
      issue(mine.orderId, "offline");
    }
    plan();
  }

  async function tellStop(orderId: string) {
    const r = await inLine(() => env.stop(orderId)).catch(() => null);
    // religou enquanto isso: o "ligar" que vem depois na fila é que vale
    if (run?.orderId === orderId) return;
    if (!r?.ok) set({ unsaved: orderId });
    else if (state.unsaved === orderId) set({ unsaved: null });
  }

  function wake() {
    if (env.visible() && state.unsaved) void tellStop(state.unsaved);
    if (!run) return;
    if (!env.visible()) {
      unwatch();
      fix = null;
      return;
    }
    urgent = true;
    if (watchId === null) watch();
    else plan();
  }

  function begin(orderId: string, needStart: boolean, onServer: boolean) {
    if (!listening) env.listen(wake);
    listening = true;
    release();
    run = { orderId, needStart, onServer };
    // ligar em qualquer pedido desliga os outros no servidor: não sobra nada por avisar
    set({ orderId, live: !needStart, issue: null, waiting: null, ...(needStart ? { unsaved: null } : {}) });
    if (env.visible()) watch();
  }

  return {
    get: () => state,
    ended: (orderId: string) => ended.has(orderId),
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    /** o toque: é aqui que o navegador pede a permissão. onServer = o servidor já estava ligado neste pedido */
    turnOn(orderId: string, onServer = false) {
      if (!env.supported()) return issue(orderId, "unsupported");
      ended.delete(orderId);
      begin(orderId, true, onServer);
    },
    async turnOff(orderId: string) {
      const known = run?.orderId === orderId ? run.onServer : true;
      ended.add(orderId);
      if (state.waiting === orderId) set({ waiting: null });
      if (run?.orderId === orderId) release();
      if (state.issue?.orderId === orderId) set({ issue: null });
      if (known) await tellStop(orderId);
    },
    /** reabriu a tela com o pedido ligado: continua, sem fazer o navegador perguntar */
    async resume(orderId: string) {
      if (run || (wanting && wanting !== orderId) || ended.has(orderId) || !env.supported()) return;
      resuming = orderId;
      const p = await env.permission().catch(() => "prompt" as const);
      if (resuming !== orderId || (wanting && wanting !== orderId) || run || ended.has(orderId)) return;
      if (p !== "granted") return set({ waiting: orderId });
      begin(orderId, false, true);
    },
    /** quem já aceitou está indo até este cliente: liga sem toque, e sem o navegador perguntar */
    async auto(orderId: string, onServer: boolean) {
      if (run?.orderId === orderId || ended.has(orderId) || !env.supported()) return;
      wanting = orderId;
      const p = await env.permission().catch(() => "prompt" as const);
      if (wanting !== orderId) return;
      wanting = null;
      if (run?.orderId === orderId || ended.has(orderId) || p === "denied") return;
      if (p === "prompt") return run ? undefined : set({ waiting: orderId });
      begin(orderId, true, onServer);
    },
    /** saiu da navegação antes de ligar sozinho */
    calm(orderId: string) {
      if (wanting === orderId) wanting = null;
    },
    /** o cartão saiu da tela (entregue, outra aba): solta o GPS. Quem apaga a posição é o servidor */
    leave(orderId: string) {
      if (resuming === orderId) resuming = null;
      if (state.waiting === orderId) set({ waiting: null });
      if (run?.orderId === orderId) release();
    },
  };
}
export type Sharer = ReturnType<typeof createSharer>;

// versão nova no ar não se resolve tentando de novo; o resto conta como falta de internet
const failed = (e: unknown) => (isNewVersionError(e) ? { ok: false, message: failureMessage(e) } : null);

/** O navegador de verdade */
export function browserEnv(actions: Record<"start" | "stop", (input: { orderId: string }) => Promise<ActionResult>>, gps: Gps = createGps()): SharerEnv {
  return {
    supported: () => "geolocation" in navigator,
    visible: () => document.visibilityState === "visible",
    now: () => Date.now(),
    permission: gps.permission,
    watch: (ok, fail) => gps.watch(({ lat, lng, accuracy, at }) => ok({ lat, lng, accuracy, at }), fail),
    unwatch: gps.unwatch,
    fresh: gps.fresh,
    listen: (wake) => {
      document.addEventListener("visibilitychange", wake);
      window.addEventListener("online", wake);
      // página guardada inteira pelo navegador enquanto o Maps estava aberto
      window.addEventListener("pageshow", wake);
    },
    start: (orderId) => actions.start({ orderId }).catch(failed),
    stop: (orderId) => actions.stop({ orderId }).catch(failed),
    send: async (orderId, { at, ...fix }) => {
      // idade, e não hora: o relógio do celular pode estar errado
      const age = Math.max(0, Date.now() - at);
      const r = await fetch("/api/motoboy/posicao", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderId, ...fix, age }),
        cache: "no-store",
        signal: AbortSignal.timeout?.(10_000),
      });
      return replyOf(r.status, await r.json().catch(() => null));
    },
  };
}

/** O estado do compartilhamento para um cartão; `sharing` é o que o servidor diz deste pedido */
export function usePosition(sharer: Sharer, orderId: string, sharing: boolean): ShareState {
  const state = useSyncExternalStore(sharer.subscribe, sharer.get, () => OFF);
  useEffect(() => () => sharer.leave(orderId), [sharer, orderId]);
  useEffect(() => {
    if (sharing) void sharer.resume(orderId);
  }, [sharer, orderId, sharing]);
  return state;
}
