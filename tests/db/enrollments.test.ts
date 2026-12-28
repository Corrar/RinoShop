/** Matrícula e experimental: vagas, espera, quem mexe em quê, transições e avisos. As aulas em si: lesson-booking.test.ts. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const sent: { endpoint: string; data: { title: string; body: string; url: string; tag: string } }[] = [];
vi.mock("web-push", () => {
  class WebPushError extends Error {}
  const sendNotification = async (sub: { endpoint: string }, body: string) => void sent.push({ endpoint: sub.endpoint, data: JSON.parse(body) });
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text: string }[] }));
vi.mock("@/lib/email", async (original) => ({
  ...(await original<typeof import("@/lib/email")>()),
  emailEnabled: () => true,
  sendEmail: async (to: string, subject: string, _html: string, text: string) => (mail.sent.push({ to, subject, text }), true),
}));

const E = await import("@/lib/enrollments");
const N = await import("@/lib/enrollment-notify");
const L = await import("@/lib/lesson-booking");
const C = await import("@/lib/courses-server");
const { enrollInputSchema, offerSeen, trialRequestSchema, LIVE_ENROLL_STATUS } = await import("@/lib/enrollment");
const { slotDay, SLOT_DAYS_AHEAD } = await import("@/lib/preferred-slot");
const { busyBlocks } = await import("@/lib/booking-server");

const TAG = `mat-${randomUUID().slice(0, 8)}`;
const HOURS = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "20:00"]]])));
const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
const BOOKING = { mode: "TIME", step: 60, pros: [{ id: "p1", name: "Bia", days: ALL_DAYS }], changeHours: 24 };
/** os limites têm os seus testes em lesson-booking.test.ts */
const RULES = { perWeek: null, perDay: null };
const TURMAS = { format: "CLASS", enrollFee: 5000, material: 18000, months: 12, trial: true, trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: true, whoBooks: "SCHOOL", lessonMin: 60, lessonsMonth: null };
const FLEX = { format: "FLEX", enrollFee: null, material: null, months: null, trial: true, trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: false, whoBooks: "STUDENT", lessonMin: 60, lessonsMonth: 2 };
/** o último dia que a agenda mostra: longe o bastante para o prazo de desmarcar */
const FAR = slotDay(new Date(), SLOT_DAYS_AHEAD - 1);
const SOON = slotDay(new Date(), 0);

const users: string[] = [];
const stores: string[] = [];
const newUser = async (name: string, role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") => {
  const u = await db.user.create({ data: { name, email: `${TAG}-${randomUUID().slice(0, 6)}@teste.vitraa`, passwordHash: "x", role } });
  users.push(u.id);
  return u;
};
const newStore = async (data: Record<string, unknown> = {}) => {
  const c = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  const owner = await newUser("Dono Exemplo", "MERCHANT");
  const s = await db.store.create({ data: { slug: `${TAG}-${stores.length}`, ownerId: owner.id, categoryId: c.id, name: "Escola Exemplo", whatsapp: "18990000000", city: "Rinópolis", state: "SP", status: "ACTIVE", openingHours: HOURS, booking: BOOKING, lessonRules: RULES, ...data } });
  stores.push(s.id);
  return s;
};
const newCourse = (storeId: string, course: object) => db.product.create({ data: { storeId, name: "Inglês", section: "Cursos", price: 25000, course } });
const newClass = (storeId: string, productId: string, seats: number, extra: Record<string, unknown> = {}) =>
  C.saveClass(storeId, productId, { name: "Turma A1", days: ALL_DAYS, start: 19 * 60, end: 20 * 60, seats, ...extra }).then((r) => r.id);
