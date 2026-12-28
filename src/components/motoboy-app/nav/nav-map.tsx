"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowUp, CornerUpLeft, CornerUpRight, Home, LocateFixed, MoveUpLeft, MoveUpRight, Navigation, RefreshCw, Route, Store, Undo2, Volume2, VolumeX, type LucideIcon } from "lucide-react";
import { useLocalStore } from "@/components/site/cart/local-store";
import { mapLabel, PinDot, valid } from "@/components/site/map-pins";
import { MAP_CREDIT, useBox } from "@/components/site/map-tiles";
import { RoadMap } from "@/components/site/road-map";
import type { Point } from "@/lib/distance";
import { decodePath, lineOf, type RoutePath, type Turn } from "@/lib/route-text";
import { cn } from "@/lib/utils";
import { spotOf } from "@/components/site/map-ride";
import type { Camera, Engine, Scene } from "./engine";
import { guideOf, stepText, type Guide, type Target } from "./guide";
import { moveNav, NAV_START, type Fix } from "./ride";
import { useAwake } from "./use-awake";
import { createSpeaker, pickVoice, soundStore } from "./voice";

/* O mapa de quem entrega: pedido novo, indo buscar e a caminho. O motor de verdade (engine.ts) entra quando dá; enquanto
   isso, ou se ele não puder, vale o RoadMap com a mesma rota. */

/** `n`: o número da parada, o mesmo da lista; `current`: o destino de agora */
export type Stop = Point & { id: string; kind: "store" | "door"; label?: string; n?: number; current?: boolean };
export type NavMapProps = {
  mode: "nav" | "offer" | "idle";
  route: RoutePath | null;
  /** pedido novo com a posição ligada: da moto até a loja */
  before: RoutePath | null;
  me: Fix | null;
  stops: Stop[];
  target: Target | null;
  center: Point | null;
  /** partes cobertas pela tela, em px */
  top: number;
  bottom: number;
  right: number;
  /** botão da tela na coluna da direita, só navegando */
  controls?: ReactNode;
  onOffRoute: (from: Point) => void;
  /** metros que faltam; null = sem trajeto, ou a moto fora dele */
  onLeft: (meters: number | null) => void;
  className?: string;
};

/** altura do cartão da manobra, em px */
const CARD = 90;
/** passou disto sem mapa: fica a reserva até a próxima abertura */
const GIVE_UP_MS = 8_000;
/** até aqui o fundo liso espera, para não baixar os dois mapas à toa */
const PATIENCE_MS = 1_500;
/** andando este tempo com o mapa solto, ele volta para a moto */
const BACK_MS = 10_000;

const TURN: Record<Exclude<Turn, "unknown">, LucideIcon> = {
  start: ArrowUp, straight: ArrowUp, "slight-left": MoveUpLeft, left: CornerUpLeft, "sharp-left": CornerUpLeft, "slight-right": MoveUpRight, right: CornerUpRight, "sharp-right": CornerUpRight,
  "uturn-left": Undo2, "uturn-right": Undo2, roundabout: RefreshCw, arrive: Home,
};

/** O aparelho dá conta? Economia de dados ligada também fica com a reserva */
function able(): boolean {
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return false;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
}

const watchTheme = (tell: () => void) => {
  const o = new MutationObserver(tell);
  o.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => o.disconnect();
};
const isDark = () => document.documentElement.dataset.theme === "dark";

