"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { LocateFixed } from "lucide-react";
import { frame, inView, mapLabel, Measure, PILL, PinDot, placeLabels, type Box, type RiderPin } from "@/components/site/map-pins";
import { unproject, useBox, type MapView, type Size } from "@/components/site/map-tiles";
import { distanceKm, type Point } from "@/lib/distance";
import { googleMaps, mapsDown, onMapsDown, type GMaps, type MapFor } from "@/lib/google-maps";
import { openStage, type Stage } from "@/lib/google-stage";
import { decodePath, lineOf, nearest, pointAt, restOf, ride, startRide, type Line, type RoutePath } from "@/lib/route-text";
import { cn } from "@/lib/utils";

/** perto assim da rua, a moto aparece em cima da linha */
const SNAP_M = 30;
/** andou isto: a câmera sai do trajeto inteiro e passa a seguir a moto */
const MOVED_M = 25;
const FOLLOW_Z = 16;

const LAND = { light: "#ebe9e2", dark: "#21211f" };
/** Ruas claras e poucos nomes, no tom do Vitraa; no escuro, o mesmo mapa em fundo escuro */
function styles(dark: boolean) {
  const c = dark
    ? { land: LAND.dark, road: "#3a3a36", big: "#4a4a45", water: "#16191b", green: "#262a24", text: "#b5b2ab", halo: "#21211f" }
    : { land: LAND.light, road: "#ffffff", big: "#fffdf6", water: "#cfdade", green: "#dde3d0", text: "#5f5d59", halo: "#ffffff" };
  const color = (featureType: string, elementType: string, value: string) => ({ featureType, elementType, stylers: [{ color: value }] });
  const off = (featureType: string, elementType = "all") => ({ featureType, elementType, stylers: [{ visibility: "off" }] });
  return [
    color("all", "geometry", c.land),
    color("all", "labels.text.fill", c.text),
    color("all", "labels.text.stroke", c.halo),
    off("all", "labels.icon"),
    off("poi"),
    { featureType: "poi.park", elementType: "geometry", stylers: [{ visibility: "on" }, { color: c.green }] },
    off("transit"),
    off("administrative.land_parcel"),
    color("road", "geometry", c.road),
    color("road.highway", "geometry", c.big),
    color("water", "geometry", c.water),
  ];
}
const LINE = { light: { core: "#121211", edge: "#ffffff" }, dark: { core: "#f3f2ee", edge: "#141413" } };

/** O Google Maps para esta tela: "wait" enquanto não se sabe; null = usar o mapa de sempre */
export function useGoogle(who: MapFor | null): GMaps | "wait" | null {
  const down = useSyncExternalStore(onMapsDown, mapsDown, () => false);
  const key = who ? JSON.stringify(who) : null;
  const [got, setGot] = useState<{ key: string; maps: GMaps | null } | null>(null);
  useEffect(() => {
    if (!key) return;
    let gone = false;
    void googleMaps(JSON.parse(key) as MapFor).then((maps) => gone || setGot({ key, maps }));
    return () => void (gone = true);
  }, [key]);
  if (!key || down) return null;
  return got?.key === key ? got.maps : "wait";
}

function watchTheme(fn: () => void) {
  const o = new MutationObserver(fn);
  o.observe(document.documentElement, { attributeFilter: ["data-theme"] });
  return () => o.disconnect();
}
const useDark = () =>
  useSyncExternalStore(
    watchTheme,
    () => document.documentElement.dataset.theme === "dark",
    () => false,
  );
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Shown = { p: Point; /** metros na linha, quando está em cima dela */ at: number | null };

