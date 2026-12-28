"use client";

import { useCallback, useState } from "react";
import type { Point } from "@/lib/distance";

/* O comum dos mapas de entrega (cliente, loja e app de quem entrega): blocos do OpenStreetMap posicionados à mão */

const TILE = 256;
export type Size = { w: number; h: number };
/** O que o mapa mostra: o zoom e o pixel do "mundo" que fica no meio da caixa */
export type MapView = { z: number; x: number; y: number };

/** lat/lng → pixel no "mundo" do zoom z (Web Mercator, a projeção dos blocos) */
export function project(lat: number, lng: number, z: number) {
  const size = TILE * 2 ** z;
  const s = Math.sin((lat * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * size, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size };
}
export const viewOf = ({ lat, lng }: Point, z: number): MapView => ({ z, ...project(lat, lng, z) });

/** O contrário de project */
export function unproject({ z, x, y }: MapView): Point {
  const size = TILE * 2 ** z;
  return { lat: (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / size))) * 180) / Math.PI, lng: (x / size) * 360 - 180 };
}

/** Distância do ponto ao meio da caixa, em pixels */
export function place(view: MapView, { lat, lng }: Point) {
  const p = project(lat, lng, view.z);
  return { x: p.x - view.x, y: p.y - view.y };
}

/** Blocos que cobrem a caixa; zoom quebrado estica os do nível mais perto. `hidden`: altura coberta por um painel embaixo, que não precisa de blocos */
export function mapTiles(view: MapView, size: Size, hidden = 0) {
  const tiles: { src: string; x: number; y: number; side: number }[] = [];
  if (!size.w || !size.h) return tiles;
  const left = view.x - size.w / 2;
  const top = view.y - size.h / 2;
  const z = Math.round(view.z);
  const step = TILE * 2 ** (view.z - z);
  // esticado, 1 px a mais fecha a emenda entre os blocos
  const side = view.z === z ? TILE : step + 1;
  for (let ty = Math.floor(top / step); ty * step < top + size.h - hidden; ty++)
    for (let tx = Math.floor(left / step); tx * step < left + size.w; tx++) tiles.push({ src: `https://tile.openstreetmap.org/${z}/${tx}/${ty}.png`, x: tx * step - left, y: ty * step - top, side });
  return tiles;
}

/** Tamanho da caixa do mapa, na tela */
export function useBox() {
  const [size, setSize] = useState<Size>({ w: 0, h: 0 });
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

/** A camada dos blocos. `failed`: nenhum bloco deste lugar veio (outro lugar tenta de novo) */
export function useTiles(tiles: ReturnType<typeof mapTiles>) {
  // blocos que já responderam: true = carregou, false = falhou
  const [seen, setSeen] = useState<Record<string, boolean>>({});
  const mark = (src: string, ok: boolean) => setSeen((s) => ({ ...s, [src]: ok }));
  return {
    loaded: tiles.some((t) => seen[t.src]),
    failed: tiles.length > 0 && tiles.every((t) => seen[t.src] === false),
    // mesmo tom quente do mapa da loja; no escuro, invertido
    layer: (
      <div aria-hidden className="absolute inset-0 [filter:grayscale(1)_sepia(.28)_saturate(.7)_brightness(.97)_contrast(.9)] [:root[data-theme=dark]_&]:[filter:grayscale(1)_invert(1)_sepia(.15)_brightness(.95)_contrast(.85)]">
        {tiles.map((t) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={t.src}
            src={t.src}
            alt=""
            width={TILE}
            height={TILE}
            draggable={false}
            loading="lazy"
            decoding="async"
            onLoad={() => mark(t.src, true)}
            onError={() => mark(t.src, false)}
            className="absolute max-w-none"
            style={{ left: t.x, top: t.y, width: t.side, height: t.side }}
          />
        ))}
      </div>
    ),
  };
}

export const MAP_CREDIT = "© OpenStreetMap";
export const ROUTE_CREDIT = `Powered by Geoapify · ${MAP_CREDIT}`;
const out = { target: "_blank", rel: "noopener noreferrer", className: "hover:underline" };

/** Crédito exigido pelo OpenStreetMap e, com trajeto na tela, também pela Geoapify */
export function MapCredit({ route = false, className, style }: { route?: boolean; className?: string; style?: React.CSSProperties }) {
  return (
    <span className={className} style={style}>
      {route && (
        <>
          Powered by <a href="https://www.geoapify.com/" {...out}>Geoapify</a>
          {" · "}
        </>
      )}
      <a href="https://www.openstreetmap.org/copyright" {...out}>
        {MAP_CREDIT}
      </a>
    </span>
  );
}