export function NavMap({ mode, route, before, me: fix, stops: all, target, center, top, bottom, right, controls, onOffRoute, onLeft, className }: NavMapProps) {
  const nav = mode === "nav";
  const [setSize, size] = useBox();
  /** o crédito quebra linha com letra grande */
  const [setCredit, credit] = useBox();
  const here = fix && valid(fix) ? fix : null;
  const stops = all.filter(valid);
  const dark = useSyncExternalStore(watchTheme, isDark, () => false);

  // no caminho, só o destino de agora entra no quadro; sem posição, a rota inteira
  const list = nav && here && stops.some((s) => s.current) ? stops.filter((s) => s.current) : stops;

  // mapa baixo (letra grande): pinos menores e sem o nome da loja; na oferta, sem a moto, que cairia em cima da loja. O cartão logo abaixo diz tudo
  const low = size.h > 0 && size.h - top - bottom < 150;

  /* a moto segue as leituras, na própria renderização */
  const [last, setLast] = useState(NAV_START);
  const ride = moveNav(last, route?.path ?? "", here, mode !== "offer");
  if (ride !== last) setLast(ride);
  const { moto } = ride;
  const spot = spotOf(moto);
  const on = moto.ride.on;
  const guide = nav && here && on && route ? guideOf({ steps: route.steps ?? [], at: moto.ride.at, target, exact: route.exact }) : null;
  const [beforeLine, setBefore] = useState<{ path: string; line: ReturnType<typeof lineOf> | null }>({ path: "", line: null });
  if (beforeLine.path !== (before?.path ?? "")) {
    const points = decodePath(before?.path ?? "");
    setBefore({ path: before?.path ?? "", line: points.length > 1 ? lineOf(points) : null });
  }

  /* câmera */
  const [camera, setCamera] = useState<{ kind: Camera; mode: string; since: number }>({ kind: "follow", mode, since: 0 });
  // outra etapa, ou andando há 10 s desde que mexeu: volta a seguir
  const goneFor = ride.goingMs - Math.min(camera.since, ride.goingMs);
  if (camera.mode !== mode || (nav && camera.kind !== "follow" && goneFor >= BACK_MS)) setCamera({ kind: "follow", mode, since: 0 });
  const look = (kind: Camera) => setCamera({ kind, mode, since: ride.goingMs });

  /* motor */
  const [engine, setEngine] = useState<"none" | "slow" | "ready" | "failed">("none");
  // sem entrega nem pedido novo, o motor nem baixa
  const busy = mode !== "idle" || route !== null;
  const [wanted, setWanted] = useState(busy);
  if (busy && !wanted) setWanted(true);
  const box = useRef<HTMLDivElement>(null);
  const motor = useRef<Engine | null>(null);
  const [holders] = useState(() => new Map<string, HTMLElement>());
  const holder = (id: string) => {
    let el = holders.get(id);
    if (!el) holders.set(id, (el = document.createElement("div")));
    return el;
  };
  const browser = useSyncExternalStore(() => () => {}, () => true, () => false);
  const scene: Scene | null = browser
    ? {
        nav: nav && here !== null, dark, route: moto.line, before: mode === "offer" && !low ? beforeLine.line : null,
        pins: stops.map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, el: holder(s.id), tip: s.kind === "store" && !low, framed: list.includes(s) })).sort((a) => (a.framed ? 1 : -1)),
        me: spot && (!low || mode !== "offer") ? { ...spot, deg: ride.deg, el: holder("me") } : null, center: center && valid(center) ? center : null, cover: { top: nav ? top + CARD : top, bottom: nav ? bottom : bottom + credit.h + 8, right }, camera: camera.kind,
      }
    : null;
  const now = useRef(scene);
  const hand = useRef(() => {});
  useEffect(() => {
    now.current = scene;
    hand.current = () => nav && camera.kind !== "free" && look("free");
    if (scene) motor.current?.show(scene);
  });
  useEffect(() => {
    if (!wanted) return;
    let gone = false;
    const fail = () => {
      if (gone) return;
      gone = true;
      motor.current?.destroy();
      motor.current = null;
      setEngine("failed");
    };
    const slow = setTimeout(() => setEngine((e) => (e === "none" ? "slow" : e)), PATIENCE_MS);
    const late = setTimeout(fail, GIVE_UP_MS);
    const start = async () => {
      if (!able()) return fail();
      const { createEngine } = await import("./engine");
      if (gone || !box.current || !now.current) return;
      motor.current = createEngine(box.current, now.current, {
        ready: () => {
          clearTimeout(late);
          clearTimeout(slow);
          if (!gone) setEngine("ready");
        },
        fail,
        hand: () => hand.current(),
      });
      motor.current.show(now.current);
    };
    start().catch(fail);
    return () => {
      gone = true;
      clearTimeout(slow);
      clearTimeout(late);
      motor.current?.destroy();
      motor.current = null;
    };
  }, [wanted]);

  /* avisos para a tela */
  const tell = useRef({ onOffRoute, onLeft });
  useEffect(() => {
    tell.current = { onOffRoute, onLeft };
  });
  const { told, path, line } = moto;
  const lostAt = useRef(here);
  useEffect(() => void (lostAt.current = here));
  useEffect(() => {
    if (told && lostAt.current) tell.current.onOffRoute(lostAt.current);
  }, [told, path]);
  const left = line && on ? Math.round((line.total - moto.ride.at) / 10) * 10 : null;
  useEffect(() => tell.current.onLeft(left), [left, path]);

  useAwake(nav);
  const sound = useSound(nav, path, guide);

  const live = engine === "ready";
  const plain = engine === "failed" || engine === "slow" || !wanted;
  const following = camera.kind === "follow";
  const base = bottom + 12;
  return (
    <div ref={setSize} className={cn("relative isolate overflow-hidden bg-sunken", className)}>
      <div role="img" aria-label={mapLabel(stops.map((s) => ({ ...s, label: [s.n, s.label].filter(Boolean).join(". ") || undefined })))} inert={!live} className={cn("absolute inset-0 transition-opacity duration-200", !live && "opacity-0")}>
        <div ref={box} className="size-full" />
      </div>
      {!live && plain && (
        <div className="absolute inset-0">
          <RoadMap pins={list.map(({ id, kind, lat, lng, n, label }) => ({ id, kind, lat, lng, n, label }))} {...{ center, top: nav ? top + CARD : top, bottom, right, route }} me={here} follow={mode !== "offer"} className="size-full" />
        </div>
      )}
      {browser && wanted && engine !== "failed" && (
        <>
          {stops.map((s) => createPortal(<StopPin stop={s} bare={low} faded={nav && !s.current} />, holder(s.id), s.id))}
          {here && createPortal(nav ? <Heading deg={ride.deg} /> : <PinDot kind="me" className={cn("static!", low && "scale-[.72]")} />, holder("me"), "me")}
        </>
      )}

      {guide?.turn && <TurnCard guide={guide} top={top} />}
      {nav && here && guide?.street && live && following && (
        <p className="absolute left-1/2 z-10 max-w-[min(220px,60%)] -translate-x-1/2 truncate rounded-full border border-line-2 bg-card px-3 py-1 text-[13.5px] font-semibold text-ink shadow-pop" style={{ bottom: base + 38 }}>
          {guide.street}
        </p>
      )}
      {nav && (
        <div className="absolute right-3 z-10 grid gap-2.5" style={{ bottom: base + 40 }}>
          {live && here && line && (
            <Round label={camera.kind === "whole" ? "Seguir a moto" : "Ver a rota inteira"} onClick={() => look(camera.kind === "whole" ? "follow" : "whole")}>
              {camera.kind === "whole" ? <Navigation className="size-5" /> : <Route className="size-5" />}
            </Round>
          )}
          {sound.can && (
            <Round label={sound.on ? "Desligar a voz" : "Ligar a voz"} onClick={sound.toggle}>
              {sound.on ? <Volume2 className="size-5" /> : <VolumeX className="size-5" />}
            </Round>
          )}
          {controls}
        </div>
      )}
      {nav && live && here && !following && (
        <button type="button" onClick={() => look("follow")} className="absolute left-3 z-10 flex min-h-11 items-center gap-2 rounded-full bg-ink px-4 text-[14.5px] font-semibold text-on-ink shadow-pop active:scale-95" style={{ bottom: base + 40 }}>
          <LocateFixed className="size-5" aria-hidden /> Centralizar
        </button>
      )}
      {live && size.w > 0 && <Credit box={setCredit} route={route !== null} style={{ bottom: bottom + 6 }} />}
    </div>
  );
}

