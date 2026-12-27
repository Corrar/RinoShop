import type { Point } from "@/lib/distance";
import { mapsDown, reportMapsDown, type GMaps } from "@/lib/google-maps";

/* O único lugar que fala com o mapa do Google. Com a chave recusada, o script dele lança erro em qualquer chamada:
   aqui o erro vira aviso, e as telas voltam ao mapa de sempre em vez de cair. */

type Spot = { x: number; y: number; /** dentro da camada dos pinos, que anda junto com o mapa */ px: number; py: number };
export type Stage = {
  el: HTMLElement;
  /** camada dos nossos pinos */
  pane: HTMLElement;
  /** o mapa mudou de zoom ou de lugar */
  onDraw: () => void;
  /** a tela que está com o mapa */
  owner: object | null;
  path: (points: Point[]) => void;
  look: (styles: unknown[], line: { core: string; edge: string }) => void;
  jump: (center: Point, zoom: number) => void;
  pan: (center: Point) => void;
  on: (event: string, fn: () => void) => () => void;
  at: (p: Point) => Spot | null;
};

/** O aviso sai depois: a chamada pode vir do meio de um desenho do React */
function safe<T>(fn: () => T): T | null {
  if (mapsDown()) return null;
  try {
    return fn();
  } catch {
    queueMicrotask(reportMapsDown);
    return null;
  }
}

/** Um mapa por página: ao trocar de aba o mesmo volta, porque cada mapa novo é uma abertura cobrada */
let stage: Stage | null = null;

export function openStage(maps: GMaps, center: Point, zoom: number): Stage | null {
  return safe(() => (stage ??= create(maps, center, zoom)));
}

function create(maps: GMaps, center: Point, zoom: number): Stage {
  const el = document.createElement("div");
  el.style.cssText = "position:absolute;inset:0";
  const map = new maps.Map(el, {
    center,
    zoom,
    disableDefaultUI: true,
    keyboardShortcuts: false,
    clickableIcons: false,
    isFractionalZoomEnabled: true,
    // um dedo rola a página, dois mexem no mapa
    gestureHandling: "cooperative",
    backgroundColor: "transparent",
  });
  const pane = document.createElement("div");
  const line = (zIndex: number) => new maps.Polyline({ map, path: [], clickable: false, zIndex });
  const [edge, core] = [line(1), line(2)];
  const overlay = new maps.OverlayView();
  const s: Stage = {
    el,
    pane,
    onDraw: () => undefined,
    owner: null,
    path: (points) => void safe(() => [edge, core].forEach((l) => l.setPath(points))),
    look: (styles, c) =>
      void safe(() => {
        map.setOptions({ styles });
        edge.setOptions({ strokeColor: c.edge, strokeWeight: 9, strokeOpacity: 1 });
        core.setOptions({ strokeColor: c.core, strokeWeight: 5, strokeOpacity: 1 });
      }),
    jump: (center, zoom) => void safe(() => map.moveCamera({ center, zoom })),
    pan: (center) => void safe(() => map.panTo(center)),
    on(event, fn) {
      const l = safe(() => map.addListener(event, fn));
      return () => void safe(() => l?.remove());
    },
    at: (p) =>
      safe(() => {
        const projection = overlay.getProjection();
        const point = new maps.LatLng(p.lat, p.lng);
        const [box, own] = [projection?.fromLatLngToContainerPixel(point), projection?.fromLatLngToDivPixel(point)];
        return box && own ? { x: box.x, y: box.y, px: own.x, py: own.y } : null;
      }),
  };
  overlay.onAdd = () => void safe(() => overlay.getPanes()?.floatPane.append(pane));
  overlay.draw = () => s.onDraw();
  overlay.onRemove = () => pane.remove();
  overlay.setMap(map);
  return s;
}
