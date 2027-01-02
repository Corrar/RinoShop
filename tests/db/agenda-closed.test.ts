/** Dia fechado na Agenda também vale para quem escolhe só o período, e o pacote por mês do pedido: um por vez, com o número que a pessoa viu. */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { conflictText } from "@/lib/agenda-board";
import { addBlock } from "@/lib/agenda-blocks";
import { weekdayOf } from "@/lib/calendar-grid";
import { db } from "@/lib/db";
import { buildMonthly } from "@/lib/monthly";
import { slotDay } from "@/lib/preferred-slot";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-forwarded-for": "203.0.113.9" }) }));
vi.mock("next/cache", async (orig) => ({ ...(await orig<object>()), revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void Promise.resolve().then(fn).catch(() => undefined) }));
const { createAppOrder, readOrderItems } = await import("@/lib/orders");
const { GET } = await import("@/app/api/loja/[slug]/agenda/route");

const TAG = `fechado-${randomUUID().slice(0, 8)}`;
const ALL_DAY = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["00:00", "23:59"]]])));
const DAY = slotDay(new Date(), 3, "America/Sao_Paulo");
const NEXT = slotDay(new Date(), 4, "America/Sao_Paulo");
const FULL = { [weekdayOf(DAY)]: { MORNING: 2, AFTERNOON: 2 }, [weekdayOf(NEXT)]: { MORNING: 2 } };
let ownerId = "";
let storeId = "";
let visit = "";
const pack = { a: "", b: "" };
let phone = 18990500000;

const set = (data: Prisma.StoreUncheckedUpdateInput) => db.store.update({ where: { id: storeId }, data });
const place = (preferredSlot: string | null, lines = [{ productId: visit, options: [] as string[] }], over: object = {}) =>
  createAppOrder(
    { idemKey: randomUUID(), storeId, lines: lines.map((l) => ({ qty: 1, note: "", ...l })), mode: "PICKUP", coupon: null, customer: { name: "Maria Silva", phone: String(++phone), address: "", reference: "" }, payment: "PIX", changeFor: null, preferredSlot, ...over } as never,
    null,
  );
