import "server-only";
import { Prisma } from "@prisma/client";
import { visibleStoreWhere } from "./billing";
import { BOOKING_GONE_MESSAGE, timeBookingOn } from "./booking";
import { parseCourse, type ClassTime, type Course, type WhoBooks } from "./course";
import { openSessions, takenSeats } from "./courses-server";
import { db } from "./db";
import { EnrollError, inStore, isCustomer, limit, limitAnswers, NOT_FOUND, OfferChangedError, slotNow, validId, type Access, type Reader, type Tx } from "./enrollment-access";
import { ENROLL_REPLY_MAX, lessonCancelable, lessonUse, trialSeen, type EnrollStatus, type LessonStatus, type MonthUse, type TrialRequest } from "./enrollment";
import { checkChoices, planFor, studentProblem, type ChoiceContext, type ChoiceProblem, type DayTimes } from "./lesson-choices";
import { enrollmentContext, newTrialContext, offerLive, parseOffers, type LessonOffer } from "./lesson-context";
import type { LessonAsk, LessonWish } from "./lesson-input";
import { planText, type LessonChoice, type LessonPlan, type PlannedLesson } from "./lesson-plan";
import { availabilityText, countText, parseAvailability, parseLessonRules, type Availability, type LessonLimits, type TrialUse } from "./lesson-rules";
import { shortDate, suggestMessage } from "./lesson-text";
import { bookingOf } from "./orders";
import { parseSlot, slotDay, slotPassed } from "./preferred-slot";
import { storeZone, type StoreZone } from "./store-zone";
import { mobileForms } from "./utils";

/**
 * Marcar, sugerir, trocar e oferecer aulas (experimentais e pacote).
 * - toda gravação é com a loja travada (inStore) e com o contexto lido dentro da trava;
 * - aluno: qualquer motivo recusa. Escola: só `hard` recusa; o resto passa com `force`;
 * - várias aulas são tudo ou nada; erro com texto para a tela é EnrollError.
 */

export type { Access, ChoiceProblem };

/* ------------------------------ o que está gravado ------------------------------ */

export const agendaSelect = { state: true, offersServices: true, booking: true, openingHours: true, lessonRules: true, category: { select: { slug: true } } } satisfies Prisma.StoreSelect;
const rowSelect = {
  id: true, storeId: true, userId: true, tokenHash: true, classId: true, kind: true, status: true, courseName: true, studentName: true, guardianName: true, customerPhone: true,
  lessonsMonth: true, lessonMin: true, lessonsTotal: true, trialDays: true, missCounts: true,
  availability: true, perWeek: true, availabilityNote: true, professionalId: true, askedAt: true, offers: true, offersAt: true, storeRemindedAt: true,
  product: { select: { course: true } },
  class: { select: { days: true, start: true, end: true, startsOn: true } },
  lessons: { orderBy: [{ slot: "asc" }, { id: "asc" }], select: { id: true, slot: true, minutes: true, professionalId: true, professionalName: true, status: true, classId: true } },
  store: { select: { name: true, status: true, deletedAt: true, ...agendaSelect } },
} satisfies Prisma.EnrollmentSelect;
type Row = Prisma.EnrollmentGetPayload<{ select: typeof rowSelect }>;
type StoreAgenda = Prisma.StoreGetPayload<{ select: typeof agendaSelect }>;

export function agendaOf(s: StoreAgenda) {
  const booking = bookingOf(s);
  /** `on`: tem horário marcado e funcionamento cadastrado, então o aluno pode escolher */
  return { tz: storeZone(s.state), booking, on: timeBookingOn(booking, s.openingHours), rules: parseLessonRules(s.lessonRules), changeHours: booking.changeHours ?? null };
}
type Klass = ClassTime & { startsOn: string | null };
const classMinutes = (c: ClassTime) => c.end - c.start;

const NO_LESSONS = "Este curso não tem aulas para marcar.";
/** A matrícula com as contas dela feitas. Matrícula em turma não chega aqui */
function read(e: Row, now: Date) {
  const agenda = agendaOf(e.store);
  const today = slotDay(now, 0, agenda.tz);
  const use = lessonUse(e, agenda.rules, today);
  if (!use) return null;
  const klass = e.kind === "TRIAL" && e.classId ? e.class : null;
  const course = parseCourse(e.product?.course);
  return {
    ...agenda,
    ...use,
    today,
    klass,
    open: e.status === "NEW" || e.status === "CONFIRMED",
    minutes: klass ? classMinutes(klass) : (e.lessonMin ?? 60),
    // sem agenda aberta não há horário para o aluno escolher; curso apagado, a escola resolve
    whoBooks: ((klass || agenda.on) && course ? course.whoBooks : "SCHOOL") as WhoBooks,
  };
}
type State = NonNullable<ReturnType<typeof read>>;

