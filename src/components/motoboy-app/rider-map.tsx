"use client";

import { useCallback, useEffect, useState } from "react";
import { GoogleMap, useGoogle } from "@/components/site/google-map";
import { keepView, mapLabel, Measure, overlap, pinBox, PinDot, PILL, placeLabels, valid, type Box, type Kept, type RiderPin } from "@/components/site/map-pins";
import { MapCredit, mapTiles, place, useBox, useTiles, type Size } from "@/components/site/map-tiles";
import type { Point } from "@/lib/distance";
import type { MapFor } from "@/lib/google-maps";
import type { RoutePath } from "@/lib/route-text";
import { cn } from "@/lib/utils";

export type { RiderPin };

/** o crédito também cresce com a letra: medido com a letra da etiqueta, um pouco maior que a dele */
const CREDIT = "© OpenStreetMap";

/** O mapa do app de quem entrega: enquadra os pontos sozinho */
export function RiderMap({
  pins: all,
  center,
  className,
  bottom = 0,
  top = 0,
  right = 0,
  route = null,
  me = null,
  follow = true,
  mapFor = null,
  onOffRoute,
  onLeft,
  onEngine,
}: {
  pins: RiderPin[];
  /** o que mostrar quando não há pinos (centro da cidade) */
  center?: Point | null;
  className?: string;
  /** espaço coberto pelo painel de baixo, em px */
  bottom?: number;
  /** espaço coberto pelos botões de cima, em px */
  top?: number;
  /** espaço coberto por botões à direita, em px; o crédito e os termos continuam no canto */
  right?: number;
  /** trajeto pelas ruas. Só aparece no mapa do Google, como pedem as regras dele */
  route?: RoutePath | null;
  /** última leitura do GPS; não vai em `pins` */
  me?: Point | null;
  /** false = o trajeto não é o da pessoa (pedido novo): a moto aparece, mas a linha e a câmera não a acompanham */
  follow?: boolean;
  /** de quem é a tela, para pedir a chave do Google; null = só o mapa de sempre */
  mapFor?: MapFor | null;
  /** a moto saiu do trajeto (uma vez por trajeto): hora de buscar outro */
  onOffRoute?: (from: Point) => void;
  /** metros que faltam no trajeto; null = sem trajeto, ou a moto ainda fora dele */
  onLeft?: (meters: number | null) => void;
  /** qual mapa está na tela. Pode voltar de "google" para "osm" */
  onEngine?: (engine: "google" | "osm") => void;
}) {
  const google = useGoogle(mapFor);
  const engine = google === "wait" ? null : google ? "google" : "osm";
  useEffect(() => {
    if (engine) onEngine?.(engine);
  }, [engine, onEngine]);
  const here = me && valid(me) ? me : null;
  const pins = [...all.filter(valid), ...(here && engine !== "google" ? [{ id: "eu", kind: "me" as const, label: "Você", lat: here.lat, lng: here.lng }] : [])];
  const targets: RiderPin[] = pins.length || !center || !valid(center) ? pins : [{ id: "centro", kind: "store", lat: center.lat, lng: center.lng }];
  const [box, size] = useBox();
  const [kept, setKept] = useState<Kept | null>(null);
  const [sizes, setSizes] = useState<Record<string, Size>>({});
  const measured = useCallback((id: string, s: Size) => setSizes((all) => ({ ...all, [id]: s })), []);
  const ready = size.w > 0 && size.h > 0 && targets.length > 0;
  const view = ready ? keepView(kept, targets, size, { top, bottom, right }) : kept;
  if (view !== kept) setKept(view);
  // o painel tem cantos redondos: o mapa continua um pouco por baixo dele
  const { failed, layer } = useTiles(ready && view && engine === "osm" ? mapTiles(view, size, Math.max(0, bottom - 32)) : []);

  const points = ready && view ? pins.map((pin) => ({ pin, x: size.w / 2 + place(view, pin).x, y: size.h / 2 + place(view, pin).y })) : [];
  const mark = sizes[CREDIT] ?? { w: 108, h: 26 };
  const credit = { x: size.w - mark.w - 8, y: size.h - bottom - mark.h - 2, w: mark.w + 8, h: mark.h + 2 };
  const arrange = (box: Box) => {
    const boxes = placeLabels(points.map((p) => ({ x: p.x, y: p.y, label: p.pin.label ? sizes[p.pin.id] : undefined })), { left: 0, top, right: size.w - right, bottom: size.h - bottom }, [box]);
    return { boxes, score: boxes.filter(Boolean).length - (points.some((p) => overlap(box, pinBox(p))) ? points.length : 0) };
  };
  // o crédito fica à direita; passa para a esquerda se cobrir um pino ou tirar o lugar de uma etiqueta
  const [usual, other] = [arrange(credit), arrange({ ...credit, x: 0 })];
  const creditLeft = other.score > usual.score;
  const labels = (creditLeft ? other : usual).boxes;

  if (google && google !== "wait")
    return <GoogleMap maps={google} pins={pins} center={center && valid(center) ? center : null} me={here} route={route} top={top} bottom={bottom} right={right} follow={follow ? "me" : "none"} onOffRoute={onOffRoute} onLeft={onLeft} className={className} />;

  return (
    // sem pontos (ou sem internet), um quadriculado leve no lugar das ruas
    <div
      ref={box}
      className={cn("relative isolate overflow-hidden bg-sunken [background-image:linear-gradient(var(--color-line)_1px,transparent_1px),linear-gradient(90deg,var(--color-line)_1px,transparent_1px)] [background-size:44px_44px]", className)}
    >
      {targets.length > 0 && (
        <div role="img" aria-label={mapLabel(pins)} className="absolute inset-0">
          {!failed && layer}
          {points.map(({ pin, x, y }) => (
            <PinDot key={pin.id} kind={pin.kind} className="-translate-x-1/2 -translate-y-1/2" style={{ left: x, top: y }} />
          ))}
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
      {targets.length > 0 && engine === "osm" && !failed && <MapCredit className={cn("absolute rounded-full bg-card/85 px-2 py-0.5 text-[11px] text-fg-2 hover:underline", creditLeft ? "left-2" : "right-2")} style={{ bottom: bottom + 6 }} />}
    </div>
  );
}
