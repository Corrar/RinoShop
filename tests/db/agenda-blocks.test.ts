/** Bloqueios e o dia da Agenda do painel: validação, quem já estava marcado, dia fechado e bloqueado, só da própria loja. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { Prisma } from "@prisma/client";

let storeId = "";
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => ({ user: { id: "x" }, store: { id: storeId } }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

const { addBlock, agendaDay, agendaRange, agendaWeek, MAX_FUTURE_BLOCKS, removeBlock } = await import("@/lib/agenda-blocks");
const { busyBlocks } = await import("@/lib/booking-server");
const { blockTime, unblockTime } = await import("@/app/painel/agenda/actions");

const TAG = `bloqueio-${randomUUID().slice(0, 8)}`;
const NOW = new Date("2027-03-08T10:00:00-03:00"); // segunda
const FRI = "2027-03-12";
const WEEK = JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "12:00"], ["14:00", "18:00"]]])));
const ANA = { id: "ana", name: "Ana", days: [1, 2, 3, 4, 5] };
const BIA = { id: "bia", name: "Bia", days: [5, 6] };
let ownerId = "";
let other = "";
let n = 0;

const block = (over: Partial<Parameters<typeof addBlock>[1]> = {}, now = NOW, store = storeId) => addBlock(store, { day: FRI, endDay: FRI, start: 0, end: 1440, proId: null, note: "", ...over }, now);
const order = (data: Partial<Prisma.OrderUncheckedCreateInput> = {}) =>
  db.order.create({
    data: {
      storeId,
      channel: "APP",
      number: ++n,
      status: "ACCEPTED",
      preferredSlot: `${FRI}|15:00`,
      slotMinutes: 60,
      items: [{ productId: "p1", name: "Manicure", qty: 1, unitPrice: 4000, note: "", options: [] }],
      itemCount: 1,
      subtotal: 4000,
      total: 4000,
      customerName: "Maria Silva",
      customerPhone: "18990000000",
      ...data,
    },
    select: { id: true },
  });
const setBooking = (pros: object[]) => db.store.update({ where: { id: storeId }, data: { booking: { mode: "TIME", step: 30, pros } } });

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "beleza" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const store = (slug: string) =>
    db.store.create({ data: { slug, ownerId, categoryId: category.id, name: "Studio Exemplo", state: "SP", offersServices: true, openingHours: WEEK, booking: { mode: "TIME", step: 30, pros: [] } }, select: { id: true } });
  storeId = (await store(TAG)).id;
  other = (await store(`${TAG}-b`)).id;
});
afterEach(async () => {
  await db.order.deleteMany({ where: { storeId } });
  await db.enrollment.deleteMany({ where: { storeId } });
  await db.agendaBlock.deleteMany({ where: { storeId: { in: [storeId, other] } } });
  await setBooking([]);
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: { in: [storeId, other] } } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("bloquear horário", () => {
  it("recusa o que não faz sentido", async () => {
    await setBooking([ANA]);
    const cases: [Partial<Parameters<typeof addBlock>[1]>, string][] = [
      [{ day: "2027-02-30" }, "Escolha o dia"],
      [{ day: "2027-03-07" }, "já passou"],
      [{ endDay: "2027-03-11" }, "último dia"],
      [{ endDay: "2027-05-11" }, "até 60 dias"],
      [{ day: "2028-03-08", endDay: "2028-03-08" }, "1 ano"],
      [{ start: 600, end: 600 }, "fim precisa ser depois"],
      [{ start: -1 }, "Confira o horário"],
      [{ end: 1441 }, "Confira o horário"],
      [{ start: 1.5 }, "Confira o horário"],
      [{ proId: "zeca" }, "não está mais na agenda"],
      [{ note: "x".repeat(61) }, "60 letras"],
    ];
    for (const [over, message] of cases) await expect(block(over)).rejects.toThrow(message);
    expect(await db.agendaBlock.count({ where: { storeId } })).toBe(0);
    // nas pontas, passa
    await block({ day: "2027-03-08", endDay: "2027-05-06" });
    await block({ day: "2028-03-07", endDay: "2028-03-07" });
  });
  it("no máximo 100 daqui para a frente; os que passaram não contam", async () => {
    const one = { storeId, start: 0, end: 60 };
    await db.agendaBlock.createMany({ data: [...Array(MAX_FUTURE_BLOCKS - 1)].map(() => ({ ...one, day: FRI, endDay: FRI })) });
    await db.agendaBlock.create({ data: { ...one, day: "2027-03-01", endDay: "2027-03-01" } });
    await block();
    await expect(block()).rejects.toThrow("100 bloqueios");
  });
  it("mostra quem já estava marcado dentro dele, e ocupa a agenda; tirar libera", async () => {
    await setBooking([ANA, BIA]);
    const a = await order({ professionalId: "ana", professionalName: "Ana" });
    const b = await order({ professionalId: "bia", professionalName: "Bia", customerName: "Bruna" });
    // encosta, já passou, cancelado, concluído ou fora do dia: não é problema
    await order({ preferredSlot: `${FRI}|13:00`, professionalId: "ana", professionalName: "Ana" });
    await order({ status: "CANCELLED" });
    await order({ status: "COMPLETED" });
    await order({ preferredSlot: "2027-03-13|15:00" });
    const only = await block({ start: 14 * 60, end: 15 * 60 + 30, proId: "ana", note: "  Curso   fora " });
    expect(only.conflicts.map((c) => c.id)).toEqual([a.id]);
    expect(only.conflicts[0]).toMatchObject({ name: "Maria Silva", phone: "18990000000", day: FRI, time: "15:00", minutes: 60, services: "Manicure" });
    expect((await block({ start: 14 * 60, end: 18 * 60 })).conflicts.map((c) => c.id).sort()).toEqual([a.id, b.id].sort());
    expect(await db.agendaBlock.findUnique({ where: { id: only.id } })).toMatchObject({ note: "Curso fora", proId: "ana" });
    expect((await busyBlocks(db, storeId, NOW)).filter((x) => x.start === 14 * 60)).toHaveLength(2);
    // de outra loja não sai
    expect(await removeBlock(other, only.id)).toBe(false);
    expect(await removeBlock(storeId, only.id)).toBe(true);
    expect(await db.order.count({ where: { id: { in: [a.id, b.id] }, status: "ACCEPTED" } })).toBe(2);
  });
});

describe("vários dias de uma vez", () => {
  it("cada dia igual ao dia sozinho, com bloqueio que atravessa a janela, virando o mês, e só desta loja", async () => {
    await setBooking([ANA, BIA]);
    // passado também: a dona abre o mês que já foi
    await order({ preferredSlot: "2027-02-27|09:00", status: "COMPLETED" });
    await order({ preferredSlot: "2027-03-01|09:00", status: "COMPLETED", professionalId: "ana", professionalName: "Ana" });
    await order();
    await order({ preferredSlot: `${FRI}|08:00`, customerName: "Lia" });
    await order({ preferredSlot: "2027-04-10|17:00" });
    await order({ preferredSlot: "2027-04-11|08:00" });
    await order({ preferredSlot: `${FRI}|MORNING`, slotMinutes: null });
    await block({ day: "2027-03-10", endDay: "2027-03-20", start: 12 * 60, end: 13 * 60, note: "Curso" });
    await block({}, NOW, other);
    const range = await agendaRange(storeId, "2027-02-28", 42, NOW);
    expect(range).toHaveLength(42);
    expect([range[0].day, range[1].day, range[41].day]).toEqual(["2027-02-28", "2027-03-01", "2027-04-10"]);
    expect(range.flatMap((d) => d.items.map((i) => `${i.day} ${i.time}`))).toEqual(["2027-03-01 09:00", `${FRI} 08:00`, `${FRI} 15:00`, "2027-04-10 17:00"]);
    expect(range.filter((d) => d.blocks.length).map((d) => d.day)).toEqual(["10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20"].map((d) => `2027-03-${d}`));
    expect(range.find((d) => d.day === "2027-03-14")).toMatchObject({ open: [], step: 30, pros: [ANA, BIA] });
    for (const day of ["2027-03-01", FRI, "2027-04-10"]) expect(range.find((d) => d.day === day)).toEqual(await agendaDay(storeId, day, NOW));
  });
  it("dia que não existe vira hoje no relógio da loja; o tamanho tem limite", async () => {
    // 00h30 de 1º de janeiro em Brasília; em MS ainda é 31 de dezembro
    const late = new Date("2027-01-01T03:30:00Z");
    expect((await agendaRange(storeId, "2027-02-30", 3, late)).map((d) => d.day)).toEqual(["2027-01-01", "2027-01-02", "2027-01-03"]);
    await db.store.update({ where: { id: storeId }, data: { state: "MS" } });
    try {
      expect((await agendaRange(storeId, "", 2, late)).map((d) => d.day)).toEqual(["2026-12-31", "2027-01-01"]);
    } finally {
      await db.store.update({ where: { id: storeId }, data: { state: "SP" } });
    }
    expect(await agendaRange(storeId, FRI, 500, NOW)).toHaveLength(42);
    for (const bad of [0, -3, NaN]) expect(await agendaRange(storeId, FRI, bad, NOW)).toHaveLength(1);
  });
});

describe("o dia e a semana", () => {
  it("o dia traz turnos, atendimentos, aulas e bloqueios em ordem", async () => {
    await setBooking([ANA]);
    await order({ status: "NEW" });
    // cadastrada de novo, com outro id: o atendimento é dela pelo nome
    const early = await order({ preferredSlot: `${FRI}|08:00`, professionalId: "ana-antiga", professionalName: "Ana", slotDayRemindedAt: NOW });
    await db.orderWatch.create({ data: { orderId: early.id, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}`, p256dh: "k", auth: "a" } });
    await order({ status: "CANCELLED", preferredSlot: `${FRI}|09:00` });
    const base = { storeId, tokenHash: "x", courseName: "Inglês", studentName: "Lia", customerPhone: "18990000001" };
    const trial = await db.enrollment.create({ data: { ...base, idemKey: randomUUID(), kind: "TRIAL", status: "CONFIRMED", lessons: { create: { storeId, slot: `${FRI}|10:00`, minutes: 45 } } }, select: { id: true } });
    const flex = await db.enrollment.create({ data: { ...base, idemKey: randomUUID(), kind: "ENROLL", status: "CONFIRMED" }, select: { id: true } });
    await db.courseLesson.create({ data: { storeId, enrollmentId: flex.id, slot: `${FRI}|11:00`, minutes: 60 } });
    await block({ day: "2027-03-10", endDay: "2027-03-20", start: 12 * 60, end: 13 * 60, note: "Almoço" });
    const d = await agendaDay(storeId, FRI, NOW);
    expect(d).toMatchObject({ day: FRI, open: [[480, 720], [840, 1080]], step: 30, pros: [ANA], blocks: [{ day: "2027-03-10", endDay: "2027-03-20", note: "Almoço" }] });
    expect(d.items.map((i) => [i.kind, i.time, i.minutes, i.status, i.canNotify, i.reminded])).toEqual([
      ["order", "08:00", 60, "ACCEPTED", true, true],
      ["trial", "10:00", 45, "CONFIRMED", false, false],
      ["lesson", "11:00", 60, "BOOKED", false, false],
      ["order", "15:00", 60, "NEW", false, false],
    ]);
    expect(d.items[0]).toMatchObject({ orderId: early.id, proId: "ana", proName: "Ana" });
    expect(d.items[1]).toMatchObject({ orderId: null, enrollmentId: trial.id, services: "Inglês", name: "Lia" });
    expect(d.items[3].remindText).toBe("Oi, Maria! Aqui é Studio Exemplo. Passando para lembrar: seu horário é sexta, 12/03, às 15:00 (Manicure). Até lá!");
    expect(d.items[0].remindText).toContain("às 08:00, com Ana (Manicure)");
    expect((await agendaDay(other, FRI, NOW)).items).toEqual([]);
    // dia sem sentido na URL vira hoje
    expect((await agendaDay(storeId, "ontem", NOW)).day).toBe("2027-03-08");
  });
  it("14 dias: quantos, fechado e bloqueado o dia todo", async () => {
    await order();
    await order({ preferredSlot: `${FRI}|16:00` });
    await block({ start: 8 * 60, end: 12 * 60 });
    await block({ day: "2027-03-13", endDay: "2027-03-13", start: 0, end: 12 * 60 });
    await block({ day: "2027-03-13", endDay: "2027-03-13", start: 14 * 60, end: 18 * 60 });
    const w = await agendaWeek(storeId, NOW);
    expect(w).toHaveLength(14);
    expect(w[0]).toEqual({ day: "2027-03-08", label: "Hoje", count: 0, closed: false, blocked: false });
    expect(w[4]).toMatchObject({ day: FRI, count: 2, blocked: false });
    expect(w[5]).toMatchObject({ day: "2027-03-13", blocked: true });
    expect(w[6]).toMatchObject({ closed: true, blocked: false });
  });
  it("com profissionais, só fica bloqueado quando não sobra ninguém do dia", async () => {
    await setBooking([ANA, BIA]);
    await block({ proId: "ana" });
    expect((await agendaWeek(storeId, NOW))[4].blocked).toBe(false);
    await block({ proId: "bia" });
    expect((await agendaWeek(storeId, NOW))[4].blocked).toBe(true);
    await setBooking([ANA]);
    expect((await agendaWeek(storeId, NOW))[5].closed).toBe(true); // sábado, sem ninguém
  });
});

it("ações do painel: dia inteiro sem hora, erro em português e desbloqueio", async () => {
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  const r = await blockTime({ day: tomorrow });
  expect(r).toEqual({ ok: true, id: expect.any(String), message: "Horário bloqueado.", conflicts: [] });
  const saved = await db.agendaBlock.findFirstOrThrow({ where: { storeId } });
  expect(saved).toMatchObject({ day: tomorrow, endDay: tomorrow, start: 0, end: 1440, proId: null });
  expect(await blockTime({ day: tomorrow, note: "x".repeat(61) })).toEqual({ ok: false, message: "Use até 60 letras na anotação." });
  expect(await blockTime({ day: 5 })).toMatchObject({ ok: false, message: "Confira o dia e o horário do bloqueio." });
  expect(await blockTime({ day: "2020-01-01" })).toMatchObject({ ok: false, message: expect.stringContaining("já passou") });
  expect(await unblockTime(saved.id)).toEqual({ ok: true, message: "Horário liberado." });
  expect(await unblockTime(saved.id)).toMatchObject({ ok: false });
});