async function byId(tx: Reader, id: string, now: Date): Promise<{ e: Row; s: State }> {
  const e = validId(id) ? await tx.enrollment.findUnique({ where: { id }, select: rowSelect }) : null;
  if (!e) throw new EnrollError(NOT_FOUND);
  const s = read(e, now);
  if (!s) throw new EnrollError(NO_LESSONS);
  return { e, s };
}
async function mine(a: Access, now: Date) {
  const r = await byId(db, a.id, now);
  if (!isCustomer(r.e, a.token, a.viewerId)) throw new EnrollError(NOT_FOUND);
  return r;
}
async function ours(tx: Reader, storeId: string, id: string, now: Date) {
  const r = await byId(tx, id, now);
  if (r.e.storeId !== storeId) throw new EnrollError(NOT_FOUND);
  return r;
}

/** Tudo para conferir e montar as aulas desta matrícula, lido agora */
async function contextOf(tx: Reader, { e, s }: { e: Row; s: State }, now: Date, exceptLessonId?: string, /** as datas que vão ser conferidas */ choices: readonly { slot: string }[] = []): Promise<ChoiceContext> {
  const c = await enrollmentContext(tx, e.id, { now, exceptLessonId, until: choices.map((x) => x.slot.slice(0, 10)).sort().at(-1) });
  return {
    ...c,
    minutes: s.minutes,
    sessions: s.klass && (await openSessions(tx, e.storeId, s.klass, s.tz, now, s.limits.daysAhead + 1)),
    taken: s.klass ? e.lessons.filter((l) => l.status !== "CANCELLED").map((l) => l.slot) : [],
  };
}
/** O que a pessoa quer agora por cima do que já estava combinado */
const wanting = (c: ChoiceContext, w: Partial<LessonWish> = {}): ChoiceContext => ({
  ...c,
  availability: w.availability ?? c.availability,
  perWeek: w.perWeek !== undefined ? w.perWeek : c.perWeek,
  pro: w.professionalId === undefined ? c.pro : c.pros.some((p) => p.id === w.professionalId) ? w.professionalId : null,
});
const names = (c: ChoiceContext) => (c.sessions ? [] : c.pros.map(({ id, name }) => ({ id, name })));

const write = async (tx: Tx, e: Pick<Row, "id" | "storeId">, classId: string | null, lessons: PlannedLesson[]) =>
  (await tx.courseLesson.createManyAndReturn({ data: lessons.map((l) => ({ ...l, storeId: e.storeId, enrollmentId: e.id, classId })), select: { id: true } })).map((l) => l.id);
/** Toque duplo: o horário que já está marcado nesta matrícula não é marcado de novo */
const notBooked = <T extends { slot: string }>(e: Row, list: readonly T[]) => list.filter((x) => !e.lessons.some((l) => l.status === "BOOKED" && l.slot === x.slot));
const NO_OFFERS = { offers: Prisma.DbNull, offersAt: null } as const;
const OPEN: EnrollStatus[] = ["NEW", "CONFIRMED"];
const MOVED = "Este pedido mudou enquanto você olhava. Atualize a página.";

/* ------------------------------ o que as telas leem ------------------------------ */

export type LessonRow = {
  id: string;
  slot: string;
  minutes: number;
  professionalId: string | null;
  professionalName: string | null;
  status: LessonStatus;
  /** dentro da turma: não troca de horário sozinha */
  inClass: boolean;
  canCancel: boolean;
  canMove: boolean;
};

