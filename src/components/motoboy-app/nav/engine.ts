import "./nav.css";
import { Map as GlMap, Marker, setWorkerUrl } from "maplibre-gl";
import type { Point } from "@/lib/distance";
import { pointAt, restOf, type Line } from "@/lib/route-text";
import { along, turnBy } from "./ride";
import { COLORS, doneColor, mapStyle } from "./style";

/* O mapa desenhado pela placa de vídeo (MapLibre). Este arquivo e a biblioteca só baixam com entrega ou pedido novo na
   tela. O que anda a cada quadro fica aqui, fora do React; sem leitura nova, nenhum quadro é desenhado. */

export type Camera = "follow" | "whole" | "free";
export type Spot = { p: Point; /** metros na linha; null = fora dela */ at: number | null; deg: number | null };
export type Pin = Point & { id: string; el: HTMLElement; /** balão em cima de uma bola: é ela que marca o lugar */ tip: boolean; /** entra no enquadramento */ framed: boolean };
export type Scene = {
  nav: boolean;
  dark: boolean;
  route: Line | null;
  before: Line | null;
  pins: Pin[];
  /** a moto; `el` gira com o rumo */
  me: (Spot & { el: HTMLElement }) | null;
  center: Point | null;
  cover: { top: number; bottom: number; right: number };
  camera: Camera;
};
export type Engine = { show: (s: Scene) => void; destroy: () => void };
export type EngineEvents = { ready: () => void; fail: () => void; /** a pessoa mexeu no mapa */ hand: () => void };

const NAV_Z = 17;
const TILT = 45;
const MAX_Z = 16;
/** um quadro a cada 30 ms basta para a moto e poupa bateria */
const FRAME_MS = 30;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const lngLat = (p: Point): [number, number] => [p.lng, p.lat];

/** Seta branca desenhada aqui, para não baixar figura */
function arrow(color: string): ImageData {
  const c = document.createElement("canvas");
  c.width = c.height = 32;
  const g = c.getContext("2d")!;
  Object.assign(g, { strokeStyle: color, lineWidth: 5, lineCap: "round", lineJoin: "round" });
  g.beginPath();
  g.moveTo(11, 7);
  g.lineTo(21, 16);
  g.lineTo(11, 25);
  g.stroke();
  return g.getImageData(0, 0, 32, 32);
}

