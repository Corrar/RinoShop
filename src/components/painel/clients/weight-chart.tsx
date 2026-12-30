import { diffDays } from "@/lib/calendar-grid";
import { whenText } from "@/lib/clients/forms";
import { kg } from "@/lib/nutrition/format";
import { cn } from "@/lib/utils";

export type WeightPoint = { day: string; kg: number };

/** Do mais antigo para o mais novo, em porcentagem da área. O tempo manda na distância entre os pontos */
export function chartPoints(points: WeightPoint[]): { x: number; y: number }[] {
  const span = diffDays(points[0].day, points[points.length - 1].day);
  const all = points.map((p) => p.kg);
  const [min, max] = [Math.min(...all), Math.max(...all)];
  return points.map((p, i) => ({
    x: span ? (diffDays(points[0].day, p.day) / span) * 100 : (i / (points.length - 1)) * 100,
    y: max === min ? 50 : 12 + ((max - p.kg) / (max - min)) * 76,
  }));
}

/** Evolução do peso: uma linha só, valores nas pontas. O desenho é para os olhos; a tabela, para o leitor de tela */
export function WeightChart({ points, today }: { points: WeightPoint[]; today: string }) {
  const at = chartPoints(points);
  const line = at.map((p) => `${p.x} ${p.y}`).join(" L ");
  const ends = [points[0], points[points.length - 1]];
  return (
    <figure>
      <div aria-hidden>
        <div className="relative mx-1.5 h-28 text-ink sm:h-36">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="size-full overflow-visible">
            <path d={`M ${line} L 100 100 L 0 100 Z`} fill="currentColor" opacity={0.05} />
            <path d="M 0 100 H 100" stroke="var(--color-line-2)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
            <path d={`M ${line}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </svg>
          {/* fora do desenho, que estica com a tela e deixaria o ponto oval */}
          {at.map((p, i) => {
            const last = i === at.length - 1;
            // muitas avaliações: só as pontas, para os pontos não cobrirem a linha
            if (!last && i > 0 && at.length > 12) return null;
            return <i key={i} className={cn("absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ring-2 ring-card", last ? "size-3" : "size-2")} style={{ left: `${p.x}%`, top: `${p.y}%` }} />;
          })}
        </div>
        <div className="mt-2.5 flex justify-between gap-4 text-[12.5px] text-fg-2">
          {ends.map((p, i) => (
            <p key={i} className={i ? "text-right" : undefined}>
              <b className="block text-[14px] font-semibold tabular-nums text-ink">{kg(p.kg)}</b>
              {whenText(p.day, today)}
            </p>
          ))}
        </div>
      </div>
      <table className="sr-only">
        <caption>Evolução do peso</caption>
        <thead>
          <tr>
            <th scope="col">Dia</th>
            <th scope="col">Peso</th>
          </tr>
        </thead>
        <tbody>
          {points.map((p, i) => (
            <tr key={i}>
              <td>{whenText(p.day, today)}</td>
              <td>{kg(p.kg)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
