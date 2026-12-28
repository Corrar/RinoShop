import { distanceText, type Point } from "@/lib/distance";
import { isReturning } from "@/components/equipe/fail-state";
import type { DeliveryFailView } from "@/lib/delivery-fail-text";
import type { RouteAnswer, RouteLeg, RouteMiss, RoutePath } from "@/lib/route-text";
import type { LocatorState } from "./locator";

/* Rota pelas ruas do pedido que está no mapa. A resposta vive só na memória desta tela.
   Cada pedido feito conta no limite do dia, então nada é pedido duas vezes à toa. */

/** entre dois pedidos do mesmo trecho */
export const AGAIN_MS = 20_000;
/** outro trecho da mesma entrega (aceitou, ligou a posição, saiu da loja); é o mínimo que o servidor aceita */
const NEXT_LEG_MS = 5_000;
/** depois de uma falha */
export const ERROR_MS = 60_000;
const TRIES = 2;

/** `from`: onde a moto está; null = o trajeto sai da loja. `back`: voltando para a loja com o pedido */
export type Trip = { orderId: string; leg: RouteLeg; from: Point | null; back?: true };

/** Pedido novo: loja → cliente. Na loja: moto → loja. A caminho: moto → cliente. Voltando com o pedido: moto → loja. null = ainda procurando a posição */
export function tripFor(d: { id: string; status: string; fail?: DeliveryFailView | null }, offer: boolean, me: LocatorState): Trip | null {
  if (!offer && isReturning(d)) return { orderId: d.id, leg: "store", from: me.fix, back: true };
  if (!offer && me.fix) return { orderId: d.id, leg: d.status === "READY" ? "door" : "store", from: me.fix };
  if (!offer && !me.issue && (me.status === "checking" || me.status === "finding")) return null;
  return { orderId: d.id, leg: "door", from: null };
}

/** "2,3 km pela rua"; sem rota, a linha reta de sempre */
export function wayText(meters: number | null, km: number | null): string | null {
  const street = meters === null ? null : distanceText(meters / 1000);
  if (street) return `${street} pela rua`;
  const line = km === null ? null : distanceText(km);
  return line && `Cerca de ${line} em linha reta`;
}

const WHY: readonly RouteMiss[] = ["off", "unfound", "limit", "wait", "error"];
const ERROR: RouteAnswer = { route: null, why: "error" };
/** O que não é resposta da nossa rota (rede de hotel, servidor fora) conta como falha */
export function readAnswer(status: number, body: unknown): RouteAnswer {
  const b = body as { route?: Partial<RoutePath> | null; why?: RouteMiss; error?: unknown } | null;
  // o pedido não está mais com a pessoa: não adianta repetir
  if (status === 404 && typeof b?.error === "string") return { route: null, why: "unfound" };
  if (status !== 200 || !b || typeof b !== "object") return ERROR;
  const r = b.route;
  if (r && typeof r.path === "string" && Number.isFinite(r.meters) && Number.isFinite(r.to?.lat) && Number.isFinite(r.to?.lng) && typeof r.exact === "boolean") return { route: r as RoutePath };
  return r === null && WHY.includes(b.why as RouteMiss) ? { route: null, why: b.why as RouteMiss } : ERROR;
}

export type RouterEnv = { ask: (t: Trip) => Promise<RouteAnswer>; now: () => number; visible: () => boolean };
type Entry = { route: RoutePath | null; left: number | null; again: boolean; tries: number; retryAt: number; stop: "for good" | "until wake" | null };

/** A volta é um trecho próprio: a linha da coleta saiu de outro lugar */
const legOf = (t: Trip) => `${t.back ? "back" : t.leg}:${t.from ? "me" : "shop"}` as const;
export type Leg = ReturnType<typeof legOf>;

