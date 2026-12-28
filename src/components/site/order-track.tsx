"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ExternalLink, Motorbike } from "lucide-react";
import { isLive, pickSpot, useLiveTrack } from "@/components/site/live-track";
import { RoadMap } from "@/components/site/road-map";
import type { Point } from "@/lib/distance";
import { date, elapsedText } from "@/lib/format";
import type { RouteAnswer, RouteMiss, RoutePath } from "@/lib/route-text";
import type { StoreZone } from "@/lib/store-zone";
import type { OrderTrackView, TrackSpot } from "@/lib/track-text";
import { cn } from "@/lib/utils";

/** depois disto a tela avisa que a posição já pode ser outra */
const OLD_MIN = 3;

/** "às 20:14", "à 01:05" / "das 20:14", "da 01:05": a hora no relógio da cidade da loja */
function clock(iso: string, tz: StoreZone, one: string, many: string) {
  const t = date(iso, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz });
  return `${t.startsWith("01") ? one : many} ${t}`;
}
export const arrivingText = (iso: string, tz: StoreZone) => `Quem entrega avisou ${clock(iso, tz, "à", "às")} que está chegando`;
export const spotTime = (iso: string, tz: StoreZone) => `Posição ${clock(iso, tz, "da", "das")}`;

const minutes = (iso: string, now: number) => (now - Date.parse(iso)) / 60_000;
export function spotAge(iso: string, now: number) {
  const m = minutes(iso, now);
  return m < 1 ? "agora há pouco" : `há ${elapsedText(m)}`;
}
/** O que dizer da posição. "Ao vivo" só enquanto ela é mesmo de agora */
export function spotLine(iso: string, now: number | null, tz: StoreZone) {
  if (now !== null && isLive(iso, now)) return { live: true, text: "Ao vivo", age: null, note: null };
  return { live: false, text: spotTime(iso, tz), age: now === null ? null : spotAge(iso, now), note: now !== null && minutes(iso, now) >= OLD_MIN ? "Já pode ter mudado." : null };
}

export const mapLink = ({ lat, lng }: Point) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

/** Relógio da tela, de 2 em 2 s (para cima: a posição nunca parece mais nova do que é). No servidor é null: a primeira tela sai igual nos dois lados */
const TICK = 2_000;
function everyTick(cb: () => void) {
  const t = setInterval(cb, TICK);
  return () => clearInterval(t);
}
const useNow = () => useSyncExternalStore<number | null>(everyTick, () => Math.ceil(Date.now() / TICK) * TICK, () => null);

/** entre dois pedidos de trajeto */
const ROUTE_EVERY_MS = 20_000;
/** Sem trajeto agora: em quantos ms vale tentar de novo (null = nunca) */
export const retryIn = (why: RouteMiss): number | null => (why === "wait" ? ROUTE_EVERY_MS : why === "error" ? 60_000 : null);
/** por abertura da tela; o servidor também limita, somando as abas */
const MAX_ASKS = 8;

/** O pedido que o cliente está vendo, para o mapa com o trajeto */
export type TrackedOrderRef = { orderId: string; token: string | null };

const orderUrl = ({ orderId, token }: TrackedOrderRef, what: "rota" | "posicao") => `/api/pedido/${orderId}/${what}${token ? `?t=${encodeURIComponent(token)}` : ""}`;

/** Pede o trajeto ao servidor, no ritmo que ele aceita */
export function routeAsker(order: TrackedOrderRef, onRoute: (r: RoutePath) => void, onHome?: (to: Point) => void) {
  let asked = 0;
  let last = 0;
  let gone = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const later = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(ask, ms);
  };
  async function ask() {
    if (gone || asked >= MAX_ASKS) return;
    const early = last ? last + ROUTE_EVERY_MS - Date.now() : 0;
    if (early > 0) return later(early);
    asked++;
    last = Date.now();
    const a = await fetch(orderUrl(order, "rota"), { cache: "no-store" })
      .then(async (r): Promise<RouteAnswer> => (r.ok ? await r.json() : { route: null, why: r.status >= 500 ? "error" : "off" }))
      // a internet do cliente caiu: nada foi gasto, então tenta de novo logo
      .catch((): RouteAnswer => ({ route: null, why: "wait" }));
    if (gone) return;
    if (a.route) return onRoute(a.route);
    if (a.to) onHome?.(a.to);
    const wait = retryIn(a.why);
    if (wait !== null) later(wait);
  }
  return {
    ask: () => later(0),
    stop: () => {
      gone = true;
      clearTimeout(timer);
    },
  };
}