/** As aulas de uma matrícula ou experimental. Entra em TrackedEnrollment.schedule e no snapshot, no lugar de `pack` */
export type Schedule = {
  whoBooks: WhoBooks;
  inClass: boolean;
  minutes: number;
  /** experimentais: "2 de 6 feitas" (null no pacote) */
  trial: TrialUse | null;
  /** último dia das experimentais (null = sem prazo, ou a primeira ainda não foi marcada) */
  until: string | null;
  /** pacote: este mês e os próximos que a agenda alcança ([] nas experimentais) */
  months: MonthUse[];
  /** quantas dá para marcar agora */
  toBook: number;
  /** "Ter e qui, 19:00", das próximas ("" = nenhuma) */
  text: string;
  /** em ordem de data, sem as desmarcadas */
  lessons: LessonRow[];
  availability: Availability[];
  perWeek: number | null;
  availabilityNote: string;
  /** ISO: o aluno disse quando pode e espera a escola (null = nada pendente) */
  askedAt: string | null;
  /** a escola já foi lembrada deste pedido */
  schoolReminded: boolean;
  /** horários que a escola mandou e que ainda não passaram */
  offers: LessonOffer[];
  changeHours: number | null;
  /** limites que valem para esta matrícula (packLimits no pacote), para a tela dizer "Até 2 aulas por semana" */
  limits: LessonLimits;
};
/** null = não tem aula individual nem experimental (matrícula em turma) */
export async function scheduleOf(enrollmentId: string, now = new Date()): Promise<Schedule | null> {
  const e = await db.enrollment.findUnique({ where: { id: enrollmentId }, select: rowSelect });
  const s = e && read(e, now);
  // pacote: as aulas aparecem depois de a escola confirmar a matrícula
  if (!e || !s || (!s.trial && e.status !== "CONFIRMED")) return null;
  const lessons = e.lessons.filter((l) => l.status !== "CANCELLED");
  const next = lessons.filter((l) => l.status === "BOOKED" && !slotPassed(parseSlot(l.slot)!, now, s.tz));
  const free = !cantBook(e, s);
  // a escola pode oferecer depois do prazo: vale o que ainda falta, e não toBook
  let offers = s.open && leftFor(s) ? parseOffers(e.offers).filter((o) => offerLive(o.slot, now, s.tz)) : [];
  if (offers.length) {
    // a que já foi ocupada por outra pessoa sai da lista
    const c = await contextOf(db, { e, s }, now, undefined, offers);
    offers = offers.filter((o) => !hardOf(checkChoices(c, [o]).problems));
  }
  return {
    whoBooks: s.whoBooks,
    inClass: s.klass !== null,
    minutes: s.minutes,
    trial: s.trial,
    until: s.until,
    months: s.months,
    toBook: s.toBook,
    text: planText(next),
    lessons: lessons.map(({ classId, ...l }) => {
      const canCancel = s.open && lessonCancelable(l, s.changeHours, now, s.tz);
      return { ...l, status: l.status as LessonStatus, inClass: classId !== null, canCancel, canMove: canCancel && free && classId === null };
    }),
    availability: parseAvailability(e.availability),
    perWeek: e.perWeek,
    availabilityNote: e.availabilityNote,
    askedAt: e.askedAt?.toISOString() ?? null,
    schoolReminded: e.storeRemindedAt !== null && (e.askedAt !== null || e.status === "NEW"),
    offers,
    changeHours: s.changeHours,
    limits: s.limits,
  };
}

/** As aulas de uma matrícula em uma linha, para o quadro da escola (null = matrícula em turma) */
export type BoardLessons = { /** null = pacote */ trial: TrialUse | null; /** quantas dá para marcar agora */ toBook: number; /** "Ter e qui, 19:00" */ text: string; /** a próxima aula */ next: string | null; until: string | null };
type BoardRow = Parameters<typeof lessonUse>[0];
export function boardLessons(e: BoardRow, { rules, tz }: Pick<ReturnType<typeof agendaOf>, "rules" | "tz">, now: Date): BoardLessons | null {
  const use = lessonUse(e, rules, slotDay(now, 0, tz));
  if (!use || (!use.trial && e.status !== "CONFIRMED")) return null;
  const next = e.lessons.filter((l) => l.status === "BOOKED" && !slotPassed(parseSlot(l.slot)!, now, tz));
  return { trial: use.trial, toBook: use.toBook, text: planText(next), next: next[0]?.slot ?? null, until: use.until };
}

/* ------------------------------ aluno ------------------------------ */

const SCHOOL_BOOKS = "Neste curso a escola marca as aulas. Diga quando você pode.";
const NO_AGENDA = "A escola não tem horários abertos no app agora. Diga quando você pode.";
/** Por que o aluno não marca sozinho agora (null = marca) */
function cantBook(e: Row, s: State): string | null {
  const gone = cantAsk(e);
  if (gone) return gone;
  if (s.klass) return null;
  if (!s.on) return NO_AGENDA;
  return s.whoBooks === "STUDENT" ? null : SCHOOL_BOOKS;
}
function cantAsk(e: Row): string | null {
  if (e.store.deletedAt) return "Esta escola não está mais no Vitraa.";
  if (e.store.status !== "ACTIVE") return "Esta escola não está disponível agora.";
  if (e.kind === "ENROLL" && (e.status === "NEW" || e.status === "WAITLIST")) return "As aulas podem ser marcadas depois que a escola confirmar a matrícula.";
  return e.status === "NEW" || e.status === "CONFIRMED" ? null : "Este pedido já foi encerrado.";
}
const refuse = (message: string | null) => {
  if (message) throw new EnrollError(message);
};
const hardOf = (problems: readonly ChoiceProblem[]) => problems.find((p) => p.issues.some((i) => i.hard));
/** Não sobra aula para tantas (null = cabe). O pacote é conferido mês a mês, em lessonIssues */
function tooMany(s: State, n: number): string | null {
  if (!s.trial || n <= s.toBook) return null;
  if (s.toBook) return `Falta marcar só ${countText(s.toBook, "aula", "aulas")}. Atualize a página.`;
  if (s.trial.left) return `O prazo das aulas experimentais acabou em ${s.until!.slice(8, 10)}/${s.until!.slice(5, 7)}. Fale com a escola.`;
  return s.trial.total === 1 ? "Sua aula experimental já foi marcada." : `As ${s.trial.total} aulas experimentais já foram marcadas.`;
}

