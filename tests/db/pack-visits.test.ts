/** O cliente vê as consultas do pacote DELE: na agenda, na tela do pedido e no arquivo. E nenhuma outra. */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays } from "@/lib/calendar-grid";
import { resolveOptions } from "@/lib/cart";
import { clientDataSchema } from "@/lib/clients/types";
import { saveClient } from "@/lib/clients/server";
import { db } from "@/lib/db";
import { buildMonthly } from "@/lib/monthly";
import { slotDay } from "@/lib/preferred-slot";

const later: Promise<unknown>[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (f: () => unknown) => void later.push(Promise.resolve(f())) }));
const settle = async () => {
  while (later.length) await later.shift();
};
let me = "";
let user: { id: string } | null = null;
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => user, requireMerchant: async () => ({ user: { id: "x" }, store: await db.store.findUniqueOrThrow({ where: { id: me }, include: { category: true } }) }) }));
vi.mock("@/lib/rate-limit", async (orig) => ({ ...(await orig<object>()), clientIp: async () => randomUUID() }));
vi.mock("@/lib/public-cache", async (orig) => ({ ...(await orig<object>()), revalidatePath: () => {} }));
vi.mock("next/cache", async (orig) => ({ ...(await orig<object>()), revalidatePath: () => {}, revalidateTag: () => {} }));

const { advanceOrder, cancelOrderByStore, getTrackedOrder, hashOrderToken, trackingSnapshot } = await import("@/lib/orders");
const { bookPlan, createPlan } = await import("@/lib/clients/plan");
const { planKind } = await import("@/lib/clients/plan-mark");
const { deviceAgenda, myAgenda } = await import("@/lib/my-agenda-server");
const { bookVisit, linkOrder } = await import("@/lib/visits");
const { changeVisit, linkToClient, orderMissed, rescheduleVisit, saveVisit } = await import("@/app/painel/agenda/visit-actions");
const { GET } = await import("@/app/api/pedido/[id]/agenda.ics/route");
const { NextRequest } = await import("next/server");

const TAG = `vezes-${randomUUID().slice(0, 8)}`;
const TODAY = slotDay(new Date(), 0);
const DAY = addDays(TODAY, 5);
const HOURS = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "18:00"]]])));
const PRODUCT = buildMonthly({ prices: { 1: 25_000, 3: 60_000 }, visits: 2, rest: [] })!;
const chosen = resolveOptions(PRODUCT.options, ["mes_3"]).chosen;
const SECRET = "ficha-em-segredo";
let owner = "";
let nina = "";
let other = "";
let storeId = "";
let productId = "";
let n = 0;

const order = async (over: Partial<Prisma.OrderUncheckedCreateInput> = {}) => {
  const token = randomUUID();
  const { id } = await db.order.create({
    data: {
      storeId, channel: "APP", number: ++n, status: "NEW", preferredSlot: `${DAY}|10:00`, slotMinutes: 60, itemCount: 1, subtotal: 60_000, total: 60_000, userId: nina, tokenHash: hashOrderToken(token),
      items: [{ productId, name: "Acompanhamento", qty: 1, unitPrice: 60_000, note: "", options: chosen }] as unknown as Prisma.InputJsonValue, customerName: "Nina Rocha", customerPhone: "18991112222", ...over,
    },
    select: { id: true },
  });
  return { id, token };
};
/** o pedido aceito, com o pacote e as próximas marcadas */
async function bought(over: Partial<Prisma.OrderUncheckedCreateInput> = {}) {
  const o = await order(over);
  await advanceOrder(storeId, o.id, "NEW");
  await settle();
  const plan = await db.clientPlan.findUniqueOrThrow({ where: { orderId: o.id } });
  const r = await bookPlan(storeId, plan.id);
  if (!r.ok) throw new Error(r.error);
  expect(r.booked).toHaveLength(5);
  return { ...o, plan, clientId: plan.clientId, booked: r.booked };
}
const at = (day: string, time = "15:00") => ({ day, time, minutes: 30, proId: null });
const seen = async (userId = nina) => (await myAgenda(userId)).sort((a, b) => a.day.localeCompare(b.day)).map((i) => `${i.day}|${i.time}`);
const page = async (o: { id: string; token?: string }, viewer: string | null = nina) => {
  const t = await getTrackedOrder(o.id, viewer ? null : (o.token ?? null), viewer);
  return t && trackingSnapshot(t).pack;
};
const ics = (id: string, query: string) => GET(new NextRequest(`http://localhost/api/pedido/${id}/agenda.ics?${query}`), { params: Promise.resolve({ id }) });

