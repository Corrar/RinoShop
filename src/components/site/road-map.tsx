"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { LocateFixed } from "lucide-react";
import { keepView, mapLabel, Measure, overlap, pinBox, PinDot, PILL, placeLabels, valid, type Box, type Kept, type RiderPin } from "@/components/site/map-pins";
import { linePath, moveMoto, noseDeg, spotOf, START, type Shown } from "@/components/site/map-ride";
import { MapCredit, MAP_CREDIT, mapTiles, place, ROUTE_CREDIT, useBox, useTiles, type MapView, type Size } from "@/components/site/map-tiles";
import { useMapHands } from "@/components/site/map-hands";
import { distanceKm, type Point } from "@/lib/distance";
import { pointAt, restOf, turnBy, type Line, type RoutePath } from "@/lib/route-text";
import { cn } from "@/lib/utils";

/** Tempo máximo do deslize entre duas leituras, em ms: buraco maior não vira câmera lenta */
const PACE_MS = 2000;
const WATCH_PACE_MS = 6000;

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export type RoadMapProps = {
  pins: RiderPin[];
  /** o que mostrar quando não há pinos (centro da cidade) */
  center?: Point | null;
  /** onde a moto está */
  me?: Point | null;
  /** trajeto pelas ruas. Sem ele, mapa sem linha: nunca uma reta */
  route?: RoutePath | null;
  /** partes cobertas pela tela, em px: botões de cima, painel de baixo e botões à direita */
  top?: number;
  bottom?: number;
  right?: number;
  /** false = o trajeto não é o da moto (pedido novo): ela aparece, mas a linha e o enquadramento não a acompanham */
  follow?: boolean;
  /** como chamar a moto para quem não vê o mapa */
  who?: string;
  /** a moto saiu do trajeto (uma vez por trajeto): hora de buscar outro */
  onOffRoute?: (from: Point) => void;
  /** metros que faltam no trajeto; null = sem trajeto, ou a moto ainda fora dele */
  onLeft?: (meters: number | null) => void;
  /** o mapa de quem acompanha: as leituras vêm espaçadas, a moto tem um bico que mostra para onde vai, e a linha só aparece se sai dela */
  watching?: boolean;
  className?: string;
};

type Cam = { key: string; /** a pessoa mexeu no mapa: fica onde ela deixou */ free: MapView | null };
type Glide = { t0: number; time: number };

