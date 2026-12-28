/** Piloto automático da escola: lembretes, aula de ontem, fila de espera, convite, turma que muda e pedido parado. Cada aviso uma vez só. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

type Push = { endpoint: string; title: string; body: string; url: string; tag: string };
const push = vi.hoisted(() => ({ sent: [] as { endpoint: string; title: string; body: string; url: string; tag: string }[], code: 0 }));
vi.mock("web-push", () => {
  class WebPushError extends Error {
    body = "";
    constructor(public statusCode = 503) {
      super();
    }
  }
  const sendNotification = async (s: { endpoint: string }, body: string) => {
    if (push.code) throw new WebPushError(push.code);
    push.sent.push({ endpoint: s.endpoint, ...(JSON.parse(body) as Omit<Push, "endpoint">) });
  };
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text: string }[] }));
vi.mock("@/lib/email", async (original) => ({
  ...(await original<typeof import("@/lib/email")>()),
  emailEnabled: () => true,
  sendEmail: async (to: string, subject: string, _html: string, text: string) => (mail.sent.push({ to, subject, text }), true),
}));
// fora de um pedido do Next: o que roda depois da resposta roda aqui, e o teste espera
const later: Promise<unknown>[] = [];
vi.mock("@/lib/google-wallet-sync", async (original) => ({ ...(await original<typeof import("@/lib/google-wallet-sync")>()), inBackground: (fn: () => Promise<unknown>) => void later.push(fn()) }));

const P = await import("@/lib/lesson-pilot");
const C = await import("@/lib/courses-server");
const { EnrollError, enrollToken } = await import("@/lib/enrollments");
const { remindUnansweredEnrollments } = await import("@/lib/enrollment-notify");
const { hashOrderToken } = await import("@/lib/orders");
const { eraseAccount } = await import("@/lib/account-deletion");
const { DEFAULT_RULES } = await import("@/lib/lesson-rules");

const TAG = `piloto-${randomUUID().slice(0, 8)}`;
const HOUR = 3_600_000;
const HOURS = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "22:00"]]])));
const COURSE = { format: "CLASS", trial: true, trialLessons: 2, trialDays: 30, trialMissCounts: true, trialInClass: true, whoBooks: "SCHOOL", lessonMin: 60 };
const users: string[] = [];
const stores: string[] = [];
let n = 0;

const newUser = async (role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") => {
  const u = await db.user.create({ data: { name: "Pessoa Exemplo", email: `${TAG}-${++n}@teste.vitraa`, passwordHash: "x", role } });
  users.push(u.id);
  return u;
};
type School = { id: string; productId: string; ownerId: string; ownerEmail: string; slug: string };
async function newSchool(data: Partial<Prisma.StoreUncheckedCreateInput> = {}): Promise<School> {
  const c = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  const owner = await newUser("MERCHANT");
  const s = await db.store.create({ data: { slug: `${TAG}-${++n}`, ownerId: owner.id, categoryId: c.id, name: "Escola Exemplo", city: "Rinópolis", state: "SP", status: "ACTIVE", offersServices: true, openingHours: HOURS, booking: { mode: "TIME", step: 30, pros: [], changeHours: 12 }, ...data } });
  stores.push(s.id);
  const p = await db.product.create({ data: { storeId: s.id, name: "Inglês", section: "Cursos", price: 25000, course: COURSE } });
  return { id: s.id, productId: p.id, ownerId: owner.id, ownerEmail: owner.email, slug: s.slug };
}
const pilot = (s: School, change: Partial<typeof DEFAULT_RULES.pilot>) => db.store.update({ where: { id: s.id }, data: { lessonRules: { ...DEFAULT_RULES, pilot: { ...DEFAULT_RULES.pilot, ...change } } } });
const newClass = (s: School, data: Partial<Prisma.CourseClassUncheckedCreateInput> = {}) =>
  db.courseClass.create({ data: { storeId: s.id, productId: s.productId, name: "Básico 1", days: [2, 4], start: 1140, end: 1200, seats: 1, ...data } }).then((c) => c.id);
/** `aviso`: o aparelho desta matrícula recebe */
async function enroll(s: School, data: Partial<Prisma.EnrollmentUncheckedCreateInput> = {}, aviso = true) {
  const idemKey = `k-${randomUUID()}`;
  const token = enrollToken(idemKey);
  const e = await db.enrollment.create({
    data: { storeId: s.id, productId: s.productId, kind: "ENROLL", status: "CONFIRMED", tokenHash: hashOrderToken(token), idemKey, courseName: "Inglês", studentName: `Aluno${String.fromCharCode(65 + (++n % 26))} Exemplo ${n}`, customerPhone: `1899${String(2_000_000 + n)}`, ...data },
  });
  if (aviso) await db.enrollmentWatch.create({ data: { enrollmentId: e.id, endpoint: `https://fcm.googleapis.com/fcm/send/${e.id}`, p256dh: "k", auth: "a" } });
  return { id: e.id, token, name: e.studentName };
}
const newLesson = (s: School, enrollmentId: string, slot: string, data: Partial<Prisma.CourseLessonUncheckedCreateInput> = {}) =>
  db.courseLesson.create({ data: { storeId: s.id, enrollmentId, slot, minutes: 60, professionalName: "Bia", ...data } }).then((l) => l.id);
