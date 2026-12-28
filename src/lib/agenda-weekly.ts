import "server-only";
import type { Prisma } from "@prisma/client";
import { AgendaError, conflictsOf, isDay, loadStore, type AgendaItem } from "./agenda-blocks";
import { weeklyBusy } from "./agenda-fixed";
import { windowOf } from "./calendar-grid";
import { classWhen } from "./course";
import { withStore } from "./courses-server";
import { db } from "./db";
import type { WeeklyInput } from "./lesson-input";
import { MAX_DAYS_AHEAD } from "./lesson-rules";
import { slotDay } from "./preferred-slot";

/** "Ocupado toda semana": aulas e compromissos fixos fora do app. Tudo pela loja de quem está logado (storeId). */

export type WeeklyItem = {
  id: string;
  days: number[];
  start: number;
  end: number;
  proId: string | null;
  /** null = escola toda, ou professor que saiu da agenda */
  proName: string | null;
  startsOn: string | null;
  endsOn: string | null;
  note: string;
  /** "Ter e qui, 19:00 às 20:00" */
  text: string;
};
export const MAX_WEEKLY = 100;
/** até onde procura quem já está marcado por cima, contando hoje: o último dia em que dá para marcar aula também entra */
export const CONFLICT_DAYS = MAX_DAYS_AHEAD + 1;

const live = (storeId: string, today: string) => ({ storeId, OR: [{ endsOn: null }, { endsOn: { gte: today } }] });
/** a semana começa na segunda */
const fromMonday = (days: readonly number[]) => Math.min(...days.map((d) => (d + 6) % 7));

/** Sem as experimentais de dentro da turma: elas mudam de horário com a turma, não uma por uma */
export async function outsideClasses(tx: Prisma.TransactionClient | typeof db, items: AgendaItem[]): Promise<AgendaItem[]> {
  if (!items.length) return items;
  const inside = new Set((await tx.courseLesson.findMany({ where: { id: { in: items.map((i) => i.id) }, classId: { not: null } }, select: { id: true } })).map((l) => l.id));
  return items.filter((i) => !inside.has(i.id));
}

/** Os que ainda valem, na ordem da semana */
export async function listWeekly(storeId: string, now = new Date()): Promise<WeeklyItem[]> {
  const { ctx } = await loadStore(db, storeId, now);
  const rows = await db.agendaWeekly.findMany({ where: live(storeId, slotDay(now, 0, ctx.tz)), select: { id: true, days: true, start: true, end: true, proId: true, startsOn: true, endsOn: true, note: true } });
  return rows
    .map((r) => ({ ...r, proName: ctx.pros.find((p) => p.id === r.proId)?.name ?? null, text: classWhen(r) }))
    .sort((a, b) => fromMonday(a.days) - fromMonday(b.days) || a.start - b.start || a.id.localeCompare(b.id));
}

/** Cria ou altera, com a loja travada. `conflicts`: quem já estava marcado por cima nos próximos dias; nada é desmarcado sozinho */
export async function saveWeekly(storeId: string, { id, ...w }: WeeklyInput, now = new Date()): Promise<{ id: string; conflicts: AgendaItem[] }> {
  return withStore(
    storeId,
    async (tx) => {
      const { ctx } = await loadStore(tx, storeId, now);
      const today = slotDay(now, 0, ctx.tz);
      if ([w.startsOn, w.endsOn].some((d) => d !== null && !isDay(d))) throw new AgendaError("Confira as datas.");
      if (w.endsOn && w.endsOn < today) throw new AgendaError("O último dia já passou. Escolha de hoje em diante.");
      if (w.proId !== null && !ctx.pros.some((p) => p.id === w.proId)) throw new AgendaError("Esse professor não está mais na agenda. Atualize a página.");
      if (id) {
        const r = await tx.agendaWeekly.updateMany({ where: { id, storeId }, data: w });
        if (!r.count) throw new AgendaError("Este horário não existe mais. Atualize a página.");
      } else if ((await tx.agendaWeekly.count({ where: live(storeId, today) })) >= MAX_WEEKLY) throw new AgendaError(`Você já tem ${MAX_WEEKLY} horários fixos. Tire algum antes de criar outro.`);
      const saved = id ?? (await tx.agendaWeekly.create({ data: { storeId, ...w }, select: { id: true } })).id;
      return { id: saved, conflicts: await outsideClasses(tx, await conflictsOf(tx, ctx, weeklyBusy([w], windowOf(today, CONFLICT_DAYS)))) };
    },
    (m) => new AgendaError(m),
  );
}

/** false = não é desta loja ou já tinha saído */
export const removeWeekly = async (storeId: string, id: string): Promise<boolean> => (await db.agendaWeekly.deleteMany({ where: { id, storeId } })).count > 0;
