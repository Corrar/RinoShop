import type { WeeklyItem } from "@/lib/agenda-weekly";
import { teacherPros } from "@/lib/agenda-fixed";
import { fromMinutes, toMinutes, type Professional } from "@/lib/booking";
import { hourWindow, layoutDay, type Placed } from "@/lib/calendar-grid";
import type { WeeklyInput } from "@/lib/lesson-input";
import { WEEK } from "../courses/class-form";

/* "Ocupado toda semana": o que a folha guarda, o que falta nela e a grade da semana. Puro. */

export type WeeklyForm = { id?: string; days: number[]; start: string; end: string; proId: string | null; startsOn: string; endsOn: string; note: string };
export type WeeklyErrors = Partial<Record<"days" | "start" | "end" | "startsOn" | "endsOn" | "note" | "proId", string>>;

export const emptyWeekly = (o: Partial<WeeklyForm> = {}): WeeklyForm => ({ days: [], start: "", end: "", proId: null, startsOn: "", endsOn: "", note: "", ...o });
export const readWeekly = (w: WeeklyItem): WeeklyForm => ({ id: w.id, days: w.days, start: fromMinutes(w.start), end: fromMinutes(w.end), proId: w.proId, startsOn: w.startsOn ?? "", endsOn: w.endsOn ?? "", note: w.note });

/** Diz o que falta antes de ir ao servidor, que confere tudo de novo */
export function checkWeekly(f: WeeklyForm): { ok: true; input: WeeklyInput } | { ok: false; errors: WeeklyErrors } {
  const errors: WeeklyErrors = {};
  if (!f.days.length) errors.days = "Escolha pelo menos um dia.";
  if (!f.start) errors.start = "Informe a hora.";
  if (!f.end) errors.end = "Informe a hora.";
  else if (f.start && f.end <= f.start) errors.end = "O fim precisa ser depois do começo.";
  if (f.startsOn && f.endsOn && f.endsOn < f.startsOn) errors.endsOn = "O último dia precisa ser depois do primeiro.";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, input: { ...(f.id ? { id: f.id } : {}), days: [...f.days].sort((a, b) => a - b), start: toMinutes(f.start), end: toMinutes(f.end), proId: f.proId, startsOn: f.startsOn || null, endsOn: f.endsOn || null, note: f.note.trim() } };
}

/** Turma do app: também ocupa o professor, mas muda no curso dela */
export type WeekClass = { id: string; name: string; course: string; days: number[]; start: number; end: number; teacher: string; when: string };
export type WeekBlock = { id: string; start: number; end: number; proId: string | null; /** nome escrito no bloco */ label: string; who: string; weekly: WeeklyItem | null };

/** A semana de segunda a domingo. `pro` = só o que ocupa esta pessoa */
export function weekGrid(weekly: readonly WeeklyItem[], classes: readonly WeekClass[], pros: readonly Professional[], pro: string | null, open: readonly (readonly [number, number])[]): { days: { day: number; short: string; long: string; blocks: Placed<WeekBlock>[] }[]; from: number; to: number } {
  const all: (WeekBlock & { days: number[] })[] = [
    ...weekly.map((w) => ({ id: w.id, days: w.days, start: w.start, end: w.end, proId: w.proId, label: w.note || w.proName || "Ocupado", who: w.proName ?? (w.proId ? "" : "Escola toda"), weekly: w })),
    ...classes.map((c) => {
      const t = teacherPros(c.teacher, pros)[0];
      return { id: c.id, days: c.days, start: c.start, end: c.end, proId: t?.id ?? "", label: c.name, who: t?.name ?? c.teacher, weekly: null };
    }),
  ].filter((b) => pro === null || b.proId === null || b.proId === pro);
  return { days: WEEK.map((d) => ({ ...d, blocks: layoutDay(all.filter((b) => b.days.includes(d.day)), 30) })), ...hourWindow(open, all) };
}