function Round({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid size-11 place-items-center rounded-full bg-card text-ink shadow-pop transition-transform active:scale-95">
      {children}
    </button>
  );
}

/** A manobra. Escuro nos dois temas: lê-se no sol. A leitura em voz alta é a do botão de som */
function TurnCard({ guide, top }: { guide: Guide; top: number }) {
  const Icon = guide.turn === "arrive" && guide.text.startsWith("Loja") ? Store : TURN[guide.turn!];
  return (
    <div className="absolute inset-x-3 z-10 flex items-center gap-3.5 rounded-[22px] border border-white/15 bg-[#1b1a18] px-4 py-3 text-white shadow-pop" style={{ top: `calc(${top + 10}px + env(safe-area-inset-top, 0px))` }}>
      <Icon aria-hidden className={cn("size-[46px] shrink-0", guide.turn === "roundabout" && "-scale-x-100")} strokeWidth={2.6} />
      <p className="min-w-0 leading-tight">
        <span className="block text-[26px] font-bold tabular-nums">{stepText(guide.meters)}</span>
        <span className="line-clamp-2 text-[17px] font-medium">{guide.text}</span>
      </p>
    </div>
  );
}

/** Seta num disco, com o facho do rumo. O mapa gira o conjunto; sem rumo, só o ponto */
function Heading({ deg }: { deg: number | null }) {
  return (
    <svg aria-hidden width="112" height="112" viewBox="-56 -56 112 112" className="pointer-events-none block">
      <defs>
        <radialGradient id="facho" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="54">
          <stop offset=".35" stopColor="var(--color-mint)" stopOpacity=".5" />
          <stop offset="1" stopColor="var(--color-mint)" stopOpacity="0" />
        </radialGradient>
      </defs>
      {deg !== null && <path d="M0 0 L-27 -47 A54 54 0 0 1 27 -47 Z" fill="url(#facho)" />}
      <circle r="24" fill="#fff" stroke="rgb(0 0 0 / .22)" strokeWidth="1.5" />
      {deg !== null ? <path d="M0 -15 L11.5 12 L0 6 L-11.5 12 Z" fill="#1f7a4b" stroke="#1f7a4b" strokeWidth="2.5" strokeLinejoin="round" /> : <circle r="10" fill="#1f7a4b" />}
    </svg>
  );
}

