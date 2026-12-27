"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { House, Motorbike, Store, type LucideIcon } from "lucide-react";
import { MapCredit, mapTiles, place, project, useBox, useTiles, type MapView, type Size } from "@/components/site/map-tiles";
import type { Point } from "@/lib/distance";
import { cn } from "@/lib/utils";

export type RiderPin = Point & { id: string; kind: "store" | "door" | "me"; label?: string };
/** Partes do mapa cobertas pela tela, em px */
type Cover = { top: number; bottom: number };
type Box = { x: number; y: number; w: number; h: number };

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
  return { cx: size.w / 2, cy: cover.top + up + h / 2, w: Math.max(40, size.w - 88), h };
}

/** Mostra todos os pontos na parte descoberta, o mais perto que der */
export function frame(pins: Point[], size: Size, cover: Cover): MapView {
  const a = area(size, cover);
  for (let z = pins.length > 1 ? MAX_Z : ONE_Z; ; z -= 0.25) {
    const px = pins.map((p) => project(p.lat, p.lng, z));
    const [x0, x1] = [Math.min(...px.map((p) => p.x)), Math.max(...px.map((p) => p.x))];
    const [y0, y1] = [Math.min(...px.map((p) => p.y)), Math.max(...px.map((p) => p.y))];
    if (z > MIN_Z && (x1 - x0 > a.w || y1 - y0 > a.h)) continue;
    return { z, x: (x0 + x1) / 2 + size.w / 2 - a.cx, y: (y0 + y1) / 2 + size.h / 2 - a.cy };
  }
}

type Kept = MapView & { key: string };
/** Só a moto anda: enquanto tudo estiver à vista, o mapa fica no lugar e não pede blocos */
export function keepView(prev: Kept | null, pins: RiderPin[], size: Size, cover: Cover): Kept {
  const key = [cover.top, cover.bottom, ...pins.map((p) => (p.kind === "me" ? p.id : `${p.id},${p.lat},${p.lng}`)).sort()].join("|");
  const next = { key, ...frame(pins, size, cover) };
  if (!prev || prev.key !== key) return next;
  const a = area(size, cover);
  const seen = pins.every((p) => {
    const d = place(prev, p);
    return Math.abs(d.x) <= a.w / 2 + 4 && Math.abs(d.y + size.h / 2 - a.cy) <= a.h / 2 + 4;
  });
  // chegou perto: vale aproximar, mas não a cada passo
  if (seen && next.z < prev.z + 2) return prev;
  return next.z === prev.z && next.x === prev.x && next.y === prev.y ? prev : next;
}

const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const pinBox = (p: { x: number; y: number }): Box => ({ x: p.x - PIN / 2, y: p.y - PIN / 2, w: PIN, h: PIN });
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

const KINDS: Record<RiderPin["kind"], { icon: LucideIcon; tone: string; name: string }> = {
  store: { icon: Store, tone: "bg-ink text-on-ink", name: "loja" },
  door: { icon: House, tone: "bg-coral text-white", name: "endereço da entrega" },
  me: { icon: Motorbike, tone: "bg-mint text-white", name: "você" },
};

export const mapLabel = (pins: RiderPin[]) => (pins.length ? `Mapa com ${new Intl.ListFormat("pt-BR").format(pins.map((p) => p.label ?? KINDS[p.kind].name))}` : "Mapa da região");

const PILL = "max-w-[168px] truncate rounded-full bg-card [:root[data-theme=dark]_&]:bg-raised px-2.5 py-1 text-[12.5px] font-semibold leading-[1.45] text-ink shadow-[0_2px_8px_rgb(0_0_0/.18)]";

/** Mede a etiqueta de verdade, invisível: a letra do aparelho pode estar maior */
function Measure({ id, text, onSize }: { id: string; text: string; onSize: (id: string, size: Size) => void }) {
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
    <span ref={ref} className={cn("invisible absolute left-0 top-0 w-max", PILL)}>
      {text}
    </span>
  );
}

/** o crédito também cresce com a letra: medido com a letra da etiqueta, um pouco maior que a dele */
const CREDIT = "© OpenStreetMap";
const valid = (p: Point) => Number.isFinite(p.lat) && Number.isFinite(p.lng);