let n = 0;
/** cada pedido de uma pessoa diferente, a não ser que o teste diga quem é */
const person = (extra: Record<string, unknown> = {}) => ({ idemKey: `k-${randomUUID()}`, studentName: `Aluno${String.fromCharCode(65 + (n % 26))}${n} Exemplo`, phone: `1899${String(1_000_000 + n++).padStart(7, "0")}`, ...extra });
const ask = (extra: Record<string, unknown>) => enrollInputSchema.parse({ ...person(), ...extra });
const who = () => `teste:${randomUUID()}`;
const enroll = (extra: Record<string, unknown>, userId: string | null = null) => E.requestEnrollment(ask(extra), userId, who());
/** `slot`: uma aula escolhida */
const trial = ({ slot, ...extra }: Record<string, unknown>, userId: string | null = null) => E.requestTrial(trialRequestSchema.parse({ ...person(), lessons: [{ slot }], ...extra }), userId, who());
const book = (r: { id: string; token: string }, ...times: string[]) => L.bookMine({ id: r.id, token: r.token, viewerId: null }, times.map((t) => ({ slot: `${FAR}|${t}`, professionalId: null })));
const answer = (id: string, action: Parameters<typeof E.answerEnrollment>[2]["action"], reply = "", store = school.id) => E.answerEnrollment(store, id, { action, reply });
const row = (id: string) => db.enrollment.findUniqueOrThrow({ where: { id } });