/** Loja num balão com o nome; entrega com o número da lista. A bola fica em cima da ponta da linha, que termina nela */
function StopPin({ stop, bare, faded }: { stop: Stop; bare: boolean; faded: boolean }) {
  if (bare || stop.kind === "door") return <PinDot kind={stop.kind} n={stop.n} className={cn("pointer-events-none static!", bare && "scale-[.72]", faded && "opacity-80")} />;
  return (
    <span className={cn("pointer-events-none flex flex-col items-center gap-0.5", faded && "opacity-80")}>
      <span className="flex max-w-[150px] items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-[13px] font-semibold text-on-ink shadow-pop">
        <Store className="size-4 shrink-0" />
        <span className="truncate">{stop.label ?? "Loja"}</span>
      </span>
      <span className="size-[24px] rounded-full border-[6px] border-ink bg-on-ink shadow-pop" />
    </span>
  );
}

const out = { target: "_blank", rel: "noopener noreferrer", className: "hover:underline" };
function Credit({ box, route, style }: { box: React.Ref<HTMLParagraphElement>; route: boolean; style: React.CSSProperties }) {
  return (
    <p ref={box} className="absolute left-2 z-10 tracking-[-0.02em] max-w-[calc(100%-16px)] rounded-xl bg-card/85 px-1.5 py-0.5 flex flex-wrap gap-x-[3px] text-[9.5px] [text-size-adjust:none] leading-snug text-fg-2 [&>*]:whitespace-nowrap" style={style}>
      {route && (
        <>
          <a href="https://www.geoapify.com/" {...out}>Powered by Geoapify</a>
          <span>·</span>
        </>
      )}
      <a href="https://openfreemap.org" {...out}>OpenFreeMap</a>
      <a href="https://www.openmaptiles.org/" {...out}>© OpenMapTiles</a>
      <a href="https://www.openstreetmap.org/copyright" {...out}>{MAP_CREDIT}</a>
    </p>
  );
}

const watchVoices = (tell: () => void) => {
  if (!("speechSynthesis" in window)) return () => {};
  speechSynthesis.addEventListener?.("voiceschanged", tell);
  return () => speechSynthesis.removeEventListener?.("voiceschanged", tell);
};
const canSpeak = () => "speechSynthesis" in window && pickVoice(speechSynthesis.getVoices()) !== null;
function speak(text: string) {
  const voice = pickVoice(speechSynthesis.getVoices());
  if (!voice) return;
  const u = new SpeechSynthesisUtterance(text);
  Object.assign(u, { voice, lang: "pt-BR" });
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

function useSound(nav: boolean, path: string, guide: Guide | null) {
  const can = useSyncExternalStore(watchVoices, canSpeak, () => false);
  const on = useLocalStore(soundStore);
  const [speaker] = useState(() => createSpeaker(speak));
  useEffect(() => {
    if (nav && can && on) speaker.tell(path, guide);
  });
  useEffect(() => () => void ("speechSynthesis" in window && speechSynthesis.cancel()), [nav, on]);
  return {
    can,
    on,
    toggle: () => {
      soundStore.set(!on);
      // o iPhone só libera a voz dentro do toque
      if (!on) speak("Voz ligada.");
    },
  };
}
