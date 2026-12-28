import { HOLD_HOURS, LIMIT_RANGE, countText, type LessonLimits, type LessonRules } from "@/lib/lesson-rules";

/* Regras das aulas no painel: os modelos prontos, os passos dos contadores e os textos. Puro. */

type Paced = Pick<LessonLimits, "perWeek" | "perDay" | "restDays" | "gapMin" | "proPerDay">;
export type PresetId = "LIGHT" | "NORMAL" | "INTENSE";
/** O Normal é igual ao padrão do servidor: escola nova já abre nele */
export const PRESETS: readonly { id: PresetId; name: string; text: string; limits: Paced }[] = [
  { id: "LIGHT", name: "Leve", text: "1 por semana", limits: { perWeek: 1, perDay: 1, restDays: 0, gapMin: 15, proPerDay: 6 } },
  { id: "NORMAL", name: "Normal", text: "2 por semana", limits: { perWeek: 2, perDay: 1, restDays: 0, gapMin: 0, proPerDay: null } },
  { id: "INTENSE", name: "Intensivo", text: "5 por semana", limits: { perWeek: 5, perDay: 2, restDays: 0, gapMin: 0, proPerDay: null } },
];
const PACED = Object.keys(PRESETS[0].limits) as (keyof Paced)[];

export const presetOf = (r: LessonLimits): PresetId | "CUSTOM" => PRESETS.find((p) => PACED.every((k) => p.limits[k] === r[k]))?.id ?? "CUSTOM";
export const withPreset = (r: LessonRules, id: PresetId): LessonRules => ({ ...r, ...PRESETS.find((p) => p.id === id)!.limits });

/** saltos que fazem sentido em cada contador; os que não estão aqui vão de um em um */
const JUMPS: Partial<Record<keyof LessonLimits, readonly number[]>> = {
  gapMin: [0, 5, 10, 15, 20, 30, 45, 60],
  leadHours: [0, 1, 2, 4, 6, 12, 24, 48, 72, 120, 168],
  daysAhead: [7, 14, 21, 30, 45, 60, 90],
  trialsPerWeek: [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 75, 100, 150, 200],
};
/** de "Sem limite", o menos volta para aqui, não para o teto */
const FROM_OFF: Partial<Record<keyof LessonLimits, number>> = { perWeek: 5, perDay: 2, proPerDay: 8, trialsPerWeek: 20 };

/** O próximo valor do contador (undefined = acabou desse lado; null = sem limite) */
export function step(key: keyof LessonLimits, value: number | null, by: 1 | -1): number | null | undefined {
  const { min, max, off } = LIMIT_RANGE[key];
  if (value === null) return by < 0 ? FROM_OFF[key] : undefined;
  const jumps = JUMPS[key];
  const next = jumps ? (by > 0 ? jumps.find((n) => n > value) : jumps.findLast((n) => n < value)) : value + by;
  if (next !== undefined && next >= min && next <= max) return next;
  return by > 0 && off ? null : undefined;
}

export function limitText(key: keyof LessonLimits, v: number | null): string {
  if (v === null) return "Sem limite";
  if (key === "restDays") return v ? countText(v, "dia", "dias") : "Nenhum";
  if (key === "gapMin") return v ? `${v} min` : "Nenhum";
  if (key === "leadHours") return !v ? "Na hora" : v >= 48 && v % 24 === 0 ? `${v / 24} dias` : `${v} h`;
  if (key === "daysAhead") return `${v} dias`;
  return String(v);
}

/** Em uma linha, para o atalho: "2 por semana · 1 por dia" */
export function shortRules(r: LessonLimits): string {
  const student = [r.perWeek && `${r.perWeek} por semana`, r.perDay && r.perWeek !== 1 && `${r.perDay} por dia`].filter(Boolean);
  return [...(student.length ? student : ["Sem limite por aluno"]), r.gapMin && `${r.gapMin} min entre aulas`].filter(Boolean).join(" · ");
}

export const HOLD_OPTIONS = HOLD_HOURS.map((value) => ({ value, text: `${value} h` }));
