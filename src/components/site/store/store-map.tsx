"use client";

import { useEffect, useRef, useState } from "react";
import { LocateFixed, MapPin, Minus, Navigation, Plus } from "lucide-react";
import { MapsPin } from "@/components/brand/maps-pin";
import type { EventSource } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { track } from "@/components/site/track";

const TILE = 256;
const MIN_Z = 13;
const MAX_Z = 18;
const START_Z = 16;
/** local aproximado (rua fora do mapa): começa mais afastado, mostrando a região */
const APPROX_Z = 15;

/** lat/lng → pixel no "mundo" do zoom z (projeção Web Mercator, a mesma dos tiles) */
function project(lat: number, lng: number, z: number) {
  const size = TILE * 2 ** z;
  const s = Math.sin((lat * Math.PI) / 180);
  return {
    x: ((lng + 180) / 360) * size,
    y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size,
  };
}

/** Tiles padrão do OpenStreetMap (uso leve, vindo do navegador e com atribuição) */
const tileUrl = (z: number, x: number, y: number) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
/** Pino um pouco abaixo do centro, para o balão e o endereço não se encostarem */
const PIN_Y = 0.6;

/**
 * Mapa da loja no estilo do app: tiles claros em tom quente, pino do Google Maps
 * com anel pulsando, balão com o nome e pílulas flutuantes (endereço, "Como chegar",
 * zoom). Sem biblioteca: tiles do OpenStreetMap posicionados à mão.
 */