/** O trajeto que falta, da última posição até o endereço. Fica só na memória da tela. Na loja (null), nenhum */
function useRoute(order: TrackedOrderRef | null) {
  const [orderId, token] = [order?.orderId, order?.token ?? null];
  const [route, setRoute] = useState<RoutePath | null>(null);
  const [home, setHome] = useState<Point | null>(null);
  const asker = useRef<ReturnType<typeof routeAsker> | null>(null);
  useEffect(() => {
    if (!orderId) return;
    const a = routeAsker({ orderId, token }, setRoute, setHome);
    asker.current = a;
    a.ask();
    return a.stop;
  }, [orderId, token]);
  return [route, route?.to ?? home, useCallback(() => asker.current?.ask(), [])] as const;
}

/** Onde está a entrega. `order`: a tela do cliente, com o trajeto; `feed`: de onde a loja busca a posição, no mapa simples */
export function OrderTrack({ track, tz, className, ...from }: { track: OrderTrackView; tz: StoreZone; className?: string } & ({ order: TrackedOrderRef } | { feed: string })) {
  if (!track.arrivingAt && !track.spot) return null;
  return (
    <div className={cn("grid gap-2.5", className)}>
      {track.arrivingAt && (
        <p className="flex items-center gap-2.5 rounded-[14px] bg-mint-soft px-3.5 py-3 text-[14px] font-medium leading-snug text-mint-deep">
          <Motorbike aria-hidden className="size-[18px] shrink-0" />
          {arrivingText(track.arrivingAt, tz)}
        </p>
      )}
      {track.spot && <Spot spot={track.spot} tz={tz} order={"order" in from ? from.order : null} feed={"order" in from ? orderUrl(from.order, "posicao") : from.feed} />}
    </div>
  );
}

function Spot({ spot: known, tz, order, feed }: { spot: TrackSpot; tz: StoreZone; order: TrackedOrderRef | null; feed: string }) {
  const live = useLiveTrack(feed);
  const [route, home, ask] = useRoute(order);
  const spot = pickSpot(known, live);
  if (!spot) return null;
  return (
    // a tela em volta pode ler as mudanças em voz alta; a posição muda toda hora e não deve ser lida
    <div aria-live="off" className="overflow-hidden rounded-[18px] bg-sunken/70">
      <RoadMap
        pins={home ? [{ id: "casa", kind: "door", label: "Entrega", ...home }] : []}
        me={spot}
        route={route}
        who={`a posição de quem entrega ${clock(spot.at, tz, "à", "às")}`}
        onOffRoute={ask}
        watching
        className={order ? "h-[240px]" : "h-[180px]"}
      />
      <div className="px-3.5 pb-1 pt-3">
        <SpotText at={spot.at} skew={live?.skew ?? 0} tz={tz} />
        <a href={mapLink(spot)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-[13.5px] font-medium text-ink underline underline-offset-4">
          Abrir no mapa
          <ExternalLink aria-hidden className="size-3.5" />
        </a>
      </div>
    </div>
  );
}

/** À parte: o relógio anda sem refazer o mapa */
function SpotText({ at, skew, tz }: { at: string; skew: number; tz: StoreZone }) {
  const now = useNow();
  const { live, text, age, note } = spotLine(at, now === null ? null : now + skew, tz);
  return (
    <>
      <p className="flex items-center gap-2 text-[14px] font-medium leading-snug text-ink">
        {live && <span className="live-pulse" aria-hidden />}
        <span>
          {text}
          {age && <span className="font-normal text-fg-2"> · {age}</span>}
        </span>
      </p>
      {note && <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">{note}</p>}
    </>
  );
}
