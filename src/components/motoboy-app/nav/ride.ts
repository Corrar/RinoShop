import { moveMoto, START, type Moto } from "@/components/site/map-ride";
import { distanceKm, type Point } from "@/lib/distance";
import { along, bearing, turnBy } from "@/lib/route-text";

export { along, bearing, turnBy };

/* A moto na navegação: onde está na linha e para onde a seta aponta. Contas puras, uma por leitura do GPS */

/** Uma leitura do GPS. `heading`: graus a partir do norte; `speed`: metros por segundo; `at`: quando, em ms */
export type Fix = Point & { accuracy: number; heading: number | null; speed: number | null; at: number };

/** abaixo de 5 km/h o rumo do GPS é sorteio */
const SLOW = 1.4;
const ROUGH_M = 30;
/** a seta segue a rua enquanto o rumo do aparelho não a desmente */
const AGREE = 60;

export type Nav = { moto: Moto; fix: Fix | null; deg: number | null; moving: boolean; /** há quanto tempo está andando sem parar, em ms */ goingMs: number };
export const NAV_START: Nav = { moto: START, fix: null, deg: null, moving: false, goingMs: 0 };

/** Mais uma leitura, ou outro trajeto. Nada mudou: devolve o mesmo */
export function moveNav(prev: Nav, path: string, fix: Fix | null, own: boolean): Nav {
  const moto = moveMoto(prev.moto, path, fix, own);
  if (moto === prev.moto && fix === prev.fix) return prev;
  if (!fix) return { ...NAV_START, moto };
  const { line, ride } = moto;
  const road = own && line && ride.on ? along(line, ride.at) : null;
  // só o trajeto mudou: a leitura já foi contada
  if (fix === prev.fix) return { ...prev, moto, deg: prev.deg ?? road };
  const last = prev.fix;
  const [gone, time] = last ? [distanceKm(last, fix) * 1000, fix.at - last.at] : [0, 0];
  const speed = fix.speed ?? (time > 0 ? gone / (time / 1000) : 0);
  const moving = speed >= SLOW && fix.accuracy <= ROUGH_M;
  let deg = prev.deg ?? road;
  if (moving) {
    const real = fix.heading !== null && Number.isFinite(fix.heading) ? fix.heading : last && gone >= 5 ? bearing(last, fix) : null;
    deg = road !== null && (real === null || Math.abs(turnBy(real, road)) <= AGREE) ? road : (real ?? deg);
  }
  return { moto, fix, deg, moving, goingMs: moving ? prev.goingMs + (prev.moving ? time : 0) : 0 };
}