export function createRouter(env: RouterEnv) {
  const entries = new Map<string, Entry>();
  /** o último trecho pedido de cada entrega */
  const legs = new Map<string, Leg>();
  const askedAt = new Map<string, { leg: Leg; at: number }>();
  const listeners = new Set<() => void>();
  let cur: Trip | null = null;
  /** pedido novo com a posição ligada: também o trecho até a loja, uma vez só */
  let extra: Trip | null = null;
  let off = false;
  let busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const emit = () => listeners.forEach((l) => l());
  const entryOf = (orderId: string, leg: Leg) => {
    const key = `${orderId}|${leg}`;
    let e = entries.get(key);
    if (!e) entries.set(key, (e = { route: null, left: null, again: false, tries: 0, retryAt: 0, stop: null }));
    return e;
  };
  const shown = (orderId: string) => {
    const leg = legs.get(orderId);
    return leg ? (entries.get(`${orderId}|${leg}`) ?? null) : null;
  };

  function plan() {
    clearTimeout(timer);
    if (off || busy || !env.visible()) return;
    const needs = (t: Trip | null): t is Trip => {
      // voltando sem a posição ligada não há de onde traçar
      if (t?.back && !t.from) return false;
      const e = t && entryOf(t.orderId, legOf(t));
      return e !== null && !e.stop && !(e.route && !e.again);
    };
    const t = [cur, extra].find(needs);
    if (!t) return;
    const e = entryOf(t.orderId, legOf(t));
    const last = askedAt.get(t.orderId);
    const wait = Math.max(e.retryAt, last ? last.at + (last.leg === legOf(t) ? AGAIN_MS : NEXT_LEG_MS) : 0) - env.now();
    if (wait > 0) timer = setTimeout(plan, wait);
    else void ask(t, e);
  }

  async function ask(t: Trip, e: Entry) {
    busy = true;
    const a = await env.ask(t).catch(() => ERROR);
    // conta da resposta: numa rede lenta, o servidor marcou a hora depois de nós
    askedAt.set(t.orderId, { leg: legOf(t), at: env.now() });
    busy = false;
    if (a.route) Object.assign(e, { route: a.route, left: null, again: false, tries: 0, retryAt: 0 });
    else if (a.why === "off") off = true;
    else if (a.why === "wait") e.retryAt = env.now() + AGAIN_MS;
    else {
      e.retryAt = env.now() + ERROR_MS;
      if (a.why !== "error") e.stop = "for good";
      else if (++e.tries >= TRIES) e.stop = "until wake";
    }
    // a pessoa saiu deste trajeto e outro não vem: melhor sem linha do que com a linha errada
    if (!a.route && e.again && (e.stop || off)) Object.assign(e, { route: null, left: null, again: false });
    emit();
    plan();
  }

  /** o trecho até a loja, enquanto o mapa mostra o da entrega */
  const toShop = (orderId: string) => (legs.get(orderId) === "door:shop" ? (entries.get(`${orderId}|store:me`)?.route ?? null) : null);

  return {
    before: toShop,
    metersBefore: (orderId: string) => toShop(orderId)?.meters ?? null,
    subscribe: (l: () => void) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
    route: (orderId: string) => shown(orderId)?.route ?? null,
    /** metros que faltam (ou o trajeto todo, enquanto a moto não anda nele) */
    meters: (orderId: string) => {
      const e = shown(orderId);
      return e?.route ? (e.left ?? e.route.meters) : null;
    },
    leg: (orderId: string) => legs.get(orderId) ?? null,
    /** o trecho que está no mapa, com a posição de agora */
    want(t: Trip | null, before: Trip | null = null) {
      const was = t && legs.get(t.orderId);
      const moved = t && was !== legOf(t);
      // virou para a loja, ou de volta para o cliente: as linhas guardadas começam onde a moto não está mais
      if (t && was && was.startsWith("back") !== Boolean(t.back))
        for (const [key, e] of entries) if (key.startsWith(`${t.orderId}|`)) Object.assign(e, { route: null, left: null, again: false, tries: 0, retryAt: 0 });
      cur = t;
      extra = before;
      if (t && moved) {
        legs.set(t.orderId, legOf(t));
        emit();
      }
      plan();
    },
    /** a moto saiu do trajeto */
    lost() {
      if (!cur?.from) return;
      entryOf(cur.orderId, legOf(cur)).again = true;
      plan();
    },
    left(meters: number | null) {
      if (!cur?.from) return;
      const e = entryOf(cur.orderId, legOf(cur));
      if (e.left === meters) return;
      e.left = meters;
      emit();
    },
    /** a tela apareceu ou a internet voltou */
    wake() {
      for (const e of entries.values()) if (e.stop === "until wake") Object.assign(e, { stop: null, tries: 0, retryAt: 0 });
      plan();
    },
    /** só os pedidos que ainda estão na lista ficam na memória */
    keep(ids: string[]) {
      for (const key of [...entries.keys()]) if (!ids.includes(key.split("|")[0])) entries.delete(key);
      for (const m of [legs, askedAt]) for (const id of [...m.keys()]) if (!ids.includes(id)) m.delete(id);
    },
    pause: () => clearTimeout(timer),
  };
}
export type Router = ReturnType<typeof createRouter>;

export const browserRouter = () =>
  createRouter({
    now: () => Date.now(),
    visible: () => document.visibilityState === "visible",
    ask: async ({ orderId, leg, from }) => {
      const r = await fetch("/api/motoboy/rota", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderId, leg, ...(from ? { from: { lat: from.lat, lng: from.lng } } : {}) }),
        cache: "no-store",
        signal: AbortSignal.timeout?.(15_000),
      });
      return readAnswer(r.status, await r.json().catch(() => null));
    },
  });
