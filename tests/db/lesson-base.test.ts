/** A base das aulas que se organizam sozinhas: horários fixos e turmas ocupam a agenda, e o que o banco entrega para conferir e montar aulas. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { busyBlocks } from "@/lib/booking-server";
import { parseCourse } from "@/lib/course";
import { seatsUsed, takenSeats } from "@/lib/courses-server";
import { enrollmentContext, FORGET_SCHEDULE, newTrialContext, parseOffers } from "@/lib/lesson-context";
import { planLessons } from "@/lib/lesson-plan";
import { lessonIssues } from "@/lib/lesson-rules";

const TAG = `aulas-${randomUUID().slice(0, 8)}`;
// segunda, 28/12/2026, 10:00 na loja (MS, UTC-4)
const NOW = new Date("2026-12-28T10:00:00-04:00");
const MS = "America/Campo_Grande";
const HOURS = JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [["08:00", "21:00"]]])));
const BIA = { id: "bia", name: "Bia", days: [1, 2, 3, 4, 5] };
const LEO = { id: "leo", name: "Leo", days: [2, 4] };
const BOOKING = { mode: "TIME", step: 30, pros: [BIA, LEO] };
const COURSE = parseCourse({ format: "FLEX", trial: true, trialLessons: 6, trialDays: 30, lessonMin: 60, lessonsMonth: 12 })!;
let [storeId, ownerId, productId] = ["", "", ""];
let n = 0;

const enroll = (data: Partial<Prisma.EnrollmentUncheckedCreateInput> = {}) =>
  db.enrollment.create({ data: { storeId, productId, kind: "TRIAL", status: "CONFIRMED", tokenHash: "x", idemKey: `${TAG}-${++n}`, courseName: "Conversação", studentName: "Ana Exemplo", customerPhone: "67990000000", lessonMin: 60, ...data }, select: { id: true } }).then((e) => e.id);
const lesson = (enrollmentId: string, slot: string, data: Partial<Prisma.CourseLessonUncheckedCreateInput> = {}) =>
  db.courseLesson.create({ data: { storeId, enrollmentId, slot, minutes: 60, professionalId: "bia", professionalName: "Bia", ...data }, select: { id: true } }).then((l) => l.id);
const klass = async (data: Partial<Prisma.CourseClassUncheckedCreateInput> = {}) =>
  // só curso por turmas tem turma
  (await db.product.update({ where: { id: productId }, data: { course: { ...COURSE, format: "CLASS" } } })) &&
  db.courseClass.create({ data: { storeId, productId, name: "Básico", days: [2, 4], start: 1140, end: 1200, seats: 4, teacher: "bia", ...data }, select: { id: true } }).then((c) => c.id);

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: category.id, name: "Escola Exemplo", state: "MS", offersServices: true, openingHours: HOURS, booking: BOOKING }, select: { id: true } })).id;
  productId = (await db.product.create({ data: { storeId, name: "Conversação", section: "Cursos", price: 25000, course: COURSE }, select: { id: true } })).id;
});
afterEach(async () => {
  await db.enrollment.deleteMany({ where: { storeId } });
  await db.courseClass.deleteMany({ where: { storeId } });
  await db.agendaWeekly.deleteMany({ where: { storeId } });
  await db.store.update({ where: { id: storeId }, data: { lessonRules: {}, booking: BOOKING } });
  await db.product.update({ where: { id: productId }, data: { course: COURSE } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("a agenda sabe do que se repete", () => {
  it("horário fixo e turma ocupam, dentro do começo e do fim, até onde se marca", async () => {
    await db.agendaWeekly.create({ data: { storeId, proId: null, days: [1], start: 480, end: 540, endsOn: "2027-01-04" } });
    await db.agendaWeekly.create({ data: { storeId, proId: "leo", days: [1], start: 480, end: 540, endsOn: "2026-12-27" } });
    await klass({ startsOn: "2027-01-05" });
    await klass({ teacher: "Outra pessoa" });
    const at = (b: { day: string; pro: string | null }) => `${b.day} ${b.pro}`;
    expect((await busyBlocks(db, storeId, NOW, MS, { days: 15 })).map(at)).toEqual(["2026-12-28 null", "2027-01-04 null", "2027-01-05 bia", "2027-01-07 bia"]);
    // sem dizer quantos dias: até o último que o cliente consegue marcar (60 à frente, 26/02)
    expect((await busyBlocks(db, storeId, NOW, MS)).map(at).at(-1)).toBe("2027-02-25 bia");
    expect((await busyBlocks(db, storeId, NOW, MS, { days: 31 })).map(at).at(-1)).toBe("2027-01-26 bia");
  });
  it("sem professores na agenda, a turma ocupa a escola; turma de curso que virou horário livre não ocupa ninguém", async () => {
    await klass({ teacher: "", days: [2] });
    await db.store.update({ where: { id: storeId }, data: { booking: { ...BOOKING, pros: [] } } });
    expect((await busyBlocks(db, storeId, NOW, MS, { days: 15 })).map((b) => `${b.day} ${b.pro}`)).toEqual(["2026-12-29 null", "2027-01-05 null"]);
    await db.product.update({ where: { id: productId }, data: { course: COURSE } });
    expect(await busyBlocks(db, storeId, NOW, MS)).toEqual([]);
  });
  it("aula dentro da turma não tira horário de ninguém; a individual tira", async () => {
    const e = await enroll();
    await lesson(e, "2026-12-29|10:00", { classId: "turma", professionalId: null, professionalName: null });
    expect(await busyBlocks(db, storeId, NOW, MS)).toEqual([]);
    await lesson(e, "2026-12-30|10:00");
    expect(await busyBlocks(db, storeId, NOW, MS)).toEqual([{ day: "2026-12-30", start: 600, end: 660, pro: "bia" }]);
  });
  it("vaga guardada para a espera conta como ocupada até o prazo; com a fila andando, a livre também é de quem espera", async () => {
    const classId = await klass();
    await db.store.update({ where: { id: storeId }, data: { lessonRules: { pilot: { queue: false } } } });
    await enroll({ kind: "ENROLL", status: "WAITLIST", classId });
    expect((await takenSeats(db, [classId])).get(classId)).toBeUndefined();
    await enroll({ kind: "ENROLL", status: "WAITLIST", classId, holdUntil: new Date(Date.now() + 60_000) });
    await enroll({ kind: "ENROLL", status: "WAITLIST", classId, holdUntil: new Date(Date.now() - 60_000) });
    expect((await takenSeats(db, [classId])).get(classId)).toBe(1);
    await db.store.update({ where: { id: storeId }, data: { lessonRules: {} } });
    expect((await takenSeats(db, [classId])).get(classId)).toBe(2);
    expect((await seatsUsed(db, [classId])).get(classId)).toBe(1);
  });
});

describe("o que o banco entrega para montar as aulas", () => {
  it("aluno novo: a escola inteira, com as regras dela, e o plano pronto", async () => {
    await db.store.update({ where: { id: storeId }, data: { lessonRules: { perWeek: 3, daysAhead: 60 } } });
    const c = await newTrialContext(db, storeId, COURSE, null, { now: NOW });
    expect(c).toMatchObject({ tz: MS, step: 30, minutes: 60, trial: true, pack: { id: "", trialDays: 30, perMonth: null }, limits: { perWeek: 3, perDay: 1, daysAhead: 60 }, lessons: [], own: [], busy: [] });
    const p = planLessons({ ...c, count: COURSE.trialLessons });
    expect(p).toMatchObject({ short: null, skipped: [] });
    expect(p.lessons).toHaveLength(6);
    expect(p.lessons[0].slot >= "2026-12-29").toBe(true);
  });
  it("a mesma pessoa em outro curso conta nos limites dela; a irmã no mesmo telefone, não", async () => {
    const trial = await enroll({ trialDays: 15, availability: [{ day: 2, start: 1080, end: 1200 }], perWeek: 1, professionalId: "leo" });
    const pack = await enroll({ kind: "ENROLL", lessonsMonth: 12, studentName: "Ana" });
    const sister = await enroll({ studentName: "Clara Exemplo" });
    await lesson(trial, "2026-12-08|10:00", { status: "DONE" });
    await lesson(pack, "2026-12-29|10:00");
    await lesson(sister, "2026-12-30|10:00");
    await lesson(sister, "2026-12-01|10:00", { status: "DONE" });
    const c = await enrollmentContext(db, trial, { now: NOW });
    expect(c.lessons.map((l) => [l.day, l.mine, l.trial])).toEqual([["2026-12-08", true, true], ["2026-12-29", true, false], ["2026-12-30", false, true]]);
    expect(c).toMatchObject({ availability: [{ day: 2, start: 1080, end: 1200 }], perWeek: 1, pro: "leo", pack: { id: trial, trialDays: 15 } });
    expect(lessonIssues({ day: "2026-12-29", start: 1080, pro: "leo" }, c).map((i) => i.code)).toEqual(["perDay", "deadline"]);
    // 12 aulas por mês pedem 3 por semana, mesmo com o padrão em 2
    expect((await enrollmentContext(db, pack, { now: NOW })).limits.perWeek).toBe(3);
  });
  it("a turma do aluno também o ocupa, e a aula que está sendo trocada não atrapalha ela mesma", async () => {
    const classId = await klass({ teacher: "" });
    await enroll({ kind: "ENROLL", classId });
    const e = await enroll();
    const id = await lesson(e, "2026-12-30|10:00");
    const c = await enrollmentContext(db, e, { now: NOW });
    expect(lessonIssues({ day: "2026-12-29", start: 1140, pro: "leo" }, c).map((i) => i.code)).toEqual(["own"]);
    expect(lessonIssues({ day: "2026-12-30", start: 600, pro: "bia" }, c).map((i) => i.code)).toContain("taken");
    expect(lessonIssues({ day: "2026-12-30", start: 600, pro: "bia" }, await enrollmentContext(db, e, { now: NOW, exceptLessonId: id }))).toEqual([]);
  });
  it("opções mandadas são lidas com cuidado, e o que é pessoal some junto", async () => {
    const offer = { slot: "2026-12-30|10:00", professionalId: "bia", professionalName: "Bia" };
    expect(parseOffers([offer, null, { slot: "x" }, { slot: "2026-12-30|MORNING" }])).toEqual([offer]);
    expect(parseOffers(Array(9).fill(offer))).toHaveLength(5);
    expect(parseOffers("x")).toEqual([]);
    const e = await enroll({ availability: [{ day: 1, start: 0, end: 60 }], perWeek: 2, availabilityNote: "oi", askedAt: NOW, offers: [offer], offersAt: NOW });
    await db.enrollment.updateMany({ where: { id: e }, data: { status: "DECLINED", ...FORGET_SCHEDULE } });
    expect(await db.enrollment.findUnique({ where: { id: e }, select: { availability: true, perWeek: true, availabilityNote: true, askedAt: true, offers: true, offersAt: true } })).toEqual({ availability: null, perWeek: null, availabilityNote: "", askedAt: null, offers: null, offersAt: null });
  });
});