export function StoreMap({
  lat,
  lng,
  approx = false,
  name,
  open,
  street,
  neighborhood,
  mapsUrl,
  storeId,
  source,
}: {
  lat: number;
  lng: number;
  /** a rua não está no mapa: mostra uma área em volta, sem cravar o pino */
  approx?: boolean;
  name: string;
  /** null = a loja não informou o horário: o balão mostra só o nome */
  open: boolean | null;
  street: string | null;
  neighborhood: string;
  mapsUrl: string | null;
  storeId: string;
  source: EventSource;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const startZ = approx ? APPROX_Z : START_Z;
  const [z, setZ] = useState(startZ);
  // deslocamento do pino em relação ao centro (arrastar com o mouse)
  const [off, setOff] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const zoom = (d: 1 | -1) => {
    const nz = Math.min(MAX_Z, Math.max(MIN_Z, z + d));
    if (nz === z) return;
    const f = 2 ** (nz - z);
    setOff((o) => ({ x: o.x * f, y: o.y * f }));
    setZ(nz);
  };
  const recenter = () => {
    setOff({ x: 0, y: 0 });
    setZ(startZ);
  };

  // tiles visíveis: o pino fica em (w/2 + off.x, h·PIN_Y + off.y)
  const p = project(lat, lng, z);
  const left = p.x - size.w / 2 - off.x;
  const top = p.y - size.h * PIN_Y - off.y;
  const n = 2 ** z;
  const tiles: { key: string; src: string; x: number; y: number }[] = [];
  if (size.w > 0) {
    for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + size.h) / TILE); ty++) {
      if (ty < 0 || ty >= n) continue;
      for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + size.w) / TILE); tx++) {
        const wx = ((tx % n) + n) % n;
        tiles.push({ key: `${z}-${tx}-${ty}`, src: tileUrl(z, wx, ty), x: tx * TILE - left, y: ty * TILE - top });
      }
    }
  }
  const pin = { x: size.w / 2 + off.x, y: size.h * PIN_Y + off.y };
  const go = () => track({ storeId, type: "MAP_CLICK", source });

  return (
    <figure className="grid gap-2">
      <div
        ref={box}
        role="img"
        aria-label={`Mapa com a localização de ${name}${street ? `: ${street}, ${neighborhood}` : ""}`}
        className="relative h-[220px] cursor-grab touch-pan-y select-none active:cursor-grabbing overflow-hidden rounded-[20px] bg-[#e4dfd7] shadow-float sm:rounded-[26px] sm:h-[300px]"
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse" || (e.target as HTMLElement).closest("a,button")) return;
          drag.current = { x: e.clientX, y: e.clientY, ox: off.x, oy: off.y };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (d) setOff({ x: d.ox + e.clientX - d.x, y: d.oy + e.clientY - d.y });
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
      >
        {/* tiles em tom quente e suave (como os mapas do app de referência) */}
        <div aria-hidden className="absolute inset-0 [filter:grayscale(1)_sepia(.28)_saturate(.7)_brightness(.97)_contrast(.9)]">
          {tiles.map((t) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={t.key}
              src={t.src}
              alt=""
              width={TILE}
              height={TILE}
              draggable={false}
              loading="lazy"
              decoding="async"
              className="absolute max-w-none"
              style={{ left: t.x, top: t.y, width: TILE, height: TILE }}
            />
          ))}
        </div>
        <div aria-hidden className="pointer-events-none absolute inset-0 shadow-[inset_0_0_40px_rgb(60_50_40/.10)]" />

        {/* local aproximado: área suave em volta, ponto no meio e balão avisando */}
        {size.w > 0 && approx && (
          <div aria-hidden className="pointer-events-none absolute" style={{ left: pin.x, top: pin.y }}>
            <span className="absolute left-0 top-0 size-[150px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-coral/45 bg-coral/[.10]" />
            <span className="map-ring absolute left-0 top-0 size-[150px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-coral/30" />
            <span className="absolute left-0 top-0 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-coral shadow-[0_2px_6px_rgb(0_0_0/.3)]" />
            <span className="absolute bottom-[18px] left-0 flex max-w-[260px] -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-card py-1.5 pl-2.5 pr-3 text-[12px] sm:py-2 sm:pl-3 sm:pr-3.5 sm:text-[13px] shadow-[0_8px_24px_-6px_rgb(0_0_0/.25),0_0_0_1px_rgb(0_0_0/.04)]">
              {open !== null && <span className={cn("shrink-0", open ? "live-pulse" : "size-2 rounded-full bg-fg-3")} />}
              <b className="truncate font-semibold text-ink">{name}</b>
              <span className="shrink-0 text-fg-2">· aprox.</span>
            </span>
          </div>
        )}

        {/* pino: anel pulsando no chão, pino do Google Maps e balão com o nome */}
        {size.w > 0 && !approx && (
          <div aria-hidden className="pointer-events-none absolute" style={{ left: pin.x, top: pin.y }}>
            <span className="map-ring absolute left-0 top-0 size-[120px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-ink/25 bg-ink/[.04]" />
            <span className="absolute left-0 top-0 size-[44px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-ink/20" />
            <span className="absolute left-0 top-0 h-2 w-5 -translate-x-1/2 -translate-y-1/2 rounded-[50%] bg-black/25 blur-[2px]" />
            <MapsPin className="absolute bottom-0 left-0 h-[46px] w-auto -translate-x-1/2 drop-shadow-[0_6px_8px_rgb(0_0_0/.28)]" />
            <span className="absolute bottom-[54px] left-0 flex max-w-[240px] -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-card py-1.5 pl-2.5 pr-3 text-[12px] sm:py-2 sm:pl-3 sm:pr-3.5 sm:text-[13px] shadow-[0_8px_24px_-6px_rgb(0_0_0/.25),0_0_0_1px_rgb(0_0_0/.04)]">
              {open !== null && <span className={cn("shrink-0", open ? "live-pulse" : "size-2 rounded-full bg-fg-3")} />}
              <b className="truncate font-semibold text-ink">{name}</b>
              {open !== null && <span className="shrink-0 text-fg-2">{open ? "Aberto" : "Fechado"}</span>}
            </span>
          </div>
        )}

        {/* endereço (canto superior) */}
        {street && (
          <span className="absolute left-3 top-3 flex max-w-[calc(100%-24px)] items-center gap-2 rounded-full bg-card py-1.5 pl-2.5 pr-3 text-[12px] sm:py-2 sm:pr-3.5 sm:text-[13px] shadow-float">
            <MapPin className="size-3.5 shrink-0 text-fg-2 sm:size-4" />
            <span className="truncate font-medium text-ink">
              {street}
              <span className="font-normal text-fg-2"> · {neighborhood}</span>
            </span>
          </span>
        )}

        {/* como chegar (canto inferior) */}
        {mapsUrl && (
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={go}
            className="hit absolute bottom-3 left-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-ink pl-3 pr-3.5 text-[13px] sm:h-10 sm:gap-2 sm:pl-3.5 sm:pr-4 sm:text-[13.5px] font-medium text-on-ink shadow-[0_8px_20px_-6px_rgb(0_0_0/.45)] transition-transform active:scale-[.96]"
          >
            <Navigation className="size-4" />
            Como chegar
          </a>
        )}

        {/* zoom + recentralizar */}
        <div className="absolute bottom-3 right-3 grid gap-1.5">
          <div className="grid overflow-hidden rounded-[14px] bg-card shadow-float">
            <MapButton label="Aproximar" onClick={() => zoom(1)} disabled={z >= MAX_Z}>
              <Plus className="size-[17px] sm:size-[18px]" />
            </MapButton>
            <span className="mx-2 h-px bg-line" />
            <MapButton label="Afastar" onClick={() => zoom(-1)} disabled={z <= MIN_Z}>
              <Minus className="size-[17px] sm:size-[18px]" />
            </MapButton>
          </div>
          <div className="overflow-hidden rounded-[14px] bg-card shadow-float">
            <MapButton label={approx ? "Voltar ao centro" : "Centralizar na loja"} onClick={recenter}>
              <LocateFixed className="size-[17px]" />
            </MapButton>
          </div>
        </div>
      </div>
      <figcaption className="flex items-start justify-between gap-3 px-1 text-[11px] leading-snug text-fg-3">
        <span>{approx && "Local aproximado. “Como chegar” abre a rota exata."}</span>
        <span className="shrink-0">
          ©{" "}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" className="hover:underline">
            contribuidores do OpenStreetMap
          </a>
        </span>
      </figcaption>
    </figure>
  );
}

function MapButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="grid size-10 place-items-center text-ink transition-colors hover:bg-hover disabled:text-fg-3"
    >
      {children}
    </button>
  );
}