/** Antes de pedir a experimental: o que a escola oferece, a sugestão pronta e os horários para trocar uma */
export type TrialPlan = {
  whoBooks: WhoBooks;
  inClass: boolean;
  /** quantas aulas grátis, de quantos minutos e em quantos dias */
  count: number;
  minutes: number;
  trialDays: number | null;
  /** os limites da escola (ctx.limits), para a tela dizer "Até 2 aulas por semana" */
  limits: LessonLimits;
  pros: { id: string; name: string }[];
  /**
   * A sugestão das que faltam além de `keep` (com 5 de 6 em `keep`, vem uma). null = não dá para escolher horário aqui,
   * só dizer quando pode: a escola marca, ou não tem horário marcado ligado, ou é na turma e falta o `classId`
   */
  plan: LessonPlan | null;
  /** onde cabe mais uma, somando `keep`; na turma, as próximas aulas dela */
  days: DayTimes[];
  /** devolver em sendTrial({ seen }): se a escola mudou as regras no meio, a resposta vem com changed: true */
  seen: string;
};
/** `classId`: experimental dentro da turma. `keep`: as outras aulas já escolhidas. null = curso fora do ar ou sem experimental */
export async function planTrial(slug: string, productId: string, o: { classId?: string | null; wish: LessonWish; keep?: LessonChoice[] }): Promise<TrialPlan | null> {
  const store = await db.store.findFirst({ where: { AND: [await visibleStoreWhere(), { slug }] }, select: { id: true, ...agendaSelect } });
  const product = store && (await db.product.findFirst({ where: { id: productId, storeId: store.id, available: true }, select: { id: true, course: true } }));
  const course = parseCourse(product?.course);
  if (!store || !product || !course?.trial) return null;
  const now = new Date();
  const agenda = agendaOf(store);
  const inClass = course.trialInClass;
  const klass = inClass && o.classId ? await db.courseClass.findFirst({ where: { id: o.classId, productId, storeId: store.id, open: true } }) : null;
  if (inClass && o.classId) refuse(!klass ? "Esta turma não recebe aluno novo agora. Escolha outra." : klass.seats <= ((await takenSeats(db, [klass.id])).get(klass.id) ?? 0) ? CLASS_FULL : null);
  const whoBooks: WhoBooks = inClass || agenda.on ? course.whoBooks : "SCHOOL";
  const base = { whoBooks, inClass, count: course.trialLessons, minutes: klass ? classMinutes(klass) : course.lessonMin, trialDays: course.trialDays, limits: agenda.rules, seen: trialSeen(course) };
  if (inClass ? !klass : whoBooks === "SCHOOL") return { ...base, pros: agenda.booking.pros.map(({ id, name }) => ({ id, name })), plan: null, days: [] };
  const c = wanting(await newContext(db, store.id, course, klass, null, now), o.wish);
  return { ...base, pros: names(c), ...planFor(c, course.trialLessons, o.keep ?? []) };
}

const CLASS_FULL = "Esta turma está cheia. Escolha outra para a aula experimental.";
/** Para quem ainda não pediu */
async function newContext(tx: Reader, storeId: string, course: Course, klass: Klass | null, person: Parameters<typeof newTrialContext>[3], now: Date): Promise<ChoiceContext> {
  const c = await newTrialContext(tx, storeId, course, person, { now });
  return { ...c, minutes: klass ? classMinutes(klass) : course.lessonMin, sessions: klass && (await openSessions(tx, storeId, klass, c.tz, now, c.limits.daysAhead + 1)), taken: [] };
}

/** pedidos de experimental com aula por fazer, por WhatsApp ou conta: cabe uma família, e uma pessoa só não enche a agenda */
const MAX_OPEN_TRIALS = 3;
/** Só onde a escola não confere um por um. Sem olhar o nome do aluno, que qualquer um troca. `except`: o pedido que está marcando */
async function tooManyTrials(tx: Reader, storeId: string, who: { phone: string; userId: string | null }, tz: StoreZone, now: Date, except?: string): Promise<string | null> {
  const open = await tx.enrollment.count({
    where: {
      storeId,
      kind: "TRIAL",
      ...(except ? { id: { not: except } } : {}),
      OR: [{ customerPhone: { in: [who.phone, ...mobileForms(who.phone)] } }, ...(who.userId ? [{ userId: who.userId }] : [])],
      // dentro da turma não ocupa a agenda
      lessons: { some: { status: "BOOKED", classId: null, slot: { gt: slotNow(now, tz) } } },
    },
  });
  return open >= MAX_OPEN_TRIALS ? `Você já tem ${MAX_OPEN_TRIALS} pedidos de aula experimental nesta escola. Para marcar mais, fale com ela pelo WhatsApp.` : null;
}

type TrialOffer = { store: StoreAgenda & { id: string }; course: Course; klass: (Klass & { id: string }) | null; seatsLeft: number };
/**
 * O pedido de experimentais, já dentro da trava: as aulas prontas para gravar, ou quando o aluno pode, esperando a
 * escola. As regras do curso (quantas, prazo, falta) ficam congeladas no pedido.
 */
