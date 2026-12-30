import { shortDay } from "@/lib/clients/report-text";
import { kg, num } from "@/lib/nutrition/format";
import { labelSpot } from "./label-spot";

const TOP = 28;
/** embaixo do ponto mais baixo ainda cabe o número, antes da linha dos dias */
const BOTTOM = 114;
const AXIS = 142;
const HEIGHT = 166;
/** o rótulo da ponta cabe inteiro dentro do desenho */
const SIDE = 9;
/** distância mínima entre dois rótulos, em % da largura (celular pequeno) */
const LABEL_GAP = 19;
/** variação de gramas não vira uma ladeira */
const MIN_RANGE_KG = 4;

/** Peso no tempo. Posições em % da largura: a letra tem o mesmo tamanho no celular e no papel */
export function WeightChart({ points, accent }: { points: { day: string; kg: number }[]; accent: string }) {
  const at = points.map((p) => Date.parse(p.day));
  const [start, end] = [at[0], at[at.length - 1]];
  const values = points.map((p) => p.kg);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const range = Math.max(high - low, MIN_RANGE_KG);
  const floor = (low + high) / 2 - range / 2;
  const dots = points.map((p, i) => ({
    ...p,
    // tudo no mesmo dia: divide por igual
    x: SIDE + (end > start ? (at[i] - start) / (end - start) : i / Math.max(points.length - 1, 1)) * (100 - 2 * SIDE),
    y: BOTTOM - ((p.kg - floor) / range) * (BOTTOM - TOP),
  }));
  const last = dots.length - 1;
  const named: number[] = [];
  for (const i of [last, 0, ...dots.keys()]) if (named.every((o) => Math.abs(dots[o].x - dots[i].x) >= LABEL_GAP)) named.push(i);
  const labels = named.map((i) => {
    const { side, dx } = labelSpot(dots, i);
    const [size, weight] = i === last ? [15, 700] : [12.5, 500];
    return { ...dots[i], dx, size, weight, y: dots[i].y + (side === "above" ? -13 : i === last ? 24 : 22) };
  });

  return (
    <svg
      role="img"
      aria-label={`Peso em ${points.length} avaliações. ${points.map((p) => `${shortDay(p.day)}: ${kg(p.kg)}.`).join(" ")}`}
      width="100%"
      height={HEIGHT}
      className="block overflow-visible"
    >
      <line x1="0" x2="100%" y1={AXIS} y2={AXIS} stroke="var(--color-line-2)" />
      {dots.slice(1).map((d, i) => (
        <line key={i} x1={`${dots[i].x}%`} y1={dots[i].y} x2={`${d.x}%`} y2={d.y} stroke="var(--color-ink)" strokeWidth="2" strokeLinecap="round" />
      ))}
      {dots.map((d, i) => (
        <circle key={i} cx={`${d.x}%`} cy={d.y} r={i === last ? 6 : 4} fill={i === last ? accent : "var(--color-card)"} stroke="var(--color-ink)" strokeWidth="2" />
      ))}
      {labels.map(({ x, y, dx, kg, day, size, weight }) => (
        <g key={x} textAnchor="middle" className="tabular-nums">
          <text x={`${x}%`} y={y} dx={dx} fontSize={size} fontWeight={weight} fill="var(--color-ink)" stroke="var(--color-card)" strokeWidth="4" paintOrder="stroke">
            {num(kg, 1)}
          </text>
          <text x={`${x}%`} y={HEIGHT - 6} fontSize="11" fill="var(--color-fg-2)">
            {shortDay(day)}
          </text>
        </g>
      ))}
    </svg>
  );
}
