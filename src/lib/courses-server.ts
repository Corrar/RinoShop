import "server-only";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { weeklyBusy } from "./agenda-fixed";
import { toMinutes } from "./booking";
import { windowOf } from "./calendar-grid";
import { classWhen, courseSessions, MAX_SEATS, parseCourse, type ClassTime, type Course } from "./course";
import { db } from "./db";
import { LIVE_ENROLL_STATUS, SEAT_ENROLL_STATUS } from "./enrollment";
import { MAX_DAYS_AHEAD, parseLessonRules } from "./lesson-rules";
import { isTooBusy, retryLockConflict } from "./lock-retry";
import { parseSlot, slotDay, slotPassed } from "./preferred-slot";
import { moveSessions, type ClassMoment } from "./school-pilot";
import { storeZone, type StoreZone } from "./store-zone";

/** Cursos e turmas da loja, com as vagas que restam (regras puras em course.ts; pedidos em enrollments.ts). */

/** erro cuja mensagem pode ir para a tela; `field` = campo da turma */
export class CourseError extends Error {
  constructor(
    message: string,
    readonly field?: ClassField,
  ) {
    super(message);
  }
}
export type ClassField = "name" | "days" | "start" | "end" | "seats" | "teacher" | "startsOn";

export const CLASS_NAME_MAX = 60;
export const TEACHER_MAX = 60;
export const MAX_CLASSES = 40;

type Tx = Prisma.TransactionClient;
type Reader = Tx | typeof db;

export const COURSE_BUSY = "A loja está sendo atualizada. Tente de novo em instantes.";

/** Trava a loja: a última vaga e o mesmo horário não saem para dois */
export async function withStore<T>(storeId: string, fn: (tx: Tx) => Promise<T>, busy: (m: string) => Error = (m) => new CourseError(m)): Promise<T> {
  try {
    return await retryLockConflict(() =>
      db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
          return fn(tx);
        },
        { timeout: 20_000, maxWait: 10_000 },
      ),
    );
  } catch (e) {
    if (isTooBusy(e)) throw busy(COURSE_BUSY);
    throw e;
  }
}

/**
 * Vagas de alguém, por turma: matrícula nova, confirmada e vaga guardada para quem é da vez. `except`: a matrícula que
 * está sendo chamada não disputa com a própria vaga
 */
export async function seatsUsed(tx: Reader, classIds: string[], { except, now = new Date() }: { except?: string; now?: Date } = {}): Promise<Map<string, number>> {
  if (!classIds.length) return new Map();
  const rows = await tx.enrollment.groupBy({
    by: ["classId"],
    where: { classId: { in: classIds }, kind: "ENROLL", OR: [{ status: { in: SEAT_ENROLL_STATUS } }, { status: "WAITLIST", holdUntil: { gt: now } }], ...(except ? { id: { not: except } } : {}) },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.classId as string, r._count._all]));
}

/** Quem ainda pode receber a vaga sozinho: está na espera e não deixou a vez passar */
export const NEXT_IN_LINE = { kind: "ENROLL", status: "WAITLIST", holdUntil: null, holdMissedAt: null } satisfies Prisma.EnrollmentWhereInput;

/**
 * Vagas que um pedido novo não pode pegar: as de seatsUsed e, com a fila andando sozinha, as livres que são de quem já
 * está na espera. Assim ninguém passa na frente nem no instante entre a vaga abrir e a próxima pessoa ser avisada
 */
export async function takenSeats(tx: Reader, classIds: string[], now = new Date()): Promise<Map<string, number>> {
  const used = await seatsUsed(tx, classIds, { now });
  if (!classIds.length) return used;
  const waiting = await tx.enrollment.groupBy({ by: ["classId"], where: { classId: { in: classIds }, ...NEXT_IN_LINE }, _count: { _all: true } });
  if (!waiting.length) return used;
  const classes = await tx.courseClass.findMany({ where: { id: { in: waiting.map((w) => w.classId as string) }, open: true }, select: { id: true, seats: true, store: { select: { lessonRules: true } } } });
  for (const c of classes) {
    if (!parseLessonRules(c.store.lessonRules).pilot.queue) continue;
    const mine = used.get(c.id) ?? 0;
    used.set(c.id, mine + Math.min(Math.max(0, c.seats - mine), waiting.find((w) => w.classId === c.id)!._count._all));
  }
  return used;
}

/* ------------------------------ vitrine ------------------------------ */

