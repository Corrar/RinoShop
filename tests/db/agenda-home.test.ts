/** Início do painel: o próximo atendimento de hoje; e as folgas longas da Agenda. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let storeId = "";
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => ({ user: { id: "x" }, store: { id: storeId } }) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
const { longBlocks, nextToday } = await import("@/lib/agenda-home");
const { blockTime, unblockTime } = await import("@/app/painel/agenda/actions");

const TAG = `agenda-inicio-${randomUUID().slice(0, 8)}`;
const FRI = "2027-03-12";
const at = (hhmm: string) => new Date(`${FRI}T${hhmm}:00-03:00`);
let ownerId = "";
let n = 0;
const order = (time: string, over: object = {}) =>
  db.order.create({
    data: {
      storeId, channel: "APP", number: ++n, status: "ACCEPTED", preferredSlot: `${FRI}|${time}`, slotMinutes: 60,
      items: [{ productId: "p1", name: "Manicure", qty: 1, unitPrice: 4000, note: "", options: [] }], itemCount: 1, subtotal: 4000, total: 4000,
      customerName: `Cliente ${time}`, customerPhone: "18990000000", ...over,
    },
  });

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "beleza" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const week = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "18:00"]]])));
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: category.id, name: "Studio Exemplo", state: "SP", offersServices: true, openingHours: week, booking: { mode: "TIME", step: 30, pros: [] } }, select: { id: true } })).id;
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId } });
  await db.agendaBlock.deleteMany({ where: { storeId } });
  await db.store.delete({ where: { id: storeId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("Início", () => {
  it("o de agora ou o próximo; concluído, cancelado e já terminado não contam", async () => {
    expect(await nextToday(storeId, at("08:00"))).toEqual({ next: null, after: 0 });
    await order("09:00");
    await order("10:00", { status: "COMPLETED" });
    await order("11:00", { status: "CANCELLED" });
    await order("14:00");
    await order("15:00");
    expect(await nextToday(storeId, at("09:30"))).toMatchObject({ next: { time: "09:00", name: "Cliente 09:00" }, after: 2 });
    expect(await nextToday(storeId, at("10:00"))).toMatchObject({ next: { time: "14:00" }, after: 1 });
    expect(await nextToday(storeId, at("16:30"))).toEqual({ next: null, after: 0 });
  });
});

describe("folgas longas", () => {
  it("vários dias ou além da faixa; a ação devolve o id para desfazer", async () => {
    const add = (data: object) => db.agendaBlock.create({ data: { storeId, day: FRI, endDay: FRI, start: 0, end: 1440, ...data } });
    await add({});
    await add({ day: "2027-03-01", endDay: "2027-03-02" });
    await add({ day: "2027-03-10", endDay: "2027-03-15", note: "Férias" });
    await add({ day: "2027-04-20", endDay: "2027-04-20", note: "Curso" });
    expect((await longBlocks(storeId, FRI, "2027-03-25")).map((b) => b.note)).toEqual(["Férias", "Curso"]);
    const res = await blockTime({ day: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10), start: 600, end: 630 });
    expect(res).toMatchObject({ ok: true, id: expect.any(String), conflicts: [] });
    expect(await unblockTime(res.id!)).toMatchObject({ ok: true });
  });
});