beforeAll(async () => {
  vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  const category = await db.category.findUniqueOrThrow({ where: { slug: "saude" }, select: { id: true } });
  const person = async (k: string, role: "MERCHANT" | "CUSTOMER") => (await db.user.create({ data: { name: k, email: `${TAG}-${k}@teste.local`, passwordHash: "x", role } })).id;
  owner = await person("dona", "MERCHANT");
  nina = await person("nina", "CUSTOMER");
  other = await person("outra", "CUSTOMER");
  me = storeId = (await db.store.create({ data: { slug: TAG, ownerId: owner, categoryId: category.id, name: "Consultório Exemplo", trade: "nutri", pickupAvailable: true, offersServices: true, status: "ACTIVE", openingHours: HOURS, state: "SP", booking: { mode: "TIME", step: 30, pros: [], auto: true, changeHours: 12 }, proName: "Lia Exemplo", clientsTermsAt: new Date() } })).id;
  productId = (await db.product.create({ data: { storeId, name: "Acompanhamento", price: PRODUCT.price, durationMin: 60, options: PRODUCT.options as unknown as Prisma.InputJsonValue, monthly: PRODUCT.monthly } })).id;
});
beforeEach(() => {
  user = null;
});
afterEach(async () => {
  await settle();
  await db.order.deleteMany({ where: { storeId } });
  await db.storeClient.deleteMany({ where: { storeId } });
});
afterAll(async () => {
  await db.storeEvent.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { ownerId: owner } });
  await db.user.deleteMany({ where: { id: { in: [owner, nina, other] } } });
  vi.unstubAllEnvs();
  await db.$disconnect();
});