/** O mapa do app de quem entrega: enquadra os pontos sozinho */
export function RiderMap({
  pins: all,
  center,
  className,
  bottom = 0,
  top = 0,
}: {
  pins: RiderPin[];
  /** o que mostrar quando não há pinos (centro da cidade) */
  center?: Point | null;
  className?: string;
  /** espaço coberto pelo painel de baixo, em px */
  bottom?: number;
  /** espaço coberto pelos botões de cima, em px */
  top?: number;
}) {
  const pins = all.filter(valid);
  const targets: RiderPin[] = pins.length || !center || !valid(center) ? pins : [{ id: "centro", kind: "store", lat: center.lat, lng: center.lng }];
  const [box, size] = useBox();
  const [kept, setKept] = useState<Kept | null>(null);
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  const measured = useCallback((id: string, s: Size) => setSizes((all) => ({ ...all, [id]: s })), []);
  const ready = size.w > 0 && size.h > 0 && targets.length > 0;
  const view = ready ? keepView(kept, targets, size, { top, bottom }) : kept;
  if (view !== kept) setKept(view);
  // o painel tem cantos redondos: o mapa continua um pouco por baixo dele
  const { failed, layer } = useTiles(ready && view ? mapTiles(view, size, Math.max(0, bottom - 32)) : []);

  const points = ready && view ? pins.map((pin) => ({ pin, x: size.w / 2 + place(view, pin).x, y: size.h / 2 + place(view, pin).y })) : [];
  const mark = sizes[CREDIT] ?? { w: 108, h: 26 };
  const credit = { x: size.w - mark.w - 8, y: size.h - bottom - mark.h - 2, w: mark.w + 8, h: mark.h + 2 };
  const arrange = (box: Box) => {
    const boxes = placeLabels(points.map((p) => ({ x: p.x, y: p.y, label: p.pin.label ? sizes[p.pin.id] : undefined })), { left: 0, top, right: size.w, bottom: size.h - bottom }, [box]);
    return { boxes, score: boxes.filter(Boolean).length - (points.some((p) => overlap(box, pinBox(p))) ? points.length : 0) };
  };
  // o crédito fica à direita; passa para a esquerda se cobrir um pino ou tirar o lugar de uma etiqueta
  const [right, other] = [arrange(credit), arrange({ ...credit, x: 0 })];
  const onLeft = other.score > right.score;
  const labels = (onLeft ? other : right).boxes;
  const stores = points.filter((p) => p.pin.kind === "store");
  const doors = points.filter((p) => p.pin.kind === "door");

  return (
    // sem pontos (ou sem internet), um quadriculado leve no lugar das ruas
    <div
      ref={box}
      className={cn("relative isolate overflow-hidden bg-sunken [background-image:linear-gradient(var(--color-line)_1px,transparent_1px),linear-gradient(90deg,var(--color-line)_1px,transparent_1px)] [background-size:44px_44px]", className)}
    >
      {targets.length > 0 && (
        <div role="img" aria-label={mapLabel(pins)} className="absolute inset-0">
          {!failed && layer}
          {stores.length === 1 && doors.length === 1 && (
            // só liga os dois pontos: a rota de verdade é a do Maps
            <svg aria-hidden className="absolute inset-0 size-full text-fg-2">
              <line x1={stores[0].x} y1={stores[0].y} x2={doors[0].x} y2={doors[0].y} stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 6" strokeLinecap="round" />
            </svg>
          )}
          {points.map(({ pin, x, y }) => {
            const { icon: Icon, tone } = KINDS[pin.kind];
            return (
              <span key={pin.id} className={cn("absolute grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-[3px] border-card shadow-[0_3px_10px_rgb(0_0_0/.3)]", tone)} style={{ left: x, top: y }}>
                <Icon className="size-4" />
              </span>
            );
          })}
          <Measure id={CREDIT} text={CREDIT} onSize={measured} />
          <span aria-hidden>{pins.map((p) => p.label && <Measure key={p.id} id={p.id} text={p.label} onSize={measured} />)}</span>
          {labels.map((b, i) =>
            b ? (
              <span key={points[i].pin.id} className={cn("absolute", PILL)} style={{ left: b.x, top: b.y, width: b.w }}>
                {points[i].pin.label}
              </span>
            ) : null,
          )}
        </div>
      )}
      {targets.length > 0 && !failed && <MapCredit className={cn("absolute rounded-full bg-card/85 px-2 py-0.5 text-[11px] text-fg-2 hover:underline", onLeft ? "left-2" : "right-2")} style={{ bottom: bottom + 6 }} />}
    </div>
  );
}
