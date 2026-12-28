"use client";

import { useEffect, useRef } from "react";
import { House, Motorbike, Store, type LucideIcon } from "lucide-react";
import { place, project, type MapView, type Size } from "@/components/site/map-tiles";
import type { Point } from "@/lib/distance";
import { cn } from "@/lib/utils";

/* Pinos, etiquetas e enquadramento, iguais em todos os mapas de entrega */

export type RiderPin = Point & { id: string; kind: "store" | "door" | "me"; label?: string; /** número da parada, no lugar do desenho */ n?: number };
/** Partes do mapa cobertas pela tela, em px */
export type Cover = { top: number; bottom: number; right?: number };
export type Box = { x: number; y: number; w: number; h: number };

/** um ponto só: o bairro em volta */
const ONE_Z = 15;
const MAX_Z = 16;
const MIN_Z = 3;
const PIN = 36;
const GAP = 4;

/** A parte descoberta, com folga para o pino, a etiqueta em cima do primeiro e o crédito embaixo do último (no mapa baixo, só para o pino) */
function area(size: Size, cover: Cover) {
  const open = size.h - cover.top - cover.bottom;
  const up = Math.min(60, Math.max(22, open * 0.22));
  const down = Math.min(52, Math.max(22, open * 0.22));
  const h = Math.max(16, open - up - down);
  const wide = size.w - (cover.right ?? 0);
  return { cx: wide / 2, cy: cover.top + up + h / 2, w: Math.max(40, wide - 88), h };
}

/** Mostra todos os pontos na parte descoberta, o mais perto que der. `one`: zoom de um ponto só */
export function frame(pins: Point[], size: Size, cover: Cover, one = ONE_Z): MapView {
  const a = area(size, cover);
  for (let z = pins.length > 1 ? MAX_Z : one; ; z -= 0.25) {
    const px = pins.map((p) => project(p.lat, p.lng, z));
    const [x0, x1] = [Math.min(...px.map((p) => p.x)), Math.max(...px.map((p) => p.x))];
    const [y0, y1] = [Math.min(...px.map((p) => p.y)), Math.max(...px.map((p) => p.y))];
    if (z > MIN_Z && (x1 - x0 > a.w || y1 - y0 > a.h)) continue;
    return { z, x: (x0 + x1) / 2 + size.w / 2 - a.cx, y: (y0 + y1) / 2 + size.h / 2 - a.cy };
  }
}

/** Todos os pontos estão na parte descoberta */
export function inView(view: MapView, points: Point[], size: Size, cover: Cover) {
  const a = area(size, cover);
  return points.every((p) => {
    const d = place(view, p);
    return Math.abs(d.x + size.w / 2 - a.cx) <= a.w / 2 + 4 && Math.abs(d.y + size.h / 2 - a.cy) <= a.h / 2 + 4;
  });
}

export type Kept = MapView & { key: string };
/** Só a moto anda: enquanto tudo estiver à vista, o mapa fica no lugar e não pede blocos */
export function keepView(prev: Kept | null, pins: RiderPin[], size: Size, cover: Cover, /** o trajeto que falta */ way?: { key: string; points: Point[] }): Kept {
  const key = [way?.key ?? "", cover.top, cover.bottom, cover.right ?? 0, ...pins.map((p) => (p.kind === "me" ? p.id : `${p.id},${p.lat},${p.lng}`)).sort()].join("|");
  const next = { key, ...frame([...pins, ...(way?.points ?? [])], size, cover) };
  if (!prev || prev.key !== key) return next;
  // chegou perto: vale aproximar, mas não a cada passo
  if (inView(prev, pins, size, cover) && next.z < prev.z + (way ? 0.75 : 2)) return prev;
  return next.z === prev.z && next.x === prev.x && next.y === prev.y ? prev : next;
}

export const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export const pinBox = (p: { x: number; y: number }): Box => ({ x: p.x - PIN / 2, y: p.y - PIN / 2, w: PIN, h: PIN });
/** tentativas até ficar com o melhor arranjo achado */
const MAX_TRIES = 2000;

