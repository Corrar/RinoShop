/** "Ocupado toda semana": criar, alterar, apagar, conflitos e quem pode mexer. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { AgendaError, agendaRange } from "@/lib/agenda-blocks";
import { listWeekly, MAX_WEEKLY, removeWeekly, saveWeekly } from "@/lib/agenda-weekly";
import { busyBlocks } from "@/lib/booking-server";
import { weeklyInput } from "@/lib/lesson-input";

const TAG = `fixos-${randomUUID().slice(0, 8)}`;
// quinta, 31/12/2026, 23:30 na loja (UTC-4): em UTC já é 2027
const NOW = new Date("2027-01-01T03:30:00Z");
const MS = "America/Campo_Grande";
const HOURS = JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [["08:00", "21:00"]]])));
let [storeId, otherId, ownerId, enrollmentId] = ["", "", "", ""];
const input = (o: object = {}) => weeklyInput.parse({ days: [2, 4], start: 1140, end: 1200, proId: "bia", ...o });
const save = (o: object = {}, store = storeId) => saveWeekly(store, input(o), NOW);
const lesson = (slot: string, o: object = {}) => db.courseLesson.create({ data: { storeId, enrollmentId, slot, minutes: 60, professionalId: "bia", professionalName: "Bia", ...o } });

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  const data = { ownerId, categoryId: category.id, name: "Escola Exemplo", state: "MS", offersServices: true, openingHours: HOURS, booking: { mode: "TIME", step: 30, pros: [{ id: "bia", name: "Bia", days: [1, 2, 3, 4, 5] }, { id: "leo", name: "Leo", days: [2, 4] }] } };
  storeId = (await db.store.create({ data: { ...data, slug: TAG } })).id;
  otherId = (await db.store.create({ data: { ...data, slug: `${TAG}-outra` } })).id;
  enrollmentId = (await db.enrollment.create({ data: { storeId, kind: "ENROLL", status: "CONFIRMED", tokenHash: "x", idemKey: TAG, courseName: "Conversação", studentName: "Ana Exemplo", customerPhone: "67990000000", lessonsMonth: 8 } })).id;
});
afterEach(async () => {
  await db.agendaWeekly.deleteMany({ where: { storeId: { in: [storeId, otherId] } } });
  await db.courseLesson.deleteMany({ where: { storeId } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: { in: [storeId, otherId] } } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("horários fixos", () => {
  it("cria, altera e apaga; a lista segue a semana, da segunda", async () => {
    const a = await save({ note: "  Turma  da Bia " });
    const b = await save({ days: [0], start: 600, end: 660, proId: null });
    await save({ days: [1], start: 1200, end: 1260 });
    await save({ days: [1], start: 480, end: 540, endsOn: "2027-02-01" });
    expect((await listWeekly(storeId, NOW)).map((w) => [w.text, w.proName, w.note])).toEqual([
      ["Segunda, 08:00 às 09:00", "Bia", ""],
      ["Segunda, 20:00 às 21:00", "Bia", ""],
      ["Ter e qui, 19:00 às 20:00", "Bia", "Turma da Bia"],
      ["Domingo, 10:00 às 11:00", null, ""],
    ]);
    expect((await save({ id: a.id, days: [5], proId: "leo" })).id).toBe(a.id);
    expect(await db.agendaWeekly.findUniqueOrThrow({ where: { id: a.id } })).toMatchObject({ days: [5], proId: "leo", note: "" });
    expect(await removeWeekly(storeId, b.id)).toBe(true);
    expect(await removeWeekly(storeId, b.id)).toBe(false);
    // o que acabou não aparece mais
    expect(await listWeekly(storeId, new Date("2027-02-02T12:00:00Z"))).toHaveLength(2);
  });
  it("ocupa a agenda na hora, só daquele professor", async () => {
    await save();
    const busy = (await busyBlocks(db, storeId, NOW, MS)).map((b) => `${b.day} ${b.pro}`);
    expect(busy.slice(0, 5)).toEqual(["2026-12-31 bia", "2027-01-05 bia", "2027-01-07 bia", "2027-01-12 bia", "2027-01-14 bia"]);
    // até o último dia que o cliente consegue marcar (60 à frente: 01/03, segunda)
    expect(busy.at(-1)).toBe("2027-02-25 bia");
    expect(new Set(busy).size).toBe(17);
  });
  it("aparece na agenda da loja, e a de outra loja não", async () => {
    await save({ note: "Particular" });
    await save({ proId: null }, otherId);
    const days = await agendaRange(storeId, "2027-01-04", 4, NOW);
    expect(days.flatMap((d) => d.blocks).map((b) => [b.day, b.proId, b.note, b.fixed?.kind])).toEqual([
      ["2027-01-05", "bia", "Particular", "weekly"],
      ["2027-01-07", "bia", "Particular", "weekly"],
    ]);
  });
  it("mostra quem já está marcado por cima, sem desmarcar ninguém", async () => {
    await lesson("2027-01-05|19:30");
    await lesson("2027-03-04|19:00");
    // de outro professor, em outra hora, já dada, passada hoje, desmarcada ou longe demais: não é conflito
    await lesson("2027-01-07|19:00", { professionalId: "leo", professionalName: "Leo" });
    await lesson("2027-01-12|20:00");
    await lesson("2027-01-14|19:00", { status: "DONE" });
    await lesson("2026-12-31|19:00");
    await lesson("2027-01-19|19:00", { status: "CANCELLED" });
    await lesson("2027-06-01|19:00");
    const { conflicts } = await save();
    expect(conflicts.map((c) => [c.day, c.time, c.name])).toEqual([["2027-01-05", "19:30", "Ana Exemplo"], ["2027-03-04", "19:00", "Ana Exemplo"]]);
    expect(await db.courseLesson.count({ where: { storeId, status: "BOOKED" } })).toBe(6);
    expect((await save({ proId: null, startsOn: "2027-01-06", endsOn: "2027-01-07" })).conflicts.map((c) => c.day)).toEqual(["2027-01-07"]);
  });
  it("vê também a aula do último dia em que se pode marcar (90 à frente)", async () => {
    // 31/12/2026 + 90 = 31/03/2027, quarta
    await lesson("2027-03-31|19:00");
    expect((await save({ days: [3] })).conflicts.map((c) => c.day)).toEqual(["2027-03-31"]);
  });
  it("recusa data que não existe, fim no passado e professor de fora", async () => {
    await expect(save({ startsOn: "2027-02-30" })).rejects.toThrow("Confira as datas");
    await expect(save({ endsOn: "2026-12-30" })).rejects.toThrow("já passou");
    await expect(save({ proId: "ninguem" })).rejects.toBeInstanceOf(AgendaError);
    expect(await db.agendaWeekly.count({ where: { storeId } })).toBe(0);
  });
  it("outra escola não altera nem apaga", async () => {
    const { id } = await save();
    await expect(save({ id, days: [1] }, otherId)).rejects.toThrow("não existe mais");
    expect(await removeWeekly(otherId, id)).toBe(false);
    expect(await listWeekly(otherId, NOW)).toEqual([]);
    expect((await listWeekly(storeId, NOW))[0].days).toEqual([2, 4]);
  });
  it("dois ao mesmo tempo não passam do limite", async () => {
    await db.agendaWeekly.createMany({ data: Array.from({ length: MAX_WEEKLY - 1 }, () => ({ storeId, days: [1], start: 480, end: 490 })) });
    const both = await Promise.allSettled([save(), save()]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
});
