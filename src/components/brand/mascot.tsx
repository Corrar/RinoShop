"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { cn } from "@/lib/utils";
import body from "../../../public/brand/rino-body.png";

/*
 * Rino, o mascote do PedeRino, vivo: o corpo é a foto (sem as pupilas) e os olhos são
 * desenhados por cima no mesmo sistema de coordenadas da imagem (406×380). Assim ele
 * balança, pisca, olha para os lados, desconfia (aperta os olhos) e leva susto ao toque.
 * Animações em globals.css (.rino-*); somem com "reduzir movimento".
 */

const W = 406;
const H = 380;

/** Contorno do branco de cada olho, tirado da própria imagem (1–2px de folga para a pálpebra cobrir a borda) */
const EYES = [
  {
    clip: "M195.5 132.5L192.5 140.5L180.5 152.5L176.5 155.5L165.5 159.5L145.2 159.5L136.2 155.5L125.2 144.5L122.2 134.5L122.2 124.2L123.2 122.2L129.2 116.2L136.2 114.2L142.2 113.2L157.5 113.2L168.5 114.2L180.5 116.2L190.5 119.2L195.5 124.2Z",
    x0: 124,
    x1: 194,
    cx: 160,
  },
  {
    clip: "M273.5 135.5L270.5 143.5L258.5 155.5L248.5 159.5L228.2 159.5L213.2 152.5L204.2 143.5L200.2 135.5L200.2 124.2L204.2 120.2L210.2 117.2L227.2 114.2L258.5 114.2L266.5 116.2L268.5 117.2L272.5 121.2L273.5 123.2Z",
    x0: 202,
    x1: 272,
    cx: 236,
  },
] as const;

const PUPIL_Y = 134;

/** Pálpebra fechada: borda de baixo em arco, passando do fundo do olho */
function lidPath(x0: number, x1: number) {
  const l = x0 - 4;
  const r = x1 + 4;
  const mid = (l + r) / 2;
  return { body: `M${l} 40H${r}V150Q${mid} 176 ${l} 150Z`, rim: `M${l} 150Q${mid} 176 ${r} 150` };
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
  calm,
  sizes = "160px",
}: {
  className?: string;
  title?: string;
  priority?: boolean;
  /** Sem balanço do corpo (tamanhos pequenos, como o logo): só pisca, olha e reage */
  calm?: boolean;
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
    timer.current = setTimeout(() => setReact(false), 950);
  }

  const style = { "--rino-seed": seedFrom(uid) } as CSSProperties;

  return (
    <span
      className={cn("rino relative inline-block aspect-[406/380] select-none", react && "is-react", calm && "is-calm", className)}
      style={style}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      onPointerEnter={poke}
      onPointerDown={poke}
    >
      <span className="rino-hop absolute inset-0">
        <span className="rino-wobble absolute inset-0">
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
              <linearGradient id={`${uid}-shade`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0.72" stopColor="#5a1a06" stopOpacity="0" />
                <stop offset="1" stopColor="#5a1a06" stopOpacity="0.3" />
              </linearGradient>
              {EYES.map((e, i) => (
                <clipPath key={i} id={`${uid}-eye${i}`}>
                  <path d={e.clip} />
                </clipPath>
              ))}
            </defs>
            {EYES.map((e, i) => {
              const lid = lidPath(e.x0, e.x1);
              return (
                <g key={i} clipPath={`url(#${uid}-eye${i})`}>
                  <g className="rino-look">
                    <g className="rino-pupil" style={{ transformOrigin: `${e.cx}px ${PUPIL_Y}px` }}>
                      <circle cx={e.cx} cy={PUPIL_Y} r="7.6" fill="#120c0a" />
                      <circle cx={e.cx - 2.4} cy={PUPIL_Y - 2.6} r="2.1" fill="#fff" opacity=".92" />
                    </g>
                  </g>
                  <g className="rino-lid">
                    <path d={lid.body} fill={`url(#${uid}-fur)`} />
                    <path d={lid.body} fill={`url(#${uid}-shade)`} />
                    <path d={lid.rim} fill="none" stroke="#3a1206" strokeOpacity=".25" strokeWidth="7" transform="translate(0 2.5)" />
                    <path d={lid.rim} fill="none" stroke="#3a1206" strokeOpacity=".85" strokeWidth="2.4" strokeLinecap="round" />
                  </g>
                </g>
              );
            })}
          </svg>
        </span>
      </span>
    </span>
  );
}