/** Onde vai cada etiqueta: em cima, embaixo ou ao lado do pino, sem cobrir nada. Procura o arranjo em que cabem mais; a que sobrar não aparece */
export function placeLabels(points: { x: number; y: number; label?: Size }[], area: { left: number; top: number; right: number; bottom: number }, taken: Box[] = []): (Box | null)[] {
  const fixed = [...taken, ...points.map(pinBox)];
  const spots = points.map((p) => {
    if (!p.label) return [];
    const { w, h } = p.label;
    const far = PIN / 2 + GAP;
    const x = Math.min(Math.max(p.x - w / 2, area.left + 8), area.right - 8 - w);
    return [
      { x, y: p.y - far - h },
      { x, y: p.y + far },
      // ao lado: no meio, um pouco acima, um pouco abaixo
      ...[-h / 2, -h, 0].flatMap((dy) => [
        { x: p.x + far, y: p.y + dy },
        { x: p.x - far - w, y: p.y + dy },
      ]),
    ]
      .map((t) => ({ ...t, w, h }))
      .filter((b) => b.x >= area.left && b.x + w <= area.right && b.y >= area.top && b.y + h <= area.bottom && !fixed.some((o) => overlap(b, o)));
  });
  const most = spots.filter((s) => s.length).length;
  let best: (Box | null)[] = points.map(() => null);
  let found = -1;
  let left = MAX_TRIES;
  const go = (i: number, now: (Box | null)[], count: number) => {
    if (i === points.length) {
      if (count > found) [best, found] = [now, count];
      return;
    }
    for (const b of [...spots[i], null]) {
      if (found === most || left-- <= 0) return;
      if (!b || !now.some((o) => o && overlap(b, o))) go(i + 1, [...now, b], count + (b ? 1 : 0));
    }
  };
  go(0, [], 0);
  return best;
}

export const KINDS: Record<RiderPin["kind"], { icon: LucideIcon; tone: string; name: string }> = {
  store: { icon: Store, tone: "bg-ink text-on-ink", name: "loja" },
  door: { icon: House, tone: "bg-coral text-white", name: "endereço da entrega" },
  me: { icon: Motorbike, tone: "bg-mint text-white", name: "você" },
};

export const mapLabel = (pins: RiderPin[]) => (pins.length ? `Mapa com ${new Intl.ListFormat("pt-BR").format(pins.map((p) => p.label ?? KINDS[p.kind].name))}` : "Mapa da região");

export const PILL = "max-w-[168px] truncate rounded-full bg-card [:root[data-theme=dark]_&]:bg-raised px-2.5 py-1 text-[12.5px] font-semibold leading-[1.45] text-ink shadow-[0_2px_8px_rgb(0_0_0/.18)]";

/** Mede a etiqueta de verdade, invisível: a letra do aparelho pode estar maior */
export function Measure({ id, text, className, onSize }: { id: string; text: string; className?: string; onSize: (id: string, size: Size) => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      onSize(id, { w: Math.ceil(r.width), h: Math.ceil(r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [id, text, onSize]);
  return (
    <span ref={ref} className={cn("invisible absolute left-0 top-0 w-max", PILL, className)}>
      {text}
    </span>
  );
}

/** O círculo do pino. Quem usa põe no lugar. Em px: as contas de lugar contam com PIN, e a letra grande não pode mudá-lo */
export function PinDot({ kind, n, className, ...rest }: Pick<RiderPin, "kind" | "n"> & React.ComponentProps<"span">) {
  const { icon: Icon, tone } = KINDS[kind];
  return (
    <span className={cn("absolute grid size-[36px] place-items-center rounded-full border-[3px] border-card shadow-[0_3px_10px_rgb(0_0_0/.3)]", tone, className)} {...rest}>
      {n ? <b className="text-[16px] leading-none">{n}</b> : <Icon className="size-[16px]" />}
    </span>
  );
}

export const valid = (p: Point) => Number.isFinite(p.lat) && Number.isFinite(p.lng);