export async function placeTrial(tx: Tx, { store, course, klass, seatsLeft }: TrialOffer, i: TrialRequest, userId: string | null, now = new Date()) {
  if (!course.trial) throw new EnrollError("Este curso não tem aula experimental pelo app.");
  if (klass && seatsLeft <= 0) throw new EnrollError(CLASS_FULL);
  const agenda = agendaOf(store);
  const byStudent = klass !== null || (course.whoBooks === "STUDENT" && agenda.on);
  if ((i.seen !== undefined && i.seen !== trialSeen(course)) || i.lessons.length > course.trialLessons) throw new OfferChangedError();
  const frozen = { lessonsTotal: course.trialLessons, trialDays: course.trialDays, missCounts: course.trialMissCounts, lessonMin: klass ? classMinutes(klass) : course.lessonMin };
  if (!i.lessons.length) {
    const pro = agenda.booking.pros.find((p) => p.id === i.professionalId);
    return { ...frozen, status: "NEW", askedAt: now, availability: i.availability, perWeek: i.perWeek, professionalId: pro?.id ?? null, professionalName: pro?.name ?? null };
  }
  if (!byStudent) throw course.whoBooks === "STUDENT" ? new EnrollError(NO_AGENDA) : new OfferChangedError();
  const c = await newContext(tx, store.id, course, klass, { name: i.studentName, phone: i.phone, userId }, now);
  const r = checkChoices(c, i.lessons);
  refuse(studentProblem(c, r));
  const alone = course.whoBooks === "STUDENT" && agenda.on && agenda.booking.auto;
  if (alone && !klass) refuse(await tooManyTrials(tx, store.id, { phone: i.phone, userId }, agenda.tz, now));
  return { ...frozen, status: alone ? "CONFIRMED" : "NEW", lessons: { createMany: { data: r.lessons.map((l) => ({ ...l, storeId: store.id, classId: klass?.id ?? null })) } } };
}

/** `plan`: as que faltam além de `keep`. `toBook`: quantas dá para marcar agora, contando `keep` */
export type MyPlan = { plan: LessonPlan; days: DayTimes[]; pros: { id: string; name: string }[]; toBook: number; minutes: number };
/** A aula que vai ser trocada, se ainda dá */
function movable(e: Row, lessonId: string) {
  const l = e.lessons.find((x) => x.id === lessonId);
  if (!l) throw new EnrollError("Aula não encontrada. Atualize a página.");
  if (l.classId) throw new EnrollError("Esta aula é dentro da turma. Desmarque e escolha outra aula dela.");
  if (l.status !== "BOOKED") throw new EnrollError("Esta aula não pode mais ser trocada.");
  return l;
}
function inTime(l: Row["lessons"][number], s: State, now: Date) {
  if (!s.changeHours) throw new EnrollError("Para trocar o horário, fale com a escola.");
  if (!lessonCancelable(l, s.changeHours, now, s.tz)) throw new EnrollError(`O prazo para trocar é até ${s.changeHours} horas antes. Fale com a escola.`);
}
/** Grava o horário novo. Os lembretes do horário antigo não valem para ele */
async function relocate(tx: Tx, l: Row["lessons"][number], to: PlannedLesson) {
  const r = await tx.courseLesson.updateMany({
    where: { id: l.id, status: "BOOKED", slot: l.slot },
    data: { slot: to.slot, professionalId: to.professionalId, professionalName: to.professionalName, dayRemindedAt: null, hourRemindedAt: null },
  });
  if (!r.count) throw new EnrollError("Esta aula mudou enquanto você olhava. Atualize a página.");
}
const samePlace = (l: Row["lessons"][number], to: LessonChoice) => l.slot === to.slot && (to.professionalId === null || to.professionalId === l.professionalId);

