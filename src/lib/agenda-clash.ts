import "server-only";
import { conflictsOf, loadStore, type AgendaItem } from "./agenda-blocks";
import { classBusy, teacherPros } from "./agenda-fixed";
import { CONFLICT_DAYS, outsideClasses } from "./agenda-weekly";
import { windowOf } from "./calendar-grid";
import { CLASS_FORMAT } from "./class-format";
import { db } from "./db";
import { slotDay } from "./preferred-slot";

/**
 * O professor em dois lugares: o que ele já tem no horário da turma ou do horário fixo que acabou de ser salvo.
 * Lido depois de gravar: quem marcar em seguida já encontra o horário ocupado. Nada é desmarcado.
 */
export type ClassClash = { /** aulas e atendimentos marcados por cima */ conflicts: AgendaItem[]; /** outra turma ou horário fixo do professor ali */ also: string | null };

type Fixed = { days: readonly number[]; start: number; end: number; startsOn: string | null; endsOn?: string | null };
const meets = (a: Fixed, b: Fixed) =>
  a.start < b.end && b.start < a.end && a.days.some((d) => b.days.includes(d)) && !(a.endsOn && b.startsOn && a.endsOn < b.startsOn) && !(b.endsOn && a.startsOn && b.endsOn < a.startsOn);

const classSelect = { id: true, name: true, days: true, start: true, end: true, teacher: true, startsOn: true } as const;
const gives = (teacher: string, name: string) => `${teacher ? `${teacher} já dá` : "Já tem"} ${name} nesse horário.`;

export async function classClash(storeId: string, classId: string, now = new Date()): Promise<ClassClash> {
  const all = await db.courseClass.findMany({ where: { storeId, ...CLASS_FORMAT }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: classSelect });
  const c = all.find((x) => x.id === classId);
  if (!c) return { conflicts: [], also: null };
  const { ctx } = await loadStore(db, storeId, now);
  const today = slotDay(now, 0, ctx.tz);
  const pros = teacherPros(c.teacher, ctx.pros);
  const conflicts = await outsideClasses(db, await conflictsOf(db, ctx, classBusy([c], ctx.pros, windowOf(today, CONFLICT_DAYS))));

  // a mesma pessoa pelo nome, mesmo que não esteja na agenda; duas turmas sem professor podem ser de pessoas diferentes
  const same = (teacher: string) => teacherPros(teacher, [{ id: "", name: c.teacher, days: [] }]).length > 0;
  const other = all.find((x) => x.id !== c.id && same(x.teacher) && meets(x, c));
  if (other) return { conflicts, also: gives(c.teacher, other.name) };
  if (!pros.length) return { conflicts, also: null };
  const weekly = await db.agendaWeekly.findMany({ where: { storeId, AND: [{ OR: [{ endsOn: null }, { endsOn: { gte: today } }] }, { OR: [{ proId: null }, { proId: { in: pros.map((p) => p.id) } }] }] }, select: { days: true, start: true, end: true, startsOn: true, endsOn: true } });
  return { conflicts, also: weekly.some((w) => meets(w, c)) ? `${c.teacher} já tem um horário fixo nesse horário.` : null };
}

/** A turma que o professor do horário fixo já dá ali (professor null = a escola toda). null = nenhuma */
export async function weeklyClash(storeId: string, w: Fixed & { proId: string | null }, now = new Date()): Promise<string | null> {
  const { ctx } = await loadStore(db, storeId, now);
  const pros = w.proId === null ? null : ctx.pros.filter((p) => p.id === w.proId);
  const classes = await db.courseClass.findMany({ where: { storeId, ...CLASS_FORMAT }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: classSelect });
  const hit = classes.find((c) => meets(w, c) && (!pros || teacherPros(c.teacher, pros).length > 0));
  return hit ? gives(hit.teacher, hit.name) : null;
}