let school: Awaited<ReturnType<typeof newStore>>;
let other: Awaited<ReturnType<typeof newStore>>;
let turmas = "";
let flex = "";

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  school = await newStore();
  other = await newStore();
  turmas = (await newCourse(school.id, TURMAS)).id;
  flex = (await newCourse(school.id, FLEX)).id;
});
beforeEach(() => {
  sent.length = 0;
  mail.sent.length = 0;
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.store.deleteMany({ where: { id: { in: stores } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

const base = (classId: string | null) => ({ storeId: school.id, productId: classId ? turmas : flex, classId });

describe("pedir matrícula", () => {
  it("guarda o combinado como estava, e o segredo só como código", async () => {
    const c = await newClass(school.id, turmas, 5);
    const r = await enroll({ ...base(c), minor: true, guardianName: "Mãe Exemplo", note: "de manhã" });
    const e = await row(r.id);
    expect(e).toMatchObject({ kind: "ENROLL", status: "NEW", courseName: "Inglês", monthly: 25000, enrollFee: 5000, material: 18000, guardianName: "Mãe Exemplo", userId: null });
    expect(e.classText).toBe("Turma A1 · Seg, ter, qua, qui, sex, sáb e dom, 19:00 às 20:00");
    expect(e.tokenHash).not.toContain(r.token);
    // preço novo depois não muda o pedido
    await db.product.update({ where: { id: turmas }, data: { price: 30000 } });
    expect((await E.getTrackedEnrollment(r.id, r.token, null))?.monthly).toBe(25000);
    await db.product.update({ where: { id: turmas }, data: { price: 25000 } });
  });
  it("disputa pela última vaga: só um entra, os outros ouvem que encheu", async () => {
    const c = await newClass(school.id, turmas, 1);
    const all = await Promise.allSettled(Array.from({ length: 5 }, () => enroll(base(c))));
    expect(all.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const r of all) if (r.status === "rejected") expect(r.reason).toBeInstanceOf(E.ClassFullError);
    expect(await db.enrollment.count({ where: { classId: c } })).toBe(1);
  });
  it("lista de espera: entra na ordem, não ocupa vaga, e a escola chama quando abre", async () => {
    const c = await newClass(school.id, turmas, 1);
    const inside = await enroll(base(c));
    const [w1, w2] = [await enroll({ ...base(c), waitlist: true }), await enroll({ ...base(c), waitlist: true })];
    expect([w1.status, w2.status]).toEqual(["WAITLIST", "WAITLIST"]);
    expect((await E.getTrackedEnrollment(w2.id, w2.token, null))?.waitPos).toBe(2);
    expect((await C.storeCourses(school.id))[turmas].classes.find((x) => x.id === c)?.seatsLeft).toBe(0);
    await expect(answer(w1.id, "call")).rejects.toThrow("ainda está cheia");
    await answer(inside.id, "decline");
    expect(await answer(w1.id, "call")).toEqual({ changed: true, status: "NEW" });
    // a vaga é dela: a segunda não passa
    await expect(answer(w2.id, "call")).rejects.toThrow("ainda está cheia");
    expect((await E.getTrackedEnrollment(w2.id, w2.token, null))?.waitPos).toBe(1);
  });
  it("quem deixou a vez passar vai para depois dos outros, e o lugar na fila diz isso", async () => {
    const c = await newClass(school.id, turmas, 1);
    await enroll(base(c));
    const [w1, w2, w3] = [await enroll({ ...base(c), waitlist: true }), await enroll({ ...base(c), waitlist: true }), await enroll({ ...base(c), waitlist: true })];
    const pos = async (w: { id: string; token: string }) => (await E.getTrackedEnrollment(w.id, w.token, null))?.waitPos;
    await db.enrollment.update({ where: { id: w1.id }, data: { holdMissedAt: new Date() } });
    expect([await pos(w1), await pos(w2), await pos(w3)]).toEqual([3, 1, 2]);
    await db.enrollment.update({ where: { id: w2.id }, data: { holdMissedAt: new Date() } });
    expect([await pos(w1), await pos(w2), await pos(w3)]).toEqual([2, 3, 1]);
  });
  it("a escola chama quem está com a vaga guardada: ele não disputa com ele mesmo", async () => {
    const c = await newClass(school.id, turmas, 1);
    const inside = await enroll(base(c));
    const w = await enroll({ ...base(c), waitlist: true });
    expect(await answer(inside.id, "decline")).toMatchObject({ freed: c });
    await db.enrollment.update({ where: { id: w.id }, data: { holdUntil: new Date(Date.now() + 3600_000) } });
    expect(await answer(w.id, "call")).toMatchObject({ changed: true, status: "NEW" });
    expect((await row(w.id)).holdUntil).toBeNull();
  });
  it("com vaga, pedir a espera entra direto; a espera nunca passa na frente sem a escola", async () => {
    const c = await newClass(school.id, turmas, 2);
    expect((await enroll({ ...base(c), waitlist: true })).status).toBe("NEW");
  });
  it("reenvio devolve o mesmo pedido; a chave de outra conta ou curso não", async () => {
    const c = await newClass(school.id, turmas, 3);
    const u = await newUser("Ana Exemplo");
    const i = ask(base(c));
    const [a, b] = await Promise.all([E.requestEnrollment(i, u.id, who()), E.requestEnrollment(i, u.id, who())]);
    expect(a.id).toBe(b.id);
    expect([a.created, b.created].sort()).toEqual([false, true]);
    await expect(E.requestEnrollment(i, null, who())).rejects.toThrow("Pedido inválido");
    await expect(E.requestEnrollment({ ...i, productId: flex, classId: null }, u.id, who())).rejects.toThrow("Pedido inválido");
  });
  it("a mesma pessoa não pede duas vezes o mesmo curso; a irmã no mesmo telefone pode", async () => {
    const c = await newClass(school.id, turmas, 9);
    const phone = "18990000001";
    const first = await enroll({ ...base(c), studentName: "Ana Clara Exemplo", phone });
    await expect(enroll({ ...base(c), studentName: "ana clara", phone })).rejects.toThrow("já tem um pedido");
    await enroll({ ...base(c), studentName: "Ana Julia Exemplo", phone });
    await answer(first.id, "decline");
    await enroll({ ...base(c), studentName: "Ana Clara", phone });
  });
  it("turma fechada, de outro curso ou de outra escola, curso fora do ar e escola pausada", async () => {
    const closed = await newClass(school.id, turmas, 3, { open: false });
    await expect(enroll(base(closed))).rejects.toThrow("não recebe matrícula nova");
    const theirs = await newCourse(other.id, TURMAS);
    const theirClass = await newClass(other.id, theirs.id, 3);
    await expect(enroll(base(theirClass))).rejects.toThrow("não existe mais");
    await expect(enroll({ storeId: school.id, productId: theirs.id, classId: theirClass })).rejects.toThrow("não está mais disponível");
    await expect(enroll({ ...base("x"), classId: null })).rejects.toThrow("Escolha a turma");
    const plain = await db.product.create({ data: { storeId: school.id, name: "Apostila", section: "Material", price: 100 } });
    await expect(enroll({ storeId: school.id, productId: plain.id, classId: null })).rejects.toThrow("não está mais disponível");
    await db.store.update({ where: { id: other.id }, data: { acceptingOrders: false } });
    await expect(enroll({ storeId: other.id, productId: theirs.id, classId: theirClass })).rejects.toThrow("pausou");
    await db.store.update({ where: { id: other.id }, data: { acceptingOrders: true } });
  });
  it("curso mudou com a página aberta: não grava outro valor nem outro horário sem a pessoa ver", async () => {
    const p = await newCourse(school.id, TURMAS);
    const c = await newClass(school.id, p.id, 5);
    const look = async () => {
      const live = (await C.storeCourses(school.id))[p.id];
      const { price } = await db.product.findUniqueOrThrow({ where: { id: p.id } });
      return offerSeen(price, live.course, live.classes.find((k) => k.id === c) ?? null);
    };
    const at = { storeId: school.id, productId: p.id, classId: c };
    const changed = async (change: () => Promise<unknown>) => {
      const seen = await look();
      await change();
      await expect(enroll({ ...at, seen })).rejects.toThrow("mudou");
      expect(await db.enrollment.count({ where: { productId: p.id } })).toBe(0);
    };
    await changed(() => db.product.update({ where: { id: p.id }, data: { price: 30000 } }));
    await changed(() => db.product.update({ where: { id: p.id }, data: { course: { ...TURMAS, material: 25000 } } }));
    await changed(() => C.saveClass(school.id, p.id, { id: c, name: "Turma A1", days: [1], start: 7 * 60, end: 8 * 60, seats: 5 }));
    await changed(() => db.product.update({ where: { id: p.id }, data: { course: FLEX } }));
    await db.product.update({ where: { id: p.id }, data: { course: TURMAS } });
    const seen = await look();
    const i = ask({ ...at, seen });
    const r = await E.requestEnrollment(i, null, who());
    expect(r.status).toBe("NEW");
    // reenvio de quem já tinha chegado continua devolvendo o mesmo, mesmo com o valor novo
    await db.product.update({ where: { id: p.id }, data: { price: 40000 } });
    expect(await E.requestEnrollment(i, null, who())).toMatchObject({ id: r.id, created: false });
  });
  it("muitos envios da mesma pessoa param", async () => {
    const c = await newClass(school.id, turmas, 50);
    const me = who();
    for (let i = 0; i < 10; i++) await E.requestEnrollment(ask(base(c)), null, me);
    await expect(E.requestEnrollment(ask(base(c)), null, me)).rejects.toThrow("Muitos pedidos seguidos");
  });
});

describe("quem abre e quem mexe", () => {
  it("sem o segredo do link, ou com o de outra matrícula, não abre nem cancela", async () => {
    const c = await newClass(school.id, turmas, 5);
    const [a, b] = [await enroll(base(c)), await enroll(base(c))];
    for (const token of [null, "", "errado", b.token]) {
      expect(await E.getTrackedEnrollment(a.id, token, null)).toBeNull();
      await expect(E.cancelEnrollment(a.id, token, null)).rejects.toThrow("não encontrada");
    }
    const [me, stranger] = [await newUser("Ana"), await newUser("Outra")];
    const mine = await enroll(base(c), me.id);
    expect(await E.getTrackedEnrollment(mine.id, null, stranger.id)).toBeNull();
    const seen = await E.getTrackedEnrollment(mine.id, null, me.id);
    expect(seen).toMatchObject({ id: mine.id, hasAccount: true });
    expect(JSON.stringify(seen)).not.toContain(me.id);
    expect(JSON.stringify(E.enrollmentSnapshot(seen!))).not.toContain((await row(mine.id)).tokenHash);
  });
  it("outra loja não responde, não apaga nem vê a matrícula alheia", async () => {
    const c = await newClass(school.id, turmas, 5);
    const r = await enroll(base(c));
    await expect(answer(r.id, "confirm", "", other.id)).rejects.toThrow("não encontrada");
    await answer(r.id, "decline");
    await expect(E.deleteEnrollmentByStore(other.id, r.id)).rejects.toThrow();
    expect((await E.listEnrollments(other.id)).map((e) => e.id)).not.toContain(r.id);
    await E.deleteEnrollmentByStore(school.id, r.id);
    expect(await db.enrollment.count({ where: { id: r.id } })).toBe(0);
  });
  it("turma: outra loja não muda, e as vagas não ficam abaixo dos alunos", async () => {
    const c = await newClass(school.id, turmas, 3);
    await enroll(base(c));
    await enroll(base(c));
    await expect(C.saveClass(other.id, turmas, { id: c, name: "X", days: [1], start: 60, end: 120, seats: 9 })).rejects.toThrow("não encontrado");
    await expect(C.saveClass(school.id, turmas, { id: c, name: "X", days: [1], start: 60, end: 120, seats: 1 })).rejects.toMatchObject({ field: "seats" });
    await C.removeClass(other.id, c);
    expect(await C.removeClass(school.id, c)).toMatchObject({ removed: false });
    expect(await db.courseClass.findUniqueOrThrow({ where: { id: c } })).toMatchObject({ open: false, name: "Turma A1" });
    const empty = await newClass(school.id, turmas, 3);
    expect(await C.removeClass(school.id, empty)).toMatchObject({ removed: true });
  });
});

describe("transições", () => {
  it("cada resposta só sai da situação certa; repetir o toque não faz nada", async () => {
    const c = await newClass(school.id, turmas, 5);
    const r = await enroll(base(c));
    for (const wrong of ["done", "cancel", "call"] as const) await (wrong === "call" ? expect(answer(r.id, wrong)).resolves.toEqual({ changed: false, status: "NEW" }) : expect(answer(r.id, wrong)).rejects.toThrow("mudou"));
    expect(await answer(r.id, "confirm", " Traga o RG ")).toEqual({ changed: true, status: "CONFIRMED" });
    expect(await answer(r.id, "confirm")).toEqual({ changed: false, status: "CONFIRMED" });
    expect((await row(r.id)).reply).toBe("Traga o RG");
    await expect(answer(r.id, "decline")).rejects.toThrow("mudou");
    // confirmada: o aluno fala com a escola
    await expect(E.cancelEnrollment(r.id, r.token, null)).rejects.toThrow("fale com a escola");
    await expect(E.deleteEnrollmentByStore(school.id, r.id)).rejects.toThrow("Encerre");
    await answer(r.id, "done");
    for (const late of ["confirm", "decline", "cancel", "call"] as const) await expect(answer(r.id, late)).rejects.toThrow("mudou");
  });
  it("confirmar e desistir ao mesmo tempo: um só vale", async () => {
    const c = await newClass(school.id, turmas, 5);
    const r = await enroll(base(c));
    const both = await Promise.allSettled([answer(r.id, "confirm"), E.cancelEnrollment(r.id, r.token, null)]);
    expect(both.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(["CONFIRMED", "CANCELLED"]).toContain((await row(r.id)).status);
  });
  it("desistir libera a vaga", async () => {
    const c = await newClass(school.id, turmas, 1);
    const r = await enroll(base(c));
    expect(await E.cancelEnrollment(r.id, r.token, null)).toEqual({ changed: true, freed: c });
    expect(await E.cancelEnrollment(r.id, r.token, null)).toEqual({ changed: false });
    expect(await row(r.id)).toMatchObject({ status: "CANCELLED", cancelledBy: "CUSTOMER" });
    expect((await enroll(base(c))).status).toBe("NEW");
  });
});

describe("aula experimental", () => {
  it("na turma: uma aula de verdade, sem ocupar vaga nem agenda, e só uma por pessoa", async () => {
    const c = await newClass(school.id, turmas, 1);
    const slot = `${FAR}|19:00`;
    const before = (await busyBlocks(db, school.id)).length;
    await expect(trial({ ...base(c), slot: `${FAR}|18:00` })).rejects.toThrow("não está mais disponível");
    const me = { studentName: "Bruno Exemplo", phone: "18990000002" };
    const r = await trial({ ...base(c), slot, ...me });
    expect(await row(r.id)).toMatchObject({ kind: "TRIAL", status: "NEW", lessonsTotal: 1 });
    expect((await busyBlocks(db, school.id)).length).toBe(before);
    await expect(trial({ ...base(c), slot, ...me })).rejects.toThrow("já pediu as aulas experimentais");
    // encerrada: continua sendo uma só. Desistiu antes: pode pedir de novo
    expect((await answer(r.id, "confirm")).lessonIds).toHaveLength(1);
    await answer(r.id, "done");
    await expect(trial({ ...base(c), slot, ...me })).rejects.toThrow("já pediu");
    expect((await enroll({ ...base(c), ...me })).status).toBe("NEW");
    const c2 = await newClass(school.id, turmas, 1);
    const gone = await trial({ ...base(c2), slot, studentName: "Caio Exemplo", phone: "18990000003" });
    await E.cancelEnrollment(gone.id, gone.token, null);
    await trial({ ...base(c2), slot, studentName: "Caio Exemplo", phone: "18990000003" });
  });
  it("no flexível: ocupa a agenda até a escola recusar", async () => {
    const slot = `${FAR}|08:00`;
    const r = await trial({ ...base(null), slot });
    expect(r.status).toBe("NEW");
    const free = async () => (await L.planTrial(school.slug, flex, { wish: { availability: [], perWeek: null, professionalId: null } }))!.days.find((d) => d.day === FAR)!.times;
    expect(await free()).not.toContain("08:00");
    await answer(r.id, "decline");
    expect(await free()).toContain("08:00");
  });
  it("escola que confirma sozinha: entra confirmada", async () => {
    await db.store.update({ where: { id: other.id }, data: { booking: { ...BOOKING, auto: true } } });
    const p = await newCourse(other.id, FLEX);
    expect((await trial({ storeId: other.id, productId: p.id, classId: null, slot: `${FAR}|10:00` })).status).toBe("CONFIRMED");
  });
});

describe("pacote flexível", () => {
  it("fora do prazo o aluno não desmarca; a escola marca falta depois que começa, e ela conta no mês", async () => {
    const r = await enroll(base(null));
    await answer(r.id, "confirm");
    const l = await db.courseLesson.create({ data: { storeId: school.id, enrollmentId: r.id, slot: `${SOON}|00:00`, minutes: 60 } });
    await expect(E.cancelLesson(r.id, r.token, null, l.id)).rejects.toThrow("24 horas antes");
    expect(await E.markLesson(school.id, l.id, "MISSED")).toEqual({ changed: true, enrollmentId: r.id });
    expect((await E.getTrackedEnrollment(r.id, r.token, null))!.schedule!.months[0]).toMatchObject({ used: 1, left: 1 });
  });
  it("encerrar a matrícula tira da agenda as aulas por dar, e as que passaram ficam", async () => {
    const r = await enroll(base(null));
    await answer(r.id, "confirm");
    const past = await db.courseLesson.create({ data: { storeId: school.id, enrollmentId: r.id, slot: "2020-01-06|10:00", minutes: 60 } });
    const { ids } = await book(r, "09:00");
    await answer(r.id, "cancel");
    expect((await db.courseLesson.findUniqueOrThrow({ where: { id: ids[0] } })).status).toBe("CANCELLED");
    expect((await db.courseLesson.findUniqueOrThrow({ where: { id: past.id } })).status).toBe("BOOKED");
    await expect(book(r, "09:00")).rejects.toThrow("encerrado");
  });
});

describe("avisos", () => {
  it("pedido novo sem aparelho ligado vai por e-mail à escola, só com o primeiro nome", async () => {
    const c = await newClass(school.id, turmas, 5);
    const r = await enroll({ ...base(c), studentName: "Elisa Sobrenome", phone: "18990000005" });
    await N.notifyNewEnrollment(r.id);
    await N.notifyNewEnrollment(r.id);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0].text).toContain("Elisa");
    expect(mail.sent[0].text).not.toMatch(/Sobrenome|18990000005/);
    expect(mail.sent[0].text).toContain(`/painel/pedidos/matriculas?matricula=${r.id}`);
  });
  it("a resposta chega ao aparelho que pediu aviso, com o link que abre sem conta", async () => {
    const c = await newClass(school.id, turmas, 5);
    const r = await enroll(base(c));
    await E.watchEnrollment(r.id, r.token, null, { endpoint: `https://fcm.googleapis.com/fcm/send/${r.id}`, p256dh: "k", auth: "a" });
    await answer(r.id, "confirm", "Até segunda");
    await N.notifyEnrollmentCustomer(r.id);
    expect(sent).toHaveLength(1);
    expect(sent[0].data.url).toBe(`/matricula/${r.id}?t=${r.token}`);
    expect(sent[0].data.body).toContain("Até segunda");
    await answer(r.id, "done");
    await N.notifyEnrollmentCustomer(r.id);
    expect(await db.enrollmentWatch.count({ where: { enrollmentId: r.id } })).toBe(0);
  });
  it("lembra a escola uma vez do pedido parado", async () => {
    const s = await newStore();
    const p = await newCourse(s.id, FLEX);
    const r = await enroll({ storeId: s.id, productId: p.id, classId: null });
    expect(await N.remindUnansweredEnrollments({ storeIds: [s.id] })).toBe(0);
    await db.enrollment.update({ where: { id: r.id }, data: { createdAt: new Date(Date.now() - 25 * 3600_000) } });
    expect(await N.remindUnansweredEnrollments({ storeIds: [s.id] })).toBe(1);
    expect(await N.remindUnansweredEnrollments({ storeIds: [s.id] })).toBe(0);
  });
});

describe("painel", () => {
  it("quem espera vem primeiro, com a conta e a versão que muda", async () => {
    const s = await newStore();
    const p = await newCourse(s.id, TURMAS);
    const c = await newClass(s.id, p.id, 2);
    const of = { storeId: s.id, productId: p.id, classId: c };
    const [a, b] = [await enroll(of), await enroll(of)];
    const desk = await E.getEnrollmentDesk(s.id);
    expect(desk).toMatchObject({ newEnrollments: 2, newestEnrollment: { id: b.id } });
    await answer(a.id, "confirm", "", s.id);
    expect((await E.listEnrollments(s.id)).map((e) => e.id)).toEqual([b.id, a.id]);
    expect(await E.getEnrollmentsVersion(s.id)).not.toBe(desk.enrollmentsVersion);
    expect(await E.countNewEnrollments(s.id)).toBe(1);
    // uma aula marcada também muda a tela
    const version = await E.getEnrollmentsVersion(s.id);
    await db.courseLesson.create({ data: { storeId: s.id, enrollmentId: a.id, slot: `${FAR}|10:00`, minutes: 60 } });
    expect(await E.getEnrollmentsVersion(s.id)).not.toBe(version);
    expect((await E.closeOpenEnrollments(s.id, "Fechou")).sort()).toEqual([a.id, b.id].sort());
    expect(await db.enrollment.count({ where: { storeId: s.id, status: { in: LIVE_ENROLL_STATUS } } })).toBe(0);
  });
});