/** O mapa do Google com os nossos pinos, o trajeto e a moto andando */
export function GoogleMap({
  maps,
  pins,
  center = null,
  me = null,
  route = null,
  top = 0,
  bottom = 0,
  right = 0,
  follow,
  onOffRoute,
  onLeft,
  className,
}: {
  maps: GMaps;
  pins: RiderPin[];
  center?: Point | null;
  me?: Point | null;
  route?: RoutePath | null;
  top?: number;
  bottom?: number;
  right?: number;
  /** me = segue a moto de perto; all = moto e destino sempre à vista; none = a moto só aparece, o trajeto não é o dela */
  follow: "me" | "all" | "none";
  onOffRoute?: (from: Point) => void;
  onLeft?: (meters: number | null) => void;
  className?: string;
}) {
  const [box, outer] = useBox();
  // o mapa termina onde o painel começa: o logo e os termos do Google nunca ficam por baixo
  const size: Size = { w: outer.w, h: Math.max(0, outer.h - bottom) };
  const sized = size.w > 0 && size.h > 0;
  const host = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const [live, setLive] = useState<Stage | null>(null);
  const [, redraw] = useState(0);
  const [free, setFree] = useState(false);
  const dark = useDark();
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  const measured = useCallback((id: string, s: Size) => setSizes((all) => ({ ...all, [id]: s })), []);

  const path = route?.path ?? "";
  // o que muda a cada quadro da animação fica fora do React
  const g = useRef({
    shown: null as Shown | null,
    line: null as Line | null,
    path: "",
    ride: startRide(),
    told: false,
    mode: "all" as "all" | "me",
    /** onde a moto estava quando o trajeto inteiro foi enquadrado */
    from: null as Point | null,
    raf: 0,
    lastFix: 0,
    view: null as MapView | null,
    left: null as number | null,
  });
  const latest = useRef({ pins, center, me, size, top, right, follow, free, onOffRoute, onLeft });
  useEffect(() => {
    latest.current = { pins, center, me, size, top, right, follow, free, onOffRoute, onLeft };
  });

  const paint = useCallback((s: Stage) => {
    const { shown, line, ride } = g.current;
    const at = shown && s.at(shown.p);
    if (dot.current) {
      dot.current.style.visibility = at ? "visible" : "hidden";
      if (at) dot.current.style.transform = `translate(${at.px}px, ${at.py}px) translate(-50%, -50%)`;
    }
    s.path(line ? restOf(line, shown?.at ?? ride.at) : []);
  }, []);

  /* abrir (ou reaproveitar) o mapa */
  const can = sized && Boolean(pins.length || center || me);
  useEffect(() => {
    const { pins, center, me } = latest.current;
    const first = pins[0] ?? me ?? center;
    if (!can || !host.current || !first) return;
    const owner = {};
    const s = openStage(maps, first, 15);
    if (!s) return;
    s.owner = owner;
    s.onDraw = () => {
      paint(s);
      redraw((n) => n + 1);
    };
    host.current.append(s.el);
    // só a pessoa solta a câmera: arrastar, pinça, dois toques ou a roda com Ctrl
    const letGo = () => setFree(true);
    const pinch = (e: TouchEvent) => e.touches.length > 1 && letGo();
    const wheel = (e: WheelEvent) => (e.ctrlKey || e.metaKey) && letGo();
    const on = [s.on("dragstart", letGo), s.on("dblclick", letGo), s.on("idle", () => redraw((n) => n + 1))];
    s.el.addEventListener("touchstart", pinch, { passive: true });
    s.el.addEventListener("wheel", wheel, { passive: true });
    setLive(s);
    const kept = g.current;
    return () => {
      cancelAnimationFrame(kept.raf);
      on.forEach((off) => off());
      s.el.removeEventListener("touchstart", pinch);
      s.el.removeEventListener("wheel", wheel);
      // outra tela já pegou o mapa
      if (s.owner !== owner) return;
      s.owner = null;
      s.onDraw = () => undefined;
      s.path([]);
      s.el.remove();
      kept.view = null;
      setLive(null);
    };
  }, [can, maps, paint]);

  useEffect(() => {
    if (!live) return;
    live.look(styles(dark), LINE[dark ? "dark" : "light"]);
  }, [live, dark]);

  /* câmera */
  const moveTo = useCallback((s: Stage, view: MapView, smooth: boolean) => {
    const old = g.current.view;
    g.current.view = view;
    const near = old && old.z === view.z && Math.hypot(old.x - view.x, old.y - view.y) < 600;
    if (smooth && near && !calm()) s.pan(unproject(view));
    else s.jump(unproject(view), view.z);
  }, []);
  const lookAll = useCallback(
    (s: Stage) => {
      const { pins, center, me, size, top, right, follow } = latest.current;
      const { line, ride } = g.current;
      const points: Point[] = [...pins, ...(line ? restOf(line, ride.at) : []), ...(me && (follow !== "none" || !pins.length) ? [me] : [])];
      if (!points.length && center) points.push(center);
      if (points.length) moveTo(s, frame(points, size, { top, bottom: 0, right }), false);
    },
    [moveTo],
  );
  const lookAt = useCallback(
    (s: Stage, p: Point, smooth: boolean) => {
      const { size, top, right } = latest.current;
      moveTo(s, frame([p], size, { top, bottom: 0, right }, FOLLOW_Z), smooth);
    },
    [moveTo],
  );

  const pinsKey = pins.map((p) => `${p.id},${p.lat},${p.lng}`).sort().join("|") || (center ? `${center.lat},${center.lng}` : "");
  // outros pontos na tela (pedido novo): volta a enquadrar, mesmo que a pessoa tenha mexido
  const [framed, setFramed] = useState(pinsKey);
  if (framed !== pinsKey) {
    setFramed(pinsKey);
    setFree(false);
  }

  /* trajeto novo */
  useEffect(() => {
    const k = g.current;
    if (k.path === path) return;
    const points = decodePath(path);
    k.path = path;
    k.line = points.length > 1 ? lineOf(points) : null;
    k.ride = startRide();
    k.told = false;
    if (k.shown) k.shown = { p: k.shown.p, at: null };
  }, [path]);

  useEffect(() => {
    g.current.mode = "all";
    g.current.from = latest.current.me;
  }, [pinsKey, follow]);
  useEffect(() => {
    if (!live) return;
    paint(live);
    const { free, me } = latest.current;
    if (free) return;
    // já seguia a moto (pediu outro trajeto no caminho): continua com ela
    if (g.current.mode === "me" && me) lookAt(live, me, false);
    else lookAll(live);
  }, [live, pinsKey, follow, path, size.w, size.h, top, right, lookAll, lookAt, paint]);

  /* a moto */
  const tellLeft = useCallback(() => {
    const k = g.current;
    const left = k.line && k.ride.on ? Math.round((k.line.total - k.ride.at) / 10) * 10 : null;
    if (left === k.left) return;
    k.left = left;
    latest.current.onLeft?.(left);
  }, []);
  const lat = me?.lat;
  const lng = me?.lng;
  useEffect(() => {
    const k = g.current;
    cancelAnimationFrame(k.raf);
    if (!live) return;
    if (follow === "none") k.ride = startRide();
    if (lat === undefined || lng === undefined) {
      k.shown = null;
      k.from = null;
      paint(live);
      return tellLeft();
    }
    const fix = { lat, lng };
    const { free, size, top, right, pins, onOffRoute } = latest.current;
    let to: Shown = { p: fix, at: null };
    if (k.line && follow !== "none") {
      k.ride = ride(k.ride, k.line, fix);
      if (nearest(k.line, fix, k.ride.at).off <= SNAP_M) to = { p: pointAt(k.line, k.ride.at), at: k.ride.at };
      if (k.ride.lost && !k.told) {
        k.told = true;
        onOffRoute?.(fix);
      }
    }
    tellLeft();

    if (!free && follow !== "none") {
      k.from ??= fix;
      if (follow === "me" && k.mode === "all" && distanceKm(k.from, fix) * 1000 > MOVED_M) k.mode = "me";
      if (k.mode === "me") lookAt(live, to.p, true);
      else if (follow === "all" && k.view) {
        const cover = { top, bottom: 0, right };
        const next = frame([...pins, fix, ...(k.line ? restOf(k.line, k.ride.at) : [])], size, cover);
        if (!inView(k.view, [...pins, fix], size, cover) || next.z >= k.view.z + 1) moveTo(live, next, true);
      }
    }

    const from = k.shown;
    const now = performance.now();
    const time = Math.min(2000, Math.max(300, now - k.lastFix));
    k.lastFix = now;
    // primeira leitura, salto grande ou aparelho com menos movimento: direto no lugar
    if (!from || calm() || distanceKm(from.p, to.p) > 2) {
      k.shown = to;
      return paint(live);
    }
    const { line } = k;
    const step = (t: number) => {
      const f = Math.min(1, Math.max(0, (t - now) / time));
      // na linha, anda pelas ruas; fora dela, em reta entre as duas leituras
      if (line && from.at !== null && to.at !== null) {
        const at = from.at + (to.at - from.at) * f;
        k.shown = { p: pointAt(line, at), at };
      } else k.shown = f === 1 ? to : { p: { lat: from.p.lat + (to.p.lat - from.p.lat) * f, lng: from.p.lng + (to.p.lng - from.p.lng) * f }, at: null };
      paint(live);
      if (f < 1) k.raf = requestAnimationFrame(step);
    };
    k.raf = requestAnimationFrame(step);
  }, [live, lat, lng, path, follow, paint, lookAt, moveTo, tellLeft]);

  const recenter = () => {
    setFree(false);
    if (!live) return;
    const chase = follow === "me" && me;
    g.current.mode = chase ? "me" : "all";
    if (chase) lookAt(live, me, false);
    else lookAll(live);
  };

  /* etiquetas: calculadas na tela, presas ao pino enquanto o mapa anda */
  const spots = pins.flatMap((pin) => {
    const p = live?.at(pin);
    return p ? [{ pin, ...p }] : [];
  });
  const moto = me && live?.at(me);
  // o logo e os termos do Google, e o "Centralizar"
  const taken: Box[] = [
    { x: 0, y: size.h - 28, w: 76, h: 28 },
    { x: size.w - 200, y: size.h - 16, w: 200, h: 16 },
    ...(free ? [{ x: size.w - 60, y: size.h - 64, w: 60, h: 64 }] : []),
  ];
  const labels = placeLabels(
    // pino fora da tela: a etiqueta não fica sozinha na borda
    [...spots.map((s) => ({ x: s.x, y: s.y, label: s.pin.label && s.x > 0 && s.x < size.w && s.y > 0 && s.y < size.h ? sizes[s.pin.id] : undefined })), ...(moto ? [{ x: moto.x, y: moto.y }] : [])],
    { left: 0, top, right: size.w - right, bottom: size.h },
    taken,
  );
  const named: RiderPin[] = me ? [...pins, { id: "eu", kind: "me", label: follow === "all" ? "a moto" : "Você", ...me }] : pins;

  return (
    <div ref={box} role="group" aria-label={mapLabel(named)} className={cn("relative isolate overflow-hidden", className)} style={{ background: LAND[dark ? "dark" : "light"] }}>
      <div ref={host} className="absolute inset-x-0 top-0" style={{ bottom }} />
      <div aria-hidden>{pins.map((p) => p.label && <Measure key={p.id} id={p.id} text={p.label} onSize={measured} />)}</div>
      {live &&
        createPortal(
          <div aria-hidden className="pointer-events-none font-sans">
            {spots.map((s) => (
              <PinDot key={s.pin.id} kind={s.pin.kind} className="-translate-x-1/2 -translate-y-1/2" style={{ left: s.px, top: s.py }} />
            ))}
            {spots.map((s, i) => {
              const b = labels[i];
              return (
                b && (
                  <span key={s.pin.id} className={cn("absolute", PILL)} style={{ left: b.x - s.x + s.px, top: b.y - s.y + s.py, width: b.w }}>
                    {s.pin.label}
                  </span>
                )
              );
            })}
            <PinDot ref={dot} kind="me" className="invisible left-0 top-0" />
          </div>,
          live.pane,
        )}
      {free && (
        <button
          type="button"
          onClick={recenter}
          aria-label="Centralizar"
          title="Centralizar"
          className="absolute right-3 grid size-11 place-items-center rounded-full bg-card text-ink shadow-pop transition-transform active:scale-95"
          style={{ bottom: bottom + 16 }}
        >
          <LocateFixed className="size-5" />
        </button>
      )}
    </div>
  );
}
