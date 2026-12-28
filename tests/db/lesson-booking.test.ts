/** Marcar aulas: experimentais e pacote pelo aluno e pela escola, com corrida de verdade, limites, acesso e regras que mudam. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const sent: { title: string; body: string; url: string }[] = [];
vi.mock("web-push", () => {
  class WebPushError extends Error {}
  return { default: { sendNotification: async (_s: unknown, body: string) => void sent.push(JSON.parse(body)), generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text: string }[] }));
vi.mock("@/lib/email", async (original) => ({
  ...(await original<typeof import("@/lib/email")>()),
  emailEnabled: () => true,
  sendEmail: async (to: string, subject: string, _html: string, text: string) => (mail.sent.push({ to, subject, text }), true),
}));

const E = await import("@/lib/enrollments");
const L = await import("@/lib/lesson-booking");
const N = await import("@/lib/lesson-notify");
const { trialRequestSchema, enrollInputSchema } = await import("@/lib/enrollment");
const { busyBlocks } = await import("@/lib/booking-server");
const { agendaRange } = await import("@/lib/agenda-blocks");
const { saveLessonRules } = await import("@/lib/lesson-rules-server");
const { saveClass } = await import("@/lib/courses-server");
const { slotDay } = await import("@/lib/preferred-slot");
const { weekStart } = await import("@/lib/lesson-rules");
const { addDays } = await import("@/lib/calendar-grid");

const TAG = `marcar-${randomUUID().slice(0, 8)}`;
const TZ = "America/Campo_Grande";
const ALL = [0, 1, 2, 3, 4, 5, 6];
const HOURS = JSON.stringify(Object.fromEntries(ALL.map((d) => [d, [["08:00", "21:00"]]])));
const BIA = { id: "bia", name: "Bia", days: ALL };
const LEO = { id: "leo", name: "Leo", days: ALL };
const FREE = { perWeek: null, perDay: null, leadHours: 0, daysAhead: 30 };
const TRIAL = { format: "FLEX", trial: true, trialLessons: 6, trialDays: 30, trialMissCounts: true, whoBooks: "STUDENT", lessonMin: 60, lessonsMonth: 4 };
const day = (n: number) => slotDay(new Date(), n, TZ);
const at = (n: number, time: string, professionalId: string | null = null) => ({ slot: `${day(n)}|${time}`, professionalId });
const WISH = { availability: [], perWeek: null, professionalId: null };
const NIGHTS = [{ day: 2, start: 1080, end: 1260 }, { day: 4, start: 1080, end: 1260 }];

let [storeId, otherId, ownerId, slug, flex] = ["", "", "", "", ""];
let n = 0;
const course = (extra: object = {}, store = storeId) => db.product.create({ data: { storeId: store, name: "Conversação", section: "Cursos", price: 25000, course: { ...TRIAL, ...extra } } }).then((p) => p.id);
const setStore = (data: object) => db.store.update({ where: { id: storeId }, data });
const setRules = (o: object) => setStore({ lessonRules: { ...FREE, ...o } });
const person = (extra: object = {}) => ({ idemKey: `k-${randomUUID()}`, storeId, productId: flex, classId: null, studentName: `Aluno${String.fromCharCode(65 + (n % 26))}${n} Exemplo`, phone: `6799${String(1_000_000 + n++).padStart(7, "0")}`, ...extra });
const trial = (extra: object = {}, userId: string | null = null) => E.requestTrial(trialRequestSchema.parse(person(extra)), userId, `t:${randomUUID()}`);
const asking = (extra: object = {}) => trial({ availability: NIGHTS, perWeek: 2, ...extra });
const pack = async (extra: object = {}) => {
  const r = await E.requestEnrollment(enrollInputSchema.parse(person(extra)), null, `t:${randomUUID()}`);
  await E.answerEnrollment(storeId, r.id, { action: "confirm" });
  return r;
};
type Placed = { id: string; token: string };
const me = (r: Placed) => ({ id: r.id, token: r.token, viewerId: null });
const lessons = (enrollmentId: string, status = "BOOKED") => db.courseLesson.findMany({ where: { enrollmentId, status }, orderBy: { slot: "asc" } });
const row = (id: string) => db.enrollment.findUniqueOrThrow({ where: { id } });
const confirm = (id: string, list: { slot: string; professionalId: string | null }[], force = false) => L.confirmLessons(storeId, id, { lessons: list, force, reply: "" });
const won = (all: PromiseSettledResult<unknown>[]) => all.filter((r) => r.status === "fulfilled").length;
const why = (all: PromiseSettledResult<unknown>[]) => (all.find((r) => r.status === "rejected") as PromiseRejectedResult).reason;
/** ninguém em dois lugares: o mesmo professor nunca tem duas aulas ao mesmo tempo */
async function noClash() {
  const all = await db.courseLesson.findMany({ where: { storeId, status: "BOOKED", classId: null } });
  expect(new Set(all.map((l) => `${l.slot} ${l.professionalId}`)).size).toBe(all.length);
}

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  const category = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  slug = TAG;
  const data = { ownerId, categoryId: category.id, name: "Escola Exemplo", city: "Cidade Exemplo", state: "MS", status: "ACTIVE" as const, offersServices: true, openingHours: HOURS };
  storeId = (await db.store.create({ data: { ...data, slug } })).id;
  otherId = (await db.store.create({ data: { ...data, slug: `${TAG}-outra` } })).id;
  flex = await course();
});
beforeEach(async () => {
  await setStore({ booking: { mode: "TIME", step: 60, pros: [BIA], changeHours: 12, auto: true }, lessonRules: FREE, openingHours: HOURS });
  sent.length = 0;
  mail.sent.length = 0;
});
afterEach(async () => {
  vi.useRealTimers();
  await db.enrollment.deleteMany({ where: { storeId } });
  await db.agendaBlock.deleteMany({ where: { storeId } });
  await db.agendaWeekly.deleteMany({ where: { storeId } });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.store.deleteMany({ where: { id: { in: [storeId, otherId] } } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("pedir as experimentais", () => {
  it("a sugestão vai inteira para o pedido, com as regras do dia congeladas", async () => {
    await setRules({ perWeek: 2, perDay: 1 });
    const p = (await L.planTrial(slug, flex, { wish: WISH }))!;
    expect(p).toMatchObject({ whoBooks: "STUDENT", inClass: false, count: 6, minutes: 60, trialDays: 30, pros: [{ id: "bia", name: "Bia" }] });
    expect(p.plan!.lessons).toHaveLength(6);
    // com cinco escolhidas, monta só a que falta
    expect((await L.planTrial(slug, flex, { wish: WISH, keep: p.plan!.lessons.slice(0, 5) }))!.plan!.lessons).toHaveLength(1);
    const r = await trial({ lessons: p.plan!.lessons, seen: p.seen });
    expect(r.status).toBe("CONFIRMED");
    expect((await lessons(r.id)).map((l) => l.slot)).toEqual(p.plan!.lessons.map((l) => l.slot));
    expect(await row(r.id)).toMatchObject({ lessonsTotal: 6, trialDays: 30, missCounts: true, lessonMin: 60, slot: null, askedAt: null });
    // o curso muda depois: o combinado com ela não
    const own = await course();
    const q = await trial({ productId: own, lessons: [at(20, "08:00")] });
    await db.product.update({ where: { id: own }, data: { course: { ...TRIAL, trialLessons: 2, trialDays: 7 } } });
    expect((await L.scheduleOf(q.id))!.trial).toMatchObject({ total: 6, booked: 1, left: 5 });
    const t = (await E.getTrackedEnrollment(r.id, r.token, null))!;
    expect(t).toMatchObject({ slot: p.plan!.lessons[0].slot, slotMinutes: 60, professionalName: "Bia", canCancel: true });
    expect(E.enrollmentSnapshot(t).schedule).toMatchObject({ toBook: 0, until: addDays(p.plan!.lessons[0].slot.slice(0, 10), 30), lessons: { length: 6 } });
    expect((await E.listEnrollments(storeId)).find((e) => e.id === r.id)!.lessons).toMatchObject({ trial: { total: 6, booked: 6, left: 0 }, toBook: 0, next: p.plan!.lessons[0].slot });
  });
  it("dizer quando pode não ocupa horário, e a sugestão da escola respeita", async () => {
    const before = (await busyBlocks(db, storeId, new Date(), TZ)).length;
    const r = await asking({ professionalId: "bia" });
    expect(await row(r.id)).toMatchObject({ status: "NEW", perWeek: 2, professionalId: "bia", professionalName: "Bia" });
    expect((await row(r.id)).askedAt).not.toBeNull();
    expect((await busyBlocks(db, storeId, new Date(), TZ)).length).toBe(before);
    expect(await E.countNewEnrollments(storeId)).toBe(1);
    await setRules({ perWeek: 2, perDay: 1 });
    const s = await L.suggest(storeId, r.id);
    expect(s.plan.lessons).toHaveLength(6);
    for (const l of s.plan.lessons) expect([2, 4]).toContain(new Date(`${l.slot.slice(0, 10)}T12:00:00Z`).getUTCDay());
    expect(s).toMatchObject({ toBook: 6, perWeek: 2, availabilityText: "Ter e qui das 18:00 às 21:00" });
    expect(s.message).toContain("Escola Exemplo");
    // todos os horários, quando o professor quer sair do que ela disse
    expect((await L.suggest(storeId, r.id, { wish: { availability: [] } })).days.length).toBeGreaterThan(s.days.length);
    expect(await confirm(r.id, s.plan.lessons)).toMatchObject({ ok: true, ids: { length: 6 } });
    expect(await row(r.id)).toMatchObject({ status: "CONFIRMED", askedAt: null });
    expect(await E.countNewEnrollments(storeId)).toBe(0);
  });
  it("regras mudaram com a página aberta: não grava nada e avisa que mudou", async () => {
    const own = await course();
    const { seen } = (await L.planTrial(slug, own, { wish: WISH }))!;
    const refuse = async (extra: object, change: object) => {
      await db.product.update({ where: { id: own }, data: { course: { ...TRIAL, ...change } } });
      await expect(trial({ productId: own, ...extra })).rejects.toBeInstanceOf(E.OfferChangedError);
      expect(await db.enrollment.count({ where: { productId: own } })).toBe(0);
    };
    await refuse({ seen, lessons: [at(3, "09:00")] }, { trialDays: 7 });
    // sem `seen`: a escola passou a marcar, ou diminuiu as aulas
    await refuse({ lessons: [at(3, "09:00")] }, { whoBooks: "SCHOOL" });
    await refuse({ lessons: [at(3, "09:00"), at(4, "09:00")] }, { trialLessons: 1 });
    await db.product.update({ where: { id: own }, data: { course: { ...TRIAL, trial: false } } });
    await expect(trial({ productId: own, lessons: [at(3, "09:00")] })).rejects.toThrow("não tem aula experimental");
    expect(await L.planTrial(slug, own, { wish: WISH })).toBeNull();
  });
  it("escola marca, ou sem agenda aberta: não há horário para escolher, só dizer quando pode", async () => {
    const own = await course({ whoBooks: "SCHOOL" });
    expect(await L.planTrial(slug, own, { wish: WISH })).toMatchObject({ whoBooks: "SCHOOL", plan: null, days: [], count: 6 });
    await setStore({ booking: { mode: "OFF" } });
    expect(await L.planTrial(slug, flex, { wish: WISH })).toMatchObject({ whoBooks: "SCHOOL", plan: null });
    await expect(trial({ lessons: [at(3, "09:00")] })).rejects.toThrow("não tem horários abertos");
    expect((await asking()).status).toBe("NEW");
  });
  it("um pacote por pessoa: cancelar e pedir de novo não dá mais aulas grátis", async () => {
    const who = { studentName: "Duda Exemplo", phone: "67990001111" };
    const a = await trial({ ...who, lessons: [at(3, "09:00")] });
    await expect(trial({ ...who, lessons: [at(4, "09:00")] })).rejects.toThrow("já pediu as aulas experimentais");
    // antes da primeira aula: pode desistir e pedir outra vez
    expect(await E.cancelEnrollment(a.id, a.token, null)).toEqual({ changed: true });
    expect(await lessons(a.id)).toHaveLength(0);
    const b = await trial({ ...who, lessons: [at(3, "09:00"), at(4, "09:00")] });
    const [first] = await lessons(b.id);
    await db.courseLesson.update({ where: { id: first.id }, data: { slot: `${day(-1)}|09:00`, status: "DONE" } });
    await E.cancelEnrollment(b.id, b.token, null);
    expect((await lessons(b.id, "DONE")).length).toBe(1);
    await expect(trial({ ...who, lessons: [at(5, "09:00")] })).rejects.toThrow("já pediu");
    const both = await Promise.allSettled([1, 2].map(() => trial({ studentName: "Caio Exemplo", phone: "67990002222", lessons: [at(6, "10:00")] })));
    expect(won(both)).toBe(1);
  });
});

describe("corrida de verdade", () => {
  it("dois alunos no mesmo horário: um leva, e do outro não fica nem a aula que cabia", async () => {
    const all = await Promise.allSettled([trial({ lessons: [at(3, "09:00"), at(4, "09:00")] }), trial({ lessons: [at(4, "09:00"), at(5, "09:00")] }), trial({ lessons: [at(4, "09:00")] })]);
    expect(won(all)).toBe(1);
    expect(why(all).message).toMatch(/Esse horário acabou de ser marcado/);
    expect(await db.enrollment.count({ where: { storeId } })).toBe(1);
    await noClash();
  });
  it("dois professores: o mesmo horário serve para dois, e não para três", async () => {
    await setStore({ booking: { mode: "TIME", step: 60, pros: [BIA, LEO] } });
    const all = await Promise.allSettled([1, 2, 3].map(() => trial({ lessons: [at(3, "09:00")] })));
    expect(won(all)).toBe(2);
    await noClash();
  });
  it("toque duplo: marca uma vez só, e o segundo não vira erro", async () => {
    const r = await trial({ lessons: [at(3, "09:00")] });
    const both = await Promise.all([1, 2].map(() => L.bookMine(me(r), [at(4, "09:00"), at(5, "09:00")])));
    expect(both.map((b) => b.ids.length).sort()).toEqual([0, 2]);
    expect(await lessons(r.id)).toHaveLength(3);
    const twice = await Promise.all([1, 2].map(() => confirm(r.id, [at(6, "09:00")])));
    expect(twice.map((b) => (b.ok ? b.ids.length : -1)).sort()).toEqual([0, 1]);
    expect(await lessons(r.id)).toHaveLength(4);
  });
  it("duas abas não passam do total nem do limite da semana", async () => {
    const own = await course({ trialLessons: 3 });
    const r = await trial({ productId: own, lessons: [at(3, "09:00")] });
    const both = await Promise.allSettled([L.bookMine(me(r), [at(4, "09:00"), at(5, "09:00")]), L.bookMine(me(r), [at(4, "11:00"), at(5, "11:00")])]);
    expect(won(both)).toBe(1);
    expect(why(both).message).toBe("As 3 aulas experimentais já foram marcadas.");
    expect(await lessons(r.id)).toHaveLength(3);

    await setRules({ perWeek: 2 });
    const monday = addDays(weekStart(day(0)), 7);
    const on = (d: number, time: string) => ({ slot: `${addDays(monday, d)}|${time}`, professionalId: null });
    const q = await trial({ lessons: [on(0, "15:00")] });
    const tabs = await Promise.allSettled([1, 2, 3].map((d) => L.bookMine(me(q), [on(d, "15:00")])));
    expect(won(tabs)).toBe(1);
    expect(why(tabs).message).toBe("Passa do limite de 2 aulas por semana.");
  });
  it("a escola confirma enquanto outro aluno marca o mesmo horário: um só fica com ele", async () => {
    for (const time of ["09:00", "10:00", "11:00"]) {
      const [asked, other] = [await asking(), await trial({ lessons: [at(9, time)] })];
      const [school, student] = await Promise.allSettled([confirm(asked.id, [at(4, time), at(5, time)], true), L.bookMine(me(other), [at(5, time)])]);
      const ok = school.status === "fulfilled" && school.value.ok;
      expect([ok, student.status === "fulfilled"].filter(Boolean)).toHaveLength(1);
      expect(await lessons(asked.id)).toHaveLength(ok ? 2 : 0);
      expect((await row(asked.id)).status).toBe(ok ? "CONFIRMED" : "NEW");
    }
    await noClash();
  });
  it("a escola confirma enquanto o próprio aluno desiste: não sobra aula de quem saiu", async () => {
    for (let i = 0; i < 3; i++) {
      const r = await asking();
      await Promise.allSettled([confirm(r.id, [at(3 + i, "09:00")]), E.cancelEnrollment(r.id, r.token, null)]);
      const { status } = await row(r.id);
      expect(await lessons(r.id)).toHaveLength(status === "CANCELLED" ? 0 : 1);
    }
  });
  it("dois trocam para o mesmo horário: um consegue", async () => {
    const [a, b] = [await trial({ lessons: [at(5, "09:00")] }), await trial({ lessons: [at(5, "10:00")] })];
    const [la, lb] = [(await lessons(a.id))[0], (await lessons(b.id))[0]];
    const both = await Promise.allSettled([L.moveMine(me(a), la.id, at(6, "09:00")), L.moveMine(me(b), lb.id, at(6, "09:00"))]);
    expect(won(both)).toBe(1);
    await noClash();
  });
});

describe("a escola decide", () => {
  it("passa dos limites dela só com aviso; por cima do mesmo professor, nunca", async () => {
    await setRules({ perDay: 1 });
    const r = await asking();
    const list = [at(3, "09:00"), at(3, "14:00")];
    const no = await confirm(r.id, list);
    expect(no).toMatchObject({ ok: false, problems: [{ slot: list[1].slot, issues: [{ code: "perDay", hard: false }] }] });
    expect(await lessons(r.id)).toHaveLength(0);
    expect(await confirm(r.id, list, true)).toMatchObject({ ok: true });
    const q = await asking();
    expect(await confirm(q.id, [at(3, "09:00")], true)).toMatchObject({ ok: false, problems: [{ issues: [{ code: "taken", hard: true }] }] });
    expect((await row(q.id)).status).toBe("NEW");
    // nem mais aulas do que o combinado
    await expect(confirm(r.id, [4, 5, 6, 7, 8].map((d) => at(d, "09:00")), true)).rejects.toThrow("Falta marcar só 4 aulas");
  });
  it("marca mesmo sem horário aberto no app, e troca uma aula zerando os lembretes", async () => {
    await setStore({ booking: { mode: "OFF" } });
    const r = await asking();
    expect(await confirm(r.id, [at(3, "09:00")])).toMatchObject({ ok: true });
    const [l] = await lessons(r.id);
    await db.courseLesson.update({ where: { id: l.id }, data: { dayRemindedAt: new Date(), hourRemindedAt: new Date() } });
    expect(await L.moveLesson(storeId, l.id, at(4, "22:00"), false)).toMatchObject({ ok: false, enrollmentId: r.id, problems: [{ issues: [{ code: "closed" }] }] });
    expect(await L.moveLesson(storeId, l.id, at(4, "22:00"), true)).toEqual({ ok: true, ids: [l.id], enrollmentId: r.id });
    expect((await lessons(r.id))[0]).toMatchObject({ slot: `${day(4)}|22:00`, dayRemindedAt: null, hourRemindedAt: null });
    expect(await L.moveLesson(storeId, l.id, at(4, "22:00"), true)).toMatchObject({ ok: true, ids: [] });
  });
  it("manda opções: não ocupam a agenda, e o aluno escolhe entre elas", async () => {
    await setRules({ perDay: 1 });
    const r = await asking();
    const options = [at(3, "09:00"), at(3, "14:00"), at(5, "09:00")];
    expect(await L.sendOffers(storeId, r.id, options, "Qual fica melhor?")).toEqual({ sent: 3 });
    expect(await lessons(r.id)).toHaveLength(0);
    let s = (await L.scheduleOf(r.id))!;
    expect(s).toMatchObject({ askedAt: null, offers: [{ slot: options[0].slot, professionalId: "bia", professionalName: "Bia" }, {}, {}] });
    // o que não está na lista, ou os dois do mesmo dia, não
    await expect(L.pickOffers(me(r), [at(7, "09:00").slot])).rejects.toThrow("mudou os horários");
    await expect(L.pickOffers(me(r), options.map((o) => o.slot))).rejects.toThrow("Passa do limite de 1 aula por dia");
    // outra pessoa marcou um deles nesse meio-tempo: sai da lista e é recusado
    await trial({ lessons: [at(5, "09:00")] });
    s = (await L.scheduleOf(r.id))!;
    expect(s.offers.map((o) => o.slot)).toEqual([options[0].slot, options[1].slot]);
    await expect(L.pickOffers(me(r), [options[2].slot])).rejects.toThrow("acabou de ser marcado");
    const twice = await Promise.all([1, 2].map(() => L.pickOffers(me(r), [options[1].slot])));
    expect(twice.map((x) => x.ids.length).sort()).toEqual([0, 1]);
    expect(await row(r.id)).toMatchObject({ status: "CONFIRMED", offers: null });
    await expect(L.sendOffers(storeId, r.id, [at(3, "14:00")], "")).rejects.toThrow("já tem");
  });
  it("oferece fora dos limites sabendo disso: o aluno pode aceitar", async () => {
    await setRules({ leadHours: 168 });
    const r = await asking();
    await L.sendOffers(storeId, r.id, [at(2, "09:30")], "");
    expect((await L.pickOffers(me(r), [at(2, "09:30").slot])).ids).toHaveLength(1);
  });
  it("aula dada, falta e desmarcada contam certo", async () => {
    const r = await trial({ lessons: [at(3, "09:00"), at(4, "09:00"), at(5, "09:00")] });
    const [a, b, c] = await lessons(r.id);
    await expect(E.markLesson(storeId, a.id, "DONE")).rejects.toThrow("ainda não começou");
    for (const [i, l] of [a, b].entries()) await db.courseLesson.update({ where: { id: l.id }, data: { slot: `${day(-2 + i)}|09:00` } });
    await E.markLesson(storeId, a.id, "DONE");
    await E.markLesson(storeId, b.id, "MISSED");
    await E.markLesson(storeId, c.id, "CANCELLED");
    expect((await L.scheduleOf(r.id))!.trial).toEqual({ total: 6, done: 1, booked: 0, missed: 1, left: 4 });
  });
});

describe("o aluno troca, desmarca e pede", () => {
  it("troca no prazo da escola, sem atrapalhar a si mesma; fora dele, não", async () => {
    await setRules({ perDay: 1 });
    const r = await trial({ lessons: [at(5, "09:00")] });
    const [l] = await lessons(r.id);
    const p = await L.planMine(me(r), { wish: WISH, movingId: l.id });
    expect(p).toMatchObject({ toBook: 1, minutes: 60 });
    expect(p.plan.lessons[0].slot).not.toBe(l.slot);
    expect(await L.moveMine(me(r), l.id, at(5, "10:00"))).toEqual({ changed: true });
    expect(await L.moveMine(me(r), l.id, at(5, "10:00"))).toEqual({ changed: false });
    await setStore({ booking: { mode: "TIME", step: 60, pros: [BIA], changeHours: 48 } });
    await db.courseLesson.update({ where: { id: l.id }, data: { slot: `${day(1)}|10:00` } });
    await expect(L.moveMine(me(r), l.id, at(6, "10:00"))).rejects.toThrow("até 48 horas antes");
    await expect(E.cancelLesson(r.id, r.token, null, l.id)).rejects.toThrow("48 horas antes");
    await setStore({ booking: { mode: "TIME", step: 60, pros: [BIA] } });
    await expect(L.moveMine(me(r), l.id, at(6, "10:00"))).rejects.toThrow("fale com a escola");
  });
  it("desmarcada volta: dá para marcar outra, com os mesmos limites", async () => {
    const own = await course({ trialLessons: 1 });
    const r = await trial({ productId: own, lessons: [at(5, "09:00")] });
    await expect(L.bookMine(me(r), [at(6, "09:00")])).rejects.toThrow("já foi marcada");
    await E.cancelLesson(r.id, r.token, null, (await lessons(r.id))[0].id);
    await expect(L.bookMine(me(r), [at(6, "07:00")])).rejects.toThrow("não está mais disponível");
    await expect(L.bookMine(me(r), [at(6, "09:30")])).rejects.toThrow("não está mais disponível");
    await expect(L.bookMine(me(r), [at(6, "09:00", "ninguem")])).rejects.toThrow("não está mais disponível");
    await expect(L.bookMine(me(r), [at(60, "09:00")])).rejects.toThrow("até 30 dias");
    expect((await L.bookMine(me(r), [at(6, "09:00")])).ids).toHaveLength(1);
  });
  it("o curso passou a ser marcado pela escola: o aluno pede, e pedir igual não avisa de novo", async () => {
    const own = await course();
    const r = await trial({ productId: own, lessons: [at(5, "09:00")] });
    await db.product.update({ where: { id: own }, data: { course: { ...TRIAL, whoBooks: "SCHOOL" } } });
    await expect(L.bookMine(me(r), [at(6, "09:00")])).rejects.toThrow("a escola marca");
    await expect(L.planMine(me(r), { wish: WISH })).rejects.toThrow("a escola marca");
    const ask = { availability: NIGHTS, perWeek: 1, professionalId: null, note: "Depois do trabalho" };
    expect(await L.askSchool(me(r), ask)).toEqual({ changed: true });
    expect(await L.askSchool(me(r), ask)).toEqual({ changed: false });
    expect(await E.countNewEnrollments(storeId)).toBe(1);
    expect(await L.scheduleOf(r.id)).toMatchObject({ whoBooks: "SCHOOL", perWeek: 1, availabilityNote: "Depois do trabalho", schoolReminded: false });
    // desistiu: quando ela pode não fica guardado
    await E.cancelEnrollment(r.id, r.token, null);
    expect(await row(r.id)).toMatchObject({ availability: null, perWeek: null, availabilityNote: "", askedAt: null });
  });
  it("pedidos demais param", async () => {
    const r = await asking();
    const ask = (i: number) => L.askSchool(me(r), { availability: NIGHTS, perWeek: (i % 7) + 1, professionalId: null, note: "" });
    for (let i = 2; i < 8; i++) await ask(i);
    await expect(ask(9)).rejects.toThrow("Muitos pedidos seguidos");
  });
});

describe("quem pode", () => {
  it("sem o segredo, com o de outra pessoa ou de outra conta, nada abre nem muda", async () => {
    const [mine, theirs] = [await trial({ lessons: [at(5, "09:00")] }), await trial({ lessons: [at(5, "10:00")] })];
    const [l] = await lessons(mine.id);
    const ask = { availability: NIGHTS, perWeek: 1, professionalId: null, note: "" };
    for (const a of [{ id: mine.id, token: null, viewerId: null }, { id: mine.id, token: theirs.token, viewerId: null }, { id: mine.id, token: "x", viewerId: ownerId }, { id: "nada'--", token: mine.token, viewerId: null }]) {
      await expect(L.planMine(a, { wish: WISH })).rejects.toThrow("não encontrada");
      await expect(L.bookMine(a, [at(6, "09:00")])).rejects.toThrow("não encontrada");
      await expect(L.moveMine(a, l.id, at(6, "09:00"))).rejects.toThrow("não encontrada");
      await expect(L.askSchool(a, ask)).rejects.toThrow("não encontrada");
      await expect(L.pickOffers(a, [at(6, "09:00").slot])).rejects.toThrow("não encontrada");
    }
    // o link dela não mexe na aula da outra
    await expect(L.moveMine(me(theirs), l.id, at(6, "09:00"))).rejects.toThrow("Aula não encontrada");
    await expect(E.cancelLesson(theirs.id, theirs.token, null, l.id)).rejects.toThrow("Aula não encontrada");
  });
  it("outra escola não vê, não marca, não troca nem oferece", async () => {
    const r = await asking();
    await expect(L.suggest(otherId, r.id)).rejects.toThrow("não encontrada");
    await expect(L.confirmLessons(otherId, r.id, { lessons: [at(3, "09:00")], force: true, reply: "" })).rejects.toThrow("não encontrada");
    await expect(L.sendOffers(otherId, r.id, [at(3, "09:00")], "")).rejects.toThrow("não encontrada");
    await confirm(r.id, [at(3, "09:00")]);
    const [l] = await lessons(r.id);
    await expect(L.moveLesson(otherId, l.id, at(4, "09:00"), true)).rejects.toThrow("não encontrada");
    await expect(E.markLesson(otherId, l.id, "CANCELLED")).rejects.toThrow("não encontrada");
  });
  it("loja fechada, encerrado ou recusado: não marca mais", async () => {
    const r = await trial({ lessons: [at(5, "09:00")] });
    await setStore({ status: "SUSPENDED" });
    await expect(L.bookMine(me(r), [at(6, "09:00")])).rejects.toThrow("não está disponível");
    await setStore({ status: "ACTIVE" });
    await E.answerEnrollment(storeId, r.id, { action: "done" });
    await expect(L.bookMine(me(r), [at(6, "09:00")])).rejects.toThrow("encerrado");
    await expect(confirm(r.id, [at(6, "09:00")])).rejects.toThrow("mudou");
  });
});

describe("pacote pago", () => {
  it("só depois de confirmado; o mês e os limites valem igual", async () => {
    const raw = await E.requestEnrollment(enrollInputSchema.parse(person()), null, `t:${randomUUID()}`);
    await expect(L.bookMine(me(raw), [at(3, "09:00")])).rejects.toThrow("depois que a escola confirmar");
    expect(await L.scheduleOf(raw.id)).toBeNull();
    const r = await pack();
    await setRules({ perDay: 1 });
    await expect(L.bookMine(me(r), [at(3, "09:00"), at(3, "11:00")])).rejects.toThrow("Passa do limite de 1 aula por dia");
    expect((await L.bookMine(me(r), [at(3, "09:00")])).ids).toHaveLength(1);
    expect(await L.scheduleOf(r.id)).toMatchObject({ trial: null, until: null });
  });
  it("na virada do ano, no relógio da loja: ainda é dezembro em UTC-4", async () => {
    const r = await pack();
    // 31/12, 23:30 na loja; em UTC já é janeiro
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-01T03:30:00Z") });
    const s = (await L.scheduleOf(r.id))!;
    expect(s.months.map((m) => m.month)).toEqual(["2026-12", "2027-01"]);
    const jan = ["2027-01-01", "2027-01-05", "2027-01-08", "2027-01-12"].map((d) => ({ slot: `${d}|09:00`, professionalId: null }));
    await expect(L.bookMine(me(r), [{ slot: "2026-12-31|20:00", professionalId: null }])).rejects.toThrow("não está mais disponível");
    expect((await L.bookMine(me(r), jan)).ids).toHaveLength(4);
    await expect(L.bookMine(me(r), [{ slot: "2027-01-20|09:00", professionalId: null }])).rejects.toThrow("As 4 aulas de janeiro já foram marcadas");
    expect((await L.scheduleOf(r.id))!.months[1]).toEqual({ month: "2027-01", used: 4, left: 0 });
  });
});

describe("um WhatsApp só não enche a agenda", () => {
  const SAME = { phone: "67999990001" };
  const FULL = "já tem 3 pedidos de aula experimental";
  it("com três pedidos por fazer, o quarto é com a escola, mesmo trocando o nome", async () => {
    const [a] = [await trial({ ...SAME, lessons: [at(2, "09:00"), at(3, "09:00")] }), await trial({ ...SAME, lessons: [at(2, "10:00")] }), await trial({ ...SAME, lessons: [at(2, "11:00")] })];
    await expect(trial({ ...SAME, lessons: [at(2, "12:00")] })).rejects.toThrow(FULL);
    // sem o nono dígito é o mesmo celular
    await expect(trial({ phone: "6799990001", lessons: [at(2, "12:00")] })).rejects.toThrow(FULL);
    // outro celular marca, e quem já pediu continua marcando as dele
    expect((await trial({ lessons: [at(2, "12:00")] })).status).toBe("CONFIRMED");
    expect((await L.bookMine(me(a), [at(4, "09:00")])).ids).toHaveLength(1);
    // dizer só quando pode não ocupa horário, mas também não serve de atalho
    const asked = await asking(SAME);
    await expect(L.bookMine(me(asked), [at(5, "09:00")])).rejects.toThrow(FULL);
    // desistiu de um: volta a caber
    await E.cancelEnrollment(a.id, a.token, null);
    expect((await L.bookMine(me(asked), [at(5, "09:00")])).ids).toHaveLength(1);
  });
  it("escola que confere um por um não tem esse limite", async () => {
    await setStore({ booking: { mode: "TIME", step: 60, pros: [BIA], changeHours: 12 } });
    for (const h of ["09:00", "10:00", "11:00", "12:00"]) expect((await trial({ ...SAME, lessons: [at(2, h)] })).status).toBe("NEW");
  });
});

describe("dentro da turma", () => {
  it("as próximas da turma, sem ocupar a agenda nem vaga; feriado da escola não entra", async () => {
    const own = await course({ format: "CLASS", trialLessons: 3, trialInClass: true, whoBooks: "SCHOOL", lessonsMonth: null });
    const klass = await db.courseClass.create({ data: { storeId, productId: own, name: "Básico", days: ALL, start: 1140, end: 1230, seats: 1, teacher: "Bia" } });
    await db.agendaBlock.create({ data: { storeId, day: day(2), endDay: day(2), start: 0, end: 1440 } });
    expect(await L.planTrial(slug, own, { wish: WISH })).toMatchObject({ inClass: true, plan: null, whoBooks: "SCHOOL" });
    const p = (await L.planTrial(slug, own, { classId: klass.id, wish: WISH }))!;
    expect(p.minutes).toBe(90);
    expect(p.days.map((d) => d.day)).not.toContain(day(2));
    await expect(trial({ productId: own, classId: klass.id, lessons: [at(2, "19:00")] })).rejects.toThrow("não está mais disponível");
    const before = (await busyBlocks(db, storeId, new Date(), TZ)).length;
    const r = await trial({ productId: own, classId: klass.id, lessons: [at(1, "19:00"), at(3, "19:00")], seen: p.seen });
    expect(r.status).toBe("NEW");
    expect((await busyBlocks(db, storeId, new Date(), TZ)).length).toBe(before);
    const [l] = await lessons(r.id);
    expect(l).toMatchObject({ minutes: 90, classId: klass.id, professionalId: null });
    await expect(L.moveLesson(storeId, l.id, at(4, "19:00"), true)).rejects.toThrow("dentro da turma");
    expect((await L.bookMine(me(r), [at(4, "19:00")])).ids).toHaveLength(1);
    // na agenda da escola aparece com a professora da turma
    const item = (await agendaRange(storeId, day(1), 1))[0].items[0];
    expect(item).toMatchObject({ kind: "trial", id: l.id, enrollmentId: r.id, status: "NEW", proId: "bia", proName: "Bia" });
    // turma cheia não recebe experimental
    await E.requestEnrollment(enrollInputSchema.parse(person({ productId: own, classId: klass.id })), null, `t:${randomUUID()}`);
    await expect(trial({ productId: own, classId: klass.id, lessons: [at(3, "19:00")] })).rejects.toThrow("cheia");
    await db.product.delete({ where: { id: own } });
  });
  it("recesso cadastrado como horário fixo da escola toda também não tem aula da turma", async () => {
    const own = await course({ format: "CLASS", trialLessons: 3, trialInClass: true, lessonsMonth: null });
    const klass = await db.courseClass.create({ data: { storeId, productId: own, name: "Básico", days: ALL, start: 1140, end: 1230, seats: 5, teacher: "Bia" } });
    const fixed = (o: object) => db.agendaWeekly.create({ data: { storeId, proId: null, days: ALL, start: 0, end: 1440, ...o } });
    await fixed({ startsOn: day(2), endsOn: day(5) });
    // de um professor só, em outra hora, ou sem data de fim (a própria turma anotada ali): a turma continua
    await fixed({ proId: "leo", endsOn: day(20) });
    await fixed({ start: 480, end: 1140, endsOn: day(20) });
    await fixed({ start: 1140, end: 1230 });
    const open = (await L.planTrial(slug, own, { classId: klass.id, wish: WISH }))!.days.map((d) => d.day);
    for (const n of [2, 5]) expect(open).not.toContain(day(n));
    for (const n of [1, 6]) expect(open).toContain(day(n));
    await expect(trial({ productId: own, classId: klass.id, lessons: [at(3, "19:00")] })).rejects.toThrow("não está mais disponível");
    // a turma mudou de hora: a experimental vai para a primeira aula fora do recesso
    const r = await trial({ productId: own, classId: klass.id, lessons: [at(6, "19:00")] });
    await db.agendaWeekly.updateMany({ where: { storeId, startsOn: day(2) }, data: { endsOn: day(7) } });
    await saveClass(storeId, own, { id: klass.id, name: "Básico", days: ALL, start: 1170, end: 1260, seats: 5, teacher: "Bia" });
    expect((await lessons(r.id))[0].slot).toBe(`${day(8)}|19:30`);
    await db.product.delete({ where: { id: own } });
  });
});

describe("avisos", () => {
  it("cada notícia chega a quem precisa, com os horários", async () => {
    const r = await asking({ studentName: "Elisa Sobrenome" });
    await db.enrollmentWatch.create({ data: { enrollmentId: r.id, endpoint: `https://fcm.googleapis.com/fcm/send/${r.id}`, p256dh: "k", auth: "a" } });
    await L.sendOffers(storeId, r.id, [at(3, "09:00"), at(4, "09:00")], "");
    await N.notifyLessons(r.id, "offers");
    expect(sent.at(-1)).toMatchObject({ title: "Escola Exemplo mandou 2 horários: escolha", url: `/matricula/${r.id}?t=${r.token}` });
    const { ids } = await L.pickOffers(me(r), [at(3, "09:00").slot]);
    await N.notifyLessons(r.id, "picked", ids);
    expect(mail.sent.at(-1)!.text).toContain("Elisa escolheu");
    expect(mail.sent.at(-1)!.text).not.toMatch(/Sobrenome/);
    const c = await confirm(r.id, [at(5, "09:00"), at(6, "09:00")]);
    await N.notifyLessons(r.id, "confirmed", c.ok ? c.ids : []);
    expect(sent.at(-1)!.title).toBe("Escola Exemplo marcou suas 2 aulas");
    const total = sent.length + mail.sent.length;
    await N.notifyLessons(r.id, "confirmed", []);
    expect(sent.length + mail.sent.length).toBe(total);
  });
});

it("regras da escola: salva o que vale, recusa o que não vale, e guarda o resto", async () => {
  expect(await saveLessonRules(storeId, { perWeek: 99 })).toMatchObject({ ok: false });
  expect(await saveLessonRules(storeId, { perWeek: 3, perDay: null, daysAhead: 60 })).toMatchObject({ ok: true, rules: { perWeek: 3, perDay: null, daysAhead: 60 } });
  expect((await L.planTrial(slug, flex, { wish: WISH }))!.limits).toMatchObject({ perWeek: 3, perDay: null, daysAhead: 60 });
});