export type ClassView = {
  id: string;
  name: string;
  days: number[];
  /** minutos do dia */
  start: number;
  end: number;
  /** "Ter e qui, 19:00 às 20:30" */
  when: string;
  seatsLeft: number;
  teacher: string;
  /** primeiro dia de aula "AAAA-MM-DD" (null = já começou) */
  startsOn: string | null;
  /** false = não recebe matrícula nova */
  open: boolean;
};
export type StoreCourse = { course: Course; classes: ClassView[] };

const classOrder = [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }] satisfies Prisma.CourseClassOrderByWithRelationInput[];
const classSelect = { id: true, productId: true, name: true, days: true, start: true, end: true, seats: true, teacher: true, startsOn: true, open: true } satisfies Prisma.CourseClassSelect;
type ClassRow = Prisma.CourseClassGetPayload<{ select: typeof classSelect }>;

const classView = (c: ClassRow, taken: number): ClassView => ({
  id: c.id,
  name: c.name,
  days: c.days,
  start: c.start,
  end: c.end,
  when: classWhen(c),
  seatsLeft: Math.max(0, c.seats - taken),
  teacher: c.teacher,
  startsOn: c.startsOn,
  open: c.open,
});

/** Filtro do banco: produtos que são curso / que não são */
export const isCourseWhere = { NOT: { course: { equals: Prisma.DbNull } } } satisfies Prisma.ProductWhereInput;
export const notCourseWhere = { course: { equals: Prisma.DbNull } } satisfies Prisma.ProductWhereInput;

/** Cursos da loja, por produto (a chave é o id). Produto que não é curso não aparece; as turmas vêm na ordem do painel */
export async function storeCourses(storeId: string): Promise<Record<string, StoreCourse>> {
  const products = await db.product.findMany({ where: { storeId, ...isCourseWhere }, select: { id: true, course: true } });
  const out: Record<string, StoreCourse> = {};
  for (const p of products) {
    const course = parseCourse(p.course);
    if (course) out[p.id] = { course, classes: [] };
  }
  const ids = Object.keys(out).filter((id) => out[id].course.format === "CLASS");
  if (!ids.length) return out;
  const classes = await db.courseClass.findMany({ where: { storeId, productId: { in: ids } }, orderBy: classOrder, select: classSelect });
  const taken = await takenSeats(db, classes.map((c) => c.id));
  for (const c of classes) out[c.productId].classes.push(classView(c, taken.get(c.id) ?? 0));
  return out;
}

/* ------------------------------ painel ------------------------------ */

export type PanelClass = ClassView & { seats: number; /** vagas ocupadas */ taken: number; /** na lista de espera */ waiting: number };

/** Turmas de um curso para o painel, com ocupadas e espera */
export async function panelClasses(storeId: string, productId: string): Promise<PanelClass[]> {
  const classes = await db.courseClass.findMany({ where: { storeId, productId }, orderBy: classOrder, select: classSelect });
  const ids = classes.map((c) => c.id);
  const [used, taken, waiting] = await Promise.all([
    seatsUsed(db, ids),
    takenSeats(db, ids),
    db.enrollment.groupBy({ by: ["classId"], where: { classId: { in: ids }, kind: "ENROLL", status: "WAITLIST" }, _count: { _all: true } }),
  ]);
  const wait = new Map(waiting.map((w) => [w.classId, w._count._all]));
  return classes.map((c) => ({ ...classView(c, taken.get(c.id) ?? 0), seats: c.seats, taken: used.get(c.id) ?? 0, waiting: wait.get(c.id) ?? 0 }));
}

const text = (max: number) =>
  z
    .string()
    .max(max * 4)
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().max(max, `Use até ${max} letras.`));
/** minutos do dia, ou "HH:MM" do campo de hora */
const minute = (max: number, message: string) =>
  z.preprocess((v) => (typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? toMinutes(v) : v), z.number({ error: message }).int(message).min(0, message).max(max, message));
const realDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`)) && new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10) === d;

const SEATS = `Use um número de 1 a ${MAX_SEATS}.`;
export const classInputSchema = z
  .object({
    /** ausente = turma nova */
    id: z.string().min(1).max(40).nullish(),
    name: text(CLASS_NAME_MAX).refine((s) => s.length >= 1, "Dê um nome para a turma."),
    days: z
      .array(z.number().int().min(0).max(6))
      .max(20)
      .transform((d) => [...new Set(d)].sort((a, b) => a - b))
      .refine((d) => d.length >= 1, "Escolha pelo menos um dia."),
    start: minute(1439, "Informe a hora de início."),
    end: minute(1440, "Informe a hora de término."),
    seats: z.coerce.number({ error: SEATS }).int(SEATS).min(1, SEATS).max(MAX_SEATS, SEATS),
    teacher: text(TEACHER_MAX).default(""),
    startsOn: z.preprocess((v) => (v === "" ? null : v), z.string().refine(realDay, "Data inválida.").nullable().default(null)),
    open: z.boolean().default(true),
  })
  .refine((c) => c.start < c.end, { path: ["end"], message: "A aula precisa terminar depois de começar." });
export type ClassInput = z.input<typeof classInputSchema>;

/** Curso por turmas desta loja, relido dentro da trava */
async function classCourse(tx: Tx, storeId: string, productId: string) {
  const p = await tx.product.findFirst({ where: { id: productId, storeId }, select: { course: true } });
  if (!p) throw new CourseError("Curso não encontrado. Atualize a página.");
  if (parseCourse(p.course)?.format !== "CLASS") throw new CourseError("Salve o curso com turmas antes de criar uma turma.");
}

/**
 * As próximas aulas da turma. Quando a escola fecha a agenda toda (feriado, férias, recesso), a turma não tem aula.
 * Horário fixo sem data de fim não conta: escola sem professores na agenda pode ter anotado ali a própria turma
 */
export async function openSessions(tx: Reader, storeId: string, c: ClassTime & { startsOn: string | null }, tz: StoreZone, now: Date, days: number): Promise<string[]> {
  const today = slotDay(now, 0, tz);
  const blocks = await tx.agendaBlock.findMany({ where: { storeId, proId: null, endDay: { gte: today } }, select: { day: true, endDay: true, start: true, end: true } });
  const weekly = await tx.agendaWeekly.findMany({ where: { storeId, proId: null, endsOn: { gte: today } }, select: { days: true, start: true, end: true, proId: true, startsOn: true, endsOn: true } });
  const closed = [...blocks, ...weeklyBusy(weekly, windowOf(today, days)).map((b) => ({ ...b, endDay: b.day }))];
  return courseSessions(c, now, tz, days).filter((s) => !closed.some((b) => b.day <= s.slice(0, 10) && s.slice(0, 10) <= b.endDay && b.start < c.end && c.start < b.end));
}

/** até onde se procura a aula nova de quem tinha experimental marcada, contando hoje */
const MOVE_DAYS = MAX_DAYS_AHEAD + 1;

/** Mudou o dia ou a hora: a experimental marcada dentro da turma vai para a aula nova mais perto. Devolve as que mudaram */
async function moveClassLessons(tx: Tx, storeId: string, c: ClassTime & { id: string; startsOn: string | null }, now: Date): Promise<string[]> {
  const lessons = await tx.courseLesson.findMany({ where: { storeId, classId: c.id, status: "BOOKED", enrollment: { status: { in: LIVE_ENROLL_STATUS } } }, orderBy: { slot: "asc" }, select: { id: true, slot: true, minutes: true, enrollmentId: true } });
  if (!lessons.length) return [];
  const { state } = await tx.store.findUniqueOrThrow({ where: { id: storeId }, select: { state: true } });
  const tz = storeZone(state);
  const sessions = await openSessions(tx, storeId, c, tz, now, MOVE_DAYS);
  const minutes = c.end - c.start;
  const people = new Map<string, typeof lessons>();
  // a que já passou fica como está: falta dizer se a pessoa veio
  for (const l of lessons) if (!slotPassed(parseSlot(l.slot)!, now, tz)) people.set(l.enrollmentId, [...(people.get(l.enrollmentId) ?? []), l]);
  const moved: string[] = [];
  for (const mine of people.values()) {
    const to = moveSessions(mine, sessions);
    for (const l of mine) {
      const slot = to.get(l.id);
      if (!slot || (slot === l.slot && l.minutes === minutes)) continue;
      await tx.courseLesson.update({ where: { id: l.id }, data: { slot, minutes, ...(slot === l.slot ? {} : { dayRemindedAt: null, hourRemindedAt: null }) } });
      if (slot !== l.slot) moved.push(l.id);
    }
  }
  return moved;
}

export type SavedClass = {
  id: string;
  /** a turma mudou de dia, hora ou começo: como era (null = nova, ou nada disso mudou) */
  before: ClassMoment | null;
  /** experimentais que foram para outra data */
  moved: string[];
  /** turma nova, ou mudou de dia, hora, começo ou professor: pode ter caído em cima de algo (agenda-clash.ts) */
  placed: boolean;
};
/**
 * Cria ou altera uma turma. Vagas nunca ficam abaixo do que já está ocupado. Quem está nela passa a ver o nome e o
 * horário novos; avisar e chamar a fila é de quem salva (class-actions.ts)
 */
export async function saveClass(storeId: string, productId: string, raw: unknown, now = new Date()): Promise<SavedClass> {
  const p = classInputSchema.safeParse(raw);
  if (!p.success) {
    const i = p.error.issues[0];
    // as frases padrão do zod são em inglês
    throw new CourseError(/^(Invalid|Too)/.test(i.message) ? "Confira os dados da turma." : i.message, i.path[0] as ClassField | undefined);
  }
  const { id, ...data } = p.data;
  return withStore(storeId, async (tx) => {
    await classCourse(tx, storeId, productId);
    if (id) {
      const cur = await tx.courseClass.findFirst({ where: { id, storeId, productId }, select: classSelect });
      if (!cur) throw new CourseError("Turma não encontrada. Atualize a página.");
      const taken = (await seatsUsed(tx, [id])).get(id) ?? 0;
      if (data.seats < taken) throw new CourseError(`Esta turma já tem ${taken === 1 ? "1 vaga ocupada" : `${taken} vagas ocupadas`}. Use ${taken} ou mais.`, "seats");
      await tx.courseClass.update({ where: { id }, data });
      const [was, when] = [classWhen(cur), classWhen(data)];
      const same = was === when && cur.startsOn === data.startsOn;
      if (was !== when || cur.name !== data.name) await tx.enrollment.updateMany({ where: { classId: id, status: { in: LIVE_ENROLL_STATUS } }, data: { classText: `${data.name} · ${when}` } });
      const placed = !same || cur.teacher !== data.teacher;
      return same ? { id, before: null, moved: [], placed } : { id, placed, before: { when: was, startsOn: cur.startsOn }, moved: await moveClassLessons(tx, storeId, { id, ...data }, now) };
    }
    const all = await tx.courseClass.aggregate({ where: { productId }, _count: { _all: true }, _max: { sortOrder: true } });
    if (all._count._all >= MAX_CLASSES) throw new CourseError(`Cada curso aceita até ${MAX_CLASSES} turmas. Apague uma que não usa mais.`);
    const made = await tx.courseClass.create({ data: { ...data, storeId, productId, sortOrder: (all._max.sortOrder ?? -1) + 1 }, select: { id: true } });
    return { id: made.id, before: null, moved: [], placed: true };
  });
}

/** Apaga a turma. Com pedido, espera ou aluno nela, só fecha: a turma é o combinado com essas pessoas */
export async function removeClass(storeId: string, id: string): Promise<{ removed: boolean; message: string }> {
  return withStore(storeId, async (tx) => {
    const c = await tx.courseClass.findFirst({ where: { id, storeId }, select: { id: true } });
    if (!c) return { removed: true, message: "Turma apagada." };
    if (await tx.enrollment.count({ where: { classId: id, status: { in: LIVE_ENROLL_STATUS } } })) {
      await tx.courseClass.update({ where: { id }, data: { open: false } });
      return { removed: false, message: "Esta turma tem matrículas, então só foi fechada: não recebe pedido novo." };
    }
    await tx.courseClass.delete({ where: { id } });
    return { removed: true, message: "Turma apagada." };
  });
}

/** Grava a ordem das turmas; id de fora do curso é ignorado, e turma que faltou na lista vai para o fim */
export async function reorderClasses(storeId: string, productId: string, ids: string[]): Promise<void> {
  await withStore(storeId, async (tx) => {
    const have = (await tx.courseClass.findMany({ where: { storeId, productId }, orderBy: classOrder, select: { id: true } })).map((c) => c.id);
    const wanted = [...new Set(ids)].filter((id) => have.includes(id));
    for (const [sortOrder, id] of [...wanted, ...have.filter((id) => !wanted.includes(id))].entries()) await tx.courseClass.update({ where: { id }, data: { sortOrder } });
  });
}

/** Pedidos, espera e alunos de um curso: com algum, ele não deixa de ser curso nem é apagado */
export const liveEnrollments = (tx: Reader, storeId: string, productId: string) => tx.enrollment.count({ where: { storeId, productId, status: { in: LIVE_ENROLL_STATUS } } });