/** "Montar minhas aulas" numa matrícula que já existe. `movingId`: trocar esta aula (toBook = 1) */
export async function planMine(a: Access, o: { wish: LessonWish; keep?: LessonChoice[]; movingId?: string }): Promise<MyPlan> {
  const now = new Date();
  const r = await mine(a, now);
  refuse(cantBook(r.e, r.s));
  const moving = o.movingId ? movable(r.e, o.movingId) : null;
  if (moving) inTime(moving, r.s, now);
  const c = wanting(await contextOf(db, r, now, moving?.id), o.wish);
  const toBook = moving ? 1 : r.s.toBook;
  return { ...planFor(moving ? { ...c, avoid: [moving.slot] } : c, toBook, moving ? [] : (o.keep ?? [])), pros: names(c), toBook, minutes: moving?.minutes ?? r.s.minutes };
}
/** Marca todas ou nenhuma. Só quando o curso deixa o aluno marcar */
export async function bookMine(a: Access, lessons: LessonChoice[]): Promise<{ ids: string[] }> {
  const { e: seen } = await mine(a, new Date());
  return inStore(seen.storeId, async (tx) => {
    // de novo dentro da trava: a escola pode ter encerrado, ou outra aba ter marcado a última
    const now = new Date();
    const r = await byId(tx, seen.id, now);
    refuse(cantBook(r.e, r.s));
    const fresh = notBooked(r.e, lessons);
    if (!fresh.length) return { ids: [] };
    refuse(tooMany(r.s, fresh.length));
    const c = await contextOf(tx, r, now);
    const checked = checkChoices(c, fresh);
    refuse(studentProblem(c, checked));
    // pedido que a escola ainda não olhou: marcar por aqui vale o mesmo limite de pedir com o horário
    if (r.s.trial && !r.s.klass && r.e.status === "NEW" && r.s.booking.auto) refuse(await tooManyTrials(tx, r.e.storeId, { phone: r.e.customerPhone, userId: r.e.userId }, r.s.tz, now, r.e.id));
    return { ids: await write(tx, r.e, r.s.klass && r.e.classId, checked.lessons) };
  });
}
/** Troca o horário de uma aula, no prazo da escola; zera os lembretes dela */
export async function moveMine(a: Access, lessonId: string, to: LessonChoice): Promise<{ changed: boolean }> {
  const { e: seen } = await mine(a, new Date());
  return inStore(seen.storeId, async (tx) => {
    const now = new Date();
    const r = await byId(tx, seen.id, now);
    const l = movable(r.e, lessonId);
    if (samePlace(l, to)) return { changed: false };
    refuse(cantBook(r.e, r.s));
    inTime(l, r.s, now);
    const c = { ...(await contextOf(tx, r, now, l.id)), minutes: l.minutes };
    const checked = checkChoices(c, [to]);
    refuse(studentProblem(c, checked));
    await relocate(tx, l, checked.lessons[0]);
    return { changed: true };
  });
}
/** cada pedido avisa a escola */
const ASKS_PER_HOUR = 6;
/** Diz quando pode e espera a escola. Pedir de novo troca o pedido anterior e apaga as opções */
export async function askSchool(a: Access, ask: LessonAsk): Promise<{ changed: boolean }> {
  const { e: seen } = await mine(a, new Date());
  await limit(`enroll-ask:${seen.id}`, ASKS_PER_HOUR, 3600);
  return inStore(seen.storeId, async (tx) => {
    const { e, s } = await byId(tx, seen.id, new Date());
    refuse(cantAsk(e) ?? (s.toBook ? null : tooMany(s, 1)) ?? (s.toBook ? null : "As aulas do seu pacote já foram marcadas."));
    const pro = s.booking.pros.find((p) => p.id === ask.professionalId);
    const same = e.askedAt && e.perWeek === ask.perWeek && e.availabilityNote === ask.note && e.professionalId === (pro?.id ?? null) && JSON.stringify(parseAvailability(e.availability)) === JSON.stringify(ask.availability);
    if (same) return { changed: false };
    await tx.enrollment.update({
      where: { id: e.id },
      data: { availability: ask.availability, perWeek: ask.perWeek, availabilityNote: ask.note, professionalId: pro?.id ?? null, professionalName: pro?.name ?? null, askedAt: new Date(), storeRemindedAt: null, ...NO_OFFERS },
    });
    return { changed: true };
  });
}
/** a escola pode ter oferecido fora da grade da agenda: aqui a grade não conta */
const offerProblem = (c: ChoiceContext, r: ReturnType<typeof checkChoices>) => studentProblem({ ...c, sessions: c.sessions ?? [] }, r);
/** Escolhe entre as opções que a escola mandou: de uma até as que faltam */
export async function pickOffers(a: Access, slots: string[]): Promise<{ ids: string[] }> {
  const { e: seen } = await mine(a, new Date());
  return inStore(seen.storeId, async (tx) => {
    const now = new Date();
    const r = await byId(tx, seen.id, now);
    const { e, s } = r;
    refuse(cantAsk(e));
    const wanted = notBooked(e, [...new Set(slots)].map((slot) => ({ slot })));
    if (!wanted.length) return { ids: [] };
    const offers = parseOffers(e.offers);
    const picked = wanted.flatMap((w) => offers.find((o) => o.slot === w.slot) ?? []);
    if (picked.length < wanted.length) throw new EnrollError("A escola mudou os horários. Atualize a página.");
    if (picked.some((o) => !offerLive(o.slot, now, s.tz))) throw new EnrollError(BOOKING_GONE_MESSAGE);
    refuse(picked.length > leftFor(s) ? (tooMany(s, picked.length) ?? "As aulas do seu pacote já foram marcadas.") : null);
    const c = await contextOf(tx, r, now, undefined, picked);
    // a escola ofereceu cada um sabendo dos limites; juntos, eles valem de novo
    const known = new Map(picked.map((o) => [o.slot, new Set(checkChoices(c, [o]).problems.flatMap((p) => p.issues.filter((i) => !i.hard).map((i) => i.code)))]));
    const checked = checkChoices(c, picked);
    const problems = checked.problems.map((p) => ({ ...p, issues: p.issues.filter((i) => !known.get(p.slot)!.has(i.code)) })).filter((p) => p.issues.length);
    if (problems.length) throw new EnrollError(offerProblem(c, { lessons: checked.lessons, problems })!);
    const ids = await write(tx, e, s.klass && e.classId, checked.lessons);
    // quem marca é a escola e ainda faltam aulas: o que ele já disse volta para ela, sem pedir de novo
    const rest = s.whoBooks === "SCHOOL" && s.toBook > ids.length && parseAvailability(e.availability).length > 0;
    // a escola já disse sim a estes horários: o pedido novo fica confirmado
    const done = await tx.enrollment.updateMany({ where: { id: e.id, status: { in: OPEN } }, data: { status: "CONFIRMED", askedAt: rest ? now : null, ...(rest ? { storeRemindedAt: null } : {}), ...NO_OFFERS } });
    if (!done.count) throw new EnrollError("A escola acabou de responder. Atualize a página.");
    return { ids };
  });
}

