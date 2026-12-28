/** Lista de Pedidos e do Perfil: o que cada linha da conta diz. As regras das aulas: lesson-booking.test.ts. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { db } from "@/lib/db";

const { enrollRows } = await import("@/lib/enroll-rows");
const { listMyEnrollments } = await import("@/lib/enrollments");

const TAG = `lista-${randomUUID().slice(0, 8)}`;
/** terça, 05/01/2027, 09:00 em São Paulo */
const NOW = new Date("2027-01-05T12:00:00Z");
let userId = "";
let storeId = "";

const add = (data: object, lessons: { slot: string; status: string }[] = []) =>
  db.enrollment
    .create({
      data: {
        storeId, userId, kind: "TRIAL", status: "CONFIRMED", tokenHash: randomUUID(), idemKey: randomUUID(), courseName: "Inglês", studentName: "Aluna Exemplo", customerPhone: "18990000000", lessonsTotal: 6, ...data,
        lessons: { create: lessons.map((l) => ({ ...l, storeId, minutes: 60 })) },
      },
    })
    .then((e) => e.id);
const line = async (id: string) => enrollRows(await listMyEnrollments(userId, NOW)).find((e) => e.id === id)!;

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  const user = await db.user.create({ data: { name: "Aluna Exemplo", email: `${TAG}@teste.vitraa`, passwordHash: "x", role: "MERCHANT" } });
  userId = user.id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId: user.id, categoryId: category.id, name: "Escola Exemplo", whatsapp: "18990000000", city: "Exemplo", state: "SP" } })).id;
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: userId } });
});

it("experimental: quantas foram, quantas faltam e a próxima aula", async () => {
  const id = await add({}, [
    { slot: "2027-01-04|18:00", status: "DONE" },
    { slot: "2027-01-07|18:00", status: "BOOKED" },
    { slot: "2027-01-11|18:00", status: "CANCELLED" },
  ]);
  expect(await line(id)).toMatchObject({ slot: "2027-01-07|18:00", trial: { total: 6, done: 1, booked: 1, left: 4 }, asked: false, offers: false, holdUntil: null });
});

it("horários da escola: só enquanto algum ainda não passou", async () => {
  const offer = (slot: string) => [{ slot, professionalId: null, professionalName: null }];
  const open = await add({ offers: offer("2027-01-06|10:00") });
  const past = await add({ offers: offer("2027-01-04|10:00"), askedAt: NOW });
  expect(await line(open)).toMatchObject({ offers: true });
  expect(await line(past)).toMatchObject({ offers: false, asked: true });
});

it("lista de espera: até quando a vaga está guardada", async () => {
  const id = await add({ kind: "ENROLL", status: "WAITLIST", holdUntil: new Date("2027-01-06T12:00:00Z") });
  expect(await line(id)).toMatchObject({ holdUntil: "2027-01-06T12:00:00.000Z", trial: null, slot: null });
});

it("pacote do mês: mostra a próxima aula", async () => {
  const id = await add({ kind: "ENROLL", lessonsMonth: 8, lessonsTotal: null }, [{ slot: "2027-01-08|10:00", status: "BOOKED" }]);
  expect((await line(id)).slot).toBe("2027-01-08|10:00");
});
