/** Consultas marcadas pela profissional: conflito com a agenda inteira, remarcar, situação, ligação com o pedido do app e o próximo horário. */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { addBlock, agendaDay } from "@/lib/agenda-blocks";
import { busyBlocks } from "@/lib/booking-server";
import { getClient, listClients, saveClient, setReturnOn } from "@/lib/clients/server";
import { clientDataSchema } from "@/lib/clients/types";
import { db } from "@/lib/db";
import { getBoardOrder } from "@/lib/orders";
import { sendReturnReminders } from "@/lib/return-reminder";
import { bookVisit, clientMatches, linkOrder, moveVisit, nextVisit, setOrderMissed, setVisitStatus, type VisitInput } from "@/lib/visits";

const TAG = `visita-${randomUUID().slice(0, 8)}`;
const NOW = new Date("2027-03-08T10:00:00-03:00"); // segunda
const FRI = "2027-03-12";
const WEEK = JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [["08:00", "12:00"], ["14:00", "18:00"]]])));
const ANA = { id: "ana", name: "Ana", days: [1, 2, 3, 4, 5] };
const BIA = { id: "bia", name: "Bia", days: [1, 2, 3, 4, 5] };
let ownerId = "";
let storeId = "";
let other = "";
let maria = "";
let n = 0;