/* ------------------------------ escola ------------------------------ */

export type Suggestion = {
  /** com o motivo de cada data que não coube (plan.skipped e plan.short) */
  plan: LessonPlan;
  /** onde cabe mais uma, somando `keep`, nos dias em que o aluno pode. Para ver todos: wish: { availability: [] } */
  days: DayTimes[];
  toBook: number;
  minutes: number;
  pros: { id: string; name: string }[];
  availability: Availability[];
  /** "Ter e qui à noite" */
  availabilityText: string;
  perWeek: number | null;
  note: string;
  /** conversa pronta com a sugestão, para o WhatsApp */
  message: string;
};
const CLOSED = "Este pedido já foi encerrado. Atualize a página.";
/** A escola pode marcar depois do prazo (com aviso), mas não mais aulas do que as combinadas */
const leftFor = (s: State) => (!s.open ? 0 : s.trial ? s.trial.left : s.toBook);

/** A sugestão pronta para o professor. Sem `wish`, usa o que o aluno disse */
export async function suggest(storeId: string, enrollmentId: string, o: { wish?: Partial<LessonWish>; keep?: LessonChoice[]; movingId?: string } = {}): Promise<Suggestion> {
  const now = new Date();
  const r = await ours(db, storeId, enrollmentId, now);
  const { e, s } = r;
  if (!s.open) throw new EnrollError(CLOSED);
  const moving = o.movingId ? movable(e, o.movingId) : null;
  const c = wanting(await contextOf(db, r, now, moving?.id), o.wish);
  const toBook = moving ? 1 : leftFor(s);
  const keep = moving ? [] : (o.keep ?? []);
  const own = moving && { ...c, minutes: moving.minutes };
  // o professor ficou ocupado: a mesma hora com outro é a troca que menos mexe com o aluno
  const stuck = own && hardOf(checkChoices(own, [moving]).problems);
  const p = planFor(own ? { ...own, avoid: stuck ? [] : [moving.slot] } : c, toBook, keep);
  const all = [...keep.map((k) => ({ slot: k.slot, professionalName: c.pros.find((x) => x.id === k.professionalId)?.name ?? null })), ...p.plan.lessons].sort((x, y) => x.slot.localeCompare(y.slot));
  const availability = parseAvailability(e.availability);
  return {
    ...p,
    toBook,
    minutes: moving?.minutes ?? s.minutes,
    pros: names(c),
    availability,
    availabilityText: availability.length ? availabilityText(availability) : "",
    perWeek: e.perWeek,
    note: e.availabilityNote,
    message: suggestMessage({ name: e.guardianName || e.studentName, storeName: e.store.name, courseName: e.courseName, trial: e.kind === "TRIAL", lessons: all }),
  };
}

