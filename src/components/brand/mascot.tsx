"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import body from "../../../public/brand/rino-body.png";

/*
 * Rino, o mascote do PedeRino, vivo: o corpo é a foto (sem as pupilas) e os olhos são
 * desenhados por cima no mesmo sistema de coordenadas da imagem (406×380). O corpo fica
 * parado: só os olhos vivem (piscam, olham para os lados, pupilas reagem ao toque).
 * Animações em globals.css (.rino-*); somem com "reduzir movimento".
 */

const W = 406;
const H = 380;

/** Contorno de cada olho, tirado da própria imagem, com ~4px de folga para a pálpebra cobrir a borda escura */
const EYES = [
  {
    clip: "M197.5 132.5L194.5 140.5L180.5 154.5L176.5 157.5L165.5 161.5L145.2 161.5L136.2 157.5L123.2 144.5L120.2 134.5L120.2 124.2L121.2 122.2L129.2 114.2L136.2 112.2L142.2 111.2L157.5 111.2L168.5 112.2L180.5 114.2L190.5 117.2L197.5 124.2Z",
    x0: 124,
    x1: 194,
    cx: 160,
  },
  {
    clip: "M275.5 135.5L272.5 143.5L258.5 157.5L248.5 161.5L228.2 161.5L213.2 154.5L202.2 143.5L198.2 135.5L198.2 124.2L204.2 118.2L210.2 115.2L227.2 112.2L258.5 112.2L268.5 115.2L274.5 121.2L275.5 123.2Z",
    x0: 202,
    x1: 272,
    cx: 236,
  },
] as const;

const PUPIL_Y = 134;

/**
 * Pálpebras na posição de olho fechado (o CSS desloca para abrir): a de cima desce
 * até a linha em arco e a de baixo sobe um pouco ao encontro dela, como num olho real.
 */
function lidPaths(x0: number, x1: number) {
  const l = x0 - 8;
  const r = x1 + 8;
  const mid = (l + r) / 2;
  return {
    upper: `M${l} 20H${r}V140Q${mid} 166 ${l} 140Z`,
    rim: `M${l} 140Q${mid} 166 ${r} 140`,
    lower: `M${l} 140Q${mid} 166 ${r} 140V200H${l}Z`,
  };
}

/** Fase estável por instância, para dois mascotes na mesma tela não piscarem juntos */
function seedFrom(id: string) {
  let h = 7;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return (Math.abs(h) % 97) / 97;
}

export function Mascot({
  className,
  title,
  priority,
  sizes = "160px",
}: {
  className?: string;
  title?: string;
  priority?: boolean;
  sizes?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [react, setReact] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const frame = useRef(0);
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      cancelAnimationFrame(frame.current);
    },
    [],
  );

  function poke(e: PointerEvent) {
    if (e.type === "pointerenter" && e.pointerType !== "mouse") return;
    clearTimeout(timer.current);
    cancelAnimationFrame(frame.current);
    setReact(false);
    // um frame depois, para a reação recomeçar mesmo se já estiver rodando
    frame.current = requestAnimationFrame(() => setReact(true));
    timer.current = setTimeout(() => setReact(false), 900);
  }

  const style = { "--rino-seed": seedFrom(uid) } as CSSProperties;

  return (
    <span
      className={cn("rino relative inline-block aspect-[406/380] select-none", react && "is-react", className)}
      style={style}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      onPointerEnter={poke}
      onPointerDown={poke}
    >
      {/* sombra de contato: macia e transparente, funciona em fundo claro ou escuro */}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-x-[6%] -bottom-[3.5%] h-[9%] rounded-[50%] bg-[radial-gradient(closest-side,rgb(40_18_8/.34),rgb(40_18_8/.12)_60%,transparent)]"
      />
      <Image
        src={body}
        alt=""
        priority={priority}
        sizes={sizes}
        draggable={false}
        className="pointer-events-none absolute inset-0 size-full object-contain"
      />
      <svg viewBox={`0 0 ${W} ${H}`} className="pointer-events-none absolute inset-0 size-full" aria-hidden>
        <defs>
          <pattern id={`${uid}-fur`} patternUnits="userSpaceOnUse" width="100" height="160">
            <image href="/brand/rino-fur.jpg" width="100" height="160" preserveAspectRatio="none" />
          </pattern>
          <linearGradient id={`${uid}-up`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0.7" stopColor="#5a1a06" stopOpacity="0" />
            <stop offset="1" stopColor="#5a1a06" stopOpacity="0.28" />
          </linearGradient>
          <linearGradient id={`${uid}-low`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#5a1a06" stopOpacity="0.3" />
            <stop offset="0.3" stopColor="#5a1a06" stopOpacity="0" />
          </linearGradient>
          <filter id={`${uid}-soft`}>
            <feGaussianBlur stdDeviation="1.1" />
          </filter>
          {/* máscara de borda suave: a pálpebra se mistura ao pelo em volta */}
          {EYES.map((e, i) => (
            <mask key={i} id={`${uid}-eye${i}`} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
              <path d={e.clip} fill="#fff" filter={`url(#${uid}-soft)`} />
            </mask>
          ))}
        </defs>
        {EYES.map((e, i) => {
          const lid = lidPaths(e.x0, e.x1);
          return (
            <g key={i} mask={`url(#${uid}-eye${i})`}>
              <g className="rino-look">
                <g className="rino-pupil" style={{ transformOrigin: `${e.cx}px ${PUPIL_Y}px` }}>
                  <circle cx={e.cx} cy={PUPIL_Y} r="7.6" fill="#120c0a" />
                  <circle cx={e.cx - 2.4} cy={PUPIL_Y - 2.6} r="2.1" fill="#fff" opacity=".92" />
                </g>
              </g>
              <g className="rino-lid-low">
                <path d={lid.lower} fill={`url(#${uid}-fur)`} />
                <path d={lid.lower} fill={`url(#${uid}-low)`} />
              </g>
              <g className="rino-lid">
                <path d={lid.upper} fill={`url(#${uid}-fur)`} />
                <path d={lid.upper} fill={`url(#${uid}-up)`} />
                <path d={lid.rim} fill="none" stroke="#2e0e05" strokeOpacity=".16" strokeWidth="6" transform="translate(0 2)" />
                <path d={lid.rim} fill="none" stroke="#2e0e05" strokeOpacity=".62" strokeWidth="1.9" strokeLinecap="round" />
              </g>
            </g>
          );
        })}
      </svg>
    </span>
  );
}