describe("quem comprou vê", () => {
  it("na agenda: dia, hora e 2 de 6, ligados ao pedido", async () => {
    const o = await bought();
    const items = (await myAgenda(nina)).sort((a, b) => a.day.localeCompare(b.day));
    expect(items.map((i) => i.pack)).toEqual([1, 2, 3, 4, 5, 6].map((k) => ({ n: k, of: 6 })));
    expect(items.every((i) => i.orderId === o.id && i.services === "Acompanhamento")).toBe(true);
    expect(items.map((i) => i.visitId)).toEqual([undefined, ...o.booked.map((b) => b.id)]);
    expect(items.slice(1).map((i) => `${i.day}|${i.time}`)).toEqual(o.booked.map((b) => b.slot));
    expect(items[1]).toMatchObject({ status: "ACCEPTED", minutes: o.booked[0].minutes, enrollmentId: null });
  });
  it("na tela do pedido, com a palavra do ramo", async () => {
    const o = await bought();
    const pack = await page(o);
    expect(pack).toMatchObject({ of: 6, own: 1, word: ["consulta", "consultas"] });
    expect(pack!.visits).toEqual(o.booked.map((b, i) => ({ id: b.id, slot: b.slot, minutes: b.minutes, professionalName: null, done: false, n: i + 2 })));
  });
  it("quem pediu sem conta vê com a chave do pedido, e só com ela", async () => {
    const o = await bought({ userId: null });
    expect(await page(o, null)).toMatchObject({ of: 6 });
    expect(await getTrackedOrder(o.id, "chave-errada", null)).toBeNull();
    expect(await deviceAgenda([o], null)).toHaveLength(6);
    expect(await deviceAgenda([{ id: o.id, token: "errada" }], null)).toEqual([]);
  });
  it("a loja muda ou cancela: muda para o cliente também", async () => {
    const o = await bought();
    const [a, b] = o.booked;
    const day = addDays(b.slot.slice(0, 10), 1);
    expect((await rescheduleVisit(a.id, at(addDays(a.slot.slice(0, 10), 1)))).ok).toBe(true);
    expect((await changeVisit(b.id, "CANCELLED")).ok).toBe(true);
    const list = await seen();
    expect(list).toContain(`${addDays(a.slot.slice(0, 10), 1)}|15:00`);
    expect(list).not.toContain(a.slot);
    expect(list).not.toContain(b.slot);
    expect(list).toHaveLength(5);
    expect((await page(o))!.visits.map((v) => v.id)).not.toContain(b.id);
    // marcada de novo pela agenda, em "Do pacote": também é dele
    expect((await saveVisit({ ...at(day, "16:00"), clientId: o.clientId, kind: "PLAN" })).ok).toBe(true);
    expect(await seen()).toContain(`${day}|16:00`);
  });
  it("faltou à primeira: o pacote continua, e as outras também", async () => {
    const o = await bought();
    await db.order.update({ where: { id: o.id }, data: { preferredSlot: `${addDays(TODAY, -1)}|10:00` } });
    expect((await orderMissed(o.id, true)).ok).toBe(true);
    expect(await seen()).toEqual(o.booked.map((b) => b.slot));
    expect((await page(o))!.visits).toHaveLength(5);
    expect((await page(o))!.own).toBeNull();
  });
  it("tirou o pedido do histórico: as que ainda vêm continuam na agenda", async () => {
    const o = await bought();
    await db.order.update({ where: { id: o.id }, data: { hiddenAt: new Date() } });
    expect(await seen()).toEqual(o.booked.map((b) => b.slot));
  });
  it("o arquivo do calendário é o do dia tocado, só para quem pode ver", async () => {
    const o = await bought();
    const q = `horario=${o.booked[0].id}`;
    user = { id: nina };
    const file = await (await ics(o.id, q)).text();
    expect(file).toContain(`DTSTART:${o.booked[0].slot.slice(0, 10).replaceAll("-", "")}`);
    expect(file).toContain(`UID:horario-${o.booked[0].id}@`);
    expect((await ics(o.id, "horario=nao-existe")).status).toBe(404);
    user = { id: other };
    expect((await ics(o.id, q)).status).toBe(404);
  });
});

