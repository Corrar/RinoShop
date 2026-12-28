import "server-only";
import { Prisma } from "@prisma/client";
import { BOOKING_LEAD_MINUTES, busyPros, toMinutes, type Booking } from "./booking";
import { busyBlocks } from "./booking-server";
import { weeklyBusy } from "./agenda-fixed";
import { diffDays, windowOf } from "./calendar-grid";
import type { Course } from "./course";
import { db } from "./db";
import { samePerson, SEAT_ENROLL_STATUS } from "./enrollment";
import type { PlanInput } from "./lesson-plan";
import { MAX_DAYS_AHEAD, packLimits, parseAvailability, parseLessonRules, weekStart, type Availability, type LessonAt, type LessonRules } from "./lesson-rules";
import { bookingOf } from "./orders";
import { parseSlot, slotDay } from "./preferred-slot";
import { slotInstant } from "./scheduled-order";
import { storeZone, type StoreZone } from "./store-zone";
import { mobileForms } from "./utils";

/**
 * Junta do banco o que lesson-rules.ts e lesson-plan.ts precisam para conferir e montar aulas. Leitura pura: quem
 * grava chama dentro da trava da loja (withStore) e com o `tx`, para a conta valer até gravar.
 */

type Reader = Prisma.TransactionClient | typeof db;

export type LessonPerson = { name: string; phone: string; userId: string | null };
/** Pronto para lessonIssues(want, ctx) e, com `count`, para planLessons({ ...ctx, count }) */
export type LoadedContext = Omit<PlanInput, "count" | "availability" | "perWeek" | "pro"> & {
  storeId: string;
  /** como a escola salvou; `limits` já vem ajustado ao pacote */
  rules: LessonRules;
  booking: Booking;
  availability: Availability[];
  perWeek: number | null;
  /** professor que o aluno pediu, se ainda está na agenda */
  pro: string | null;
};
type Ask = {
  person: LessonPerson | null;
  minutes: number;
  trial: boolean;
  pack: PlanInput["pack"];
  availability?: Availability[];
  perWeek?: number | null;
  pro?: string | null;
};
type Options = {
  /** a aula que está sendo trocada não atrapalha ela mesma */
  exceptLessonId?: string;
  now?: Date;
  /** até que dia conferir, quando a escola escolhe uma data além de `daysAhead` */
  until?: string;
};

async function load(tx: Reader, storeId: string, ask: Ask, { exceptLessonId, now = new Date(), until }: Options): Promise<LoadedContext> {
  // em fila: dentro de uma transação as consultas dividem a mesma conexão
  const store = await tx.store.findUniqueOrThrow({ where: { id: storeId }, select: { state: true, openingHours: true, offersServices: true, booking: true, lessonRules: true, category: { select: { slug: true } } } });
  const tz = storeZone(store.state);
  const today = slotDay(now, 0, tz);
  const booking = bookingOf(store);
  const rules = parseLessonRules(store.lessonRules);
  const limits = ask.pack?.perMonth ? packLimits(rules, ask.pack.perMonth) : rules;

  const p = ask.person;
  const same = p
    ? (
        await tx.enrollment.findMany({
          where: { storeId, OR: [{ customerPhone: { in: [p.phone, ...mobileForms(p.phone)] } }, ...(p.userId ? [{ userId: p.userId }] : [])] },
          select: { id: true, studentName: true, kind: true, status: true, class: { select: { days: true, start: true, end: true, startsOn: true } } },
        })
      ).filter((e) => samePerson(e.studentName, p.name))
    : [];
  const mine = new Set(same.map((e) => e.id));

  // do aluno, todas (prazo e mês contam do começo); das outras, só o que ainda pesa numa semana aberta
  const rows = await tx.courseLesson.findMany({
    where: { storeId, status: { not: "CANCELLED" }, OR: [{ slot: { gte: weekStart(today) } }, { enrollmentId: { in: [...mine] } }], ...(exceptLessonId ? { id: { not: exceptLessonId } } : {}) },
    orderBy: [{ slot: "asc" }, { id: "asc" }],
    select: { id: true, enrollmentId: true, slot: true, minutes: true, classId: true, professionalId: true, professionalName: true, enrollment: { select: { kind: true } } },
  });
  // bloqueio, horário fixo e turma só existem nos dias abertos aqui: a data escolhida precisa estar entre eles
  const span = 1 + Math.max(limits.daysAhead, until ? Math.min(MAX_DAYS_AHEAD, diffDays(today, until)) : 0);
  const days = windowOf(today, span);
  const lessons: LessonAt[] = [];
  const own: PlanInput["own"] = same
    .filter((e) => e.kind === "ENROLL" && e.class && SEAT_ENROLL_STATUS.some((s) => s === e.status))
    .flatMap((e) => weeklyBusy([{ ...e.class!, proId: null, endsOn: null }], days))
    .map(({ day, start, end }) => ({ day, start, end }));
  for (const l of rows) {
    const s = parseSlot(l.slot);
    if (s?.time === undefined) continue;
    const start = toMinutes(s.time);
    const at = { day: s.day, start, end: start + l.minutes };
    if (l.classId === null) lessons.push({ id: l.id, enrollmentId: l.enrollmentId, ...at, pros: busyPros(l.professionalId, l.professionalName, booking.pros), trial: l.enrollment.kind === "TRIAL", mine: mine.has(l.enrollmentId) });
    else if (mine.has(l.enrollmentId)) own.push(at);
  }
  return {
    storeId,
    rules,
    booking,
    now,
    tz,
    openingHours: store.openingHours,
    pros: booking.pros,
    step: booking.step,
    limits,
    busy: await busyBlocks(tx, storeId, now, tz, { lessonId: exceptLessonId, days: span }),
    own,
    lessons,
    minutes: ask.minutes,
    trial: ask.trial,
    pack: ask.pack,
    availability: ask.availability ?? [],
    perWeek: ask.perWeek ?? null,
    pro: booking.pros.some((x) => x.id === ask.pro) ? ask.pro! : null,
  };
}