const row = (id: string) => db.enrollment.findUniqueOrThrow({ where: { id } });
const lessonRow = (id: string) => db.courseLesson.findUniqueOrThrow({ where: { id } });
const to = (id: string) => push.sent.filter((p) => p.endpoint.endsWith(id));
const queue = () => {
  const sent: { id: string; delay: number }[] = [];
  return { sent, send: async (id: string, delay: number) => void sent.push({ id, delay }) };
};
const taken = async (classId: string, now?: Date) => (await C.takenSeats(db, [classId], now)).get(classId) ?? 0;

let school: School;
beforeAll(async () => {
  vi.stubEnv("AUTH_SECRET", "segredo-de-teste-com-32-caracteres!!");
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  school = await newSchool();
});
beforeEach(async () => {
  // o que o teste anterior deixou rodando não pode cair neste
  await Promise.allSettled(later);
  push.sent.length = 0;
  push.code = 0;
  mail.sent.length = 0;
  later.length = 0;
});
afterAll(async () => {
  await Promise.allSettled(later);
  vi.unstubAllEnvs();
  await db.store.deleteMany({ where: { id: { in: stores } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

describe("lembrete de aula", () => {
  const SLOT = "2027-03-12|15:00"; // sexta
  const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00-03:00`);
  it("véspera e 2 horas antes, uma vez cada, com o link do aluno", async () => {
    const e = await enroll(school);
    const l = await newLesson(school, e.id, SLOT);
    const q = queue();
    await P.lessonsBooked([l, l], at("2027-03-10", "15:00"), q.send);
    expect(q.sent).toEqual([{ id: `aula:${l}`, delay: 86_400 }]);
    expect(P.isSchoolMessage(q.sent[0].id)).toBe(true);
    expect(await P.handleSchoolMessage(q.sent[0].id, at("2027-03-11", "15:00"), q.send)).toBe("sent");
    expect(q.sent[1]).toEqual({ id: `aula:${l}`, delay: 22 * 3600 });
    expect(to(e.id)).toMatchObject([{ title: "Amanhã às 15:00 · Escola Exemplo", url: `/matricula/${e.id}?t=${e.token}` }]);
    expect(to(e.id)[0].body).toBe(`${e.name.split(" ")[0]}: Inglês com Bia.\nNão vai poder ir? Toque para avisar.`);
    // a mesma mensagem duas vezes
    expect(await P.handleSchoolMessage(`aula:${l}`, at("2027-03-11", "15:01"), queue().send)).toBe("requeued");
    expect(await P.handleSchoolMessage(`aula:${l}`, at("2027-03-12", "13:00"), q.send)).toBe("sent");
    expect(await P.handleSchoolMessage(`aula:${l}`, at("2027-03-12", "13:01"), q.send)).toBe("skipped");
    expect(to(e.id).map((p) => p.title)).toEqual(["Amanhã às 15:00 · Escola Exemplo", "Hoje às 15:00 · Escola Exemplo"]);
  });
  it("a aula mudou ou foi desmarcada depois de a mensagem ir para a fila", async () => {
    const e = await enroll(school);
    const [moved, gone] = [await newLesson(school, e.id, SLOT), await newLesson(school, e.id, "2027-03-12|17:00")];
    await db.courseLesson.update({ where: { id: moved }, data: { slot: "2027-03-15|10:00" } });
    await db.courseLesson.update({ where: { id: gone }, data: { status: "CANCELLED" } });
    const q = queue();
    expect(await P.handleSchoolMessage(`aula:${moved}`, at("2027-03-11", "15:00"), q.send)).toBe("requeued");
    expect(q.sent).toEqual([{ id: `aula:${moved}`, delay: (2 * 24 + 19) * 3600 }]);
    expect(await P.handleSchoolMessage(`aula:${gone}`, at("2027-03-11", "17:00"), q.send)).toBe("skipped");
    expect(await P.handleSchoolMessage("aula:nao-existe", at("2027-03-11", "17:00"), q.send)).toBe("skipped");
    expect(push.sent).toEqual([]);
  });
  it("só de aula confirmada, na escola que deixou ligado, e não do que a pessoa acabou de marcar", async () => {
    const off = await newSchool();
    await pilot(off, { remind: false });
    const cases = [
      [await newLesson(school, (await enroll(school, { status: "NEW", kind: "TRIAL" })).id, SLOT), "2027-03-11"],
      [await newLesson(off, (await enroll(off)).id, SLOT), "2027-03-11"],
    ] as const;
    for (const [l, day] of cases) expect(await P.handleSchoolMessage(`aula:${l}`, at(day, "16:00"), queue().send)).toBe("skipped");
    // marcada 20 h antes: só o de 2 horas
    const l = await newLesson(school, (await enroll(school)).id, SLOT, { updatedAt: at("2027-03-11", "19:00") });
    expect(await P.handleSchoolMessage(`aula:${l}`, at("2027-03-11", "20:00"), queue().send)).toBe("requeued");
    expect(await P.handleSchoolMessage(`aula:${l}`, at("2027-03-12", "13:30"), queue().send)).toBe("sent");
    expect(push.sent).toHaveLength(1);
  });
  it("a escola responder de novo não apaga o lembrete das aulas que já estavam marcadas", async () => {
    const e = await enroll(school, { answeredAt: at("2027-03-11", "14:00") });
    const l = await newLesson(school, e.id, SLOT, { updatedAt: at("2027-03-01", "09:00") });
    expect(await P.handleSchoolMessage(`aula:${l}`, at("2027-03-11", "15:00"), queue().send)).toBe("sent");
    await db.enrollment.update({ where: { id: e.id }, data: { answeredAt: at("2027-03-12", "12:30") } });
    expect(await P.handleSchoolMessage(`aula:${l}`, at("2027-03-12", "13:00"), queue().send)).toBe("sent");
    expect(push.sent).toHaveLength(2);
    // confirmada agora: quem acabou de saber não é lembrado em seguida
    const m = await newLesson(school, (await enroll(school)).id, SLOT, { updatedAt: at("2027-03-01", "09:00") });
    const q = queue();
    await P.lessonsBooked([m], at("2027-03-11", "15:00"), q.send);
    expect(q.sent).toEqual([{ id: `aula:${m}`, delay: 22 * 3600 }]);
  });
  it("não chegou: a fila tenta de novo, e o de 2 horas não perde a vez", async () => {
    const e = await enroll(school);
    const l = await newLesson(school, e.id, SLOT, { updatedAt: at("2027-03-01", "10:00") });
    push.code = 503;
    await expect(P.handleSchoolMessage(`aula:${l}`, at("2027-03-11", "15:00"), queue().send)).rejects.toThrow("nenhum aviso saiu");
    expect(await lessonRow(l)).toMatchObject({ dayRemindedAt: null, updatedAt: at("2027-03-01", "10:00") });
    push.code = 0;
    const two = await Promise.all([0, 1].map(() => P.handleSchoolMessage(`aula:${l}`, at("2027-03-11", "15:02"), queue().send)));
    expect(two.sort()).toEqual(["requeued", "sent"]);
    expect(to(e.id)).toHaveLength(1);
  });
  it("a passada da manhã manda o que já está na hora e marca o resto do dia", async () => {
    const s = await newSchool();
    const u = await newUser();
    const now = at("2027-03-11", "08:37");
    const known = { updatedAt: at("2027-03-01", "10:00") };
    const mine = (await enroll(s, { userId: u.id }, false)).id;
    const [due, later1, far] = [await newLesson(s, mine, "2027-03-12|08:00", known), await newLesson(s, mine, SLOT, known), await newLesson(s, mine, "2027-03-20|15:00", known)];
    const q = queue();
    expect((await P.runLessonPilot(now, { storeIds: [s.id], send: q.send })).reminders).toBe(2);
    expect(mail.sent.map((m) => m.to)).toEqual([u.email]);
    expect(q.sent.map((m) => m.id).sort()).toEqual([`aula:${due}`, `aula:${later1}`].sort());
    expect((await lessonRow(far)).dayRemindedAt).toBeNull();
    // de novo no mesmo dia não repete
    await P.runLessonPilot(new Date(now.getTime() + 60_000), { storeIds: [s.id], send: q.send });
    expect(mail.sent).toHaveLength(1);
  });
});

describe("aula de ontem", () => {
  it("vira dada, menos a falta, a de hoje e a que ninguém confirmou; na escola que desligou, nada muda", async () => {
    const s = await newSchool({ state: "MS" });
    const off = await newSchool();
    await pilot(off, { autoDone: false });
    const e = (await enroll(s)).id;
    const wait = (await enroll(s, { status: "NEW", kind: "TRIAL" })).id;
    const ids = {
      done: await newLesson(s, e, "2027-03-11|21:00"),
      missed: await newLesson(s, e, "2027-03-10|10:00", { status: "MISSED" }),
      pending: await newLesson(s, wait, "2027-03-10|10:00"),
      off: await newLesson(off, (await enroll(off)).id, "2027-03-10|10:00"),
    };
    // 00:30 em SP ainda é 23:30 do dia 11 em MS
    const opts = { storeIds: [s.id, off.id], send: queue().send };
    expect((await P.runLessonPilot(new Date("2027-03-12T00:30:00-03:00"), opts)).closed).toBe(0);
    expect((await P.runLessonPilot(new Date("2027-03-12T08:37:00-03:00"), opts)).closed).toBe(1);
    expect(await Promise.all(Object.values(ids).map(async (id) => (await lessonRow(id)).status))).toEqual(["DONE", "MISSED", "BOOKED", "BOOKED"]);
  });
});

describe("a fila de espera anda sozinha", () => {
  const wait = (s: School, classId: string, min: number, aviso = true, data = {}) => enroll(s, { status: "WAITLIST", classId, classText: "Básico 1 · Ter e qui", createdAt: new Date(Date.now() - (60 - min) * 60_000), ...data }, aviso);
  const past = async (id: string) => new Date((await row(id)).holdUntil!.getTime() + 1000);

  it("guarda para o primeiro, avisa, e ninguém passa na frente", async () => {
    const c = await newClass(school);
    const inside = await enroll(school, { classId: c });
    const [a, b] = [await wait(school, c, 1), await wait(school, c, 2)];
    await P.seatFreed(c);
    expect((await row(a.id)).holdUntil).toBeNull();
    await db.enrollment.update({ where: { id: inside.id }, data: { status: "CANCELLED" } });
    // antes mesmo de a fila andar, a vaga já não é de quem chega agora
    expect(await taken(c)).toBe(1);
    const q = queue();
    await Promise.all([P.seatFreed(c, new Date(), q.send), P.seatFreed(c, new Date(), q.send)]);
    const held = (await row(a.id)).holdUntil!;
    expect(held.getTime() - Date.now()).toBeGreaterThan(47 * HOUR);
    expect((await row(b.id)).holdUntil).toBeNull();
    expect(await taken(c)).toBe(1);
    expect(to(a.id)).toMatchObject([{ title: "Abriu uma vaga em Inglês", url: `/matricula/${a.id}?t=${a.token}` }]);
    expect(to(a.id)[0].body).toContain('Toque em "Quero a vaga".');
    expect(q.sent).toHaveLength(1);
    expect(q.sent[0].id).toBe(`turma:${c}`);
    // a mensagem que chega antes da hora não tira a vaga de ninguém
    expect(await P.handleSchoolMessage(`turma:${c}`, new Date(), q.send)).toBe("skipped");
    expect((await row(a.id)).holdUntil).toEqual(held);
    expect(push.sent).toHaveLength(1);
  });
  it("passou o prazo: vai para o próximo, e acabou a fila a vaga abre para todos", async () => {
    const c = await newClass(school);
    const [a, b] = [await wait(school, c, 1), await wait(school, c, 2)];
    await P.seatFreed(c);
    const q = queue();
    const t1 = await past(a.id);
    expect(await P.handleSchoolMessage(`turma:${c}`, t1, q.send)).toBe("sent");
    expect(await row(a.id)).toMatchObject({ status: "WAITLIST", holdUntil: null, holdMissedAt: t1 });
    expect((await row(b.id)).holdUntil!.getTime()).toBeGreaterThan(t1.getTime());
    expect([to(a.id).length, to(b.id).length, q.sent.length]).toEqual([1, 1, 1]);
    const t2 = await past(b.id);
    expect(await P.handleSchoolMessage(`turma:${c}`, t2, q.send)).toBe("skipped");
    expect(await taken(c, t2)).toBe(0);
    // chegou tarde, mas a vaga ainda é de ninguém
    await expect(P.claimSeat({ id: a.id, token: a.token, viewerId: null }, t2)).resolves.toEqual({ changed: true });
    await expect(P.claimSeat({ id: b.id, token: b.token, viewerId: null }, t2)).rejects.toThrow("foi para a próxima pessoa");
  });
  it("Quero a vaga: só quem é da vez, com o link ou a conta; a escola fica sabendo, e dois toques não fazem nada", async () => {
    const c = await newClass(school);
    const u = await newUser();
    const [a, b] = [await wait(school, c, 1, true, { userId: u.id }), await wait(school, c, 2)];
    await P.seatFreed(c);
    await expect(P.claimSeat({ id: b.id, token: b.token, viewerId: null })).rejects.toThrow("Ainda não é a sua vez");
    for (const x of [{ id: a.id, token: b.token, viewerId: null }, { id: a.id, token: null, viewerId: null }, { id: a.id, token: null, viewerId: school.ownerId }, { id: "x'--", token: a.token, viewerId: null }])
      await expect(P.claimSeat(x)).rejects.toBeInstanceOf(EnrollError);
    const both = await Promise.all([P.claimSeat({ id: a.id, token: null, viewerId: u.id }), P.claimSeat({ id: a.id, token: a.token, viewerId: null })]);
    expect(both.map((r) => r.changed).sort()).toEqual([false, true]);
    await Promise.all(later);
    expect(await row(a.id)).toMatchObject({ status: "NEW", holdUntil: null, holdMissedAt: null });
    expect(mail.sent.map((m) => m.to)).toEqual([school.ownerEmail]);
    expect(mail.sent[0].subject).toContain("vaga");
    // nem telefone, nem sobrenome, nem o segredo do link
    const p = await row(a.id);
    expect(mail.sent[0].text).not.toContain(p.customerPhone);
    expect(mail.sent[0].text).not.toContain(a.token);
    expect(mail.sent[0].text).not.toContain(a.name);
    expect(await taken(c)).toBe(1);
  });
  it("a escola pode mais: chama várias de uma vez, desliga a fila ou fecha a turma", async () => {
    const s = await newSchool();
    const c = await newClass(s, { seats: 2 });
    const all = [await wait(s, c, 1), await wait(s, c, 2), await wait(s, c, 3)];
    const holds = async () => (await Promise.all(all.map((e) => row(e.id)))).map((e) => e.holdUntil !== null);
    await pilot(s, { queue: false });
    await P.seatFreed(c);
    expect([await taken(c), await holds()]).toEqual([0, [false, false, false]]);
    await pilot(s, { holdHours: 24 });
    await db.courseClass.update({ where: { id: c }, data: { open: false } });
    await P.seatFreed(c);
    expect(await holds()).toEqual([false, false, false]);
    await db.courseClass.update({ where: { id: c }, data: { open: true } });
    // ninguém avisou que abriu: a passada da manhã anda a fila
    expect((await P.runLessonPilot(new Date(), { storeIds: [s.id], send: queue().send })).held).toBe(2);
    expect(await holds()).toEqual([true, true, false]);
    expect((await row(all[0].id)).holdUntil!.getTime() - Date.now()).toBeLessThan(37 * HOUR);
  });
  it("cada vaga guardada tem a mensagem do prazo dela, também quando outra já estava guardada", async () => {
    const s = await newSchool();
    const c = await newClass(s, { seats: 1 });
    const [a, b, d] = [await wait(s, c, 1), await wait(s, c, 2), await wait(s, c, 3)];
    const [t0, q] = [new Date(), queue()];
    await P.seatFreed(c, t0, q.send);
    await db.courseClass.update({ where: { id: c }, data: { seats: 2 } });
    const t1 = new Date(t0.getTime() + 30 * HOUR);
    await P.seatFreed(c, t1, q.send);
    const due = async (id: string, from: Date) => Math.ceil(((await row(id)).holdUntil!.getTime() - from.getTime()) / 1000) + 30;
    expect(q.sent.map((m) => m.delay)).toEqual([await due(a.id, t0), await due(b.id, t1)]);
    // a passada da manhã refaz as duas
    const again = queue();
    const t2 = new Date(t0.getTime() + 31 * HOUR);
    await P.runLessonPilot(t2, { storeIds: [s.id], send: again.send });
    expect(again.sent.map((m) => m.delay).sort((x, y) => x - y)).toEqual([await due(a.id, t2), await due(b.id, t2)]);
    // quem chega tarde passa a vez, e a de quem entrou agora também é programada
    const late = queue();
    const t3 = await past(a.id);
    await expect(P.claimSeat({ id: a.id, token: a.token, viewerId: null }, t3, late.send)).rejects.toThrow("foi para a próxima pessoa");
    expect(late.sent).toEqual([{ id: `turma:${c}`, delay: await due(d.id, t3) }]);
  });
  it("sem por onde avisar a pessoa, a escola é chamada a falar com ela", async () => {
    const s = await newSchool();
    const c = await newClass(s);
    const a = await wait(s, c, 1, false);
    await P.seatFreed(c);
    expect(mail.sent.map((m) => m.to)).toEqual([s.ownerEmail]);
    expect(mail.sent[0].text).toContain("Chame no WhatsApp");
    expect(mail.sent[0].text).toContain(`/painel/pedidos/matriculas?matricula=${a.id}`);
  });
  it("conta apagada solta a vaga e a fila anda", async () => {
    const c = await newClass(school);
    const u = await newUser();
    await enroll(school, { classId: c, userId: u.id });
    const a = await wait(school, c, 1);
    expect(await eraseAccount(u.id)).toMatchObject({ ok: true });
    await Promise.all(later);
    expect((await row(a.id)).holdUntil).not.toBeNull();
    expect(to(a.id)).toHaveLength(1);
  });
  it("a escola pode diminuir as vagas até as que têm dono, mas não abaixo da vaga guardada", async () => {
    const c = await newClass(school, { seats: 3 });
    await wait(school, c, 1);
    await P.seatFreed(c);
    const klass = { id: c, name: "Básico 1", days: [2, 4], start: 1140, end: 1200 };
    await expect(C.saveClass(school.id, school.productId, { ...klass, seats: 0 })).rejects.toThrow();
    await wait(school, c, 2);
    await P.seatFreed(c);
    await expect(C.saveClass(school.id, school.productId, { ...klass, seats: 1 })).rejects.toThrow("2 vagas ocupadas");
    await C.saveClass(school.id, school.productId, { ...klass, seats: 2 });
    expect((await C.panelClasses(school.id, school.productId)).find((x) => x.id === c)).toMatchObject({ taken: 2, waiting: 2, seatsLeft: 0 });
  });
});

describe("depois das experimentais", () => {
  const NOW = new Date("2027-03-12T08:37:00-03:00");
  const trial = (s: School, classId: string | null, data = {}, aviso = true) => enroll(s, { kind: "TRIAL", classId, lessonsTotal: 2, trialDays: 30, missCounts: true, availability: [{ day: 2, start: 600, end: 720 }], perWeek: 1, availabilityNote: "à tarde", ...data }, aviso);

  it("na última aula convida uma vez, com as turmas que têm vaga, e apaga quando a pessoa pode", async () => {
    const s = await newSchool();
    const full = await newClass(s, { name: "Cheia" });
    await newClass(s, { name: "Tarde", days: [1], start: 840, end: 900 });
    await enroll(s, { classId: full });
    const e = await trial(s, full);
    await newLesson(s, e.id, "2027-03-04|19:00", { status: "DONE", classId: full });
    await P.lessonClosed(e.id, NOW);
    expect((await row(e.id)).trialEndedAt).toBeNull();
    await newLesson(s, e.id, "2027-03-11|19:00", { classId: full });
    const opts = { storeIds: [s.id], send: queue().send };
    expect(await P.runLessonPilot(NOW, opts)).toMatchObject({ closed: 1, invited: 1 });
    await Promise.all([P.lessonClosed(e.id, NOW), P.runLessonPilot(NOW, opts)]);
    expect(to(e.id)).toMatchObject([{ title: "Gostou das aulas de Inglês?", body: "Tem vaga: Segunda, 14:00 às 15:00.\nEscola Exemplo", url: `/loja/${s.slug}?produto=${s.productId}` }]);
    expect(await row(e.id)).toMatchObject({ status: "CONFIRMED", trialEndedAt: NOW, availability: null, perWeek: null, availabilityNote: "" });
  });
  it("não convida quem só faltou, quem já se matriculou, nem na escola que desligou; todos ficam marcados", async () => {
    const s = await newSchool();
    await newClass(s, { seats: 9 });
    const [missed, already] = [await trial(s, null), await trial(s, null, { studentName: "Caio Exemplo", customerPhone: "18990000077" })];
    for (const day of ["2027-03-09", "2027-03-11"]) {
      await newLesson(s, missed.id, `${day}|10:00`, { status: "MISSED" });
      await newLesson(s, already.id, `${day}|10:00`, { status: "DONE" });
    }
    await enroll(s, { status: "NEW", studentName: "Caio Exemplo", customerPhone: "18990000077" }, false);
    await P.lessonClosed(missed.id, NOW);
    await P.lessonClosed(already.id, NOW);
    await pilot(s, { invite: false });
    const quiet = await trial(s, null, { lessonsTotal: 1 });
    await newLesson(s, quiet.id, "2027-03-11|12:00", { status: "DONE" });
    await P.lessonClosed(quiet.id, NOW);
    expect(push.sent).toEqual([]);
    for (const e of [missed, already, quiet]) expect((await row(e.id)).trialEndedAt).toEqual(NOW);
  });
  it("o prazo acabou com aula sobrando: também terminou", async () => {
    const s = await newSchool();
    const e = await trial(s, null, { trialDays: 7 });
    await newLesson(s, e.id, "2027-03-05|10:00", { status: "DONE" });
    const opts = { storeIds: [s.id], send: queue().send };
    expect((await P.runLessonPilot(NOW, opts)).invited).toBe(0);
    expect((await P.runLessonPilot(new Date(NOW.getTime() + 24 * HOUR), opts)).invited).toBe(1);
  });
});

describe("a turma mudou de horário", () => {
  it("avisa quem está nela, leva as experimentais junto e devolve quem não tem aviso ligado", async () => {
    const s = await newSchool();
    const c = await newClass(s, { seats: 5 });
    const text = "Básico 1 · Ter e qui, 19:00 às 20:00";
    const on = await enroll(s, { classId: c, classText: text });
    const mute = await enroll(s, { classId: c, classText: text, studentName: "Bento Exemplo", guardianName: "Clara Exemplo" }, false);
    const gone = await enroll(s, { classId: c, classText: text, status: "CANCELLED" });
    const t = await enroll(s, { classId: c, classText: text, kind: "TRIAL", lessonsTotal: 2 });
    const now = new Date("2027-03-08T10:00:00-03:00"); // segunda
    const morning = await newLesson(s, t.id, "2027-03-08|09:00", { classId: c }); // hoje, já foi
    const [past, l1, l2] = [await newLesson(s, t.id, "2027-03-04|19:00", { classId: c }), await newLesson(s, t.id, "2027-03-09|19:00", { classId: c, dayRemindedAt: now }), await newLesson(s, t.id, "2027-03-11|19:00", { classId: c })];

    const input = { id: c, name: "Básico 1", days: [3, 5], start: 1080, end: 1170, seats: 5 };
    const saved = await C.saveClass(s.id, s.productId, input, now);
    expect(saved).toEqual({ id: c, before: { when: "Ter e qui, 19:00 às 20:00", startsOn: null }, moved: [l1, l2], placed: true });
    expect(await lessonRow(l1)).toMatchObject({ slot: "2027-03-10|18:00", minutes: 90, dayRemindedAt: null });
    expect((await lessonRow(l2)).slot).toBe("2027-03-12|18:00");
    expect([(await lessonRow(past)).slot, (await lessonRow(morning)).slot]).toEqual(["2027-03-04|19:00", "2027-03-08|09:00"]);
    expect((await row(on.id)).classText).toBe("Básico 1 · Qua e sex, 18:00 às 19:30");
    expect((await row(gone.id)).classText).toBe(text);

    const r = await P.classTimeChanged(c, saved.before!, now);
    await Promise.all(later);
    expect(r.told).toBe(2);
    expect(r.notices).toMatchObject([{ enrollmentId: mute.id, studentName: "Bento Exemplo" }]);
    expect(r.notices[0].message).toBe("Oi, Clara! Aqui é Escola Exemplo. O horário de Inglês de Bento mudou. Agora: Qua e sex, 18:00 às 19:30. Antes: Ter e qui, 19:00 às 20:00.");
    expect([to(on.id).length, to(gone.id).length]).toEqual([1, 0]);
    expect(to(on.id)[0]).toMatchObject({ title: "Mudou o horário de Inglês" });
    expect(to(t.id)[0].body).toContain("Sua próxima aula: quarta, 10/03, às 18:00.");

    // salvar sem mudar dia nem hora não avisa ninguém
    expect(await C.saveClass(s.id, s.productId, { ...input, name: "Básico A", seats: 6 }, now)).toEqual({ id: c, before: null, moved: [], placed: false });
    expect((await row(on.id)).classText).toBe("Básico A · Qua e sex, 18:00 às 19:30");
  });
});

it("aluno sem aviso ligado: a escola recebe a conversa pronta, sem o link da matrícula; com aviso, nada", async () => {
  const { silentChat } = await import("@/lib/lesson-chat");
  const mute = await enroll(school, { studentName: "Bento Exemplo", guardianName: "Clara Exemplo" }, false);
  const [l1, l2] = [await newLesson(school, mute.id, "2027-03-09|19:00"), await newLesson(school, mute.id, "2027-03-11|19:00")];
  const text = async (...a: Parameters<typeof silentChat>) => decodeURIComponent((await silentChat(...a)) ?? "").replace(/\+/g, " ");
  expect(await text(mute.id, "moved", [l1])).toContain("Oi, Clara! Aqui é Escola Exemplo. A aula de Inglês de Bento mudou. Agora é terça, 09/03, às 19:00");
  const all = await text(mute.id, "confirmed", [l1, l2]);
  expect(all).toContain("Aulas marcadas em Inglês de Bento. 2 aulas: ter e qui, 19:00.");
  expect(all).not.toContain("/matricula/");
  expect(await silentChat(mute.id, "moved", [])).toBeNull();
  const on = await enroll(school);
  expect(await silentChat(on.id, "moved", [await newLesson(school, on.id, "2027-03-09|19:00")])).toBeNull();
});

describe("pedido parado", () => {
  it("lembra a escola no dia seguinte, uma vez por pedido; pedir de novo conta de novo", async () => {
    const s = await newSchool();
    const now = new Date();
    const ago = (h: number) => new Date(now.getTime() - h * HOUR);
    const run = (t = now) => remindUnansweredEnrollments({ storeIds: [s.id], now: t });
    await enroll(s, { status: "NEW", createdAt: ago(10) });
    expect(await run()).toBe(0);
    const old = await enroll(s, { status: "NEW", createdAt: ago(25) });
    // chamado da espera há pouco: a escola ainda não deve resposta. Com opções esperando o aluno, a vez é dele
    await enroll(s, { status: "NEW", createdAt: ago(200), answeredAt: ago(2) });
    await enroll(s, { status: "NEW", createdAt: ago(30), offers: [{ slot: "2099-01-05|10:00", professionalId: null, professionalName: null }], offersAt: ago(26) });
    expect(await run()).toBe(1);
    expect(await run()).toBe(0);
    expect((await row(old.id)).storeRemindedAt).toEqual(now);
    // aluno do pacote que disse quando pode
    const pack = await enroll(s, { createdAt: ago(900), askedAt: ago(24) });
    expect(await run()).toBe(1);
    expect(mail.sent.at(-1)!.text).toContain("disse quando pode fazer as aulas de Inglês");
    await db.enrollment.update({ where: { id: pack.id }, data: { askedAt: new Date(now.getTime() + HOUR) } });
    expect(await run()).toBe(0);
    expect(await run(new Date(now.getTime() + 25 * HOUR))).toBeGreaterThanOrEqual(1);
    expect((await row(pack.id)).storeRemindedAt!.getTime()).toBe(now.getTime() + 25 * HOUR);
  });
});

it("o que a pessoa disse some de pedido encerrado por qualquer caminho, sem renovar o prazo de guarda", async () => {
  const s = await newSchool();
  const e = await enroll(s, { status: "DECLINED", availability: [{ day: 1, start: 600, end: 660 }], availabilityNote: "x", askedAt: new Date(), updatedAt: new Date("2026-01-01T00:00:00Z") });
  await P.runLessonPilot(new Date(), { storeIds: [s.id], send: queue().send });
  expect(await row(e.id)).toMatchObject({ availability: null, availabilityNote: "", askedAt: null, updatedAt: new Date("2026-01-01T00:00:00Z") });
});