export type SchoolBooked = { ok: true; ids: string[] } | { ok: false; problems: ChoiceProblem[] };
/** por hora e por aluno: dá para trocar um plano inteiro, aula por aula */
const LESSON_ANSWERS = 40;
/** "Confirmar as 6": marca todas ou nenhuma, confirma o pedido novo e limpa askedAt e as opções */
export async function confirmLessons(
  storeId: string,
  enrollmentId: string,
  { lessons, force, reply, askedAt }: { lessons: LessonChoice[]; force: boolean; reply: string; /** o pedido que a escola estava vendo (BoardEnrollment.askedAt); ausente = não confere */ askedAt?: string | null },
): Promise<SchoolBooked> {
  await ours(db, storeId, enrollmentId, new Date());
  await limitAnswers(storeId, enrollmentId, LESSON_ANSWERS, "lesson-answer");
  return inStore(storeId, async (tx) => {
    const now = new Date();
    const r = await ours(tx, storeId, enrollmentId, now);
    const { e, s } = r;
    if (!s.open) throw new EnrollError(MOVED);
    // a sugestão na tela foi montada com o que ele tinha dito antes
    if (askedAt !== undefined && e.askedAt && e.askedAt.toISOString() !== askedAt) throw new EnrollError(`${e.studentName.trim().split(/\s+/)[0]} acabou de mudar quando pode. Confira a sugestão nova.`);
    const fresh = notBooked(e, lessons);
    if (s.trial && fresh.length > s.trial.left) throw new EnrollError(s.trial.left ? `Falta marcar só ${countText(s.trial.left, "aula", "aulas")}. Atualize a página.` : "As aulas experimentais já foram todas marcadas.");
    const checked = fresh.length ? checkChoices(await contextOf(tx, r, now, undefined, fresh), fresh) : { lessons: [], problems: [] };
    if (hardOf(checked.problems) || (checked.problems.length && !force)) return { ok: false as const, problems: checked.problems };
    // nada novo e nada para responder: o mesmo toque de novo
    if (!fresh.length && e.status === "CONFIRMED") return { ok: true as const, ids: [] };
    const ids = fresh.length ? await write(tx, e, s.klass && e.classId, checked.lessons) : [];
    const say = reply.trim().slice(0, ENROLL_REPLY_MAX);
    const done = await tx.enrollment.updateMany({
      where: { id: e.id, storeId, status: { in: OPEN } },
      data: { status: "CONFIRMED", answeredAt: now, askedAt: null, ...NO_OFFERS, ...(say || e.status === "NEW" ? { reply: say } : {}) },
    });
    if (!done.count) throw new EnrollError(MOVED);
    // o pedido novo podia já ter aulas escolhidas pelo aluno: todas ficam confirmadas agora
    const before = e.status === "NEW" ? e.lessons.filter((l) => l.status === "BOOKED").map((l) => l.id) : [];
    return { ok: true as const, ids: [...before, ...ids] };
  });
}
export async function moveLesson(storeId: string, lessonId: string, to: LessonChoice, force: boolean): Promise<SchoolBooked & { enrollmentId: string }> {
  const seen = validId(lessonId) ? await db.courseLesson.findFirst({ where: { id: lessonId, storeId }, select: { enrollmentId: true } }) : null;
  if (!seen) throw new EnrollError("Aula não encontrada. Atualize a página.");
  const { enrollmentId } = seen;
  await limitAnswers(storeId, enrollmentId, LESSON_ANSWERS, "lesson-answer");
  return inStore(storeId, async (tx) => {
    const now = new Date();
    const r = await ours(tx, storeId, enrollmentId, now);
    if (!r.s.open) throw new EnrollError(CLOSED);
    const l = movable(r.e, lessonId);
    if (to.professionalId !== null && samePlace(l, to)) return { ok: true as const, ids: [], enrollmentId };
    const c = { ...(await contextOf(tx, r, now, l.id, [to])), minutes: l.minutes };
    // a mesma hora com qualquer professor: só muda se o de agora ficou ocupado
    if (samePlace(l, to) && !hardOf(checkChoices(c, [l]).problems)) return { ok: true as const, ids: [], enrollmentId };
    const { lessons, problems } = checkChoices(c, [to]);
    if (hardOf(problems) || (problems.length && !force)) return { ok: false as const, problems, enrollmentId };
    await relocate(tx, l, lessons[0]);
    return { ok: true as const, ids: [l.id], enrollmentId };
  });
}
/** Manda de 1 a 5 horários para o aluno escolher. Não ocupam a agenda: são conferidos de novo quando ele toca */
export async function sendOffers(storeId: string, enrollmentId: string, lessons: LessonChoice[], reply: string): Promise<{ sent: number }> {
  await ours(db, storeId, enrollmentId, new Date());
  await limitAnswers(storeId, enrollmentId, LESSON_ANSWERS, "lesson-answer");
  return inStore(storeId, async (tx) => {
    const now = new Date();
    const r = await ours(tx, storeId, enrollmentId, now);
    const { e, s } = r;
    if (!s.open) throw new EnrollError(CLOSED);
    if (e.kind === "ENROLL" && e.status !== "CONFIRMED") throw new EnrollError("Confirme a matrícula antes de mandar os horários.");
    if (!leftFor(s)) throw new EnrollError("Não falta nenhuma aula para marcar.");
    const c = await contextOf(tx, r, now, undefined, lessons);
    // são opções, não um plano: cada uma é conferida sozinha
    const offers = lessons.map((x) => {
      const one = checkChoices(c, [x]);
      const hard = hardOf(one.problems);
      const no = hard ? hard.issues.find((i) => i.hard)!.text : offerLive(x.slot, now, s.tz) ? null : "Está em cima da hora para o aluno escolher.";
      if (no) throw new EnrollError(`${shortDate(x.slot.slice(0, 10))}, ${x.slot.slice(11)}: ${no}`);
      const { slot, professionalId, professionalName } = one.lessons[0];
      return { slot, professionalId, professionalName };
    });
    const say = reply.trim().slice(0, ENROLL_REPLY_MAX);
    // a vez agora é do aluno
    await tx.enrollment.update({ where: { id: e.id }, data: { offers, offersAt: now, askedAt: null, answeredAt: now, ...(say || e.status === "NEW" ? { reply: say } : {}) } });
    return { sent: offers.length };
  });
}
