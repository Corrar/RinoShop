"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ExternalLink, Motorbike } from "lucide-react";
import { GoogleMap, useGoogle } from "@/components/site/google-map";
import { MapCredit, mapTiles, place, useBox, useTiles, viewOf, type Size } from "@/components/site/map-tiles";
import type { Point } from "@/lib/distance";
import { date, elapsedText } from "@/lib/format";
import type { GMaps } from "@/lib/google-maps";
import type { RouteAnswer, RouteMiss, RoutePath } from "@/lib/route-text";
import type { StoreZone } from "@/lib/store-zone";
import type { OrderTrackView, TrackSpot } from "@/lib/track-text";
import { cn } from "@/lib/utils";

/** mostra os quarteirões em volta com poucos blocos, e o OpenStreetMap só fica sabendo a região (cerca de 1 km) */
const ZOOM = 15;
/** o marcador não chega mais perto da borda do que isto */
const EDGE = 32;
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
export function spotNote(iso: string, now: number | null) {
  const old = now !== null && minutes(iso, now) >= OLD_MIN;
  return `${old ? "Já pode ter mudado. " : ""}Não é ao vivo: a posição só chega com o app de quem entrega aberto.`;
}

/** Andou pouco: o mapa não sai do lugar (nem pede blocos). Só centraliza de novo quando o marcador chega perto da borda */
export function keepCenter<T extends Point>(center: T, spot: T, size: Size): T {
  if (!size.w || !size.h) return center;
  const d = place(viewOf(center, ZOOM), spot);
  return Math.abs(d.x) > size.w / 2 - EDGE || Math.abs(d.y) > size.h / 2 - EDGE ? spot : center;
}

export const mapLink = ({ lat, lng }: Point) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

/** Relógio da tela, de 10 em 10 s (para cima: a posição nunca parece mais nova do que é). No servidor é null: a primeira tela sai igual nos dois lados */
const TICK = 10_000;
function everyTick(cb: () => void) {
  const t = setInterval(cb, TICK);
  return () => clearInterval(t);
}
const useNow = () => useSyncExternalStore<number | null>(everyTick, () => Math.ceil(Date.now() / TICK) * TICK, () => null);

/** entre dois pedidos de trajeto, o servidor exige este tempo */
const ROUTE_EVERY_MS = 20_000;
/** Sem trajeto agora: em quantos ms vale tentar de novo (null = nunca) */
export const retryIn = (why: RouteMiss): number | null => (why === "wait" ? ROUTE_EVERY_MS : why === "error" ? 60_000 : null);
/** por abertura da tela; o servidor também limita, somando as abas */
const MAX_ASKS = 8;

/** O pedido que o cliente está vendo, para o mapa com o trajeto. Sem isto (na loja), o mapa simples */
export type TrackedOrderRef = { orderId: string; token: string | null };

