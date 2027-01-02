/** Acompanhamento por mês: nasce do pedido, conta as consultas, marca as próximas, desfaz e avisa quando está acabando. */
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { addBlock, agendaDay } from "@/lib/agenda-blocks";
import { resolveOptions } from "@/lib/cart";
import { bookPlan, clientPlan, createFromOrder, createPlan, endFromOrder, plansEnding, plansOpen, setPlanEnded, startPlan, suggestNext, undoBooked } from "@/lib/clients/plan";
import { suggestReturn } from "@/lib/clients/return-slot";
import { saveClient } from "@/lib/clients/server";
import { clientDataSchema } from "@/lib/clients/types";
import { db } from "@/lib/db";
import { buildMonthly } from "@/lib/monthly";
import { bookVisit, linkOrder, moveVisit, setOrderMissed, setVisitStatus } from "@/lib/visits";

// a de verdade, só para um teste poder derrubar o banco no meio
vi.mock("@/lib/clients/return-slot", async (original) => {
  const real = await original<typeof import("@/lib/clients/return-slot")>();
  return { ...real, suggestReturn: vi.fn(real.suggestReturn) };
});

const TAG = `plano-${randomUUID().slice(0, 8)}`;
const NOW = new Date("2027-03-08T10:00:00-03:00"); // segunda
const at = (day: string, time = "10:00") => new Date(`${day}T${time}:00-03:00`);
const WEEK = JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [["08:00", "12:00"], ["14:00", "18:00"]]])));
const PRODUCT = buildMonthly({ prices: { 1: 25_000, 3: 60_000 }, visits: 1, rest: [] })!;
const chosen = resolveOptions(PRODUCT.options, ["mes_3"]).chosen;
let ownerId = "";
let storeId = "";
let other = "";
let maria = "";
let productId = "";
let n = 0;

