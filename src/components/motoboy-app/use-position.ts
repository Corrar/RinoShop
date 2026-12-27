"use client";

import { useEffect, useSyncExternalStore } from "react";
import { failureMessage, isNewVersionError } from "@/lib/safe-action";

/* A posição do entregador, só do pedido em que ele ligou e só com a tela aberta. Um observador de GPS por
   página, mesmo com vários cartões. Nada fica guardado no aparelho nem em log: o último ponto vive na memória. */

/** entre um envio e outro */
export const SEND_EVERY_MS = 15_000;
/** depois disso o ponto não é mais "agora": não vai, e o GPS é chamado de novo (parado, o celular não avisa) */
export const STALE_FIX_MS = 45_000;
/** erro em metros que já não ajuda o cliente a achar ninguém (o servidor recusa acima disso) */
export const MAX_ERROR_M = 500;

export type Fix = { lat: number; lng: number; accuracy: number };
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

type Moment = { visible: boolean; fixAt: number | null; sentFixAt: number | null; sentAt: number | null; busy: boolean; now: number; urgent: boolean };

/** Em quantos ms enviar (0 = agora; null = nada a enviar) */
export function nextSend({ visible, fixAt, sentFixAt, sentAt, busy, now, urgent }: Moment): number | null {
  if (!visible || busy || fixAt === null || fixAt === sentFixAt || now - fixAt > STALE_FIX_MS) return null;
  return urgent || sentAt === null ? 0 : Math.max(0, sentAt + SEND_EVERY_MS - now);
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
  /** a tela apareceu, sumiu, ou a internet voltou */
  listen: (wake: () => void) => void;
  /** null = não chegou ao servidor */
  start: (orderId: string) => Promise<ActionResult | null>;
  stop: (orderId: string) => Promise<ActionResult | null>;
  send: (orderId: string, fix: Fix) => Promise<Reply>;
};

const OFF: ShareState = { orderId: null, live: false, sentAt: null, issue: null, unsaved: null, waiting: null };
const DENIED = 1;

export function createSharer(env: SharerEnv) {
  type Run = { orderId: string; needStart: boolean; onServer: boolean };
  let state = OFF;
  let run: Run | null = null;
  let watchId: number | null = null;
  let watchAt = 0;
  let fix: (Fix & { at: number }) | null = null;
  let sentFixAt: number | null = null;
  let triedAt: number | null = null;
  let busy = false;
  let urgent = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let listening = false;
  let resuming: string | null = null;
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
    watchAt = env.now();
    watchId = env.watch(onFix, onFail);
    plan();
  }
  /** solta o GPS e esquece o ponto */
  function release() {
    unwatch();
    run = null;
    fix = null;
    sentFixAt = triedAt = null;
    busy = urgent = false;
    set({ orderId: null, live: false, sentAt: null });
  }

  function onFix(f: Fix) {
    if (!run) return;
    if (!(f.accuracy <= MAX_ERROR_M)) return issue(run.orderId, "rough");
    fix = { ...f, at: env.now() };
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

  function plan() {
    clearTimeout(timer);
    if (!run || !env.visible()) return;
    const now = env.now();
    const wait = nextSend({ visible: true, fixAt: fix?.at ?? null, sentFixAt, sentAt: triedAt, busy, now, urgent });
    if (wait === 0) return void send(run, fix!);
    const staleAt = Math.max(watchAt, fix?.at ?? 0) + STALE_FIX_MS;
    timer = setTimeout(() => (env.now() >= staleAt ? watch() : plan()), Math.max(0, Math.min(wait ?? Infinity, staleAt - now)));
  }

  async function send(mine: Run, f: Fix & { at: number }) {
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
      reply = await env.send(mine.orderId, { lat: f.lat, lng: f.lng, accuracy: f.accuracy }).catch(() => "retry" as const);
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
      set({ sentAt: env.now(), ...(state.issue?.kind === "offline" ? { issue: null } : {}) });
    } else issue(mine.orderId, "offline");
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
      if (run || ended.has(orderId) || !env.supported()) return;
      resuming = orderId;
      const p = await env.permission().catch(() => "prompt" as const);
      if (resuming !== orderId || run || ended.has(orderId)) return;
      if (p !== "granted") return set({ waiting: orderId });
      begin(orderId, false, true);
    },
    /** o cartão saiu da tela (entregue, outra aba): solta o GPS. Quem apaga a posição é o servidor */
    leave(orderId: string) {
      if (resuming === orderId) resuming = null;
      if (run?.orderId === orderId) release();
    },
  };
}
export type Sharer = ReturnType<typeof createSharer>;

// versão nova no ar não se resolve tentando de novo; o resto conta como falta de internet
const failed = (e: unknown) => (isNewVersionError(e) ? { ok: false, message: failureMessage(e) } : null);

/** O navegador de verdade */
export function browserEnv(actions: Record<"start" | "stop", (input: { orderId: string }) => Promise<ActionResult>>): SharerEnv {
  return {
    supported: () => "geolocation" in navigator,
    // navegador que não sabe dizer conta como "vai perguntar": espera o toque
    permission: async () => (navigator.permissions?.query ? (await navigator.permissions.query({ name: "geolocation" })).state : "prompt"),
    visible: () => document.visibilityState === "visible",
    now: () => Date.now(),
    watch: (ok, fail) =>
      navigator.geolocation.watchPosition(
        ({ coords: c }) => ok({ lat: c.latitude, lng: c.longitude, accuracy: c.accuracy }),
        (e) => fail(e.code),
        { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
      ),
    unwatch: (id) => navigator.geolocation.clearWatch(id),
    listen: (wake) => {
      document.addEventListener("visibilitychange", wake);
      window.addEventListener("online", wake);
    },
    start: (orderId) => actions.start({ orderId }).catch(failed),
    stop: (orderId) => actions.stop({ orderId }).catch(failed),
    send: async (orderId, fix) => {
      const r = await fetch("/api/motoboy/posicao", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderId, ...fix }),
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