describe("ninguém vê o que não é do pacote dele", () => {
  it("avulsa da ficha, da agenda ou de um retorno", async () => {
    const o = await bought();
    const day = addDays(DAY, 3);
    expect((await bookVisit(storeId, { ...at(day), clientId: o.clientId, kind: "RETURN" })).ok).toBe(true);
    expect((await saveVisit({ ...at(addDays(day, 1)), clientId: o.clientId, kind: "FIRST" })).ok).toBe(true);
    expect(await seen()).toEqual([`${DAY}|10:00`, ...o.booked.map((b) => b.slot)]);
    expect((await page(o))!.visits).toHaveLength(5);
    // a conta também não entrega que existe outra
    expect((await page(o))!.visits[0].n).toBe(2);
  });
  it("pacote criado à mão na mesma ficha", async () => {
    const o = await order();
    await db.order.update({ where: { id: o.id }, data: { items: [{ productId: "x", name: "Consulta", qty: 1, unitPrice: 1, note: "", options: [] }] } });
    await advanceOrder(storeId, o.id, "NEW");
    await settle();
    const { clientId } = await db.order.findUniqueOrThrow({ where: { id: o.id } });
    const plan = await createPlan(storeId, clientId!, { name: "Acompanhamento", months: 3, visits: 4 });
    if (!plan.ok) throw new Error(plan.error);
    const r = await bookPlan(storeId, plan.id);
    expect(r.ok && r.booked.length).toBeGreaterThan(0);
    expect(await seen()).toEqual([`${DAY}|10:00`]);
    expect(await page(o)).toBeNull();
  });
  it("de outra pessoa: nem a conta, nem o pedido dela", async () => {
    const o = await bought();
    const hers = await order({ userId: other, preferredSlot: `${DAY}|14:00`, customerPhone: "18993334444", customerName: "Caio Dias" });
    expect(await seen(other)).toEqual([`${DAY}|14:00`]);
    expect(await page(hers, other)).toBeNull();
    expect(await getTrackedOrder(o.id, null, other)).toBeNull();
    // o pedido é de uma conta: a chave antiga não abre a agenda dela para outra pessoa
    expect(await deviceAgenda([o], other)).toEqual([]);
    expect((await getTrackedOrder(o.id, o.token, null))!.pack).toBeNull();
    expect((await getTrackedOrder(o.id, o.token, other))!.pack).toBeNull();
  });
  it("pedido desligado da ficha ou trocado de ficha", async () => {
    const o = await bought();
    expect((await linkToClient(o.id, null)).ok).toBe(true);
    expect(await seen()).toEqual([`${DAY}|10:00`]);
    expect(await page(o)).toBeNull();
    const caio = await saveClient(storeId, { name: "Caio Dias", phone: "", data: clientDataSchema.parse({}) });
    if (!caio.ok) throw new Error(caio.error);
    expect((await linkToClient(o.id, caio.id)).ok).toBe(true);
    expect(await seen()).toEqual([`${DAY}|10:00`]);
    expect((await page(o))?.visits ?? []).toEqual([]);
  });
  it("desligou e o acompanhamento ainda não acompanhou (caiu no meio): já não aparece", async () => {
    const o = await bought();
    expect((await linkOrder(storeId, o.id, null)).ok).toBe(true);
    expect(await seen()).toEqual([`${DAY}|10:00`]);
    expect(await page(o)).toBeNull();
    // ligado a outra ficha, com o acompanhamento ainda na de antes
    const caio = await saveClient(storeId, { name: "Caio Dias", phone: "", data: clientDataSchema.parse({}) });
    expect(caio.ok && (await linkOrder(storeId, o.id, caio.id)).ok).toBe(true);
    expect(await seen()).toEqual([`${DAY}|10:00`]);
    expect(await page(o)).toBeNull();
  });
  it("pedido cancelado", async () => {
    const o = await bought();
    await cancelOrderByStore(storeId, o.id, "Fechamos");
    await settle();
    expect(await seen()).toEqual([]);
    expect(await page(o)).toBeNull();
  });
  it("marca escrita com o pacote de outra pessoa não abre nada", async () => {
    const o = await bought();
    const caio = await saveClient(storeId, { name: "Caio Dias", phone: "", data: clientDataSchema.parse({}) });
    if (!caio.ok) throw new Error(caio.error);
    await db.storeVisit.create({ data: { storeId, clientId: caio.id, kind: planKind(o.plan.id), slot: `${addDays(DAY, 2)}|09:00`, minutes: 30 } });
    expect(await seen()).toHaveLength(6);
    expect(await seen()).not.toContain(`${addDays(DAY, 2)}|09:00`);
  });
  it("nada da ficha vai junto: nem anotação, nem tipo, nem quem é", async () => {
    const o = await bought();
    await db.storeClient.update({ where: { id: o.clientId }, data: { name: SECRET } });
    await db.clientPlan.update({ where: { id: o.plan.id }, data: { name: SECRET } });
    const all = JSON.stringify([await myAgenda(nina), trackingSnapshot((await getTrackedOrder(o.id, null, nina))!), await getTrackedOrder(o.id, null, nina), await deviceAgenda([o], nina)]);
    for (const secret of [SECRET, o.clientId, o.plan.id, "clientId", '"kind"', "PLAN"]) expect(all, secret).not.toContain(secret);
  });
});
