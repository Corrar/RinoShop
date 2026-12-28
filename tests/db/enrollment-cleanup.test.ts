/** Matrícula e LGPD: conta apagada, sessão encerrada, loja que sai e prazo de guarda. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

vi.mock("web-push", () => {
  class WebPushError extends Error {}
  return { default: { sendNotification: async () => {}, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text: string }[] }));
vi.mock("@/lib/email", async (original) => ({
  ...(await original<typeof import("@/lib/email")>()),
  emailEnabled: () => true,
  sendEmail: async (to: string, subject: string, _html: string, text: string) => (mail.sent.push({ to, subject, text }), true),
}));
// fora de um pedido do Next: o que roda depois da resposta roda aqui, e o teste espera
const later: Promise<unknown>[] = [];
vi.mock("@/lib/google-wallet-sync", async (original) => ({
  ...(await original<typeof import("@/lib/google-wallet-sync")>()),
  inBackground: (fn: () => Promise<unknown>) => void later.push(fn()),
}));
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (k: string) => (jar.has(k) ? { value: jar.get(k) } : undefined), set: (k: string, v: string) => void jar.set(k, v), delete: (k: string) => void jar.delete(k) }),
  headers: async () => new Headers(),
}));

const { eraseAccount } = await import("@/lib/account-deletion");
const { purgeOldData } = await import("@/lib/retention");
const { finishStoreRemoval, closeStore, sweepClosedStores } = await import("@/lib/store-removal");
const { revokeAllSessions } = await import("@/lib/revoke");
const { forgetPushDevice, WATCH_DEVICE_COOKIE } = await import("@/lib/push-device");
const { signSession, SESSION_COOKIE } = await import("@/lib/session");

const TAG = `matfim-${randomUUID().slice(0, 8)}`;
const users: string[] = [];
const stores: string[] = [];
const newUser = async (name: string, role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") => {
  const u = await db.user.create({ data: { name, email: `${TAG}-${randomUUID().slice(0, 6)}@teste.vitraa`, passwordHash: "x", role } });
  users.push(u.id);
  return u;
};
async function newSchool() {
  const c = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  const owner = await newUser("Dono Exemplo", "MERCHANT");
  const s = await db.store.create({ data: { slug: `${TAG}-${stores.length}`, ownerId: owner.id, categoryId: c.id, name: "Escola Exemplo", city: "Rinópolis", state: "SP", status: "ACTIVE" } });
  stores.push(s.id);
  const p = await db.product.create({ data: { storeId: s.id, name: "Conversação", section: "Cursos", price: 25000, course: { format: "FLEX", lessonsMonth: 4 } } });
  const k = await db.courseClass.create({ data: { storeId: s.id, productId: p.id, name: "Turma A1", days: [2], start: 600, end: 660, seats: 5, teacher: "Professora Exemplo" } });
  return { store: s, owner, productId: p.id, classId: k.id };
}
type School = Awaited<ReturnType<typeof newSchool>>;
const newEnrollment = (s: School, data: Record<string, unknown> = {}) =>
  db.enrollment.create({ data: { storeId: s.store.id, productId: s.productId, kind: "ENROLL", status: "CONFIRMED", tokenHash: randomUUID(), idemKey: `k-${randomUUID()}`, courseName: "Conversação", studentName: "Aluno Exemplo", customerPhone: "18990000000", lessonsMonth: 4, ...data } });
const newLesson = (s: School, enrollmentId: string) => db.courseLesson.create({ data: { storeId: s.store.id, enrollmentId, slot: "2099-01-05|10:00", minutes: 60 } });
const watch = (enrollmentId: string, endpoint: string) => db.enrollmentWatch.create({ data: { enrollmentId, endpoint, p256dh: "k", auth: "a" } });

let school: School;
beforeAll(async () => {
  vi.stubEnv("AUTH_SECRET", "segredo-de-teste-com-32-caracteres!!");
  school = await newSchool();
});
beforeEach(() => {
  mail.sent.length = 0;
  later.length = 0;
  jar.clear();
});
afterAll(async () => {
  await Promise.allSettled(later);
  vi.unstubAllEnvs();
  await db.store.deleteMany({ where: { id: { in: stores } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

describe("conta apagada", () => {
  it("aluno: a matrícula, as aulas e os avisos somem; a dos outros fica", async () => {
    const [u, other] = [await newUser("Ana Exemplo"), await newUser("Bia Exemplo")];
    const [mine, theirs] = [await newEnrollment(school, { userId: u.id }), await newEnrollment(school, { userId: other.id })];
    const l = await newLesson(school, mine.id);
    const endpoint = `https://fcm.googleapis.com/fcm/send/${TAG}-ana`;
    await watch(mine.id, endpoint);
    // o aparelho que pediu o aviso da matrícula também é dela: a sacola lembrada sai junto
    await db.stockAlert.create({ data: { productId: school.productId, endpoint, p256dh: "k", auth: "a" } });
    expect(await eraseAccount(u.id)).toMatchObject({ ok: true, mode: "deleted" });
    expect(await db.enrollment.count({ where: { id: mine.id } })).toBe(0);
    expect(await db.courseLesson.count({ where: { id: l.id } })).toBe(0);
    expect(await db.enrollmentWatch.count({ where: { endpoint } })).toBe(0);
    expect(await db.stockAlert.count({ where: { endpoint } })).toBe(0);
    expect(await db.enrollment.count({ where: { id: theirs.id } })).toBe(1);
  });
  it("dono: as matrículas da escola saem do banco, e quem estava em andamento é avisado", async () => {
    const s = await newSchool();
    const [ana, bia] = [await newUser("Ana Exemplo"), await newUser("Bia Exemplo")];
    // o dono também é aluno em outra escola
    const asStudent = await newEnrollment(school, { userId: s.owner.id });
    await newEnrollment(s, { userId: ana.id, status: "NEW" });
    await newLesson(s, (await newEnrollment(s, { userId: ana.id, studentName: "Filho Exemplo", classId: s.classId })).id);
    await newEnrollment(s, { userId: bia.id, status: "DECLINED" });
    // o recado do horário fixo pode ter o nome de um aluno
    await db.agendaWeekly.create({ data: { storeId: s.store.id, days: [2], start: 600, end: 660, note: "Aula do Aluno Exemplo" } });
    expect(await eraseAccount(s.owner.id)).toMatchObject({ ok: true, mode: "anonymized" });
    await Promise.all(later);
    expect(await db.enrollment.count({ where: { OR: [{ storeId: s.store.id }, { id: asStudent.id }] } })).toBe(0);
    expect(await db.courseLesson.count({ where: { storeId: s.store.id } })).toBe(0);
    expect(await db.agendaWeekly.count({ where: { storeId: s.store.id } })).toBe(0);
    expect((await db.courseClass.findUniqueOrThrow({ where: { id: s.classId } })).teacher).toBe("");
    expect(mail.sent.map((m) => m.to)).toEqual([ana.email, ana.email]);
    expect(mail.sent[0].subject).toContain("saiu do Vitraa");
  });
});

describe("aparelho", () => {
  it("sessão encerrada em todos os aparelhos: os avisos da matrícula param", async () => {
    const u = await newUser("Ana Exemplo");
    const e = await newEnrollment(school, { userId: u.id });
    await watch(e.id, `https://fcm.googleapis.com/fcm/send/${TAG}-perdido`);
    await revokeAllSessions(u.id);
    expect(await db.enrollmentWatch.count({ where: { enrollmentId: e.id } })).toBe(0);
  });
  it("sair da conta neste aparelho para só o aviso dele", async () => {
    const u = await newUser("Ana Exemplo");
    const e = await newEnrollment(school, { userId: u.id });
    const [here, there] = [`https://fcm.googleapis.com/fcm/send/${TAG}-aqui`, `https://fcm.googleapis.com/fcm/send/${TAG}-la`];
    await watch(e.id, here);
    await watch(e.id, there);
    jar.set(WATCH_DEVICE_COOKIE, here);
    jar.set(SESSION_COOKIE, await signSession({ uid: u.id, role: "CUSTOMER", name: "Ana" }));
    await forgetPushDevice();
    expect((await db.enrollmentWatch.findMany({ where: { enrollmentId: e.id } })).map((w) => w.endpoint)).toEqual([there]);
  });
});

describe("escola que sai", () => {
  it("encerra o que está em andamento e avisa a pessoa; a faxina acha o que ficou para trás", async () => {
    const s = await newSchool();
    const u = await newUser("Ana Exemplo");
    const e = await newEnrollment(s, { userId: u.id });
    const l = await newLesson(s, e.id);
    await finishStoreRemoval([s.store.id], await closeStore(s.store));
    expect(await db.enrollment.findUniqueOrThrow({ where: { id: e.id } })).toMatchObject({ status: "CANCELLED", cancelledBy: "STORE", reply: "A loja saiu do Vitraa." });
    expect((await db.courseLesson.findUniqueOrThrow({ where: { id: l.id } })).status).toBe("CANCELLED");
    expect(mail.sent.map((m) => m.to)).toEqual([u.email]);
    const left = await newEnrollment(s, { status: "WAITLIST" });
    await sweepClosedStores(new Date(Date.now() + 2 * 3600_000));
    expect((await db.enrollment.findUniqueOrThrow({ where: { id: left.id } })).status).toBe("CANCELLED");
  });
});

describe("prazo de guarda", () => {
  it("recusada, cancelada e experimental dada saem depois de 12 meses; aluno e pedido em aberto ficam", async () => {
    const s = await newSchool();
    const make = async (status: string, days: number, extra: Record<string, unknown> = {}) => {
      const e = await newEnrollment(s, { status, ...extra });
      await db.$executeRaw`UPDATE "Enrollment" SET "updatedAt" = ${new Date(Date.now() - days * 86_400_000)} WHERE "id" = ${e.id}`;
      return e.id;
    };
    const ago = (days: number) => `${new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10)}|10:00`;
    const trial = (slots: string[], extra: Record<string, unknown> = {}) => ({ kind: "TRIAL", lessonsMonth: null, lessonsTotal: 2, trialDays: 30, createdAt: new Date(Date.now() - 400 * 86_400_000), lessons: { create: slots.map((slot) => ({ storeId: s.store.id, slot, minutes: 60, status: "DONE" })) }, ...extra });
    const out = [await make("DECLINED", 366), await make("CANCELLED", 366), await make("DONE", 366, trial([])), await make("CONFIRMED", 1, trial(["2020-01-05|10:00"])), await make("NEW", 1, trial([]))];
    const kept = [await make("DECLINED", 364), await make("CANCELLED", 364), await make("CONFIRMED", 900), await make("DONE", 900), await make("NEW", 366), await make("CONFIRMED", 1, trial([ago(45)], { trialDays: null })), await make("CONFIRMED", 1, trial([ago(20)])), await make("NEW", 1, trial([], { askedAt: new Date() }))];
    const recent = await make("CONFIRMED", 1, trial([ago(70), ago(65)], { perWeek: 2, availability: [{ day: 2, start: 600, end: 700 }] }));
    const r = await purgeOldData();
    expect(r.enrollments).toBeGreaterThanOrEqual(out.length);
    expect(await db.enrollment.count({ where: { id: { in: out } } })).toBe(0);
    expect(await db.enrollment.count({ where: { id: { in: kept } } })).toBe(kept.length);
    // só a que não tem mais aula para fazer vira concluída (e esquece quando a pessoa podia); com aula sobrando, continua
    expect(await db.enrollment.findUniqueOrThrow({ where: { id: recent } })).toMatchObject({ status: "DONE", perWeek: null, availability: null });
    expect(await db.enrollment.count({ where: { id: { in: kept }, kind: "TRIAL", status: "DONE" } })).toBe(0);
  });
});
