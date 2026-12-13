"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import body from "../../../public/brand/rino-body.png";
import shadow from "../../../public/brand/rino-shadow.png";

/*
 * Rino, o mascote do PedeRino, vivo: o corpo é a foto (sem as pupilas) e os olhos são
 * desenhados por cima no mesmo sistema de coordenadas da imagem (viewBox 406×380; o PNG
 * está em 2×, 812×760, para ficar nítido em telas de alta densidade). O corpo fica
 * parado: só os olhos vivem (piscam, olham para os lados, pupilas reagem ao toque).
 * Animações em globals.css (.rino-*); somem com "reduzir movimento".
 */

const W = 406;
const H = 380;

/** Contorno de cada olho, tirado da própria imagem, com ~4px de folga para a pálpebra cobrir a borda escura */
const EYES = [
  {
    clip: "M197.8 120.0L186.2 114.2L172.5 112.0L141.0 112.2L129.8 115.0L122.0 119.8L120.2 123.8L120.2 135.5L126.5 149.2L133.5 156.2L141.5 160.2L149.5 162.0L165.5 161.2L178.2 156.0L185.0 151.5L192.5 143.2L195.8 138.2L199.2 127.0Z",
    x0: 124,
    x1: 195,
    cx: 160,
  },
  {
    clip: "M197.0 120.8L196.0 122.8L197.0 133.8L200.5 142.8L205.0 149.0L211.0 154.5L220.0 159.2L236.0 162.8L253.5 160.2L263.0 154.5L271.5 144.2L274.5 136.0L276.0 125.2L275.0 121.0L267.0 115.8L256.8 113.0L244.0 111.5L229.5 111.8L213.0 114.2L201.5 117.8Z",
    x0: 200,
    x1: 272,
    cx: 236,
  },
] as const;

const PUPIL_Y = 137;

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
  // os olhos (SVG) só aparecem com o corpo já carregado: com o servidor frio a foto
  // demora e ficavam só os olhos boiando na tela
  const [ready, setReady] = useState(false);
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
      {/* sombra do chão tirada da arte original (caixa do viewBox: x −30…436, y 300…420) */}
      <Image
        src={shadow}
        alt=""
        sizes={sizes}
        draggable={false}
        className="pointer-events-none absolute left-[-7.389%] top-[78.947%] h-[31.579%] w-[114.778%] max-w-none"
      />
      <Image
        src={body}
        alt=""
        priority={priority}
        sizes={sizes}
        draggable={false}
        onLoad={() => setReady(true)}
        className="pointer-events-none absolute inset-0 size-full object-contain"
      />
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={cn("pointer-events-none absolute inset-0 size-full transition-opacity duration-200", !ready && "opacity-0")}
        aria-hidden
      >
        <defs>
          <pattern id={`${uid}-fur`} patternUnits="userSpaceOnUse" width="100" height="90">
            <image href="/brand/rino-fur.jpg" width="100" height="90" preserveAspectRatio="none" />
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
                  <circle cx={e.cx} cy={PUPIL_Y} r="5.9" fill="#0d0908" />
                  <circle cx={e.cx - 1.9} cy={PUPIL_Y - 2} r="1.7" fill="#fff" opacity=".9" />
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
