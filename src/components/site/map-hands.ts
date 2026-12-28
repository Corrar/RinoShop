import { useEffect, useState } from "react";
import type { MapView, Size } from "@/components/site/map-tiles";

/** mais longe, a cidade some; mais perto, o OpenStreetMap não tem blocos */
const [FAR, NEAR] = [4, 18];

/** Outro zoom, com o ponto (x, y) da tela parado no lugar */
export function zoomAt(v: MapView, size: Size, z: number, x: number, y: number): MapView {
  const to = Math.min(NEAR, Math.max(FAR, z));
  const k = 2 ** (to - v.z);
  const [dx, dy] = [x - size.w / 2, y - size.h / 2];
  return { z: to, x: (v.x + dx) * k - dx, y: (v.y + dy) * k - dy };
}

type Touch2 = { x: number; y: number; gap: number };

/** Mexer no mapa com dois dedos, com o mouse, com dois cliques ou com Ctrl + roda. Devolve o ref da área */
export function useMapHands(now: () => { view: MapView; size: Size } | null, onMove: (v: MapView) => void) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!el) return;
    let from: { view: MapView; size: Size; at: Touch2 } | null = null;
    const local = (x: number, y: number) => {
      const r = el.getBoundingClientRect();
      return { x: x - r.left, y: y - r.top };
    };
    const go = (at: Touch2) => {
      if (!from) return;
      const v = zoomAt(from.view, from.size, from.view.z + Math.log2(at.gap / from.at.gap || 1), from.at.x, from.at.y);
      onMove({ ...v, x: v.x - (at.x - from.at.x), y: v.y - (at.y - from.at.y) });
    };
    const start = (at: Touch2) => {
      const n = now();
      from = n && { ...n, at };
    };
    const two = ({ touches: [a, b] }: TouchEvent): Touch2 => ({ ...local((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2), gap: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)) });
    const touch = (e: TouchEvent) => {
      if (e.touches.length !== 2) return void (from = null);
      if (e.cancelable) e.preventDefault();
      if (e.type === "touchmove" && from) go(two(e));
      else start(two(e));
    };
    const mouse = (e: PointerEvent): Touch2 => ({ ...local(e.clientX, e.clientY), gap: 1 });
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      start(mouse(e));
    };
    const drag = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && from && (e.movementX || e.movementY)) go(mouse(e));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerType === "mouse") from = null;
    };
    const zoom = (e: MouseEvent, by: number) => {
      const n = now();
      const p = local(e.clientX, e.clientY);
      if (n) onMove(zoomAt(n.view, n.size, n.view.z + by, p.x, p.y));
    };
    const twice = (e: MouseEvent) => zoom(e, 1);
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      zoom(e, -Math.max(-60, Math.min(60, e.deltaY)) / 120);
    };
    const active = { passive: false };
    for (const t of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) el.addEventListener(t, touch, active);
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", drag);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("dblclick", twice);
    el.addEventListener("wheel", wheel, active);
    return () => {
      for (const t of ["touchstart", "touchmove", "touchend", "touchcancel"] as const) el.removeEventListener(t, touch);
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", drag);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("dblclick", twice);
      el.removeEventListener("wheel", wheel);
    };
  }, [el, now, onMove]);
  return setEl;
}
