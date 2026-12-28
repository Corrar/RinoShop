/* Rota pelas ruas (Geoapify): tipos e contas que as telas e o servidor usam, sem nada de servidor aqui */

import type { Point } from "@/lib/distance";

/** unknown = há uma manobra ali que não se entendeu: a tela só mostra a seguinte depois de passar dela */
export type Turn = "start" | "straight" | "slight-left" | "left" | "sharp-left" | "slight-right" | "right" | "sharp-right" | "uturn-left" | "uturn-right" | "roundabout" | "arrive" | "unknown";
/** Uma manobra. `at`: metros do começo do trajeto; `street`: a rua em que se entra; `exit`: a saída da rotatória */
export type RouteStep = { at: number; turn: Turn; street: string | null; exit?: number };

/** Trajeto pelas ruas. Vale só enquanto a tela está aberta: ninguém guarda por onde alguém passou */
export type RoutePath = {
  /** linha do trajeto, em formato compacto (encodePath, decodePath) */
  path: string;
  meters: number;
  /** fim do trajeto: a loja ou o endereço achado */
  to: Point;
  /** false = achou só a rua, sem o número */
  exact: boolean;
  /** manobras, na ordem; só vão para quem entrega */
  steps?: RouteStep[];
};
/** off = rota desligada; unfound = endereço não achado; limit = passou do limite do dia ou do pedido; wait = cedo demais; error = falha do serviço */
export type RouteMiss = "off" | "unfound" | "limit" | "wait" | "error";
export type RouteAnswer = { route: RoutePath } | { route: null; why: RouteMiss; /** a casa, se já se sabe onde fica; só para o cliente dela */ to?: Point };
/** store = até a loja; door = até o cliente */
export type RouteLeg = "store" | "door";

/* Contas do trajeto na tela. Tudo em metros, sobre a linha que o servidor mandou */

/** Pontos → linha em formato compacto ("encoded polyline", 5 casas) */
export function encodePath(points: Point[]): string {
  let out = "";
  const put = (n: number) => {
    let v = n < 0 ? ~(n << 1) : n << 1;
    for (; v >= 32; v >>= 5) out += String.fromCharCode((32 | (v & 31)) + 63);
    out += String.fromCharCode(v + 63);
  };
  let [lat, lng] = [0, 0];
  for (const p of points) {
    const [y, x] = [Math.round(p.lat * 1e5), Math.round(p.lng * 1e5)];
    if (out && y === lat && x === lng) continue;
    put(y - lat);
    put(x - lng);
    [lat, lng] = [y, x];
  }
  return out;
}