export function createEngine(box: HTMLElement, first: Scene, on: EngineEvents): Engine {
  setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href);
  let s = first;
  let shown: Spot | null = first.me;
  let glide: { from: Spot; to: Spot; t0: number; time: number } | null = null;
  let raf = 0;
  let drawnAt = 0;
  let fixAt = performance.now();
  let loaded = false;
  let framed = "";
  const markers = new Map<string, Marker>();
  let moto: Marker | null = null;

  const done = () => (s.route && shown?.at != null ? shown.at / s.route.total : 0);
  const style = () => mapStyle({ dark: s.dark, route: s.route, before: s.before, done: done() });
  const map = new GlMap({
    container: box,
    style: style(),
    center: lngLat(first.me?.p ?? first.pins[0] ?? first.center ?? { lat: -21.73, lng: -50.72 }),
    zoom: 15,
    attributionControl: false,
    trackResize: false,
    // acima disto só gasta: ninguém vê a diferença andando
    pixelRatio: Math.min(window.devicePixelRatio, 2),
    cooperativeGestures: !first.nav,
    fadeDuration: calm() ? 0 : 200,
    maxPitch: 60,
    keyboard: false,
  });
  map.on("styleimagemissing", ({ id }) => {
    if ((id === "arrow-light" || id === "arrow-dark") && !map.hasImage(id)) map.addImage(id, arrow(COLORS[id === "arrow-dark" ? "dark" : "light"].arrow));
  });
  // bloco que falhou no meio do caminho não derruba o mapa: a linha e o que já veio continuam
  map.on("error", () => {});
  map.on("webglcontextlost", on.fail);
  // só conta como pronto com algum bloco de rua na tela
  map.on("sourcedata", (e) => {
    if (loaded || e.sourceId !== "map" || !e.tile || !map.isSourceLoaded("map") || !map.getStyle()) return;
    if (!map.querySourceFeatures("map", { sourceLayer: "transportation" }).length) return;
    loaded = true;
    on.ready();
  });
  for (const type of ["dragstart", "zoomstart", "rotatestart"] as const) map.on(type, (e) => e.originalEvent && on.hand());

  /** a câmera atrás da moto: ela fica no terço de baixo da parte descoberta */
  function chase(spot: Spot) {
    const { top, bottom } = s.cover;
    const open = box.clientHeight - top - bottom;
    map.jumpTo({ center: lngLat(spot.p), zoom: NAV_Z, pitch: calm() ? 0 : TILT, bearing: spot.deg ?? 0, padding: { top: top + open * 0.32, bottom, left: 0, right: 0 } });
  }
  function paint() {
    if (!shown || !s.me) {
      moto?.remove();
      moto = null;
      return;
    }
    moto ??= new Marker({ element: s.me.el, rotationAlignment: "map", pitchAlignment: "viewport" }).setLngLat(lngLat(shown.p)).addTo(map);
    moto.setLngLat(lngLat(shown.p)).setRotation(s.nav ? (shown.deg ?? 0) : 0);
    if (s.nav && s.camera === "follow") chase(shown);
    if (s.route && map.getLayer("route")) map.setPaintProperty("route", "line-gradient", doneColor(s.dark, done()));
  }
  function step(t: number) {
    raf = 0;
    if (!glide) return;
    const f = Math.min(1, Math.max(0, (t - glide.t0) / glide.time));
    if (f < 1 && t - drawnAt < FRAME_MS) return void (raf = requestAnimationFrame(step));
    drawnAt = t;
    const { from, to } = glide;
    if (f === 1) [shown, glide] = [to, null];
    else {
      const turned = (deg: number | null, end: number | null) => (deg === null || end === null ? end : (deg + turnBy(deg, end) * Math.min(1, f * 1.6) + 360) % 360);
      // na linha, anda pelas ruas e vira nas esquinas; fora dela, em reta entre as duas leituras
      if (s.route && from.at !== null && to.at !== null) {
        const at = from.at + (to.at - from.at) * f;
        shown = { p: pointAt(s.route, at), at, deg: to.at - from.at > 1 && to.deg !== null ? turned(from.deg, blend(along(s.route, at), to.deg)) : turned(from.deg, to.deg) };
      } else shown = { p: { lat: from.p.lat + (to.p.lat - from.p.lat) * f, lng: from.p.lng + (to.p.lng - from.p.lng) * f }, at: null, deg: turned(from.deg, to.deg) };
    }
    paint();
    if (glide) raf = requestAnimationFrame(step);
  }
  /** o rumo da rua, a não ser que a moto vá na contramão dela */
  const blend = (road: number, real: number) => (Math.abs(turnBy(road, real)) > 100 ? real : road);

  /** tudo o que importa no quadro, com o norte para cima */
  function whole(animate: boolean) {
    const rest = s.route ? restOf(s.route, s.nav ? (shown?.at ?? 0) : 0) : [];
    const points = [...s.pins.filter((p) => p.framed), ...rest, ...(s.before?.points ?? []), ...(s.me && (s.nav || s.before) ? [s.me.p] : [])];
    if (!points.length) points.push(...(s.me ? [s.me.p] : s.center ? [s.center] : []));
    if (!points.length) return;
    const [lat, lng] = [points.map((p) => p.lat), points.map((p) => p.lng)];
    const { top, bottom, right } = s.cover;
    const open = box.clientHeight - top - bottom;
    const pad = open < 90 ? 15 : Math.min(48, Math.max(20, open * 0.16));
    const more = Math.min(16, open * 0.06);
    // o recuo de quem seguia a moto fica no mapa, e o fitBounds soma o dele
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    map.fitBounds([[Math.min(...lng), Math.min(...lat)], [Math.max(...lng), Math.max(...lat)]], { maxZoom: MAX_Z, bearing: 0, pitch: 0, animate: animate && !calm(), duration: 450, // em cima cabe o balão
      padding: { top: top + pad + more, bottom: bottom + pad, left: 60, right: Math.max(60, right + 24) } });
  }
  const frameKey = () => [s.nav, s.camera, box.clientWidth, box.clientHeight, ...Object.values(s.cover), ...s.pins.filter((p) => p.framed).map((p) => `${p.id},${p.lat},${p.lng}`), s.route?.total, s.before?.total].join("|");

  function show(next: Scene) {
    const old = s;
    s = next;
    if (old.nav !== s.nav) map.cooperativeGestures[s.nav ? "disable" : "enable"]();
    const line = old.route !== s.route;
    const me = s.me;
    const now = performance.now();
    if (!me) [shown, glide] = [null, null];
    else if (!shown || calm() || !old.me) [shown, glide] = [me, null];
    else if (line || old.me !== me && (old.me.p !== me.p || old.me.at !== me.at || old.me.deg !== me.deg)) {
      const from: Spot = line ? { ...shown, at: null } : shown;
      glide = { from, to: me, t0: now, time: Math.min(1500, Math.max(300, now - fixAt)) };
      fixAt = now;
    }
    if (line || old.before !== s.before || old.dark !== s.dark) map.setStyle(style(), { diff: true });
    // o balão se prende por outro ponto: mudou, é outro marcador
    const keyOf = (p: Pin) => `${p.id}|${p.tip}`;
    const ids = new Set(s.pins.map(keyOf));
    for (const [id, m] of markers) {
      if (ids.has(id)) continue;
      m.remove();
      markers.delete(id);
    }
    for (const p of s.pins) {
      let m = markers.get(keyOf(p));
      if (!m) markers.set(keyOf(p), (m = new Marker({ element: p.el, anchor: p.tip ? "bottom" : "center", offset: p.tip ? [0, 12] : [0, 0] }).setLngLat(lngLat(p)).addTo(map)));
      m.setLngLat(lngLat(p));
    }
    const key = frameKey();
    if (!(s.nav && s.camera === "follow" && s.me) && s.camera !== "free" && key !== framed) whole(framed !== "");
    framed = key;
    if (glide) raf ||= requestAnimationFrame(step);
    else paint();
  }
  // mudar de tamanho interrompe a câmera no meio: enquadra de novo, direto
  const resized = new ResizeObserver(() => {
    map.resize();
    framed = "";
    show(s);
  });
  resized.observe(box);

  return {
    show,
    destroy() {
      cancelAnimationFrame(raf);
      resized.disconnect();
      map.remove();
    },
  };
}
