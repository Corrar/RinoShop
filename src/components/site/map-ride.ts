import { place, type MapView, type Size } from "@/components/site/map-tiles";
import { distanceKm, type Point } from "@/lib/distance";
import { along, bearing, decodePath, lineOf, nearest, pointAt, ride, startRide, type Line, type Ride } from "@/lib/route-text";

/* A moto e o trajeto no mapa: contas puras, uma por leitura do GPS */

/** perto assim da rua, a moto aparece em cima da linha */
const SNAP_M = 30;
/** mais longe que isto do ponto da linha em que ela estava, voltou pelo caminho já feito: não é tremor */
const BACK_M = 110;

export type Moto = { path: string; line: Line | null; fix: Point | null; ride: Ride; /** leituras seguidas de volta no caminho já feito */ back: number; /** já avisou que saiu deste trajeto */ told: boolean };
export const START: Moto = { path: "", line: null, fix: null, ride: startRide(), back: 0, told: false };

const wentBack = (line: Line, r: Ride, fix: Point) => distanceKm(pointAt(line, r.at), fix) * 1000 > BACK_M;

/** Mais uma leitura, ou outro trajeto. `watching`: ver spotOf. `own` false = a linha não é o caminho da pessoa (pedido novo). Nada mudou: devolve o mesmo */
export function moveMoto(prev: Moto, path: string, fix: Point | null, own: boolean, watching = false): Moto {
  const other = prev.path !== path;
  const moved = prev.fix?.lat !== fix?.lat || prev.fix?.lng !== fix?.lng;
  if (!other && !moved && (own || !prev.ride.on)) return prev;
  const points = other ? decodePath(path) : [];
  const line = !other ? prev.line : points.length > 1 ? lineOf(points) : null;
  const before = other || !own ? startRide() : prev.ride;
  const now = own && line && fix ? ride(before, line, fix) : before;
  const back = watching && line && fix && now.on && wentBack(line, now, fix) ? (other ? 0 : prev.back) + 1 : 0;
  return { path, line, fix, ride: now, back, told: (!other && prev.told) || now.lost || back >= 2 };
}

export type Shown = { p: Point; /** metros na linha, quando está em cima dela */ at: number | null };

/** Onde desenhar a moto. `watching`: o mapa de quem acompanha, em que a linha só existe se sai da moto */
export function spotOf({ line, fix, ride: r }: Moto, watching = false): Shown | null {
  if (!fix) return null;
  if (watching && line && r.on && wentBack(line, r, fix)) return { p: fix, at: null };
  return line && r.on && nearest(line, fix, r.at).off <= SNAP_M ? { p: pointAt(line, r.at), at: r.at } : { p: fix, at: null };
}

/** menos que isto entre dois pontos é tremor, não rumo */
const STEP_M = 5;
/** Para onde o bico da moto aponta, em graus: na linha, o sentido da rua; fora dela, de um ponto ao outro. null = ainda não se sabe */
export function noseDeg(deg: number | null, before: Point | null, { p, at }: Shown, line: Line | null): number | null {
  if (line && at !== null) return along(line, at);
  return before && distanceKm(before, p) * 1000 >= STEP_M ? bearing(before, p) : deg;
}

/** O desenho da linha (atributo d do SVG), em pixels da caixa */
export function linePath(view: MapView, size: Size, points: Point[]): string {
  if (points.length < 2) return "";
  return `M${points
    .map((p) => {
      const { x, y } = place(view, p);
      return `${(size.w / 2 + x).toFixed(1)} ${(size.h / 2 + y).toFixed(1)}`;
    })
    .join("L")}`;
}
