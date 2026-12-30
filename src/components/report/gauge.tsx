import type { SheetView } from "@/lib/clients/report-data";
import { readingText } from "@/lib/nutrition/format";

type Reading = SheetView["readings"][number];
type Placed = Pick<Reading, "value" | "bands"> & { band: number };

const limit = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Onde fica o marcador, de 0 a 1. As faixas têm todas a mesma largura; a que não tem fim usa a medida da vizinha */
export function gaugeAt({ value, band, bands }: Placed): number {
  const { from, to } = bands[band];
  const near = bands[band + (from === null ? 1 : -1)];
  const width = from !== null && to !== null ? to - from : near?.from != null && near.to !== null ? near.to - near.from : (to ?? from ?? 1) * 0.2;
  const start = from ?? to! - width;
  const inside = (value - start) / width;
  return (band + (from === null || to === null ? clamp(inside, 0.08, 0.92) : clamp(inside, 0, 1))) / bands.length;
}

/** "de 25 a 30", "abaixo de 80", "40 ou mais" */
function rangeText({ value, band, bands }: Placed): string {
  const { from, to } = bands[band];
  if (from === null) return `${value >= to! ? "até" : "abaixo de"} ${limit(to!)}`;
  return to === null ? `${limit(from)} ou mais` : `de ${limit(from)} a ${limit(to)}`;
}

/** Régua com a posição na tabela. A faixa da pessoa é a escura: lê igual em preto e branco */
export function Gauge({ reading }: { reading: Reading & { band: number } }) {
  const { label, band, bands } = reading;
  const value = readingText(reading);
  const pct = (i: number) => `${(i / bands.length) * 100}%`;
  const edges = bands.flatMap((b, i) => (b.from === null ? [] : [{ i, text: limit(b.from) }]));
  return (
    <div className="min-w-0 break-inside-avoid">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] text-fg-2">{label}</p>
        <p className="text-[15px] font-semibold text-ink tabular-nums">{value}</p>
      </div>
      <p className="mt-0.5 text-[14.5px] font-semibold leading-tight text-ink">{bands[band].label}</p>
      <svg role="img" aria-label={`${label} ${value}. ${bands[band].label}, ${rangeText(reading)}.`} width="100%" height="34" className="mt-2 block overflow-visible">
        <line x1="0" x2="100%" y1="8" y2="8" stroke="var(--color-raised)" strokeWidth="4" />
        <line x1={pct(band)} x2={pct(band + 1)} y1="8" y2="8" stroke="var(--color-ink)" strokeWidth="4" />
        {edges.map(({ i, text }) => (
          <g key={i}>
            {i > 0 && <line x1={pct(i)} x2={pct(i)} y1="4" y2="12" stroke="var(--color-card)" strokeWidth="3" />}
            <text x={pct(i)} y="30" textAnchor={i > 0 ? "middle" : "start"} fontSize="11" fill="var(--color-fg-2)" className="tabular-nums">
              {text}
            </text>
          </g>
        ))}
        <circle cx={`${gaugeAt(reading) * 100}%`} cy="8" r="6" fill="var(--color-card)" stroke="var(--color-ink)" strokeWidth="3" />
      </svg>
    </div>
  );
}
