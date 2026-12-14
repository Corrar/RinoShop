/**
 * Carta desenhada à mão para a tela "Link enviado": traço de nanquim tremido por cima
 * de cores chapadas um pouco fora do registro, como ilustração feita no papel.
 * O traço "se desenha" na entrada (pathLength = 1); sem animação, aparece pronto.
 */
const INK = "var(--color-ink)";
const RED = "var(--color-brand)";

function Stroke({ d, delay = 0, width = 2.4, color = INK, ...rest }: { d: string; delay?: number; width?: number; color?: string } & React.SVGProps<SVGPathElement>) {
  return (
    <path
      d={d}
      pathLength={1}
      className="sketch-draw"
      style={{ "--d": delay } as React.CSSProperties}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...rest}
    />
  );
}

export function SketchLetter({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 260 172" className={className} aria-hidden="true" focusable="false">
      <defs>
        <filter id="vt-rough" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="7" />
          <feDisplacementMap in="SourceGraphic" scale="2.6" />
        </filter>
      </defs>

      <g filter="url(#vt-rough)">
        {/* rastro e risquinhos de movimento */}
        <path
          d="M10 150 C 30 150, 34 128, 52 128"
          className="sketch-fill"
          style={{ "--d": 9 } as React.CSSProperties}
          fill="none"
          stroke={INK}
          strokeOpacity={0.45}
          strokeWidth={2}
          strokeLinecap="round"
          strokeDasharray="1 7"
        />
        <Stroke d="M20 104 L42 103" delay={8} width={2.2} />
        <Stroke d="M14 116 L36 116" delay={8.5} width={2.2} />

        {/* aba aberta, atrás da carta */}
        <path d="M64 74 Q 96 51 130 31 Q 164 50 196 70 Z" fill="var(--color-coral-soft)" className="sketch-fill" />
        <Stroke d="M64 74 Q 96 51 130 31 Q 164 50 196 70" delay={0} />

        {/* a carta, saindo do envelope */}
        <g transform="rotate(-4 130 70)">
          <path d="M84 27 C 110 24, 150 26, 177 24 C 178 50, 176 80, 178 110 L 85 112 C 83 80, 85 50, 84 27 Z" fill="#fffdf9" className="sketch-fill" style={{ "--d": 1 } as React.CSSProperties} />
          <Stroke d="M84 27 C 110 24, 150 26, 177 24 C 178 50, 176 80, 178 110 M 85 112 C 83 80, 85 50, 84 27" delay={1} />
          <Stroke d="M99 44 c 10 -3 18 3 28 0 s 18 -3 26 0" delay={3} width={2} strokeOpacity={0.55} />
          <Stroke d="M99 56 c 8 -2 16 2 26 0 s 14 -2 18 1" delay={3.6} width={2} strokeOpacity={0.55} />
          <Stroke d="M99 68 c 10 -2 18 2 28 -1" delay={4.2} width={2} strokeOpacity={0.55} />
          <path
            d="M161 66 c -6 -5 -9 -8 -6 -11 c 2 -2 5 -1 6 1 c 1 -2 4 -3 6 -1 c 3 3 0 6 -6 11 z"
            fill={RED}
            className="sketch-fill"
            style={{ "--d": 5 } as React.CSSProperties}
          />
          <Stroke d="M161 66 c -6 -5 -9 -8 -6 -11 c 2 -2 5 -1 6 1 c 1 -2 4 -3 6 -1 c 3 3 0 6 -6 11" delay={5} width={1.8} />
        </g>

        {/* bolso da frente: cor chapada e o traço um pouco fora do lugar */}
        <path d="M62 73 Q 96 93 130 113 Q 164 91 198 69 Q 201 110 202 150 Q 130 154 58 152 Q 60 112 62 73 Z" fill={RED} className="sketch-fill" style={{ "--d": 1.5 } as React.CSSProperties} />
        <g transform="translate(-4 -3)">
          <Stroke d="M62 73 Q 96 93 130 113 Q 164 91 198 69 Q 201 110 202 150 Q 130 154 58 152 Q 60 112 62 73" delay={2} width={2.6} />
          <Stroke d="M60 150 Q 84 133 109 121" delay={4} width={2.2} />
          <Stroke d="M201 148 Q 178 131 153 119" delay={4.4} width={2.2} />
        </g>

        {/* selo de enviado */}
        <circle cx="207" cy="66" r="14" fill="var(--color-mint)" className="sketch-fill" style={{ "--d": 6 } as React.CSSProperties} />
        <Stroke d="M190 63 C 190 53 198 48 205 49 C 214 50 219 57 218 65 C 217 74 210 79 203 78 C 195 77 190 71 191 61" delay={6} width={2.2} />
        <Stroke d="M198 65 L 203 70 L 212 59" delay={7} width={3} color="#fff" />

        {/* brilhos */}
        <path d="M38 30 Q 40 42 52 44 Q 40 46 38 58 Q 36 46 24 44 Q 36 42 38 30 Z" fill="var(--color-coral-soft)" className="sketch-fill" style={{ "--d": 7 } as React.CSSProperties} />
        <Stroke d="M38 30 Q 40 42 52 44 Q 40 46 38 58 Q 36 46 24 44 Q 36 42 38 30" delay={7} width={2} />
        <Stroke d="M230 112 Q 231 119 238 120 Q 231 121 230 128 Q 229 121 222 120 Q 229 119 230 112" delay={8} width={1.8} />
        <circle cx="224" cy="30" r="3.2" fill={RED} className="sketch-fill" style={{ "--d": 8 } as React.CSSProperties} />
        <circle cx="236" cy="44" r="2" fill={INK} className="sketch-fill" style={{ "--d": 8.5 } as React.CSSProperties} />
      </g>
    </svg>
  );
}

/** Sublinhado de caneta: estica na largura do texto (a linha é quase reta, então o traço não deforma) */
export function SketchUnderline({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 10" preserveAspectRatio="none" className={className} aria-hidden="true" focusable="false">
      <path
        d="M3 6 C 40 3, 80 8, 120 5 S 180 3, 197 6"
        pathLength={1}
        className="sketch-draw"
        style={{ "--d": 6 } as React.CSSProperties}
        fill="none"
        stroke="var(--color-brand)"
        strokeWidth={3}
        strokeLinecap="round"
      />
    </svg>
  );
}
