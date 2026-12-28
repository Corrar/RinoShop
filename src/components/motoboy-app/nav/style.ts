import type { ExpressionSpecification, FilterSpecification, LayerSpecification, LineLayerSpecification, StyleSpecification } from "maplibre-gl";
import type { Line } from "@/lib/route-text";

/* O desenho do mapa de quem entrega, por cima dos blocos do OpenFreeMap (camadas do OpenMapTiles). Poucos nomes, sem
   comércio, e ruas bem separadas do fundo: o celular fica no sol. Sem `glyphs`: as letras são as do aparelho. */

const TILES = "https://tiles.openfreemap.org/planet/latest/{z}/{x}/{y}.pbf";

export const COLORS = {
  light: { ground: "#e2d9cb", house: "#d5cabb", green: "#c3d6ae", water: "#9cc7da", edge: "#80766a", road: "#ffffff", main: "#ffe7ac", name: "#2f2a24", halo: "#ffffff", route: "#c8371f", routeEdge: "#33100a", before: "#1f1e1c", beforeEdge: "#ffffff", done: "#8d867c", arrow: "#ffffff" },
  dark: { ground: "#171c25", house: "#1f2632", green: "#1d3029", water: "#1b3a52", edge: "#0c1016", road: "#475366", main: "#56657b", name: "#eef2f7", halo: "#10151d", route: "#ff8a6e", routeEdge: "#2a0d06", before: "#f3f2ee", beforeEdge: "#0c1016", done: "#8b95a3", arrow: "#2a0d06" },
} as const;

export type StyleState = { dark: boolean; route: Line | null; before: Line | null; /** fração já feita do trajeto */ done: number };

const grow = (...stops: number[]): ExpressionSpecification => ["interpolate", ["exponential", 1.7], ["zoom"], ...stops] as unknown as ExpressionSpecification;
const kinds = (...names: string[]): FilterSpecification => ["match", ["get", "class"], names, true, false];
const MAIN = ["motorway", "trunk", "primary", "secondary"];
const STREET = ["tertiary", "minor", "busway"];
const round = { "line-cap": "round", "line-join": "round" } as const;

function data(line: Line | null): GeoJSON.FeatureCollection {
  return { type: "FeatureCollection", features: line ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line.points.map((p) => [p.lng, p.lat]) } }] : [] };
}

/** A parte feita fica cinza */
export const doneColor = (dark: boolean, done: number): ExpressionSpecification => {
  const c = COLORS[dark ? "dark" : "light"];
  return ["step", ["line-progress"], c.done, Math.min(1, Math.max(0.000_01, done)), c.route];
};

export function mapStyle({ dark, route, before, done }: StyleState): StyleSpecification {
  const c = COLORS[dark ? "dark" : "light"];
  const tile = { source: "map" } as const;
  const road = (id: string, names: string[], color: string, extra: number, minzoom: number, ...width: number[]): LineLayerSpecification => ({
    id, type: "line", ...tile, "source-layer": "transportation", minzoom, filter: kinds(...names), layout: round,
    paint: { "line-color": color, "line-width": grow(...width.map((w, i) => (i % 2 ? w + extra : w))) },
  });
  const way = (id: string, source: string, color: string, extra: number): LineLayerSpecification => ({ id, type: "line", source, layout: round, paint: { "line-color": color, "line-width": grow(12, 5 + extra, 17, 13 + extra, 19, 20 + extra) } });
  const name = { "text-color": c.name, "text-halo-color": c.halo, "text-halo-width": 2 };
  const font = ["Arial", "sans-serif"];
  const layers: LayerSpecification[] = [
    { id: "ground", type: "background", paint: { "background-color": c.ground } },
    { id: "green", type: "fill", ...tile, "source-layer": "landcover", filter: kinds("grass", "wood"), paint: { "fill-color": c.green } },
    { id: "park", type: "fill", ...tile, "source-layer": "park", paint: { "fill-color": c.green } },
    { id: "water", type: "fill", ...tile, "source-layer": "water", paint: { "fill-color": c.water } },
    { id: "river", type: "line", ...tile, "source-layer": "waterway", layout: round, paint: { "line-color": c.water, "line-width": grow(12, 1, 17, 10) } },
    { id: "house", type: "fill", ...tile, "source-layer": "building", minzoom: 15.5, paint: { "fill-color": c.house } },
    road("lane-edge", ["service", "track"], c.edge, 2, 14.5, 14, 1, 17, 6, 19, 18),
    road("street-edge", STREET, c.edge, 2, 11.5, 12, 0.6, 15, 5, 17, 17, 19, 44),
    road("main-edge", MAIN, c.edge, 2.4, 6, 8, 0.8, 12, 2.6, 15, 8, 17, 24, 19, 60),
    road("lane", ["service", "track"], c.road, 0, 14.5, 14, 1, 17, 6, 19, 18),
    road("street", STREET, c.road, 0, 11.5, 12, 0.6, 15, 5, 17, 17, 19, 44),
    road("main", MAIN, c.main, 0, 6, 8, 0.8, 12, 2.6, 15, 8, 17, 24, 19, 60),
    // os nomes ficam por baixo do trajeto: a linha nunca some atrás de letra
    { id: "street-name", type: "symbol", ...tile, "source-layer": "transportation_name", minzoom: 14.5, filter: kinds(...MAIN, ...STREET), layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": font, "text-size": 14, "symbol-spacing": 420, "text-padding": 8 }, paint: name },
    { id: "place-name", type: "symbol", ...tile, "source-layer": "place", maxzoom: 15, filter: kinds("city", "town", "village", "suburb", "neighbourhood"), layout: { "text-field": ["get", "name"], "text-font": font, "text-size": 13, "text-max-width": 8 }, paint: name },
    way("before-edge", "before", c.beforeEdge, 5),
    way("before", "before", c.before, 0),
    way("route-edge", "route", c.routeEdge, 5),
    { ...way("route", "route", c.route, 0), paint: { ...way("route", "route", c.route, 0).paint, "line-gradient": doneColor(dark, done) } },
    { id: "route-arrow", type: "symbol", source: "route", minzoom: 14.5, layout: { "symbol-placement": "line", "symbol-spacing": 70, "icon-image": dark ? "arrow-dark" : "arrow-light", "icon-size": 0.65, "icon-allow-overlap": true, "icon-ignore-placement": true, "icon-rotation-alignment": "map" } },
  ];
  return {
    version: 8,
    sources: { map: { type: "vector", tiles: [TILES], minzoom: 0, maxzoom: 14 }, route: { type: "geojson", lineMetrics: true, data: data(route) }, before: { type: "geojson", data: data(before) } },
    layers,
  };
}