/** Pede o trajeto ao servidor, no ritmo que ele aceita */
export function routeAsker({ orderId, token }: TrackedOrderRef, onRoute: (r: RoutePath) => void) {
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
    const a = await fetch(`/api/pedido/${orderId}/rota${token ? `?t=${encodeURIComponent(token)}` : ""}`, { cache: "no-store" })
      .then(async (r): Promise<RouteAnswer> => (r.ok ? await r.json() : { route: null, why: "off" }))
      .catch((): RouteAnswer => ({ route: null, why: "error" }));
    if (gone) return;
    if (a.route) return onRoute(a.route);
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

/** O trajeto que falta, da última posição até o endereço. Fica só na memória da tela, como pedem as regras do Google */
function useRoute({ orderId, token }: TrackedOrderRef) {
  const [route, setRoute] = useState<RoutePath | null>(null);
  const asker = useRef<ReturnType<typeof routeAsker> | null>(null);
  useEffect(() => {
    const a = routeAsker({ orderId, token }, setRoute);
    asker.current = a;
    a.ask();
    return a.stop;
  }, [orderId, token]);
  return [route, useCallback(() => asker.current?.ask(), [])] as const;
}

/** Onde está a entrega, na tela do cliente e no pedido da loja */
export function OrderTrack({ track, tz, order = null, className }: { track: OrderTrackView; tz: StoreZone; order?: TrackedOrderRef | null; className?: string }) {
  if (!track.arrivingAt && !track.spot) return null;
  return (
    <div className={cn("grid gap-2.5", className)}>
      {track.arrivingAt && (
        <p className="flex items-center gap-2.5 rounded-[14px] bg-mint-soft px-3.5 py-3 text-[14px] font-medium leading-snug text-mint-deep">
          <Motorbike aria-hidden className="size-[18px] shrink-0" />
          {arrivingText(track.arrivingAt, tz)}
        </p>
      )}
      {track.spot && <Spot spot={track.spot} tz={tz} order={order} />}
    </div>
  );
}

function Spot({ spot, tz, order }: { spot: TrackSpot; tz: StoreZone; order: TrackedOrderRef | null }) {
  const now = useNow();
  const google = useGoogle(order);
  const maps = google === "wait" ? null : google;
  return (
    // a tela em volta pode ler as mudanças em voz alta; a posição muda toda hora e não deve ser lida
    <div aria-live="off" className="overflow-hidden rounded-[18px] bg-sunken/70">
      {order && maps ? <RoadMap maps={maps} spot={spot} order={order} /> : google === "wait" ? <div className="h-[180px] bg-sunken" /> : <SpotMap spot={spot} label={`Mapa com a posição de quem entrega ${clock(spot.at, tz, "à", "às")}`} />}
      <div className="px-3.5 pb-1 pt-3">
        <p className="text-[14px] font-medium leading-snug text-ink">
          {spotTime(spot.at, tz)}
          {now !== null && <span className="font-normal text-fg-2"> · {spotAge(spot.at, now)}</span>}
        </p>
        <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">{spotNote(spot.at, now)}</p>
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-3">
          <a href={mapLink(spot)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-[13.5px] font-medium text-ink underline underline-offset-4">
            Abrir no mapa
            <ExternalLink aria-hidden className="size-3.5" />
          </a>
          {!maps && <MapCredit className="inline-flex min-h-11 items-center text-[11.5px] text-fg-2 hover:underline" />}
        </div>
      </div>
    </div>
  );
}

/** O mapa do Google com a moto, a casa e o trajeto que falta */
function RoadMap({ maps, spot, order }: { maps: GMaps; spot: TrackSpot; order: TrackedOrderRef }) {
  const [route, ask] = useRoute(order);
  return <GoogleMap maps={maps} pins={route ? [{ id: "casa", kind: "door", label: "Entrega", ...route.to }] : []} me={spot} route={route} follow="all" onOffRoute={ask} className="h-[240px]" />;
}

function SpotMap({ spot, label }: { spot: TrackSpot; label: string }) {
  const [box, size] = useBox();
  const [center, setCenter] = useState(spot);
  const next = keepCenter(center, spot, size);
  if (next !== center) setCenter(next);
  const view = viewOf(center, ZOOM);
  const { loaded, failed, layer } = useTiles(mapTiles(view, size));

  // sem mapa, fica só o texto com o link
  if (failed) return null;
  const pin = place(view, spot);
  return (
    <div ref={box} role="img" aria-label={label} className="relative h-[180px] overflow-hidden bg-sunken">
      {layer}
      {loaded && (
        <span
          className="absolute grid size-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-[3px] border-card bg-ink text-on-ink shadow-[0_3px_10px_rgb(0_0_0/.35)]"
          style={{ left: `calc(50% + ${pin.x}px)`, top: `calc(50% + ${pin.y}px)` }}
        >
          <Motorbike className="size-5" />
        </span>
      )}
    </div>
  );
}