const person = async (name: string, phone = "", store = storeId) => {
  const r = await saveClient(store, { name, phone, data: clientDataSchema.parse({}) });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const order = async (over: Partial<Prisma.OrderUncheckedCreateInput> = {}, options: object[] = chosen) =>
  (
    await db.order.create({
      data: {
        storeId, channel: "APP", number: ++n, status: "ACCEPTED", clientId: maria, preferredSlot: "2027-03-10|15:00", slotMinutes: 60, itemCount: 1, subtotal: 60_000, total: 60_000,
        items: [{ productId, name: "Acompanhamento nutricional", qty: 1, unitPrice: 60_000, note: "", options }] as Prisma.InputJsonValue, customerName: "Maria Souza", customerPhone: "18991112222", ...over,
      },
      select: { id: true },
    })
  ).id;
const fromOrder = async (over: Partial<Prisma.OrderUncheckedCreateInput> = {}) => {
  const orderId = await order(over);
  return { orderId, id: (await createFromOrder(storeId, orderId, NOW))! };
};
const visit = (slot: string, over: Partial<Prisma.StoreVisitUncheckedCreateInput> = {}) => db.storeVisit.create({ data: { storeId, clientId: maria, slot, minutes: 30, ...over }, select: { id: true } });
const byHand = async (over: Partial<Parameters<typeof createPlan>[2]> = {}, now = NOW) => {
  const r = await createPlan(storeId, maria, { name: "Acompanhamento", months: 3, visits: 3, ...over }, now);
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const row = (id: string) => db.clientPlan.findUnique({ where: { id } });
const book = async (id: string, now = NOW) => {
  const r = await bookPlan(storeId, id, now);
  if (!r.ok) throw new Error(r.error);
  return r;
};

beforeAll(async () => {
  vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  const { id: categoryId } = await db.category.findUniqueOrThrow({ where: { slug: "saude" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const store = async (slug: string) =>
    (await db.store.create({ data: { slug, ownerId, categoryId, name: "Consultório Exemplo", state: "SP", status: "ACTIVE", offersServices: true, trade: "nutri", clientsTermsAt: new Date(), openingHours: WEEK, booking: { mode: "TIME", step: 30, pros: [] } }, select: { id: true } })).id;
  storeId = await store(TAG);
  other = await store(`${TAG}-b`);
  maria = await person("Maria Souza", "18991112222");
  productId = (await db.product.create({ data: { storeId, name: "Acompanhamento nutricional", price: PRODUCT.price, options: PRODUCT.options as unknown as Prisma.InputJsonValue, monthly: PRODUCT.monthly }, select: { id: true } })).id;
});
afterEach(async () => {
  await db.clientPlan.deleteMany({ where: { storeId: { in: [storeId, other] } } });
  await db.order.deleteMany({ where: { storeId } });
  await db.storeVisit.deleteMany({ where: { storeId } });
  await db.agendaBlock.deleteMany({ where: { storeId } });
  await db.storeClient.deleteMany({ where: { storeId, id: { not: maria } } });
  await db.storeClient.update({ where: { id: maria }, data: { archivedAt: null, calledOn: null, returnOn: null } });
  await db.store.update({ where: { id: storeId }, data: { state: "SP" } });
  await db.product.update({ where: { id: productId }, data: { monthly: PRODUCT.monthly } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: { in: [storeId, other] } } });
  await db.user.delete({ where: { id: ownerId } });
  vi.unstubAllEnvs();
  await db.$disconnect();
});

describe("nasce do pedido", () => {
  it("vale o número de consultas que a pessoa comprou, mesmo que a loja mude o serviço antes de aceitar", async () => {
    const items = (monthVisits: number) => [{ productId, name: "Acompanhamento nutricional", qty: 1, unitPrice: 60_000, note: "", options: chosen, monthVisits }] as Prisma.InputJsonValue;
    expect(await row((await fromOrder({ items: items(4) })).id)).toMatchObject({ months: 3, visits: 12 });
    await db.clientPlan.deleteMany({ where: { storeId } });
    expect((await row((await fromOrder({ items: items(0) })).id))?.visits).toBeNull();
  });
  it("com o nome, os meses, as consultas e o período; de novo, é o mesmo", async () => {
    const { orderId, id } = await fromOrder();
    expect(await row(id)).toMatchObject({ storeId, clientId: maria, orderId, name: "Acompanhamento nutricional", months: 3, visits: 3, startsOn: "2027-03-10", endsOn: "2027-06-10", endedAt: null });
    expect(await Promise.all([createFromOrder(storeId, orderId, NOW), createFromOrder(storeId, orderId, NOW)])).toEqual([id, id]);
    expect(await db.clientPlan.count({ where: { storeId } })).toBe(1);
  });
  it("dois avisos ao mesmo tempo criam um só", async () => {
    const orderId = await order();
    const [a, b] = await Promise.all([createFromOrder(storeId, orderId, NOW), createFromOrder(storeId, orderId, NOW)]);
    expect(a).toBeTruthy();
    expect(b).toBe(a);
  });
  it("não nasce sem ficha, sem aceite, de item comum nem pela loja de outra pessoa", async () => {
    expect(await createFromOrder(storeId, await order({ clientId: null }), NOW)).toBeNull();
    expect(await createFromOrder(storeId, await order({ status: "NEW" }), NOW)).toBeNull();
    expect(await createFromOrder(storeId, await order({ status: "CANCELLED" }), NOW)).toBeNull();
    expect(await createFromOrder(storeId, await order({}, []), NOW)).toBeNull();
    expect(await createFromOrder(other, await order(), NOW)).toBeNull();
    await db.product.update({ where: { id: productId }, data: { monthly: Prisma.DbNull } });
    expect(await createFromOrder(storeId, await order(), NOW)).toBeNull();
    expect(await db.clientPlan.count({ where: { storeId } })).toBe(0);
  });
  it("sem número de consultas e sem dia marcado: começa no dia do aceite", async () => {
    await db.product.update({ where: { id: productId }, data: { monthly: { visits: null } } });
    const { id } = await fromOrder({ preferredSlot: null, acceptedAt: at("2027-01-31") });
    expect(await row(id)).toMatchObject({ visits: null, startsOn: "2027-01-31", endsOn: "2027-04-30" });
  });
  it("o pedido mudou de ficha: a certa passa a ter o acompanhamento; desligado, nenhuma", async () => {
    const { orderId, id } = await fromOrder();
    const lia = await person("Lia Prado");
    await linkOrder(storeId, orderId, lia);
    const theirs = (await createFromOrder(storeId, orderId, NOW))!;
    expect(await row(theirs)).toMatchObject({ clientId: lia, orderId, visits: 3, startsOn: "2027-03-10", endedAt: null });
    expect(await clientPlan(storeId, maria, NOW)).toBeNull();
    await linkOrder(storeId, orderId, null);
    expect(await createFromOrder(storeId, orderId, NOW)).toBeNull();
    expect(await clientPlan(storeId, lia, NOW)).toBeNull();
    // de volta à primeira: o mesmo de antes
    await linkOrder(storeId, orderId, maria);
    expect(await createFromOrder(storeId, orderId, NOW)).toBe(id);
    expect(await clientPlan(storeId, maria, NOW)).toMatchObject({ id, orderId });
    // cancelado enquanto estava desligado: não volta a valer
    await linkOrder(storeId, orderId, null);
    await createFromOrder(storeId, orderId, NOW);
    await db.order.update({ where: { id: orderId }, data: { status: "CANCELLED", cancelledBy: "CUSTOMER" } });
    await linkOrder(storeId, orderId, maria);
    expect(await createFromOrder(storeId, orderId, NOW)).toBeNull();
    expect(await clientPlan(storeId, maria, NOW)).toBeNull();
  });
  it("a primeira consulta mudou de dia: o período inteiro vai junto", async () => {
    const { orderId, id } = await fromOrder({ preferredSlot: "2027-03-10|15:00" });
    await db.order.update({ where: { id: orderId }, data: { preferredSlot: "2027-03-31|15:00" } });
    expect(await createFromOrder(storeId, orderId, NOW)).toBe(id);
    expect(await row(id)).toMatchObject({ startsOn: "2027-03-31", endsOn: "2027-06-30" });
    // dia novo que a loja ainda não aceitou não vale
    await db.order.update({ where: { id: orderId }, data: { status: "NEW", preferredSlot: "2027-04-05|15:00" } });
    await createFromOrder(storeId, orderId, NOW);
    expect(await row(id)).toMatchObject({ startsOn: "2027-03-31" });
  });
  it("cancelado encerra e não reabre; a falta não encerra; as feitas ficam", async () => {
    const { orderId, id } = await fromOrder();
    const done = await visit("2027-03-11|09:00", { status: "DONE" });
    await endFromOrder(storeId, orderId, NOW);
    expect((await row(id))?.endedAt).toBeNull();
    expect(await setOrderMissed(storeId, orderId, true, at("2027-03-10", "18:00"))).toMatchObject({ ok: true });
    await endFromOrder(storeId, orderId, NOW);
    expect((await row(id))?.endedAt).toBeNull();
    await db.order.update({ where: { id: orderId }, data: { status: "CANCELLED", cancelledBy: "CUSTOMER", cancelReason: null } });
    await endFromOrder(other, orderId, NOW);
    expect((await row(id))?.endedAt).toBeNull();
    await endFromOrder(storeId, orderId, NOW);
    expect((await row(id))?.endedAt).toEqual(NOW);
    expect(await clientPlan(storeId, maria, NOW)).toBeNull();
    expect(await setPlanEnded(storeId, id, false)).toMatchObject({ ok: false });
    expect(await db.storeVisit.findUnique({ where: { id: done.id } })).toMatchObject({ status: "DONE" });
  });
});

describe("à mão", () => {
  it("cria de hoje, no dia da cidade da loja, e o segundo toque não repete", async () => {
    await db.store.update({ where: { id: storeId }, data: { state: "MS" } });
    const late = at("2027-03-08", "00:30"); // ainda é domingo em Mato Grosso do Sul
    const id = await byHand({ months: 1, visits: 1 }, late);
    expect(await row(id)).toMatchObject({ orderId: null, startsOn: "2027-03-07", endsOn: "2027-04-07" });
    expect(await byHand({ months: 1, visits: 1, startsOn: "2027-03-07" }, late)).toBe(id);
  });
  it("renovar começa no dia seguinte ao fim do que está valendo", async () => {
    await byHand({ startsOn: "2026-12-30" });
    const next = await byHand({}, at("2027-03-08", "10:01"));
    expect(await row(next)).toMatchObject({ startsOn: "2027-03-31", endsOn: "2027-06-30" });
    // toque duplo
    expect(await byHand({}, at("2027-03-08", "10:01"))).toBe(next);
  });
  it("renovar depois de usar todas começa hoje: a próxima consulta já conta no novo", async () => {
    const old = await byHand({ visits: 1, startsOn: "2027-03-01" });
    await visit("2027-03-02|09:00", { status: "DONE" });
    const next = await byHand({}, at("2027-03-08", "10:05"));
    expect(next).not.toBe(old);
    expect(await row(next)).toMatchObject({ startsOn: "2027-03-08", endsOn: "2027-06-08" });
    await visit("2027-04-06|09:00");
    expect(await clientPlan(storeId, maria, NOW)).toMatchObject({ id: next, done: 0, booked: 1, left: 2 });
  });
  it("igual mas com outro número de consultas: diz que já existe, em vez de fingir que gravou", async () => {
    const id = await byHand({ visits: null, startsOn: "2027-03-08" });
    expect(await createPlan(storeId, maria, { name: "", months: 3, visits: 6, startsOn: "2027-03-08" }, NOW)).toEqual({ ok: false, error: "Já existe um acompanhamento neste período. Encerre o outro para criar de novo." });
    expect(await db.clientPlan.count({ where: { storeId } })).toBe(1);
    expect((await row(id))?.visits).toBeNull();
  });
  it.each([
    [{ months: 2 }, "Escolha 1, 3, 6 ou 12 meses."],
    [{ visits: 0 }, "Confira quantas consultas vêm no pacote."],
    [{ visits: 94 }, "Confira quantas consultas vêm no pacote."],
    [{ startsOn: "2027-02-30" }, "Confira o dia em que começa."],
    [{ startsOn: "2026-11-01" }, "Esse período já acabou. Confira o dia em que começa."],
    [{ startsOn: "2028-04-01" }, "Confira o dia em que começa."],
  ])("%j é recusado", async (over, error) => {
    expect(await createPlan(storeId, maria, { name: "", months: 3, visits: null, ...over }, NOW)).toEqual({ ok: false, error });
  });
  it("só na ficha da própria loja, e fora do arquivo", async () => {
    const input = { name: "", months: 3, visits: null };
    expect(await createPlan(other, maria, input, NOW)).toMatchObject({ ok: false });
    await db.storeClient.update({ where: { id: maria }, data: { archivedAt: NOW } });
    expect(await createPlan(storeId, maria, input, NOW)).toMatchObject({ ok: false });
  });
  it("encerrar e desfazer", async () => {
    const id = await byHand();
    expect(await setPlanEnded(other, id, true, NOW)).toMatchObject({ ok: false });
    expect(await setPlanEnded(storeId, id, true, NOW)).toEqual({ ok: true, id });
    expect(await clientPlan(storeId, maria, NOW)).toBeNull();
    expect(await setPlanEnded(storeId, id, false)).toEqual({ ok: true, id });
    expect(await clientPlan(storeId, maria, NOW)).toMatchObject({ id });
  });
});

describe("resumo", () => {
  it("feitas, marcadas e o que sobra; falta e cancelada não contam", async () => {
    const { id } = await fromOrder({ preferredSlot: "2027-03-05|15:00" });
    await visit("2027-04-06|15:00");
    await visit("2027-03-06|15:00", { status: "MISSED" });
    await visit("2027-03-07|15:00", { status: "CANCELLED" });
    expect(await clientPlan(storeId, maria, NOW)).toMatchObject({ id, done: 1, booked: 1, left: 1, endsOn: "2027-06-05", next: ["2027-05-05"] });
    expect(await clientPlan(other, maria, NOW)).toBeNull();
  });
});

describe("marcar as próximas", () => {
  it("todas perto do dia certo, na hora da primeira, que ainda nem aconteceu", async () => {
    const { id } = await fromOrder();
    const r = await book(id);
    // 10/04 é sábado; 10/05, segunda
    expect(r).toMatchObject({ missed: [], short: 0, later: 0, booked: [{ slot: "2027-04-12|15:00" }, { slot: "2027-05-10|15:00" }] });
    expect(await clientPlan(storeId, maria, NOW)).toMatchObject({ booked: 3, left: 0, next: [] });
    expect(await book(id)).toMatchObject({ booked: [] });
  });
  it("na hora da última consulta que aconteceu", async () => {
    await visit("2027-03-02|09:30", { status: "DONE" });
    const id = await byHand({ startsOn: "2027-03-02" });
    expect((await book(id)).booked.map((b) => b.slot)).toEqual(["2027-04-02|09:30", "2027-05-03|09:30"]);
  });
  it("não passa do fim nem cai no dia em que ela já vem", async () => {
    await visit("2027-03-01|09:00", { status: "DONE" });
    await visit("2027-04-01|16:00", { kind: "RETURN" });
    const id = await byHand({ months: 1, visits: 3, startsOn: "2027-03-01" });
    // o resto do período: 21/03 a 01/04 com tudo fechado depois de 24/03, menos o dia 01/04
    await addBlock(storeId, { day: "2027-03-25", endDay: "2027-03-31", start: 0, end: 1440, proId: null, note: "" }, NOW);
    const r = await book(id);
    expect(r.booked).toHaveLength(1);
    expect(r.booked[0].slot < "2027-03-25").toBe(true);
    expect(new Set((await db.storeVisit.findMany({ where: { storeId, clientId: maria, status: { not: "CANCELLED" } } })).map((v) => v.slot.slice(0, 10))).size).toBe(3);
  });
  it("o que não coube volta dito", async () => {
    const { id } = await fromOrder();
    await addBlock(storeId, { day: "2027-04-01", endDay: "2027-04-30", start: 0, end: 1440, proId: null, note: "" }, NOW);
    expect(await book(id)).toMatchObject({ booked: [{ slot: "2027-05-10|15:00" }], missed: ["2027-04-10"], short: 0, later: 0 });
  });
  it("a mais de 1 ano à frente: não diz que faltou horário, diz até onde a agenda abre", async () => {
    const id = await byHand({ months: 12, visits: 12, startsOn: "2027-06-01" });
    expect(await clientPlan(storeId, maria, NOW)).toMatchObject({ far: 2, next: { length: 10 } });
    const r = await book(id);
    expect(r).toMatchObject({ missed: [], short: 0, far: 2, later: 0, booked: { length: 10 } });
    expect(await clientPlan(storeId, maria, NOW)).toMatchObject({ far: 2, next: [], left: 2 });
    expect(await book(id)).toMatchObject({ booked: [], missed: [], far: 2 });
  });
  it("muitas de uma vez: até 12 por toque, e o resto no próximo", async () => {
    const id = await byHand({ months: 3, visits: 15, startsOn: "2027-03-08" });
    expect(await book(id)).toMatchObject({ booked: { length: 12 }, later: 3 });
    const r = await book(id);
    expect(r.booked.length + r.missed.length + r.short).toBe(3);
    expect((await clientPlan(storeId, maria, NOW))!.booked).toBeGreaterThanOrEqual(14);
  });
  it("mês e meio fechado: segue até onde tem agenda, em vez de parar nas primeiras", async () => {
    const id = await byHand({ months: 3, visits: 24, startsOn: "2027-03-08" });
    await addBlock(storeId, { day: "2027-03-09", endDay: "2027-05-01", start: 0, end: 1440, proId: null, note: "" }, NOW);
    const r = await book(id);
    expect(r.booked.length).toBeGreaterThanOrEqual(8);
    expect(r.booked.length + r.missed.length + r.short + r.later).toBe(24);
  });
  it("o banco falhou no meio: conta as que marcou, com Desfazer, e deixa o resto para outro toque", async () => {
    const id = await byHand({ visits: 3 });
    const real = vi.mocked(suggestReturn).getMockImplementation()!;
    vi.mocked(suggestReturn).mockImplementationOnce(real).mockRejectedValueOnce(new Error("caiu (40P01)"));
    const r = await book(id);
    expect(r).toMatchObject({ booked: { length: 1 }, missed: [], later: 2 });
    expect(await undoBooked(storeId, id, r.booked)).toBe(1);
    vi.mocked(suggestReturn).mockRejectedValueOnce(new Error("caiu"));
    await expect(bookPlan(storeId, id, NOW)).rejects.toThrow("marcar as próximas falhou");
  });
  it("dois aparelhos ao mesmo tempo não marcam a mais", async () => {
    const id = await byHand({ visits: 6 });
    const taps = await Promise.all([book(id), book(id), book(id)]);
    // um marca todas, nos mesmos dias de quando ninguém atrapalha; os outros não marcam nada por cima
    expect(taps.map((r) => r.booked.length).sort()).toEqual([0, 0, 6]);
    expect(taps.flatMap((r) => r.missed)).toEqual([]);
    expect((await clientPlan(storeId, maria, NOW))!.booked).toBe(6);
    expect(await db.storeVisit.count({ where: { storeId, clientId: maria, status: "BOOKED" } })).toBe(6);
  });
  it("sem número, encerrado, de outra loja ou arquivada: diz por quê e não marca", async () => {
    const id = await byHand({ visits: null });
    expect(await bookPlan(storeId, id, NOW)).toEqual({ ok: false, error: "Diga quantas consultas vêm no pacote para marcar as próximas." });
    const closed = await byHand({ startsOn: "2027-03-01" });
    expect(await bookPlan(other, closed, NOW)).toMatchObject({ ok: false });
    await db.storeClient.update({ where: { id: maria }, data: { archivedAt: NOW } });
    expect(await bookPlan(storeId, closed, NOW)).toMatchObject({ ok: false });
    await db.storeClient.update({ where: { id: maria }, data: { archivedAt: null } });
    await setPlanEnded(storeId, closed, true, NOW);
    expect(await bookPlan(storeId, closed, NOW)).toMatchObject({ ok: false });
    expect(await db.storeVisit.count({ where: { storeId } })).toBe(0);
  });
  it("desfazer tira só as que esta ação marcou e ninguém mexeu", async () => {
    const { id } = await fromOrder();
    const mine = await visit("2027-03-12|09:00");
    await db.clientPlan.update({ where: { id }, data: { visits: 5 } });
    const { booked } = await book(id);
    expect(booked).toHaveLength(3);
    await moveVisit(storeId, booked[0].id, { day: "2027-04-20", time: "10:00", minutes: 30, proId: null }, NOW);
    await setVisitStatus(storeId, booked[1].id, "DONE");
    expect(await undoBooked(other, id, booked)).toBe(0);
    expect(await undoBooked(storeId, id, booked)).toBe(1);
    expect(await undoBooked(storeId, id, booked)).toBe(0);
    expect(await undoBooked(storeId, id, [])).toBe(0);
    const left = await db.storeVisit.findMany({ where: { storeId, status: { not: "CANCELLED" } }, select: { id: true } });
    expect(left.map((v) => v.id).sort()).toEqual([mine.id, booked[0].id, booked[1].id].sort());
  });
});

describe("o tempo do pacote", () => {
  /** a loja tem o serviço Retorno, de 30 min */
  const extra = async (over: Partial<Prisma.ProductUncheckedCreateInput>) => db.product.create({ data: { storeId, name: "Retorno", price: 9000, durationMin: 30, ...over } });
  const day = async (d: string) => (await agendaDay(storeId, d, NOW)).items.map((i) => [i.time, i.minutes, i.services]);
  afterEach(async () => {
    await db.product.deleteMany({ where: { storeId, id: { not: productId } } });
    await db.product.update({ where: { id: productId }, data: { durationMin: null } });
  });

  it("vale o tempo do pedido, não o do serviço Retorno, com o nome do pacote; a segunda meia hora não fica livre", async () => {
    await extra({});
    const { id } = await fromOrder();
    const r = await book(id);
    expect(r.booked).toMatchObject([{ slot: "2027-04-12|15:00", minutes: 60 }, { slot: "2027-05-10|15:00", minutes: 60 }]);
    expect(await day("2027-04-12")).toEqual([["15:00", 60, "Acompanhamento nutricional"]]);
    const rui = await person("Rui Lopes");
    expect(await bookVisit(storeId, { clientId: rui, day: "2027-04-12", time: "15:30", minutes: 30, proId: null, kind: "RETURN" }, NOW)).toMatchObject({ ok: false });
  });
  it("com outro serviço no mesmo pedido, só o tempo do item do pacote", async () => {
    const items = [
      { productId: "x", name: "Avaliação corporal", qty: 1, unitPrice: 9000, note: "", options: [], durationMin: 30 },
      { productId, name: "Acompanhamento nutricional", qty: 1, unitPrice: 60_000, note: "", options: chosen, durationMin: 50 },
    ] as unknown as Prisma.InputJsonValue;
    const { id } = await fromOrder({ items, slotMinutes: 80 });
    expect((await book(id)).booked.map((b) => b.minutes)).toEqual([50, 50]);
  });
  it("só a primeira meia hora livre não serve para uma consulta de 1 h: vai para o horário inteiro mais perto", async () => {
    const { id } = await fromOrder();
    const rui = await person("Rui Lopes");
    await visit("2027-04-12|15:30", { clientId: rui });
    for (const d of ["13", "14", "15", "16", "19", "20"]) await addBlock(storeId, { day: `2027-04-${d}`, endDay: `2027-04-${d}`, start: 0, end: 1440, proId: null, note: "" }, NOW);
    expect((await book(id)).booked[0]).toMatchObject({ slot: "2027-04-12|14:30", minutes: 60 });
  });
  it("à mão: o do serviço por mês com o mesmo nome; sem tempo nenhum, aí sim o do Retorno", async () => {
    await extra({ durationMin: 40 });
    const id = await byHand({ name: "Acompanhamento nutricional", visits: 2 });
    expect((await book(id)).booked.map((b) => b.minutes)).toEqual([40, 40]);
    await db.storeVisit.deleteMany({ where: { storeId } });
    await db.product.update({ where: { id: productId }, data: { durationMin: 60 } });
    expect((await book(id)).booked.map((b) => b.minutes)).toEqual([60, 60]);
  });
  it("renovado: o tempo é o do pacote que a pessoa fechou", async () => {
    await extra({});
    const { id } = await fromOrder({ preferredSlot: "2027-03-05|15:00", slotMinutes: 45 });
    await db.clientPlan.update({ where: { id }, data: { visits: 1 } });
    const again = await startPlan(storeId, maria, 1, null, id, NOW);
    if (!again.ok) throw new Error(again.error);
    await db.clientPlan.update({ where: { id: again.id }, data: { visits: 2 } });
    expect((await book(again.id)).booked.map((b) => b.minutes)).toEqual([45, 45]);
  });
  it("a sugestão da ficha: dentro do pacote, o tempo dele; usado todo ou depois do fim, o retorno de sempre", async () => {
    await extra({});
    const { id } = await fromOrder({ preferredSlot: "2027-03-05|15:00" });
    const next = (returnOn: string) => suggestNext(storeId, { id: maria, returnOn }, NOW);
    expect(await next("2027-04-05")).toEqual({ day: "2027-04-05", time: "15:00", minutes: 60, proId: null, kind: "PLAN" });
    expect(await next("2027-06-21")).toMatchObject({ minutes: 30 });
    expect((await next("2027-06-21"))!.kind).toBeUndefined();
    await db.clientPlan.update({ where: { id }, data: { visits: 1 } });
    expect(await next("2027-04-05")).toMatchObject({ minutes: 30 });
  });
  it("marcar pela agenda: quem tem consulta sobrando no pacote já vem com o tempo dele", async () => {
    const { id } = await fromOrder();
    expect(await plansOpen(storeId, NOW)).toEqual(new Map([[maria, 60]]));
    await book(id);
    expect(await plansOpen(storeId, NOW)).toEqual(new Map());
  });
  it("remarcar guarda o nome, e o tempo é o que ela escolheu", async () => {
    const { id } = await fromOrder();
    const [first] = (await book(id)).booked;
    await moveVisit(storeId, first.id, { day: "2027-04-20", time: "10:00", minutes: 60, proId: null }, NOW);
    expect(await day("2027-04-20")).toEqual([["10:00", 60, "Acompanhamento nutricional"]]);
    await setPlanEnded(storeId, id, true, NOW);
    expect((await day("2027-04-20"))[0][2]).toBe("Acompanhamento nutricional");
  });
  it("a ficha sabe as que vêm, depois que a loja marcou alguma; a que já passou não entra", async () => {
    const { id } = await fromOrder();
    expect((await clientPlan(storeId, maria, NOW))!.ahead).toEqual([]);
    await book(id);
    expect((await clientPlan(storeId, maria, NOW))!.ahead).toEqual(["2027-03-10|15:00", "2027-04-12|15:00", "2027-05-10|15:00"]);
    expect((await clientPlan(storeId, maria, at("2027-04-13")))!.ahead).toEqual(["2027-05-10|15:00"]);
    // o cliente trocou a hora e a loja ainda não confirmou: não vai na mensagem
    await db.order.updateMany({ where: { storeId }, data: { status: "NEW" } });
    expect((await clientPlan(storeId, maria, NOW))!.ahead).toEqual(["2027-04-12|15:00", "2027-05-10|15:00"]);
  });
});

describe("quem está acabando", () => {
  const names = async (now = NOW, store = storeId) => (await plansEnding(store, now)).map((r) => `${r.name}: ${r.plan.text}`);
  it("perto do fim, sem consulta sobrando ou acabado há pouco, do que acaba antes para o depois", async () => {
    await byHand({ startsOn: "2026-12-10" }); // acaba 10/03
    const add = async (name: string, data: Partial<Prisma.ClientPlanUncheckedCreateInput>) => {
      const clientId = await person(name);
      await db.clientPlan.create({ data: { storeId, clientId, name: "Acompanhamento", months: 3, visits: 1, startsOn: "2027-02-20", endsOn: "2027-05-20", ...data } });
      return clientId;
    };
    const bia = await add("Bia Melo", {});
    await db.storeVisit.create({ data: { storeId, clientId: bia, slot: "2027-02-22|09:00", minutes: 30, status: "DONE" } });
    await add("Caio Reis", { startsOn: "2026-12-01", endsOn: "2027-03-01" });
    await add("Davi Luz", { startsOn: "2026-10-01", endsOn: "2027-01-01" });
    await add("Eva Rocha", {});
    expect(await names()).toEqual(["Caio Reis: Acabou 01/03", "Maria Souza: Acaba 10/03", "Bia Melo: Acaba 20/05"]);
    expect(await names(NOW, other)).toEqual([]);
  });
  it("chamado sai por 7 dias; arquivado, encerrado, renovado ou com consulta depois do fim não entra", async () => {
    const id = await byHand({ startsOn: "2026-12-10" });
    const set = (data: Prisma.StoreClientUpdateInput) => db.storeClient.update({ where: { id: maria }, data });
    await set({ calledOn: "2027-03-01" });
    expect(await names()).toEqual([]);
    await set({ calledOn: "2027-02-28" });
    expect(await names()).toHaveLength(1);
    await set({ archivedAt: NOW });
    expect(await names()).toEqual([]);
    await set({ archivedAt: null });
    const later = await visit("2027-03-20|09:00");
    expect(await names()).toEqual([]);
    await db.storeVisit.delete({ where: { id: later.id } });
    await setPlanEnded(storeId, id, true, NOW);
    expect(await names()).toEqual([]);
    await setPlanEnded(storeId, id, false);
    await byHand({}, at("2027-03-08", "10:05"));
    expect(await names()).toEqual([]);
  });
});

it("apagar a ficha leva o acompanhamento", async () => {
  const lia = await person("Lia Prado");
  const r = await createPlan(storeId, lia, { name: "", months: 1, visits: null }, NOW);
  expect(r.ok && (await row(r.id))).toMatchObject({ name: "Acompanhamento" });
  await db.storeClient.delete({ where: { id: lia } });
  expect(r.ok && (await row(r.id))).toBeNull();
});