const shut = (start = 0, end = 1440, over: object = {}) => db.agendaBlock.create({ data: { storeId, day: DAY, endDay: DAY, start, end, ...over } });
const route = async () => (await GET(new Request(`http://localhost/api/loja/${TAG}/agenda`), { params: Promise.resolve({ slug: TAG }) })).json();

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona Exemplo", passwordHash: "x", role: "MERCHANT" } })).id;
  const c = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: c.id, name: "Studio Exemplo", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE", openingHours: ALL_DAY, offersServices: true, acceptingOrders: true, pickupAvailable: true } })).id;
  visit = (await db.product.create({ data: { storeId, name: "Consulta", price: 18_000 } })).id;
  const { price, options, monthly } = buildMonthly({ prices: { 1: 25_000, 3: 60_000 }, visits: 2, rest: [] })!;
  for (const k of ["a", "b"] as const) pack[k] = (await db.product.create({ data: { storeId, name: `Acompanhamento ${k}`, price, options: options as object[], monthly: monthly as object } })).id;
});
beforeEach(async () => {
  await db.order.deleteMany({ where: { storeId } });
  await db.agendaBlock.deleteMany({ where: { storeId } });
  await db.agendaWeekly.deleteMany({ where: { storeId } });
  await set({ clientsTermsAt: new Date(), serviceAgenda: FULL, booking: {} });
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId } });
  await db.storeEvent.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("quem escolhe só o período", () => {
  it("dia fechado: a sacola mostra fechado e o pedido é recusado; o dia seguinte continua livre", async () => {
    await shut();
    const d = await route();
    const of = (day: string) => d.days.find((x: { day: string }) => x.day === day).periods;
    expect(of(DAY)).toMatchObject({ MORNING: "closed", AFTERNOON: "closed", ANY: "closed" });
    expect(of(NEXT).MORNING).toBe("free");
    await expect(place(`${DAY}|MORNING`)).rejects.toThrow("não atende nesse período");
    await expect(place(`${DAY}|ANY`)).rejects.toThrow();
    await place(`${NEXT}|MORNING`);
  });
  it("só a manhã fechada: a tarde e “qualquer horário” seguem, e quem já estava de manhã não gasta a vaga da tarde", async () => {
    await place(`${DAY}|MORNING`);
    await place(`${DAY}|MORNING`);
    await shut(480, 720);
    await expect(place(`${DAY}|MORNING`)).rejects.toThrow();
    await place(`${DAY}|ANY`);
    await place(`${DAY}|AFTERNOON`);
  });
  it("sem vagas contadas o dia é opcional, mas o fechado não entra", async () => {
    await set({ serviceAgenda: {} });
    await shut();
    const d = await route();
    expect(d).toMatchObject({ agenda: false, days: [] });
    expect([...d.closed].sort()).toEqual([`${DAY}|AFTERNOON`, `${DAY}|ANY`, `${DAY}|EVENING`, `${DAY}|MORNING`]);
    await expect(place(`${DAY}|AFTERNOON`)).rejects.toThrow("não atende nesse período");
    await place(null);
    await place(`${NEXT}|EVENING`);
  });
  it("horário de toda semana fecha; o de uma pessoa da equipe, ou um pedaço da manhã, não", async () => {
    await shut(0, 1440, { proId: "ana" });
    await shut(480, 600);
    await place(`${DAY}|MORNING`);
    await db.agendaWeekly.create({ data: { storeId, days: [weekdayOf(DAY)], start: 480, end: 720, startsOn: DAY } });
    await expect(place(`${DAY}|MORNING`)).rejects.toThrow();
  });
  it("no quadro por período a loja anota gente marcada por fora: não fecha o dia", async () => {
    await set({ clientsTermsAt: null });
    await shut();
    expect((await route()).closed).toBeUndefined();
    await place(`${DAY}|MORNING`);
  });
});

it("ao fechar o dia, o aviso mostra quem já vinha naquele período, sem inventar hora", async () => {
  await place(`${DAY}|MORNING`);
  await place(`${NEXT}|MORNING`);
  const r = await addBlock(storeId, { day: DAY, endDay: DAY, start: 0, end: 1440, proId: null, note: "" });
  expect(r.conflicts.map((c) => [c.part, c.name, c.services])).toEqual([["de manhã", "Maria Silva", "Consulta"]]);
  const text = conflictText(r.conflicts[0], "Studio Exemplo", new Date());
  expect(text).toContain("de manhã: não vou conseguir atender nesse dia");
  expect(text).not.toContain("00:00");
});

describe("pacote por mês no pedido", () => {
  const both = [{ productId: "", options: ["mes_3"] }, { productId: "", options: ["mes_1"] }];
  const two = () => [{ ...both[0], productId: pack.a }, { ...both[1], productId: pack.b }];
  it("guarda quantas por mês a pessoa comprou, e recusa se mudou com a sacola aberta", async () => {
    await expect(place(`${NEXT}|MORNING`, [two()[0]], { expectedVisits: 4 })).rejects.toThrow("mudou desde que você abriu");
    const o = await place(`${NEXT}|MORNING`, [two()[0]], { expectedVisits: 2 });
    const row = await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { items: true } });
    expect(readOrderItems(row.items)[0].monthVisits).toBe(2);
  });
  it("com fichas, dois pacotes vão em dois pedidos; sem fichas, podem ir juntos", async () => {
    await expect(place(`${NEXT}|MORNING`, two())).rejects.toThrow("Cada pacote por mês vai num pedido");
    expect(await db.order.count({ where: { storeId } })).toBe(0);
    await set({ clientsTermsAt: null });
    await place(`${NEXT}|MORNING`, two());
  });
});