const person = async (name: string, phone = "", store = storeId, data = {}) => {
  const r = await saveClient(store, { name, phone, data: clientDataSchema.parse(data) });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const book = (over: Partial<VisitInput> = {}, now = NOW, store = storeId) => bookVisit(store, { clientId: maria, day: FRI, time: "15:00", minutes: 60, proId: null, kind: "FIRST", ...over }, now);
const booked = async (over: Partial<VisitInput> = {}) => {
  const r = await book(over);
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const order = (data: Partial<Prisma.OrderUncheckedCreateInput> = {}) =>
  db.order.create({
    data: {
      storeId, channel: "APP", number: ++n, status: "ACCEPTED", preferredSlot: `${FRI}|15:00`, slotMinutes: 60, itemCount: 1, subtotal: 4000, total: 4000,
      items: [{ productId: "p1", name: "Consulta nutricional", qty: 1, unitPrice: 4000, note: "", options: [] }], customerName: "Lívia Ramos", customerPhone: "18990000000", ...data,
    },
    select: { id: true },
  });
const setBooking = (pros: object[]) => db.store.update({ where: { id: storeId }, data: { booking: { mode: "TIME", step: 30, pros } } });

beforeAll(async () => {
  vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  const category = await db.category.findUniqueOrThrow({ where: { slug: "saude" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const store = (slug: string) =>
    db.store.create({ data: { slug, ownerId, categoryId: category.id, name: "Consultório Exemplo", state: "SP", offersServices: true, trade: "nutri", openingHours: WEEK, booking: { mode: "TIME", step: 30, pros: [] } }, select: { id: true } });
  storeId = (await store(TAG)).id;
  other = (await store(`${TAG}-b`)).id;
  maria = await person("Maria Souza", "18991112222");
});
afterEach(async () => {
  await db.order.deleteMany({ where: { storeId: { in: [storeId, other] } } });
  await db.storeVisit.deleteMany({ where: { storeId: { in: [storeId, other] } } });
  await db.agendaBlock.deleteMany({ where: { storeId } });
  await setBooking([]);
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: { in: [storeId, other] } } });
  await db.user.delete({ where: { id: ownerId } });
  vi.unstubAllEnvs();
  await db.$disconnect();
});

describe("marcar", () => {
  it("grava, aparece na agenda com a ficha e ocupa o horário do cliente do app", async () => {
    const id = await booked();
    expect(await db.storeVisit.findUnique({ where: { id } })).toMatchObject({ storeId, clientId: maria, slot: `${FRI}|15:00`, minutes: 60, kind: "FIRST", status: "BOOKED", professionalId: null });
    const [i] = (await agendaDay(storeId, FRI, NOW)).items;
    expect(i).toMatchObject({ kind: "visit", id, clientId: maria, orderId: null, name: "Maria Souza", phone: "18991112222", time: "15:00", minutes: 60, services: "Primeira consulta", status: "BOOKED", canNotify: false });
    expect(await busyBlocks(db, storeId, NOW, undefined, {})).toEqual([{ day: FRI, start: 900, end: 960, pro: null }]);
    expect(await busyBlocks(db, storeId, NOW, undefined, { visitId: id })).toEqual([]);
  });
  it("o pedido aberto no painel diz que a loja é de saúde, para o botão do Google Agenda", async () => {
    const { id } = await order();
    expect(await getBoardOrder(storeId, id)).toMatchObject({ discreet: true });
    await db.store.update({ where: { id: storeId }, data: { trade: "other", categoryId: (await db.category.findUniqueOrThrow({ where: { slug: "beleza" } })).id } });
    try {
      expect(await getBoardOrder(storeId, id)).toMatchObject({ discreet: false });
    } finally {
      await db.store.update({ where: { id: storeId }, data: { trade: "nutri", categoryId: (await db.category.findUniqueOrThrow({ where: { slug: "saude" } })).id } });
    }
  });
  it("sem horário de funcionamento e sem horário marcado, a loja marca do mesmo jeito, sem passar por cima de ninguém", async () => {
    await db.store.update({ where: { id: storeId }, data: { openingHours: "{}", booking: { mode: "PERIOD", step: 30, pros: [] } } });
    try {
      const id = await booked();
      expect((await agendaDay(storeId, FRI, NOW)).items.map((i) => i.id)).toEqual([id]);
      expect(await book({ time: "15:30" })).toMatchObject({ ok: false });
      expect(await moveVisit(storeId, id, { day: FRI, time: "20:00", minutes: 60, proId: null }, NOW)).toMatchObject({ ok: true });
    } finally {
      await db.store.update({ where: { id: storeId }, data: { openingHours: WEEK } });
    }
  });
  it("lembrete: diz consulta, sem o tipo; o pedido do app em loja de saúde também não leva o nome do serviço", async () => {
    await booked();
    await order({ preferredSlot: `${FRI}|10:00` });
    const [app, visit] = (await agendaDay(storeId, FRI, NOW)).items;
    expect(visit.remindText).toContain("sua consulta é sexta");
    expect(visit.remindText).not.toMatch(/Primeira|aula/);
    expect(app.remindText).toContain("seu horário é");
    expect(app.remindText).not.toContain("nutricional");
    expect(app.services).toBe("Consulta nutricional");
  });
  it("recusa dado sem sentido, ficha de outra loja e ficha arquivada", async () => {
    const cases: [Partial<VisitInput>, string][] = [
      [{ day: "2027-02-30" }, "Escolha o dia"],
      [{ day: "2027-03-07" }, "já passou"],
      [{ day: "2028-04-08" }, "1 ano"],
      [{ time: "25:00" }, "Escolha a hora"],
      [{ minutes: 0 }, "quanto tempo"],
      [{ minutes: 7.5 }, "quanto tempo"],
      [{ time: "23:30" }, "mesmo dia"],
      [{ proId: "zeca" }, "não está mais na agenda"],
      [{ clientId: await person("De outra", "", other) }, "Não achei essa ficha"],
    ];
    for (const [over, message] of cases) {
      const r = await book(over);
      expect(r.ok ? "" : r.error, JSON.stringify(over)).toContain(message);
    }
    const gone = await person("Arquivada");
    await db.storeClient.update({ where: { id: gone }, data: { archivedAt: NOW } });
    expect(await book({ clientId: gone })).toMatchObject({ ok: false });
    expect(await db.storeVisit.count({ where: { storeId } })).toBe(0);
  });
  it("não marca em cima de pedido do app, de outra consulta nem de bloqueio; encostar pode; cancelado libera", async () => {
    const o = await order();
    expect(await book({ time: "15:30" })).toEqual({ ok: false, error: "Esse horário já está ocupado. Escolha outro." });
    expect((await book({ time: "16:00", minutes: 30 })).ok).toBe(true);
    expect((await book({ time: "16:15", minutes: 30 })).ok).toBe(false);
    await db.order.update({ where: { id: o.id }, data: { status: "CANCELLED" } });
    expect((await book()).ok).toBe(true);
    await addBlock(storeId, { day: FRI, endDay: FRI, start: 720, end: 840, proId: null, note: "Almoço" }, NOW);
    expect((await book({ time: "12:30", minutes: 30 })).ok).toBe(false);
    // fora do horário da loja quem decide é ela
    expect((await book({ time: "19:00" })).ok).toBe(true);
  });
  it("bloqueio longe no calendário também conta", async () => {
    await addBlock(storeId, { day: "2027-11-10", endDay: "2027-11-10", start: 0, end: 1440, proId: null, note: "" }, NOW);
    expect((await book({ day: "2027-11-10" })).ok).toBe(false);
  });
  it("com equipe: pede quem atende, e a mesma hora com outra pessoa pode", async () => {
    await setBooking([ANA, BIA]);
    expect(await book()).toEqual({ ok: false, error: "Escolha quem atende." });
    const id = await booked({ proId: "ana" });
    expect(await db.storeVisit.findUnique({ where: { id } })).toMatchObject({ professionalId: "ana", professionalName: "Ana" });
    expect((await book({ proId: "ana" })).ok).toBe(false);
    expect((await book({ proId: "bia" })).ok).toBe(true);
  });
  it("uma pessoa só na agenda: a consulta é dela sem perguntar", async () => {
    await setBooking([ANA]);
    expect(await db.storeVisit.findUnique({ where: { id: await booked() } })).toMatchObject({ professionalId: "ana" });
  });
  it("dois toques ao mesmo tempo: só um fica", async () => {
    const r = await Promise.all([book(), book(), book()]);
    expect(r.filter((x) => x.ok)).toHaveLength(1);
  });
  it("o bloqueio feito depois mostra a consulta que já estava ali", async () => {
    const id = await booked();
    const { conflicts } = await addBlock(storeId, { day: FRI, endDay: FRI, start: 0, end: 1440, proId: null, note: "" }, NOW);
    expect(conflicts.map((c) => c.id)).toEqual([id]);
  });
});

describe("remarcar e situação", () => {
  it("muda o horário sem esbarrar nela mesma, e recusa o ocupado", async () => {
    const id = await booked();
    const to = { day: FRI, time: "15:30", minutes: 30, proId: null };
    expect(await moveVisit(storeId, id, to, NOW)).toEqual({ ok: true, id });
    expect(await db.storeVisit.findUnique({ where: { id } })).toMatchObject({ slot: `${FRI}|15:30`, minutes: 30, kind: "FIRST" });
    await order({ preferredSlot: `${FRI}|17:00` });
    expect((await moveVisit(storeId, id, { ...to, time: "17:00" }, NOW)).ok).toBe(false);
    expect((await moveVisit(other, id, to, NOW)).ok).toBe(false);
    await setVisitStatus(storeId, id, "MISSED");
    expect(await moveVisit(storeId, id, to, NOW)).toEqual({ ok: false, error: "Essa consulta não está mais marcada. Marque outra." });
  });
  it("faltou continua na agenda; cancelada libera o horário e só volta se ele seguir livre", async () => {
    const id = await booked();
    expect((await setVisitStatus(other, id, "DONE")).ok).toBe(false);
    expect((await setVisitStatus(storeId, id, "MISSED")).ok).toBe(true);
    expect((await agendaDay(storeId, FRI, NOW)).items.map((i) => i.status)).toEqual(["MISSED"]);
    expect((await setVisitStatus(storeId, id, "CANCELLED")).ok).toBe(true);
    expect((await agendaDay(storeId, FRI, NOW)).items).toEqual([]);
    expect((await setVisitStatus(storeId, id, "BOOKED")).ok).toBe(true);
    await setVisitStatus(storeId, id, "CANCELLED");
    await order();
    expect((await setVisitStatus(storeId, id, "BOOKED")).ok).toBe(false);
    expect(await db.storeVisit.findUnique({ where: { id } })).toMatchObject({ status: "CANCELLED" });
  });
});

describe("faltou na consulta do app", () => {
  const LATER = new Date(`${FRI}T20:00:00-03:00`);
  const row = (id: string) => db.order.findUniqueOrThrow({ where: { id } });
  const miss = (id: string, missed = true, now = LATER) => setOrderMissed(storeId, id, missed, now);

  it("volta para a fila, sai das vendas e o horário volta a ficar livre; desfazer deixa igual a antes", async () => {
    const { id } = await order({ clientId: maria, status: "READY", acceptedAt: NOW, readyAt: NOW });
    const before = await row(id);
    await db.storeClient.update({ where: { id: maria }, data: { returnOn: "2027-03-01" } });
    const queue = async () => (await listClients(storeId, { back: "2027-03-15" })).map((c) => c.id);
    expect(await queue()).toEqual([]);
    expect(await miss(id)).toEqual({ ok: true, id });
    expect(await row(id)).toMatchObject({ status: "CANCELLED", cancelledBy: "STORE", cancelReason: "Não compareceu", cancelledAt: LATER, clientId: maria });
    expect(await queue()).toEqual([maria]);
    expect(await miss(id, false)).toEqual({ ok: true, id });
    expect({ ...(await row(id)), updatedAt: null }).toEqual({ ...before, updatedAt: null });
    expect(await queue()).toEqual([]);
  });
  it("o cupom volta para a loja, como em todo cancelamento, e é gasto de novo ao desfazer", async () => {
    const c = await db.coupon.create({ data: { storeId, code: "VOLTA10", title: "10%", discountValue: 10, uses: 3 } });
    const uses = async () => (await db.coupon.findUniqueOrThrow({ where: { id: c.id } })).uses;
    const { id } = await order({ clientId: maria, couponId: c.id });
    await miss(id);
    expect(await uses()).toBe(2);
    expect((await miss(id)).ok).toBe(false);
    expect(await uses()).toBe(2);
    await miss(id, false);
    expect(await uses()).toBe(3);
  });
  it("só depois da hora, com ficha, e nunca com dinheiro ou estoque no meio: a loja resolve pelo pedido", async () => {
    const { id } = await order({ clientId: maria });
    const set = (data: object) => db.order.update({ where: { id }, data });
    expect((await miss(id, true, NOW)).ok).toBe(false);
    for (const [bad, good] of [
      [{ clientId: null }, { clientId: maria }],
      [{ status: "NEW" }, { status: "COMPLETED" }],
      [{ status: "COMPLETED" }, { status: "ACCEPTED" }],
      [{ paidAt: NOW }, { paidAt: null }],
      [{ pixClaimedAt: NOW }, { pixClaimedAt: null }],
      [{ loyaltyDiscount: 500 }, { loyaltyDiscount: 0 }],
      [{ items: [{ productId: "x", name: "Pote", unitPrice: 100, qty: 1, stocked: true }] }, { items: [] }],
    ]) {
      await set(bad);
      expect((await miss(id)).ok, JSON.stringify(bad)).toBe(false);
      await set(good);
    }
    expect((await setOrderMissed(other, id, true, LATER)).ok).toBe(false);
    expect((await miss(id)).ok).toBe(true);
  });
  it("o endereço de avisos do aparelho sai no dia seguinte ao cancelamento, e o desfazer do aviso ainda acha ele lá", async () => {
    const { id } = await order({ clientId: maria });
    await db.orderWatch.create({ data: { orderId: id, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}`, p256dh: "k", auth: "a" } });
    await miss(id);
    const left = async (hours: number) => {
      await sendReturnReminders({ now: new Date(LATER.getTime() + hours * 3_600_000), storeIds: [storeId] });
      return db.orderWatch.count({ where: { orderId: id } });
    };
    expect(await left(23)).toBe(1);
    expect(await left(25)).toBe(0);
  });
  it("desfazer não ressuscita um pedido cancelado de verdade, nem passa por cima de quem marcou no lugar", async () => {
    const real = await order({ clientId: maria, status: "CANCELLED", cancelledBy: "STORE", cancelReason: "Pedido duplicado" });
    expect((await miss(real.id, false)).ok).toBe(false);
    const { id } = await order({ clientId: maria });
    await miss(id);
    await db.storeVisit.create({ data: { storeId, clientId: maria, slot: (await row(id)).preferredSlot!, minutes: 30 } });
    expect((await miss(id, false)).ok).toBe(false);
    expect((await row(id)).status).toBe("CANCELLED");
  });
});

describe("pedido do app e ficha", () => {
  it("liga e desliga, só dentro da mesma loja", async () => {
    const { id } = await order();
    expect(await linkOrder(storeId, id, maria)).toEqual({ ok: true, id });
    expect((await agendaDay(storeId, FRI, NOW)).items[0].clientId).toBe(maria);
    expect((await linkOrder(other, id, null)).ok).toBe(false);
    expect((await linkOrder(storeId, id, await person("De fora", "", other))).ok).toBe(false);
    expect((await db.order.findUniqueOrThrow({ where: { id } })).clientId).toBe(maria);
    expect(await linkOrder(storeId, id, null)).toEqual({ ok: true, id });
    expect((await db.order.findUniqueOrThrow({ where: { id } })).clientId).toBeNull();
  });
  it("acha a ficha pelo telefone, com ou sem o 55 e o nono dígito; mãe e filho aparecem os dois", async () => {
    const son = await person("Pedro Souza", "5518991112222");
    await order({ customerPhone: "1891112222" });
    const none = await order({ preferredSlot: `${FRI}|17:00`, customerPhone: "18993334444" });
    const { items } = await agendaDay(storeId, FRI, NOW);
    const found = await clientMatches(storeId, items);
    expect(found[items[0].id].map((c) => c.id).sort()).toEqual([maria, son].sort());
    expect(found[items[0].id][0]).not.toHaveProperty("phone");
    expect(found[none.id]).toBeUndefined();
    expect(await clientMatches(other, items)).toEqual({});
  });
  it("criança com o número do responsável e pessoa sem telefone: a agenda oferece as fichas, e ligar tira da fila", async () => {
    const davi = await person("Davi Reis", "", storeId, { guardian: { name: "Carla Reis", phone: "(18) 99555-0001" } });
    const bia = await person("Bia Souza");
    for (const id of [davi, bia]) await setReturnOn(storeId, id, "2027-03-01");
    const queue = async () => (await listClients(storeId, { back: "2027-03-08" })).map((c) => c.name).filter((n) => n !== "Maria Souza");
    const [a, b] = [await order({ customerName: "Carla Reis", customerPhone: "18995550001" }), await order({ customerName: "bia  souza", customerPhone: "18995550002", preferredSlot: `${FRI}|17:00` })];
    const { items } = await agendaDay(storeId, FRI, NOW);
    expect(await clientMatches(storeId, items)).toEqual({ [a.id]: [{ id: davi, name: "Davi Reis" }], [b.id]: [{ id: bia, name: "Bia Souza" }] });
    expect(await queue()).toEqual(["Bia Souza", "Davi Reis"]);
    await linkOrder(storeId, a.id, davi);
    await linkOrder(storeId, b.id, bia);
    expect(await queue()).toEqual([]);
    expect([(await getClient(storeId, davi))!.phone, (await getClient(storeId, bia))!.phone]).toEqual(["", "18995550002"]);
    await db.storeClient.deleteMany({ where: { id: { in: [davi, bia] } } });
  });
  it("desligar tira o telefone que a ligação pôs; o que ela escreveu ou trocou fica", async () => {
    const id = await person("Rosa Prado");
    const phone = async () => (await getClient(storeId, id))!.phone;
    const o = await order({ customerName: "Rosa Prado", customerPhone: "18995550003" });
    await linkOrder(storeId, o.id, id);
    expect(await phone()).toBe("18995550003");
    // mexer em outra coisa pela tela não é conferir o número
    await saveClient(storeId, { name: "Rosa Prado", phone: "18995550003", data: clientDataSchema.parse({ goal: "Dormir" }) }, id);
    await linkOrder(storeId, o.id, null);
    expect(await phone()).toBe("");
    expect((await getClient(storeId, id))!.data.goal).toBe("Dormir");
    // o próximo pedido dela não acha mais a ficha pelo número
    const { items } = await agendaDay(storeId, FRI, NOW);
    expect((await clientMatches(storeId, items.map((i) => ({ ...i, name: "Outra Pessoa" }))))[o.id]).toBeUndefined();

    await linkOrder(storeId, o.id, id);
    await saveClient(storeId, { name: "Rosa Prado", phone: "18995550004", data: clientDataSchema.parse({}) }, id);
    await linkOrder(storeId, o.id, null);
    expect(await phone()).toBe("18995550004");
    // já era o dela antes da ligação
    const own = await order({ customerPhone: "18995550004", preferredSlot: `${FRI}|17:00` });
    await linkOrder(storeId, own.id, id);
    await linkOrder(storeId, own.id, null);
    expect(await phone()).toBe("18995550004");
    // trocar direto de uma ficha para outra também limpa a primeira
    const [x, y] = [await person("Ana Prado"), await person("Ana Prado")];
    const swap = await order({ customerName: "Ana Prado", customerPhone: "18995550005", preferredSlot: `${FRI}|09:00` });
    await linkOrder(storeId, swap.id, x);
    await linkOrder(storeId, swap.id, y);
    expect([(await getClient(storeId, x))!.phone, (await getClient(storeId, y))!.phone]).toEqual(["", "18995550005"]);
    await db.storeClient.deleteMany({ where: { id: { in: [id, x, y] } } });
  });
  it("próxima consulta: a marcada pela loja ou a do app, a que vier antes; passada, cancelada e concluída não contam", async () => {
    expect(await nextVisit(storeId, maria, NOW)).toBeNull();
    await db.storeVisit.create({ data: { storeId, clientId: maria, slot: "2027-03-08|09:00", minutes: 30 } });
    await setVisitStatus(storeId, await booked({ day: "2027-03-09" }), "CANCELLED");
    expect(await nextVisit(storeId, maria, NOW)).toBeNull();
    await booked();
    expect(await nextVisit(storeId, maria, NOW)).toEqual({ slot: `${FRI}|15:00`, minutes: 60 });
    await order({ preferredSlot: "2027-03-10|09:00", slotMinutes: 45, clientId: maria });
    expect(await nextVisit(storeId, maria, NOW)).toEqual({ slot: "2027-03-10|09:00", minutes: 45 });
    expect(await nextVisit(other, maria, NOW)).toBeNull();
  });
});
