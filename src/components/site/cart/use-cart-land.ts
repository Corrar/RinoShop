"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { CART_LAND, reducedMotion, rollValue } from "./fly-to-cart";

/** Chama `fn` toda vez que um item "cai" na sacola */
export function useCartLand(fn: () => void) {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  useEffect(() => {
    const on = () => ref.current();
    window.addEventListener(CART_LAND, on);
    return () => window.removeEventListener(CART_LAND, on);
  }, []);
}

/**
 * Valor que a sacola mostra: sobe só quando o item chega (estilo iFood), mas
 * desce na hora (item removido). Se o aviso de chegada se perder, atualiza sozinho.
 */
export function useLandedValue(value: number) {
  const [shown, setShown] = useState(value);
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  useCartLand(() => setShown(latest.current));
  useEffect(() => {
    if (value <= shown) return;
    const t = window.setTimeout(() => setShown(latest.current), 1500);
    return () => window.clearTimeout(t);
  }, [value, shown]);
  return value < shown ? value : shown;
}

/** Número que "rola" do valor anterior até o novo (total em R$) */
export function useRolled(target: number, ms = 520) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const start = from.current;
    if (start === target) return;
    const t0 = performance.now();
    const dur = reducedMotion() ? 0 : ms;
    let raf = requestAnimationFrame(function step(now) {
      const p = dur ? (now - t0) / dur : 1;
      const cur = rollValue(start, target, p);
      from.current = cur;
      setV(cur);
      if (p < 1) raf = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/** Pulinho da barra e "chacoalhada" do ícone da sacola quando o item chega */
export function useLandBounce(bar: RefObject<HTMLElement | null>, icon: RefObject<HTMLElement | null>) {
  useCartLand(() => {
    if (reducedMotion()) return;
    bar.current?.animate(
      [{ transform: "scale(1)" }, { transform: "scale(1.045)", offset: 0.35 }, { transform: "scale(.99)", offset: 0.7 }, { transform: "scale(1)" }],
      { duration: 460, easing: "cubic-bezier(.22,1,.36,1)" },
    );
    icon.current?.animate(
      [
        { transform: "translateY(0) rotate(0)" },
        { transform: "translateY(3px) scale(1.1, .86)", offset: 0.2 },
        { transform: "translateY(-3px) rotate(-12deg)", offset: 0.45 },
        { transform: "translateY(0) rotate(8deg)", offset: 0.7 },
        { transform: "translateY(0) rotate(0)" },
      ],
      { duration: 560, easing: "ease-out" },
    );
    // celular: um toque leve na mão, como no iFood
    navigator.vibrate?.(10);
  });
}
