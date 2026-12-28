"use client";

import { useEffect } from "react";

/** A luz do vidro nasce onde o dedo tocou (.glass-touch em globals.css) */
export function GlassLight() {
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>(".glass-touch");
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--gx", `${Math.round(e.clientX - r.left)}px`);
      el.style.setProperty("--gy", `${Math.round(e.clientY - r.top)}px`);
    };
    document.addEventListener("pointerdown", onDown, { passive: true });
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);
  return null;
}