/** Experimental individual ainda por pedir. `person` null = só olhando os horários */
export const newTrialContext = (tx: Reader, storeId: string, course: Course, person: LessonPerson | null, options: Options = {}) =>
  load(tx, storeId, { person, minutes: course.lessonMin, trial: true, pack: { id: "", trialDays: course.trialDays, perMonth: null } }, options);

/** Matrícula ou experimental que já existe, com o que foi combinado nela */
export async function enrollmentContext(tx: Reader, enrollmentId: string, options: Options = {}): Promise<LoadedContext> {
  const e = await tx.enrollment.findUniqueOrThrow({
    where: { id: enrollmentId },
    select: { storeId: true, kind: true, studentName: true, customerPhone: true, userId: true, lessonMin: true, lessonsMonth: true, trialDays: true, availability: true, perWeek: true, professionalId: true },
  });
  const trial = e.kind === "TRIAL";
  return load(
    tx,
    e.storeId,
    {
      person: { name: e.studentName, phone: e.customerPhone, userId: e.userId },
      minutes: e.lessonMin ?? 60,
      trial,
      pack: { id: enrollmentId, trialDays: trial ? e.trialDays : null, perMonth: trial ? null : e.lessonsMonth },
      availability: parseAvailability(e.availability),
      perWeek: e.perWeek,
      pro: e.professionalId,
    },
    options,
  );
}

/** Horário mandado pela escola para o aluno escolher (Enrollment.offers) */
export type LessonOffer = { slot: string; professionalId: string | null; professionalName: string | null };
export const MAX_OFFERS = 5;
export function parseOffers(v: unknown): LessonOffer[] {
  if (!Array.isArray(v)) return [];
  const text = (x: unknown) => (typeof x === "string" ? x : null);
  return v
    .filter((o) => o && typeof o === "object" && parseSlot(text(o.slot))?.time !== undefined)
    .slice(0, MAX_OFFERS)
    .map((o) => ({ slot: o.slot, professionalId: text(o.professionalId), professionalName: text(o.professionalName) }));
}

/** Ainda dá para escolher? Em cima da hora ninguém chega a tempo, nem o professor fica sabendo */
export const offerLive = (slot: string, now: Date, tz: StoreZone): boolean => {
  const at = slotInstant(slot, tz);
  return at !== null && at.getTime() - now.getTime() >= BOOKING_LEAD_MINUTES * 60_000;
};

/** Quando o aluno pode é dado pessoal: vai junto em todo update que recusa, cancela ou encerra o pedido */
export const FORGET_SCHEDULE = { availability: Prisma.DbNull, perWeek: null, availabilityNote: "", askedAt: null, offers: Prisma.DbNull, offersAt: null, holdUntil: null } satisfies Prisma.EnrollmentUncheckedUpdateManyInput;