/** O mapa das entregas, com a moto e o destino sempre no quadro: os blocos do OpenStreetMap, a linha pelas ruas, os pinos e a moto andando */
export function RoadMap({ pins: all, center = null, me = null, route = null, top = 0, bottom = 0, right = 0, follow = true, who = "Você", onOffRoute, onLeft, watching = false, className }: RoadMapProps) {
  const here = me && valid(me) ? me : null;
  const pins = all.filter(valid);
  const [box, size] = useBox();
  const cover = { top, bottom, right };

  /* a moto e a câmera seguem os dados, na própria renderização */
  const [kept, setKept] = useState<Kept | null>(null);
  const [lastMoto, setMoto] = useState(START);
  const moto = moveMoto(lastMoto, route?.path ?? "", here, follow, watching);
  if (moto !== lastMoto) setMoto(moto);
  const spot = spotOf(moto, watching);
  const { line } = moto;

  const [lastCam, setCam] = useState<Cam>({ key: "", free: null });
  const camKey = [follow, ...pins.map((p) => `${p.id},${p.lat},${p.lng}`).sort()].join("|");
  // outros pontos na tela (pedido novo): volta a enquadrar, mesmo que a pessoa tenha mexido
  const cam = lastCam.key === camKey ? lastCam : { key: camKey, free: null };
  if (cam !== lastCam) setCam(cam);

  const targets: RiderPin[] = [...pins, ...(here && (follow || !pins.length) ? [{ id: "eu", kind: "me" as const, ...here }] : [])];
  if (!targets.length && center && valid(center)) targets.push({ id: "centro", kind: "store", ...center });
  const ready = size.w > 0 && size.h > 0 && targets.length > 0;
  const nextKept = ready && !cam.free ? keepView(kept, targets, size, cover, line ? { key: moto.path, points: restOf(line, moto.ride.at) } : undefined) : kept;
  if (nextKept !== kept) setKept(nextKept);
  const view: MapView | null = !ready ? null : (cam.free ?? nextKept);
  // o painel tem cantos redondos: o mapa continua um pouco por baixo dele
  const { failed, layer } = useTiles(view ? mapTiles(view, size, Math.max(0, bottom - 32)) : []);

  /* o que anda a cada quadro fica fora do React */
  const stage = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLSpanElement>(null);
  const beak = useRef<HTMLSpanElement>(null);
  const edge = useRef<SVGPathElement>(null);
  const core = useRef<SVGPathElement>(null);
  const g = useRef({
    view: null as MapView | null,
    size,
    line: null as Line | null,
    at: 0,
    shown: null as Shown | null,
    fix: null as Point | null,
    fixAt: 0,
    deg: null as number | null,
    /** quanto o bico já girou, sempre pelo lado mais curto */
    turn: 0,
    move: null as (Glide & { from: Shown; to: Shown }) | null,
    /** quanto a câmera ainda está atrás da vista nova, em px */
    off: { x: 0, y: 0 },
    pan: null as (Glide & { x: number; y: number }) | null,
    raf: 0,
  });
  const { z, x, y } = view ?? { z: 0, x: 0, y: 0 };
  const shows = view !== null;
  const free = cam.free !== null;
  useLayoutEffect(() => {
    const k = g.current;
    cancelAnimationFrame(k.raf);
    if (!shows) return;
    const now = performance.now();
    const next: MapView = { z, x, y };
    const moved = k.fix !== moto.fix;
    const time = moved ? Math.min(watching ? WATCH_PACE_MS : PACE_MS, Math.max(300, now - k.fixAt)) : 300;
    const old = k.view;
    if (!old || old.z !== z || old.x !== x || old.y !== y) {
      const [dx, dy] = old ? [x - old.x + k.off.x, y - old.y + k.off.y] : [0, 0];
      const glide = old && !free && old.z === z && Math.hypot(dx, dy) < 600 && !calm();
      k.pan = glide ? { x: dx, y: dy, t0: now, time } : null;
      k.off = glide ? { x: dx, y: dy } : { x: 0, y: 0 };
      k.view = next;
    }
    const sameLine = k.line === moto.line;
    Object.assign(k, { size, line: moto.line, at: moto.ride.at });
    const to = spotOf(moto, watching);
    if (!sameLine && k.shown) k.shown = { p: k.shown.p, at: null };
    if (moved || !sameLine) {
      // primeira leitura, salto grande ou aparelho com menos movimento: direto no lugar
      const jump = !k.shown || !to || calm() || distanceKm(k.shown.p, to.p) > 2;
      k.move = jump ? null : { from: k.shown!, to: to!, t0: now, time };
      if (to) k.deg = noseDeg(k.deg, k.shown?.p ?? null, { p: to.p, at: null }, null);
      if (jump) k.shown = to;
      k.fix = moto.fix;
      if (moved) k.fixAt = now;
    }

    const paint = () => {
      const { view, size, line, shown, off } = k;
      if (!view) return;
      if (stage.current) stage.current.style.transform = off.x || off.y ? `translate(${off.x}px, ${off.y}px)` : "";
      if (dot.current) {
        dot.current.style.visibility = shown ? "visible" : "hidden";
        if (shown) {
          const p = place(view, shown.p);
          dot.current.style.transform = `translate(${size.w / 2 + p.x}px, ${size.h / 2 + p.y}px) translate(-50%, -50%)`;
        }
      }
      if (beak.current && shown) {
        if (shown.at !== null) k.deg = noseDeg(k.deg, null, shown, line);
        if (k.deg !== null) k.turn += turnBy(((k.turn % 360) + 360) % 360, k.deg);
        beak.current.style.transform = `rotate(${k.turn}deg)`;
        beak.current.style.opacity = k.deg === null ? "0" : "1";
      }
      const d = line && (!watching || (shown && shown.at !== null)) ? linePath(view, size, restOf(line, shown?.at ?? k.at)) : "";
      for (const el of [edge.current, core.current]) el?.setAttribute("d", d);
    };
    const step = (t: number) => {
      const part = (a: Glide) => Math.min(1, Math.max(0, (t - a.t0) / a.time));
      if (k.pan) {
        const f = part(k.pan);
        k.off = { x: k.pan.x * (1 - f), y: k.pan.y * (1 - f) };
        if (f === 1) k.pan = null;
      }
      if (k.move) {
        const { from, to } = k.move;
        const f = part(k.move);
        // na linha, anda pelas ruas; fora dela, em reta entre as duas leituras
        if (k.line && from.at !== null && to.at !== null) {
          const at = from.at + (to.at - from.at) * f;
          k.shown = { p: pointAt(k.line, at), at };
        } else k.shown = f === 1 ? to : { p: { lat: from.p.lat + (to.p.lat - from.p.lat) * f, lng: from.p.lng + (to.p.lng - from.p.lng) * f }, at: null };
        if (f === 1) k.move = null;
      }
      paint();
      if (k.pan || k.move) k.raf = requestAnimationFrame(step);
    };
    step(now);
  }, [shows, z, x, y, size, moto, free, watching]);
  useEffect(() => {
    const k = g.current;
    return () => cancelAnimationFrame(k.raf);
  }, []);

  /* avisos para a tela */
  const tell = useRef({ onOffRoute, onLeft });
  useEffect(() => {
    tell.current = { onOffRoute, onLeft };
  });
  const { told, path } = moto;
  useEffect(() => {
    const { fix } = g.current;
    if (told && fix) tell.current.onOffRoute?.(fix);
  }, [told, path]);
  const left = line && moto.ride.on ? Math.round((line.total - moto.ride.at) / 10) * 10 : null;
  useEffect(() => tell.current.onLeft?.(left), [left, path]);

  /* dois dedos (ou o mouse) mexem no mapa; um dedo rola a página */
  const hands = useMapHands(
    useCallback(() => {
      const { view, off, size } = g.current;
      return view && { view: { ...view, x: view.x - off.x, y: view.y - off.y }, size };
    }, []),
    useCallback((free: MapView) => setCam((c) => ({ ...c, free })), []),
  );
  const recenter = () => {
    setKept(null);
    setCam((c) => ({ ...c, free: null }));
  };

  /* etiquetas e crédito */
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  const measured = useCallback((id: string, s: Size) => setSizes((all) => ({ ...all, [id]: s })), []);
  const spots = view ? pins.map((pin) => ({ pin, x: size.w / 2 + place(view, pin).x, y: size.h / 2 + place(view, pin).y })) : [];
  const bike = view && spot ? [{ x: size.w / 2 + place(view, spot.p).x, y: size.h / 2 + place(view, spot.p).y }] : [];
  const credit = route ? ROUTE_CREDIT : MAP_CREDIT;
  const mark = sizes[credit] ?? { w: credit.length * 6.6, h: 26 };
  const creditBox = { x: size.w - mark.w - 8, y: size.h - bottom - mark.h - 2, w: mark.w + 8, h: mark.h + 2 };
  const buttonUp = bottom + mark.h + 14;
  const taken: Box[] = free ? [{ x: size.w - 60, y: size.h - buttonUp - 48, w: 60, h: 52 }] : [];
  const arrange = (box: Box) => {
    const boxes = placeLabels(
      // pino fora da tela: a etiqueta não fica sozinha na borda
      [...spots.map((s) => ({ x: s.x, y: s.y, label: s.pin.label && s.x > 0 && s.x < size.w && s.y > 0 && s.y < size.h ? sizes[s.pin.id] : undefined })), ...bike],
      { left: 0, top, right: size.w - right, bottom: size.h - bottom },
      [box, ...taken],
    );
    return { boxes, score: boxes.filter(Boolean).length - ([...spots, ...bike].some((p) => overlap(box, pinBox(p))) ? spots.length + 1 : 0) };
  };
  // o crédito fica à direita; passa para a esquerda se cobrir um pino ou tirar o lugar de uma etiqueta
  const [usual, other] = [arrange(creditBox), arrange({ ...creditBox, x: 0 })];
  const creditLeft = other.score > usual.score;
  const labels = (creditLeft ? other : usual).boxes;
  const named: RiderPin[] = here ? [...pins, { id: "eu", kind: "me", label: who, ...here }] : pins;

  return (
    // sem pontos (ou sem internet), um quadriculado leve no lugar das ruas
    <div
      ref={box}
      className={cn("relative isolate overflow-hidden bg-sunken [background-image:linear-gradient(var(--color-line)_1px,transparent_1px),linear-gradient(90deg,var(--color-line)_1px,transparent_1px)] [background-size:44px_44px]", className)}
    >
      {targets.length > 0 && (
        <div ref={hands} role="img" aria-label={mapLabel(named)} className="absolute inset-0 select-none [touch-action:pan-x_pan-y]">
          <div ref={stage} className="absolute inset-0">
            {!failed && layer}
            {line && (
              <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <path ref={edge} className="stroke-card" strokeWidth={9} />
                <path ref={core} className="stroke-coral" strokeWidth={5} />
              </svg>
            )}
            {spots.map(({ pin, x, y }) => (
              <PinDot key={pin.id} kind={pin.kind} n={pin.n} className="-translate-x-1/2 -translate-y-1/2" style={{ left: x, top: y }} />
            ))}
            {labels.map((b, i) =>
              b && spots[i] ? (
                <span key={spots[i].pin.id} className={cn("absolute", PILL)} style={{ left: b.x, top: b.y, width: b.w }}>
                  {spots[i].pin.label}
                </span>
              ) : null,
            )}
            {here && !watching && <PinDot ref={dot} kind="me" className="invisible left-0 top-0" />}
            {here && watching && (
              <span ref={dot} className="invisible absolute left-0 top-0 size-[36px]">
                <span ref={beak} aria-hidden className="absolute -inset-[10px] opacity-0 transition-transform duration-200 motion-reduce:transition-none">
                  <svg viewBox="0 0 56 56" className="size-full drop-shadow-[0_2px_3px_rgb(0_0_0/.3)]">
                    <path d="M28 2 39 15H17Z" className="fill-mint stroke-card" strokeWidth={3} strokeLinejoin="round" />
                  </svg>
                </span>
                <PinDot kind="me" className="left-0 top-0" />
              </span>
            )}
          </div>
          <span aria-hidden>
            <Measure key={credit} id={credit} text={credit} className="max-w-none!" onSize={measured} />
            {pins.map((p) => p.label && <Measure key={p.id} id={p.id} text={p.label} onSize={measured} />)}
          </span>
        </div>
      )}
      {targets.length > 0 && (route || !failed) && <MapCredit route={route !== null} className={cn("absolute rounded-full bg-card/85 px-2 py-0.5 text-[11px] text-fg-2", creditLeft ? "left-2" : "right-2")} style={{ bottom: bottom + 6 }} />}
      {free && (
        <button type="button" onClick={recenter} aria-label="Centralizar" title="Centralizar" className="absolute right-3 grid size-11 place-items-center rounded-full bg-card text-ink shadow-pop transition-transform active:scale-95" style={{ bottom: buttonUp }}>
          <LocateFixed className="size-5" />
        </button>
      )}
    </div>
  );
}