/** Lê a linha em formato compacto. Linha cortada ou com lixo: fica o que deu para ler */
export function decodePath(path: string): Point[] {
  const out: Point[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const next = (): number | null => {
    let value = 0;
    for (let shift = 0; shift < 30; shift += 5) {
      const c = path.charCodeAt(i++) - 63;
      if (!(c >= 0 && c < 64)) return null;
      value |= (c & 31) << shift;
      if (c < 32) return value & 1 ? ~(value >> 1) : value >> 1;
    }
    return null;
  };
  while (i < path.length) {
    const a = next();
    const b = a === null ? null : next();
    if (a === null || b === null) break;
    lat += a;
    lng += b;
    if (Math.abs(lat) > 90e5 || Math.abs(lng) > 180e5) break;
    out.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return out;
}

export type Line = { points: Point[]; /** metros do começo até cada ponto */ at: number[]; total: number };

const DEG_M = 111_195;
/** metros de a até b, para leste e para norte (trechos de cidade: a curva da Terra não conta) */
const delta = (a: Point, b: Point) => ({ x: (b.lng - a.lng) * DEG_M * Math.cos((a.lat * Math.PI) / 180), y: (b.lat - a.lat) * DEG_M });
const between = (a: Point, b: Point, t: number): Point => ({ lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t });

export function lineOf(points: Point[]): Line {
  const at: number[] = [];
  let total = 0;
  points.forEach((p, i) => {
    if (i) {
      const d = delta(points[i - 1], p);
      total += Math.hypot(d.x, d.y);
    }
    at.push(total);
  });
  return { points, at, total };
}

export function pointAt(line: Line, meters: number): Point {
  const { points, at } = line;
  if (meters <= 0) return points[0];
  const i = at.findIndex((m) => m >= meters);
  if (i < 0) return points[points.length - 1];
  return between(points[i - 1], points[i], (meters - at[i - 1]) / (at[i] - at[i - 1] || 1));
}

/** Rumo de a para b, em graus: 0 = norte, 90 = leste */
export function bearing(a: Point, b: Point): number {
  const deg = (Math.atan2((b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180), b.lat - a.lat) * 180) / Math.PI;
  return (deg + 360) % 360;
}
/** Quanto girar de a para b, pelo lado mais curto */
export const turnBy = (a: number, b: number) => ((b - a + 540) % 360) - 180;

/** Para onde a linha vai neste ponto */
export const along = (line: Line, at: number) => bearing(pointAt(line, Math.min(at, line.total - 10) - 2), pointAt(line, Math.min(at + 10, line.total)));

/** O trajeto que falta a partir de `meters` */
export const restOf = (line: Line, meters: number): Point[] => (meters <= 0 ? line.points : [pointAt(line, meters), ...line.points.filter((_, i) => line.at[i] > meters)]);

/** mais longe que isto da linha, saiu do trajeto */
export const OFF_ROUTE_M = 60;
/** quanto a posição pode ter andado entre duas leituras, para trás (tremor) e para a frente */
const BACK_M = 80;
const AHEAD_M = 600;

/** Ponto da linha mais perto de `p`. `from`: onde a moto vinha; a rua de volta, ao lado, não ganha da de ida */
export function nearest(line: Line, p: Point, from?: number): { at: number; off: number } {
  let best = { at: 0, off: Infinity };
  let close = { at: 0, off: Infinity };
  for (let i = 1; i < line.points.length; i++) {
    const a = line.points[i - 1];
    const s = delta(a, line.points[i]);
    const d = delta(a, p);
    const len = Math.hypot(s.x, s.y);
    /** o ponto mais perto, só entre as frações min e max deste trecho */
    const cut = (min: number, max: number) => {
      const t = len ? Math.min(max, Math.max(min, (d.x * s.x + d.y * s.y) / (len * len))) : 0;
      return { at: line.at[i - 1] + t * len, off: Math.hypot(d.x - t * s.x, d.y - t * s.y) };
    };
    const all = cut(0, 1);
    if (all.off < best.off) best = all;
    if (from === undefined || !len) continue;
    const min = Math.max(0, (from - BACK_M - line.at[i - 1]) / len);
    const max = Math.min(1, (from + AHEAD_M - line.at[i - 1]) / len);
    if (min > max) continue;
    const near = cut(min, max);
    if (near.off < close.off) close = near;
  }
  return close.off <= OFF_ROUTE_M ? close : best;
}

export type Ride = {
  /** metros já feitos */
  at: number;
  /** está em cima do trajeto */
  on: boolean;
  /** saiu dele: hora de pedir outro */
  lost: boolean;
  /** leituras seguidas fora */
  out: number;
  /** distância da linha na primeira leitura, enquanto não chegou nela */
  start: number | null;
};
export const startRide = (): Ride => ({ at: 0, on: false, lost: false, out: 0, start: null });

/** Mais uma leitura da posição */
export function ride(prev: Ride, line: Line, p: Point): Ride {
  if (line.points.length < 2) return prev;
  const n = nearest(line, p, prev.start === 0 ? prev.at : undefined);
  const on = n.off <= OFF_ROUTE_M;
  const start = on ? 0 : (prev.start ?? n.off);
  // quem sai de longe da rua (sítio) só está perdido se ainda se afastar
  const out = n.off > OFF_ROUTE_M + start ? prev.out + 1 : 0;
  // o tremor do GPS não traz de volta o trecho feito
  return { at: on ? Math.max(prev.at, n.at) : prev.at, on, lost: out >= 2, out, start };
}
