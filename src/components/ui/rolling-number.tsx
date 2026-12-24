"use client";

import { useEffect, useRef, useState } from "react";
import { advance, isDigit, restDrums, turnDrums, type Drum } from "@/lib/reel";
import { cn } from "@/lib/utils";

/** Troca o texto por colunas de 0 a 9; devolve as dez casas de cada algarismo */
function buildColumns(el: HTMLElement, text: string) {
  el.replaceChildren();
  const columns: HTMLElement[][] = [];
  for (const ch of text) {
    const col = el.appendChild(document.createElement("span"));
    if (!isDigit(ch)) {
      col.textContent = ch;
      continue;
    }
    col.className = "reel-col";
    // guarda a largura do algarismo
    col.appendChild(document.createElement("b")).textContent = "0";
    columns.push(
      Array.from({ length: 10 }, (_, d) => {
        const cell = col.appendChild(document.createElement("i"));
        cell.textContent = String(d);
        return cell;
      }),
    );
  }
  return columns;
}

/**
 * Número cujos algarismos giram até o valor novo, cada um no seu tambor (a conta está em
 * lib/reel.ts). Recebe o texto pronto ("1.254,90"): ponto e vírgula ficam parados. Parado, é
 * texto comum; com "reduzir movimento" no celular, o número só troca.
 */
export function RollingNumber({ text, className }: { text: string; className?: string }) {
  const reel = useRef<HTMLSpanElement>(null);
  // o que o React escreve uma vez só; daí em diante quem mexe aqui dentro são os tambores
  const [first] = useState(text);
  const state = useRef<{ text: string; drums: Drum[] }>({ text: first, drums: [] });

  useEffect(() => {
    const el = reel.current;
    const s = state.current;
    if (!el) return;
    if (s.text !== text) {
      s.drums = matchMedia("(prefers-reduced-motion: reduce)").matches ? restDrums(text) : turnDrums(s.drums, s.text, text, performance.now());
      s.text = text;
    }
    if (s.drums.every((d) => d.done)) {
      el.textContent = text;
      return;
    }
    const columns = buildColumns(el, text);
    const em = parseFloat(getComputedStyle(el).fontSize) || 16;
    let raf = 0;
    const tick = () => {
      const now = performance.now();
      let running = false;
      s.drums.forEach((drum, i) => {
        const frame = advance(drum, now, em);
        if (frame.running) running = true;
        frame.cells.forEach((cell, d) => {
          const css = columns[i][d].style;
          if (!cell) {
            css.opacity = "0";
            return;
          }
          css.opacity = cell.opacity.toFixed(3);
          css.transform = `translateY(${cell.y.toFixed(2)}px) scale(${cell.scale.toFixed(4)})`;
          css.filter = cell.blur > 0.01 ? `blur(${cell.blur.toFixed(2)}px)` : "none";
          css.zIndex = String(cell.z);
        });
      });
      if (running) raf = requestAnimationFrame(tick);
      else el.textContent = text;
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [text]);

  return (
    <span className={cn("relative", className)}>
      <span ref={reel} aria-hidden className="reel" suppressHydrationWarning>
        {first}
      </span>
      <span className="sr-only">{text}</span>
    </span>
  );
}
