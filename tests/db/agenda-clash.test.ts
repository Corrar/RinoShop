/** Turma ou horário fixo em cima do que o professor já tem: a escola fica sabendo na hora, e nada é desmarcado. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { classClash, weeklyClash } from "@/lib/agenda-clash";
import { saveClass } from "@/lib/courses-server";
import { moveLesson } from "@/lib/lesson-booking";
import { moveTogether } from "@/lib/lesson-moves";

const TAG = `choque-${randomUUID().slice(0, 8)}`;
// segunda, 28/12/2026, 10:00 na loja (MS, UTC-4)
const NOW = new Date("2026-12-28T10:00:00-04:00");
const HOURS = JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [["08:00", "21:00"]]])));
const PROS = [{ id: "bia", name: "Bia", days: [1, 2, 3, 4, 5] }, { id: "leo", name: "Leo", days: [1, 2, 3, 4, 5] }];
let [storeId, ownerId, productId, enrollmentId] = ["", "", "", ""];
const TURMA = { name: "Básico 1", days: [2, 4], start: 1140, end: 1200, seats: 6, teacher: "Bia" };
const turma = (o: object = {}) => saveClass(storeId, productId, { ...TURMA, ...o }, NOW);
const lesson = (slot: string, o: object = {}) => db.courseLesson.create({ data: { storeId, enrollmentId, slot, minutes: 60, professionalId: "bia", professionalName: "Bia", ...o } });
const fixo = (o: object = {}) => db.agendaWeekly.create({ data: { storeId, proId: "bia", days: [2], start: 1170, end: 1230, ...o } });

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: category.id, name: "Escola Exemplo", state: "MS", offersServices: true, openingHours: HOURS, booking: { mode: "TIME", step: 30, pros: PROS } } })).id;
  productId = (await db.product.create({ data: { storeId, name: "Inglês", section: "Cursos", price: 25000, course: { format: "CLASS", trial: true } } })).id;
  enrollmentId = (await db.enrollment.create({ data: { storeId, productId, kind: "TRIAL", status: "CONFIRMED", tokenHash: "x", idemKey: TAG, courseName: "Inglês", studentName: "Ana Exemplo", customerPhone: "67990000000" } })).id;
});
afterEach(async () => {
  await db.courseLesson.deleteMany({ where: { storeId } });
  await db.courseClass.deleteMany({ where: { storeId } });
  await db.agendaWeekly.deleteMany({ where: { storeId } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

it("trocar para a mesma hora, com qualquer professor, só passa para outro quando o de agora está ocupado", async () => {
  // o banco usa o relógio de verdade: a próxima terça a mais de uma semana
  const d = new Date(Date.now() + 8 * 86_400_000);
  while (d.getUTCDay() !== 2) d.setUTCDate(d.getUTCDate() + 1);
  const slot = `${d.toISOString().slice(0, 10)}|19:00`;
  const l = await lesson(slot);
  const to = { slot, professionalId: null };
  const who = async () => (await db.courseLesson.findUniqueOrThrow({ where: { id: l.id } })).professionalId;
  expect(await moveLesson(storeId, l.id, to, false)).toMatchObject({ ok: true, ids: [] });
  expect(await who()).toBe("bia");
  await turma();
  expect(await moveLesson(storeId, l.id, to, false)).toMatchObject({ ok: true, ids: [l.id] });
  expect(await who()).toBe("leo");
});

it("trocar várias de uma vez: cada aluno fica sabendo uma vez só, com todas as dele", async () => {
  const d = new Date(Date.now() + 8 * 86_400_000);
  while (d.getUTCDay() !== 2) d.setUTCDate(d.getUTCDate() + 1);
  const day = (n: number) => new Date(+d + n * 86_400_000).toISOString().slice(0, 10);
  const lia = (await db.enrollment.create({ data: { storeId, productId, kind: "TRIAL", status: "CONFIRMED", tokenHash: "y", idemKey: `${TAG}-lia`, courseName: "Inglês", studentName: "Lia Exemplo", customerPhone: "67990000001" } })).id;
  const [a, b, c] = [await lesson(`${day(0)}|19:00`), await lesson(`${day(2)}|19:00`), await lesson(`${day(0)}|14:00`, { enrollmentId: lia })];
  const to = (l: { id: string }, slot: string) => ({ lessonId: l.id, to: { slot, professionalId: null } });
  const r = await moveTogether(storeId, [to(a, `${day(0)}|16:00`), to(b, `${day(2)}|16:00`), to(c, `${day(0)}|03:00`), { lessonId: "aula-que-nao-existe", to: { slot: `${day(0)}|16:00`, professionalId: null } }]);
  expect(r.moved).toEqual([{ enrollmentId, ids: [a.id, b.id] }]);
  expect(r.done).toEqual([a.id, b.id]);
  expect((await db.courseLesson.findUniqueOrThrow({ where: { id: b.id } })).slot).toBe(`${day(2)}|16:00`);
});

describe("salvar uma turma", () => {
  it("mostra as aulas que o professor já tem nesse horário; as de dentro da turma vão com ela", async () => {
    const { id, placed } = await turma();
    expect(placed).toBe(true);
    await lesson("2026-12-29|18:30");
    await lesson("2026-12-31|19:00", { professionalId: "leo", professionalName: "Leo" });
    await lesson("2027-01-05|19:00", { classId: id });
    await lesson("2027-01-07|20:00");
    const c = await classClash(storeId, id, NOW);
    expect(c.conflicts.map((i) => `${i.day} ${i.time}`)).toEqual(["2026-12-29 18:30"]);
    expect(c.also).toBeNull();
  });
  it("diz quando o professor já dá outra turma ou tem horário fixo ali", async () => {
    await turma({ name: "Kids", days: [4], start: 1170, end: 1230, teacher: "bia" });
    await turma({ name: "Tarde", days: [2, 4], start: 840, end: 900 });
    const { id } = await turma();
    expect((await classClash(storeId, id, NOW)).also).toBe("Bia já dá Kids nesse horário.");
    await db.courseClass.deleteMany({ where: { name: "Kids", storeId } });
    expect((await classClash(storeId, id, NOW)).also).toBeNull();
    await fixo({ endsOn: "2026-12-27" });
    expect((await classClash(storeId, id, NOW)).also).toBeNull();
    await fixo();
    expect((await classClash(storeId, id, NOW)).also).toBe("Bia já tem um horário fixo nesse horário.");
  });
  it("mudar só o nome ou as vagas não pergunta de novo; sem professor ou com um de fora da agenda, não há choque", async () => {
    const { id } = await turma();
    expect((await turma({ id, name: "Básico A", seats: 8 })).placed).toBe(false);
    expect((await turma({ id, teacher: "Leo" })).placed).toBe(true);
    await lesson("2026-12-29|19:00", { professionalId: "leo", professionalName: "Leo" });
    expect((await classClash(storeId, id, NOW)).conflicts).toHaveLength(1);
    await turma({ id, teacher: "Zeca" });
    expect(await classClash(storeId, id, NOW)).toEqual({ conflicts: [], also: null });
    expect(await classClash("outra-loja", id, NOW)).toEqual({ conflicts: [], also: null });
  });
});

it("horário fixo em cima de uma turma do professor também avisa", async () => {
  await turma();
  const w = { days: [4], start: 1170, end: 1230, proId: "bia" as string | null, startsOn: null, endsOn: null as string | null };
  expect(await weeklyClash(storeId, w)).toBe("Bia já dá Básico 1 nesse horário.");
  expect(await weeklyClash(storeId, { ...w, proId: null })).toBe("Bia já dá Básico 1 nesse horário.");
  expect(await weeklyClash(storeId, { ...w, proId: "leo" })).toBeNull();
  expect(await weeklyClash(storeId, { ...w, days: [1] })).toBeNull();
});
