/** Aulas nas bordas: dia além do limite da escola, opções depois do prazo ou em cima da hora, pacote e experimental juntos, virada de semana e ano. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const E = await import("@/lib/enrollments");
const L = await import("@/lib/lesson-booking");
const { trialRequestSchema, enrollInputSchema } = await import("@/lib/enrollment");
const { saveWeekly } = await import("@/lib/agenda-weekly");
const { slotDay } = await import("@/lib/preferred-slot");
const { weekStart } = await import("@/lib/lesson-rules");
const { addDays, weekdayOf } = await import("@/lib/calendar-grid");

const TAG = `bordas-${randomUUID().slice(0, 8)}`;
const TZ = "America/Campo_Grande";
const ALL = [0, 1, 2, 3, 4, 5, 6];
const HOURS = JSON.stringify(Object.fromEntries(ALL.map((d) => [d, [["08:00", "21:00"]]])));
const BIA = { id: "bia", name: "Bia", days: ALL };
const LEO = { id: "leo", name: "Leo", days: ALL };
const FREE = { perWeek: null, perDay: null, leadHours: 0, daysAhead: 30 };
const TRIAL = { format: "FLEX", trial: true, trialLessons: 6, trialDays: 30, trialMissCounts: true, whoBooks: "STUDENT", lessonMin: 60, lessonsMonth: 8 };
const day = (n: number) => slotDay(new Date(), n, TZ);
const at = (n: number, time: string, professionalId: string | null = null) => ({ slot: `${day(n)}|${time}`, professionalId });
const WISH = { availability: [], perWeek: null, professionalId: null };

let [storeId, ownerId, flex] = ["", "", ""];
let n = 0;
const setStore = (data: object) => db.store.update({ where: { id: storeId }, data });
const setRules = (o: object) => setStore({ lessonRules: { ...FREE, ...o } });
const person = (extra: object = {}) => ({ idemKey: `k-${randomUUID()}`, storeId, productId: flex, classId: null, studentName: `Aluno${String.fromCharCode(65 + (n % 26))}${n} Exemplo`, phone: `6799${String(1_000_000 + n++).padStart(7, "0")}`, ...extra });
const trial = (extra: object = {}) => E.requestTrial(trialRequestSchema.parse(person(extra)), null, `t:${randomUUID()}`);
const asking = (extra: object = {}) => trial({ availability: ALL.map((d) => ({ day: d, start: 0, end: 1440 })), ...extra });
const pack = async (extra: object = {}) => {
  const r = await E.requestEnrollment(enrollInputSchema.parse(person(extra)), null, `t:${randomUUID()}`);
  await E.answerEnrollment(storeId, r.id, { action: "confirm" });
  return r;
};
const me = (r: { id: string; token: string }) => ({ id: r.id, token: r.token, viewerId: null });
const confirm = (id: string, list: { slot: string; professionalId: string | null }[], force = false) => L.confirmLessons(storeId, id, { lessons: list, force, reply: "" });
const booked = (enrollmentId: string) => db.courseLesson.count({ where: { enrollmentId, status: "BOOKED" } });
const clock = (iso: string) => vi.useFakeTimers({ toFake: ["Date"], now: new Date(iso) });

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { ownerId, categoryId: category.id, name: "Escola Exemplo", city: "Cidade Exemplo", state: "MS", status: "ACTIVE", offersServices: true, openingHours: HOURS, slug: TAG } })).id;
  flex = (await db.product.create({ data: { storeId, name: "Conversação", section: "Cursos", price: 25000, course: TRIAL } })).id;
});
beforeEach(() => setStore({ booking: { mode: "TIME", step: 60, pros: [BIA], changeHours: 12, auto: true }, lessonRules: FREE }));
afterEach(async () => {
  vi.useRealTimers();
  await db.enrollment.deleteMany({ where: { storeId } });
  await db.agendaBlock.deleteMany({ where: { storeId } });
  await db.agendaWeekly.deleteMany({ where: { storeId } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("a escola marca além dos dias que o aluno alcança", () => {
  it("o horário fixo e o bloqueio valem em qualquer data, mesmo com force", async () => {
    await setRules({ daysAhead: 7 });
    await saveWeekly(storeId, { days: ALL, start: 18 * 60, end: 20 * 60, proId: "bia", startsOn: null, endsOn: null, note: "" });
    await db.agendaBlock.create({ data: { storeId, day: day(25), endDay: day(25), start: 0, end: 1440, proId: null, note: "" } });
    const r = await asking();
    // passa do limite de dias só com aviso; livre, a escola marca
    expect(await confirm(r.id, [at(20, "10:00", "bia")])).toMatchObject({ ok: false, problems: [{ issues: [{ code: "ahead", hard: false }] }] });
    expect(await confirm(r.id, [at(20, "18:00", "bia")], true)).toMatchObject({ ok: false, problems: [{ issues: [{ code: "taken", hard: true }, { code: "ahead" }] }] });
    expect(await confirm(r.id, [at(25, "10:00", "bia")], true)).toMatchObject({ ok: false, problems: [{ issues: [{ code: "taken", hard: true }, { code: "ahead" }] }] });
    await expect(L.sendOffers(storeId, r.id, [at(20, "18:00", "bia")], "")).rejects.toThrow("já tem compromisso");
    const ok = await confirm(r.id, [at(20, "10:00", "bia")], true);
    expect(ok).toMatchObject({ ok: true });
    const [id] = (ok as { ids: string[] }).ids;
    expect(await L.moveLesson(storeId, id, at(21, "18:00", "bia"), true)).toMatchObject({ ok: false, problems: [{ issues: [{ code: "taken", hard: true }, { code: "ahead" }] }] });
  });
  it("data longe demais não é engano que passe", async () => {
    const r = await asking();
    expect(await confirm(r.id, [at(400, "10:00", "bia")], true)).toMatchObject({ ok: false, problems: [{ issues: [{ code: "ahead", hard: true }] }] });
    expect(await booked(r.id)).toBe(0);
  });
});

describe("as opções que a escola mandou", () => {
  it("depois do prazo das experimentais a escola ainda oferece, e o aluno vê e escolhe", async () => {
    const r = await trial({ lessons: [at(1, "10:00")] });
    await db.courseLesson.updateMany({ where: { enrollmentId: r.id }, data: { slot: `${day(-40)}|10:00`, status: "DONE" } });
    await L.sendOffers(storeId, r.id, [at(3, "10:00", "bia")], "");
    expect((await L.scheduleOf(r.id))!.offers).toMatchObject([{ slot: at(3, "10:00").slot }]);
    expect((await L.pickOffers(me(r), [at(3, "10:00").slot])).ids).toHaveLength(1);
  });
  it("em cima da hora não vale mais: ninguém marca uma aula que começa em minutos", async () => {
    clock("2027-01-12T18:00:00Z"); // 14:00 na loja
    const r = await asking();
    await L.sendOffers(storeId, r.id, [{ slot: "2027-01-12|18:00", professionalId: "bia" }, { slot: "2027-01-13|18:00", professionalId: "bia" }], "");
    expect((await L.scheduleOf(r.id))!.offers).toHaveLength(2);
    clock("2027-01-12T21:50:00Z"); // 17:50 na loja
    expect((await L.scheduleOf(r.id))!.offers).toMatchObject([{ slot: "2027-01-13|18:00" }]);
    await expect(L.pickOffers(me(r), ["2027-01-12|18:00"])).rejects.toThrow();
    expect((await L.pickOffers(me(r), ["2027-01-13|18:00"])).ids).toHaveLength(1);
  });
});

it("o aluno mudou quando pode com a sugestão aberta na escola: a antiga não é confirmada", async () => {
  const r = await asking();
  const seen = (await db.enrollment.findUniqueOrThrow({ where: { id: r.id } })).askedAt!.toISOString();
  const say = (askedAt?: string | null) => L.confirmLessons(storeId, r.id, { lessons: [at(3, "10:00", "bia")], force: false, reply: "", askedAt });
  await L.askSchool(me(r), { availability: [{ day: 2, start: 1080, end: 1260 }], perWeek: 1, professionalId: null, note: "" });
  await expect(say(seen)).rejects.toThrow("mudar quando pode");
  expect(await booked(r.id)).toBe(0);
  const now = (await db.enrollment.findUniqueOrThrow({ where: { id: r.id } })).askedAt!.toISOString();
  expect(await say(now)).toMatchObject({ ok: true });
  // o mesmo toque de novo não vira erro
  expect(await say(now)).toEqual({ ok: true, ids: [] });
});

it("a escola marca: escolheu uma opção e faltam aulas, o que ele já disse continua valendo para o resto", async () => {
  await db.product.update({ where: { id: flex }, data: { course: { ...TRIAL, whoBooks: "SCHOOL" } } });
  try {
    const r = await asking();
    await L.sendOffers(storeId, r.id, [at(3, "10:00", "bia"), at(4, "10:00", "bia")], "");
    expect((await L.pickOffers(me(r), [at(3, "10:00").slot])).ids).toHaveLength(1);
    const e = await db.enrollment.findUniqueOrThrow({ where: { id: r.id } });
    expect(e).toMatchObject({ status: "CONFIRMED", offers: null, storeRemindedAt: null });
    expect(e.askedAt).not.toBeNull();
    // a sugestão das outras cinco já sai pronta para o professor
    expect((await L.suggest(storeId, r.id)).plan.lessons).toHaveLength(5);
    // completou: não fica nada esperando
    await L.sendOffers(storeId, r.id, [5, 6, 7, 8, 9].map((d) => at(d, "10:00", "bia")), "");
    await L.pickOffers(me(r), [5, 6, 7, 8, 9].map((d) => at(d, "10:00").slot));
    expect((await db.enrollment.findUniqueOrThrow({ where: { id: r.id } })).askedAt).toBeNull();
  } finally {
    await db.product.update({ where: { id: flex }, data: { course: TRIAL } });
  }
});

describe("limites da pessoa, somando tudo", () => {
  it("pacote e experimental da mesma pessoa dividem a semana, mesmo com as duas abas juntas", async () => {
    await setRules({ perWeek: 2, perDay: 1 });
    const other = (await db.product.create({ data: { storeId, name: "Violão", section: "Cursos", price: 1, course: { ...TRIAL, lessonsMonth: 4 } } })).id;
    const who = { studentName: "Nina Exemplo", phone: "67998887766" };
    const [a, b] = [await pack({ ...who, productId: other }), await asking(who)];
    const monday = addDays(weekStart(day(0)), 7);
    const on = (i: number, time: string) => ({ slot: `${addDays(monday, i)}|${time}`, professionalId: null });
    const all = await Promise.allSettled([L.bookMine(me(a), [on(0, "10:00")]), L.bookMine(me(a), [on(2, "10:00")]), L.bookMine(me(b), [on(1, "11:00")]), L.bookMine(me(b), [on(3, "11:00")])]);
    expect(all.filter((x) => x.status === "fulfilled")).toHaveLength(2);
    // domingo ainda é a mesma semana; na segunda seguinte abre outra
    await expect(L.bookMine(me(a), [on(6, "10:00")])).rejects.toThrow("por semana");
    expect((await L.bookMine(me(a), [on(7, "10:00")])).ids).toHaveLength(1);
  });
  it("a semana que vira o ano é uma só, no relógio da loja", async () => {
    clock("2026-12-29T03:30:00Z"); // ainda dia 28 (segunda) na loja
    await setRules({ perWeek: 2, perDay: 1 });
    const r = await trial({ lessons: [{ slot: "2026-12-30|10:00", professionalId: null }, { slot: "2027-01-02|10:00", professionalId: null }] });
    expect(weekdayOf("2027-01-03")).toBe(0);
    await expect(L.bookMine(me(r), [{ slot: "2027-01-03|10:00", professionalId: null }])).rejects.toThrow("por semana");
    await expect(L.bookMine(me(r), [{ slot: "2026-12-28|10:00", professionalId: null }])).rejects.toThrow();
    expect((await L.bookMine(me(r), [{ slot: "2027-01-04|10:00", professionalId: null }])).ids).toHaveLength(1);
  });
  it("quantas faltam no pacote é o que cabe de verdade, descontando a semana já cheia", async () => {
    clock("2027-01-26T13:00:00Z"); // terça
    await setRules({ perWeek: 2, perDay: 1, daysAhead: 7 });
    const r = await pack();
    const before = (await L.scheduleOf(r.id))!.toBook;
    expect((await L.planMine(me(r), { wish: WISH })).plan.lessons).toHaveLength(before);
    await L.bookMine(me(r), [{ slot: "2027-01-27|10:00", professionalId: null }, { slot: "2027-01-28|10:00", professionalId: null }]);
    const s = (await L.scheduleOf(r.id))!;
    expect((await L.planMine(me(r), { wish: WISH })).plan.lessons).toHaveLength(s.toBook);
  });
});

it("aula em conflito: a sugestão oferece o mesmo horário com outro professor", async () => {
  await setStore({ booking: { mode: "TIME", step: 60, pros: [BIA, LEO], changeHours: 12, auto: true } });
  const r = await trial({ lessons: [at(3, "18:00", "bia")] });
  const [l] = await db.courseLesson.findMany({ where: { enrollmentId: r.id } });
  // só querendo trocar, o horário de agora não é sugestão
  expect((await L.suggest(storeId, r.id, { movingId: l.id })).plan.lessons[0].slot).not.toBe(l.slot);
  await saveWeekly(storeId, { days: ALL, start: 18 * 60, end: 19 * 60, proId: "bia", startsOn: null, endsOn: null, note: "" });
  const s = await L.suggest(storeId, r.id, { movingId: l.id });
  expect(s.days.find((d) => d.day === day(3))!.times).toContain("18:00");
  expect(await L.moveLesson(storeId, l.id, { slot: l.slot, professionalId: "leo" }, false)).toMatchObject({ ok: true, ids: [l.id] });
});
