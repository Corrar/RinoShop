/** O acompanhamento por mês ligado ao resto: nasce no aceite, muda de dia junto, acaba no cancelamento, entra na fila e na ficha. */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, shiftMonth } from "@/lib/calendar-grid";
import { resolveOptions } from "@/lib/cart";
import { removeEmptyClient, saveClient, setArchived } from "@/lib/clients/server";
import { clientDataSchema } from "@/lib/clients/types";
import { db } from "@/lib/db";
import { buildMonthly } from "@/lib/monthly";
import { slotDay } from "@/lib/preferred-slot";

// o que sai depois da resposta entra numa lista, para o teste esperar
const later: Promise<unknown>[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (f: () => unknown) => void later.push(Promise.resolve(f())) }));
const settle = async () => {
  while (later.length) await later.shift();
};
let me = "";
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => ({ user: { id: "x" }, store: await db.store.findUniqueOrThrow({ where: { id: me }, include: { category: true } }) }) }));
vi.mock("@/lib/public-cache", async (orig) => ({ ...(await orig<object>()), revalidatePath: () => {} }));
vi.mock("next/cache", async (orig) => ({ ...(await orig<object>()), revalidatePath: () => {}, revalidateTag: () => {} }));

const { advanceOrder, cancelOrderByCustomer, cancelOrderByStore, deleteOrderByStore } = await import("@/lib/orders");
const { moveSlot } = await import("@/lib/slot-move");
const { setOrderMissed } = await import("@/lib/visits");
const { bookPlan, clientPlan, createPlan, leftVisits, setPlanEnded } = await import("@/lib/clients/plan");
const { callQueue, toReturn } = await import("@/lib/clients/queue");
const { getClientsToday } = await import("@/lib/queries/merchant");
const { clientsExport } = await import("@/lib/clients/export");
const { linkToClient } = await import("@/app/painel/agenda/visit-actions");
const { saveClientForm } = await import("@/app/painel/pacientes/actions");
const { called, noReturn, undoNoReturn } = await import("@/app/painel/pacientes/return-actions");
const act = await import("@/app/painel/pacientes/[id]/monthly-actions");

const TAG = `mes-${randomUUID().slice(0, 8)}`;
const TODAY = slotDay(new Date(), 0);
const DAY = addDays(TODAY, 5);
const HOURS = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "18:00"]]])));
const BOOKING = { mode: "TIME", step: 30, pros: [], auto: true, changeHours: 12 };
const PHONE = "18991112222";
const PRODUCT = buildMonthly({ prices: { 1: 25_000, 3: 60_000 }, visits: 2, rest: [] })!;
const chosen = resolveOptions(PRODUCT.options, ["mes_3"]).chosen;
let ownerId = "";
let storeId = "";
let other = "";
let productId = "";
let n = 0;

const order = async (over: Partial<Prisma.OrderUncheckedCreateInput> = {}) =>
  (
    await db.order.create({
      data: {
        storeId, channel: "APP", number: ++n, status: "NEW", preferredSlot: `${DAY}|10:00`, slotMinutes: 60, itemCount: 1, subtotal: 60_000, total: 60_000, userId: ownerId,
        items: [{ productId, name: "Acompanhamento nutricional", qty: 1, unitPrice: 60_000, note: "", options: chosen }] as unknown as Prisma.InputJsonValue, customerName: "Nina Rocha", customerPhone: PHONE, ...over,
      },
      select: { id: true },
    })
  ).id;
const person = async (name = "Nina Rocha", phone = PHONE) => {
  const r = await saveClient(storeId, { name, phone, data: clientDataSchema.parse({}) });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const accept = async (id: string) => {
  await advanceOrder(storeId, id, "NEW");
  await settle();
};
const planOf = (orderId: string) => db.clientPlan.findUnique({ where: { orderId } });
const byHand = async (clientId: string, over: object = {}) => {
  const r = await createPlan(storeId, clientId, { name: "Acompanhamento", months: 3, visits: 3, ...over });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
/** encerrando em `days` dias, contando de hoje */
const ending = (clientId: string, days = 3) => db.clientPlan.create({ data: { storeId, clientId, name: "Acompanhamento", months: 3, visits: 3, startsOn: shiftMonth(addDays(TODAY, days), -3), endsOn: addDays(TODAY, days) }, select: { id: true } });
const visit = async (clientId: string, day: string, time = "15:00") => {
  const { id, updatedAt } = await db.storeVisit.create({ data: { storeId, clientId, slot: `${day}|${time}`, minutes: 30 }, select: { id: true, updatedAt: true } });
  // o banco arredonda a hora ao milésimo, às vezes para cima: sem esperar, o pacote encerrado logo depois "acaba" antes desta consulta
  await vi.waitUntil(() => Date.now() > updatedAt.getTime(), { interval: 1 });
  return id;
};
const statusOf = async (id: string) => (await db.storeVisit.findUniqueOrThrow({ where: { id } })).status;

beforeAll(async () => {
  vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  const category = await db.category.findUniqueOrThrow({ where: { slug: "saude" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  const store = async (slug: string) =>
    (await db.store.create({ data: { slug, ownerId, categoryId: category.id, name: "Consultório Exemplo", trade: "nutri", pickupAvailable: true, offersServices: true, status: "ACTIVE", openingHours: HOURS, state: "SP", booking: BOOKING, proName: "Lia Exemplo", clientsTermsAt: new Date() } })).id;
  storeId = await store(TAG);
  other = await store(`${TAG}-b`);
  productId = (await db.product.create({ data: { storeId, name: "Acompanhamento nutricional", price: PRODUCT.price, options: PRODUCT.options as unknown as Prisma.InputJsonValue, monthly: PRODUCT.monthly } })).id;
});
beforeEach(() => {
  me = storeId;
});
afterEach(async () => {
  await settle();
  await db.order.deleteMany({ where: { storeId } });
  await db.storeClient.deleteMany({ where: { storeId } });
  await db.product.updateMany({ where: { storeId }, data: { available: true } });
});
afterAll(async () => {
  await db.storeEvent.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.delete({ where: { id: ownerId } });
  vi.unstubAllEnvs();
  await db.$disconnect();
});

describe("acompanha o pedido", () => {
  it("nasce no aceite, com a ficha nova ou com a que já estava ligada", async () => {
    const id = await order();
    await accept(id);
    expect(await planOf(id)).toMatchObject({ months: 3, visits: 6, startsOn: DAY, endedAt: null });
    const clientId = await person("Bia Melo", "18995550001");
    const known = await order({ clientId, customerName: "Bia Melo", customerPhone: "18995550001", preferredSlot: `${DAY}|14:00` });
    await accept(known);
    expect(await planOf(known)).toMatchObject({ clientId });
  });
  it("o cliente trocou o dia: o período vai junto, com o pedido ainda aceito", async () => {
    const id = await order({ mode: "PICKUP" });
    await accept(id);
    const to = addDays(DAY, 4);
    expect(await moveSlot({ orderId: id, token: null, viewerId: ownerId, slot: `${to}|11:00`, professionalId: null })).toMatchObject({ status: "ACCEPTED" });
    await settle();
    expect(await planOf(id)).toMatchObject({ startsOn: to, endsOn: shiftMonth(to, 3) });
    // a loja confirma uma por uma: só o aceite muda o período
    await db.store.update({ where: { id: storeId }, data: { booking: { ...BOOKING, auto: false } } });
    await moveSlot({ orderId: id, token: null, viewerId: ownerId, slot: `${addDays(to, 2)}|11:00`, professionalId: null });
    await settle();
    expect(await planOf(id)).toMatchObject({ startsOn: to });
    await accept(id);
    expect(await planOf(id)).toMatchObject({ startsOn: addDays(to, 2) });
    await db.store.update({ where: { id: storeId }, data: { booking: BOOKING } });
  });
  it("cancelado pela loja ou pelo cliente, ou apagado: encerra; a ficha com consulta marcada fica", async () => {
    for (const end of [(id: string) => cancelOrderByStore(storeId, id, "Imprevisto"), (id: string) => cancelOrderByCustomer(id, null, ownerId), (id: string) => deleteOrderByStore(storeId, id)]) {
      const id = await order();
      await accept(id);
      const plan = (await planOf(id))!;
      const v = await visit(plan.clientId, addDays(DAY, 30));
      await end(id);
      await settle();
      expect((await db.clientPlan.findUniqueOrThrow({ where: { id: plan.id } })).endedAt).not.toBeNull();
      expect(await statusOf(v)).toBe("BOOKED");
      await db.storeClient.deleteMany({ where: { storeId } });
      await db.order.deleteMany({ where: { storeId } });
    }
  });
  it("cancelado antes de qualquer consulta: a ficha que nasceu dele sai com o acompanhamento", async () => {
    const id = await order();
    await accept(id);
    await cancelOrderByStore(storeId, id, "Imprevisto");
    await settle();
    expect(await db.storeClient.count({ where: { storeId } })).toBe(0);
    expect(await planOf(id)).toBeNull();
  });
  it("faltou na primeira: o pacote continua, mas apagar o pedido encerra", async () => {
    const id = await order({ status: "ACCEPTED", acceptedAt: new Date(), preferredSlot: `${addDays(TODAY, -1)}|10:00`, clientId: await person() });
    await linkToClient(id, (await db.order.findUniqueOrThrow({ where: { id } })).clientId);
    const plan = (await planOf(id))!;
    expect(await setOrderMissed(storeId, id, true)).toMatchObject({ ok: true });
    await settle();
    expect((await planOf(id))?.endedAt).toBeNull();
    await deleteOrderByStore(storeId, id);
    await settle();
    expect((await db.clientPlan.findUniqueOrThrow({ where: { id: plan.id } })).endedAt).not.toBeNull();
  });
  it("ligar pela agenda cria, desligar tira, e criar a ficha pelo pedido também cria", async () => {
    const id = await order({ status: "ACCEPTED", acceptedAt: new Date(), customerName: "Outra Pessoa" });
    const clientId = await person();
    expect(await linkToClient(id, clientId)).toMatchObject({ ok: true });
    expect(await planOf(id)).toMatchObject({ clientId });
    expect(await linkToClient(id, null)).toMatchObject({ ok: true });
    expect(await planOf(id)).toBeNull();
    const f = new FormData();
    for (const [k, v] of Object.entries({ name: "Outra Pessoa", phone: "", pedido: id })) f.set(k, v);
    const saved = (await saveClientForm(null, f)) as unknown as { data: { id: string } };
    expect(await planOf(id)).toMatchObject({ clientId: saved.data.id });
  });
  it("ficha com acompanhamento valendo não é apagada; encerrado, pode", async () => {
    const clientId = await person();
    const plan = await byHand(clientId);
    expect(await removeEmptyClient(storeId, clientId)).toBe(false);
    await setPlanEnded(storeId, plan, true);
    expect(await removeEmptyClient(storeId, clientId)).toBe(true);
  });
});

describe("pacote encerrado com consulta ainda marcada", () => {
  const cancelled = async () => {
    const id = await order();
    await accept(id);
    const plan = (await planOf(id))!;
    const booked = await bookPlan(storeId, plan.id);
    if (!booked.ok) throw new Error(booked.error);
    await cancelOrderByStore(storeId, id, "Imprevisto");
    await settle();
    return { plan, clientId: plan.clientId, booked: booked.booked };
  };
  it("a ficha diz quais; um toque desmarca, Desfazer marca de novo, e ninguém mais pergunta", async () => {
    const { plan, clientId, booked } = await cancelled();
    expect(booked.length).toBe(5);
    const left = (await leftVisits(storeId, clientId))!;
    expect(left).toMatchObject({ planId: plan.id, why: "cancelled" });
    expect(left.booked.map((b) => b.id).sort()).toEqual(booked.map((b) => b.id).sort());
    expect(await leftVisits(other, clientId)).toBeNull();
    me = other;
    expect(await act.unbookMonthly(plan.id, left.booked)).toMatchObject({ ok: false });
    me = storeId;
    expect(await act.unbookMonthly(plan.id, left.booked)).toMatchObject({ ok: true, count: 5 });
    expect(await leftVisits(storeId, clientId)).toBeNull();
    // alguém pegou um dos horários nesse meio-tempo
    const lost = left.booked[0];
    await db.storeVisit.create({ data: { storeId, clientId: await person("Caio Reis", ""), slot: lost.slot, minutes: 30 } });
    expect(await act.rebookMonthly(plan.id, left.booked)).toMatchObject({ ok: false, message: "4 de 5 voltaram. O horário da outra já foi ocupado." });
    expect(await statusOf(left.booked[1].id)).toBe("BOOKED");
    expect(await statusOf(lost.id)).toBe("CANCELLED");
  });
  it("Manter: as consultas ficam e o aviso sai; a marcada antes do pacote ou depois do fim dele não é dele", async () => {
    const clientId = await person();
    const old = await visit(clientId, addDays(TODAY, 10), "08:00");
    await db.storeVisit.update({ where: { id: old }, data: { createdAt: new Date(Date.now() - 86_400_000) } });
    const plan = await byHand(clientId);
    const mine = await visit(clientId, addDays(TODAY, 20), "09:00");
    await visit(clientId, addDays(TODAY, 200), "09:00");
    expect(await leftVisits(storeId, clientId)).toBeNull();
    await setPlanEnded(storeId, plan, true);
    const left = (await leftVisits(storeId, clientId))!;
    expect(left).toEqual({ planId: plan, why: "ended", booked: [{ id: mine, slot: `${addDays(TODAY, 20)}|09:00` }] });
    expect(await act.keepMonthly(plan, left.booked)).toMatchObject({ ok: true });
    expect(await leftVisits(storeId, clientId)).toBeNull();
    expect(await statusOf(mine)).toBe("BOOKED");
  });
  it("a consulta que o pacote novo já conta não é sobra do antigo", async () => {
    const clientId = await person();
    const plan = await byHand(clientId);
    await visit(clientId, addDays(TODAY, 20), "09:00");
    await setPlanEnded(storeId, plan, true);
    expect(await leftVisits(storeId, clientId)).not.toBeNull();
    await byHand(clientId, { months: 1, visits: 2 });
    expect(await leftVisits(storeId, clientId)).toBeNull();
  });
});

describe("as consultas marcadas não ficam para trás", () => {
  /** pedido aceito de 3 meses com 6 consultas, na ficha, e as próximas já marcadas */
  const sold = async (clientId: string, over: Partial<Prisma.OrderUncheckedCreateInput> = {}) => {
    const id = await order({ status: "ACCEPTED", acceptedAt: new Date(), mode: "PICKUP", ...over });
    await linkToClient(id, clientId);
    const plan = (await planOf(id))!;
    const r = await bookPlan(storeId, plan.id);
    if (!r.ok) throw new Error(r.error);
    return { id, plan, booked: r.booked };
  };
  const ids = (l: { id: string }[] | undefined) => (l ?? []).map((v) => v.id).sort();
  const move = async (id: string, day: string) => {
    await moveSlot({ orderId: id, token: null, viewerId: ownerId, slot: `${day}|11:00`, professionalId: null });
    await settle();
  };

  it("ligada à pessoa errada e corrigida: a ficha de antes pergunta, a certa tem o pacote, e a agenda avisa", async () => {
    const [ana, bia] = [await person("Ana Melo", "18995550001"), await person("Bia Melo", "18995550002")];
    const { id, booked } = await sold(ana);
    expect(booked).toHaveLength(5);
    expect(await linkToClient(id, bia)).toMatchObject({ ok: true, message: expect.stringContaining("As outras do pacote ficaram na ficha de antes. Confira lá.") });
    expect(await clientPlan(storeId, ana)).toBeNull();
    const left = (await leftVisits(storeId, ana))!;
    expect(left.why).toBe("moved");
    expect(ids(left.booked)).toEqual(ids(booked));
    expect(await clientPlan(storeId, bia)).toMatchObject({ orderId: id, visits: 6, booked: 1, left: 5 });
    expect(await leftVisits(storeId, bia)).toBeNull();
    expect(await act.unbookMonthly(left.planId, left.booked)).toMatchObject({ ok: true, count: 5 });
    expect(await leftVisits(storeId, ana)).toBeNull();
    // desligada: a ficha também pergunta
    const now = await bookPlan(storeId, (await planOf(id))!.id);
    expect(await linkToClient(id, null)).toMatchObject({ message: expect.stringContaining("As outras do pacote continuam marcadas nela. Confira lá.") });
    expect(ids((await leftVisits(storeId, bia))?.booked)).toEqual(ids(now.ok ? now.booked : []));
  });
  it("sem consulta marcada, corrigir não avisa nada, e o número que ela combinou vai junto", async () => {
    const [ana, bia] = [await person("Ana Melo", "18995550001"), await person("Bia Melo", "18995550002")];
    const id = await order({ status: "ACCEPTED", acceptedAt: new Date() });
    await linkToClient(id, ana);
    await act.setMonthlyVisits((await planOf(id))!.id, 10);
    expect(await linkToClient(id, bia)).toMatchObject({ message: "Consulta ligada à ficha." });
    expect(await clientPlan(storeId, bia)).toMatchObject({ visits: 10 });
    // o pacote que não era dela não serve de modelo nem sai na cópia das fichas
    await act.startMonthly(ana, 1);
    expect(await clientPlan(storeId, ana)).toMatchObject({ visits: 2 });
    await db.storeClient.delete({ where: { id: bia } });
    let html = "";
    for await (const part of clientsExport({ id: storeId, state: "SP", proName: null, councilId: null })) html += part;
    expect(html).not.toContain("(encerrado)");
  });
  it("desligar e Desfazer: o mesmo acompanhamento, com o número e o fim que ela tinha dado", async () => {
    const ana = await person("Ana Melo", "18995550001");
    const { id, plan } = await sold(ana);
    await act.setMonthlyVisits(plan.id, 10);
    const more = await bookPlan(storeId, plan.id);
    expect(more.ok && more.booked).toHaveLength(4);
    await linkToClient(id, null);
    expect(await planOf(id)).toBeNull();
    await linkToClient(id, ana);
    expect(await planOf(id)).toMatchObject({ id: plan.id, visits: 10, createdAt: plan.createdAt, endedAt: null });
    expect(await leftVisits(storeId, ana)).toBeNull();
    await cancelOrderByStore(storeId, id, "Imprevisto");
    await settle();
    expect((await leftVisits(storeId, ana))).toMatchObject({ why: "cancelled", booked: { length: 9 } });
  });
  it("o encerrado por ela continua encerrado, e o que saiu da ficha não reabre por fora", async () => {
    const ana = await person("Ana Melo", "18995550001");
    const { id, plan } = await sold(ana);
    await act.endMonthly(plan.id, true);
    const { endedAt } = (await planOf(id))!;
    await linkToClient(id, null);
    expect(await act.endMonthly(plan.id, false)).toMatchObject({ ok: false });
    await linkToClient(id, ana);
    expect(await planOf(id)).toMatchObject({ id: plan.id, endedAt });
  });
  it.each([
    ["para depois", 5, 26, (days: string[], to: string) => days.filter((d) => d < to)],
    ["para antes", 28, 3, (days: string[], to: string) => days.filter((d) => d > shiftMonth(to, 3))],
  ])("o cliente trocou o dia %s: a que ficou fora do período é dita, e o cancelamento lista todas", async (_, from, to, outside) => {
    const nina = await person();
    const { id, booked } = await sold(nina, { preferredSlot: `${addDays(TODAY, from)}|10:00` });
    await move(id, addDays(TODAY, to));
    const days = booked.map((b) => b.slot.slice(0, 10));
    const out = outside(days, addDays(TODAY, to));
    expect(out.length).toBeGreaterThan(0);
    const left = (await leftVisits(storeId, nina))!;
    expect(left.why).toBe("outside");
    expect(left.booked.map((b) => b.slot.slice(0, 10))).toEqual(out);
    // cancelado antes de ela responder: o quadro traz as de dentro e as de fora
    await cancelOrderByStore(storeId, id, "Imprevisto");
    await settle();
    const all = (await leftVisits(storeId, nina))!;
    expect(all.why).toBe("cancelled");
    expect(ids(all.booked)).toEqual(ids(booked));
    // Desmarcar e Desfazer: todas de volta, e a pergunta também
    expect(await act.unbookMonthly(all.planId, all.booked)).toMatchObject({ ok: true, count: 5 });
    expect(await act.rebookMonthly(all.planId, all.booked)).toEqual({ ok: true });
    expect(ids((await leftVisits(storeId, nina))?.booked)).toEqual(ids(booked));
  });
  it("fora do período: Manter fecha a pergunta; troca de dia sem nenhuma de fora não pergunta", async () => {
    const nina = await person();
    const { id, booked } = await sold(nina);
    await move(id, addDays(DAY, 1));
    expect(await leftVisits(storeId, nina)).toBeNull();
    await move(id, addDays(DAY, 21));
    const left = (await leftVisits(storeId, nina))!;
    expect(await act.keepMonthly(left.planId, left.booked)).toEqual({ ok: true });
    expect(await leftVisits(storeId, nina)).toBeNull();
    expect(await db.storeVisit.count({ where: { clientId: nina, status: "BOOKED" } })).toBe(booked.length);
  });
  it("menos consultas do que as marcadas: diz as que passam, com Desmarcar, Desfazer e Manter", async () => {
    const nina = await person();
    const { plan, booked } = await sold(nina);
    await act.setMonthlyVisits(plan.id, 2);
    const left = (await leftVisits(storeId, nina))!;
    // a primeira é a do pedido: das outras, fica só a mais perto
    expect(left).toMatchObject({ why: "extra", booked: booked.slice(1).map(({ id, slot }) => ({ id, slot })) });
    // desfazer o número tira a pergunta; um menor de novo pergunta outra vez
    await act.setMonthlyVisits(plan.id, 6);
    expect(await leftVisits(storeId, nina)).toBeNull();
    await act.setMonthlyVisits(plan.id, 3);
    const again = (await leftVisits(storeId, nina))!;
    expect(again.booked).toHaveLength(3);
    await act.unbookMonthly(again.planId, again.booked);
    expect(await leftVisits(storeId, nina)).toBeNull();
    await act.rebookMonthly(again.planId, again.booked);
    expect(await leftVisits(storeId, nina)).toMatchObject({ why: "extra", booked: { length: 3 } });
    await act.keepMonthly(again.planId, again.booked);
    expect(await leftVisits(storeId, nina)).toBeNull();
    expect(await db.storeVisit.count({ where: { clientId: nina, status: "BOOKED" } })).toBe(5);
  });
  it("Desfazer com o horário já tomado diz isso, sem contar zero", async () => {
    const nina = await person();
    const plan = await byHand(nina);
    const v = await visit(nina, addDays(TODAY, 20), "09:00");
    await setPlanEnded(storeId, plan, true);
    const left = (await leftVisits(storeId, nina))!;
    await act.unbookMonthly(plan, left.booked);
    await visit(await person("Caio Reis", ""), addDays(TODAY, 20), "09:00");
    expect(await act.rebookMonthly(plan, left.booked)).toEqual({ ok: false, message: "Não deu para voltar: o horário já foi ocupado." });
    expect(await statusOf(v)).toBe("CANCELLED");
  });
  it("apagar o pedido concluído não encerra o acompanhamento nem devolve a consulta já feita", async () => {
    const nina = await person();
    const id = await order({ status: "COMPLETED", acceptedAt: new Date(), completedAt: new Date(), preferredSlot: `${addDays(TODAY, -10)}|10:00` });
    await linkToClient(id, nina);
    const before = (await clientPlan(storeId, nina))!;
    expect(before).toMatchObject({ visits: 6, done: 1, left: 5 });
    await deleteOrderByStore(storeId, id);
    await settle();
    expect(await clientPlan(storeId, nina)).toMatchObject({ id: before.id, orderId: null, left: 5, endsOn: before.endsOn });
    // agora é dela: encerra e volta como o criado à mão
    expect(await act.endMonthly(before.id, true)).toEqual({ ok: true });
    expect(await act.endMonthly(before.id, false)).toEqual({ ok: true });
  });
});

describe("na ficha", () => {
  it("renovar logo depois de criar renova; o segundo toque no mesmo botão, não", async () => {
    const clientId = await person();
    const start = async (renews: string | null) => ((await act.startMonthly(clientId, 1, renews)) as { id: string }).id;
    const first = await start(null);
    expect(await start(null)).toBe(first);
    const second = await start(first);
    expect(second).not.toBe(first);
    expect(await start(first)).toBe(second);
    const third = await start(second);
    expect([first, second]).not.toContain(third);
    expect(await db.clientPlan.count({ where: { clientId } })).toBe(3);
    expect(await act.startMonthly(clientId, 1, { x: 1 })).toMatchObject({ ok: false });
  });
  it("pacote de 12 meses que ainda vai começar pode ser renovado", async () => {
    const clientId = await person();
    const id = await byHand(clientId, { months: 12, visits: 12, startsOn: addDays(TODAY, 5) });
    const end = shiftMonth(addDays(TODAY, 5), 12);
    const r = await act.startMonthly(clientId, 12, id);
    expect(r).toMatchObject({ ok: true });
    expect(await clientPlan(storeId, clientId)).toMatchObject({ id, after: shiftMonth(addDays(end, 1), 12) });
    const again = r.ok ? await act.startMonthly(clientId, 1, r.id) : r;
    expect(again).toMatchObject({ ok: true });
    // três anos à frente já é engano
    const last = again.ok ? await act.startMonthly(clientId, 12, again.id) : again;
    const over = last.ok ? await act.startMonthly(clientId, 1, last.id) : last;
    expect(over).toMatchObject({ ok: false, message: expect.stringMatching(/^Já está renovado até \d\d\/\d\d\/\d{4}\. Dá para renovar mais perto do fim\.$/) });
  });

  it("um toque na duração: nome e consultas do serviço por mês da loja; renovar repete o último", async () => {
    const clientId = await person();
    const made = await act.startMonthly(clientId, 3);
    expect(made).toMatchObject({ ok: true });
    const id = (made as { id: string }).id;
    expect(await clientPlan(storeId, clientId)).toMatchObject({ id, name: "Acompanhamento nutricional", months: 3, visits: 6, startsOn: TODAY, ending: false, after: null });
    expect(await act.setMonthlyVisits(id, 3)).toMatchObject({ ok: true, was: 6 });
    // o toque duplo devolve o mesmo; passado um tempo, é a renovação
    await db.clientPlan.update({ where: { id }, data: { createdAt: new Date(Date.now() - 60_000) } });
    expect(await act.startMonthly(clientId, 6)).toMatchObject({ ok: true });
    const next = (await db.clientPlan.findFirstOrThrow({ where: { clientId, months: 6 } }))!;
    expect(next).toMatchObject({ name: "Acompanhamento nutricional", visits: 6, startsOn: addDays(shiftMonth(TODAY, 3), 1) });
    expect(await clientPlan(storeId, clientId)).toMatchObject({ id, after: next.endsOn });
  });
  it("sem serviço por mês na loja, vale o da profissão; dado torto e ficha alheia não gravam", async () => {
    const clientId = await person();
    await db.product.update({ where: { id: productId }, data: { available: false } });
    expect(await act.startMonthly(clientId, 1)).toMatchObject({ ok: true });
    expect(await clientPlan(storeId, clientId)).toMatchObject({ name: "Acompanhamento", visits: 1 });
    for (const [c, m] of [[clientId, 2], [clientId, "3"], ["a\u0000b", 3], [null, 3]]) expect(await act.startMonthly(c, m)).toMatchObject({ ok: false });
    me = other;
    expect(await act.startMonthly(clientId, 3)).toMatchObject({ ok: false });
    expect(await db.clientPlan.count({ where: { clientId } })).toBe(1);
  });
  it("muda o número de consultas sem recriar, e tira o número", async () => {
    const clientId = await person();
    const id = await byHand(clientId, { visits: null });
    expect(await act.setMonthlyVisits(id, 5)).toMatchObject({ ok: true, was: null });
    expect(await clientPlan(storeId, clientId)).toMatchObject({ id, visits: 5, left: 5 });
    for (const bad of [0, 94, 1.5, "4", undefined]) expect(await act.setMonthlyVisits(id, bad)).toMatchObject({ ok: false });
    me = other;
    expect(await act.setMonthlyVisits(id, 4)).toMatchObject({ ok: false });
    me = storeId;
    expect(await act.setMonthlyVisits(id, null)).toMatchObject({ ok: true, was: 5 });
    await setPlanEnded(storeId, id, true);
    expect(await act.setMonthlyVisits(id, 4)).toMatchObject({ ok: false });
  });
  it("marcar as próximas e desfazer pela tela", async () => {
    const clientId = await person();
    const id = await byHand(clientId);
    const r = await act.bookMonthly(id);
    if (!r.ok) throw new Error(r.message);
    expect(r).toMatchObject({ text: "3 consultas marcadas.", booked: { length: 3 } });
    for (const bad of [null, "x", [{ id: "a" }], [{ id: 1, slot: "x" }]]) expect(await act.unbookMonthly(id, bad)).toMatchObject({ ok: false });
    expect(await act.unbookMonthly(id, r.booked)).toMatchObject({ ok: true, count: 3 });
    expect(await clientPlan(storeId, clientId)).toMatchObject({ booked: 0, left: 3 });
  });
});

describe("fila Para voltar", () => {
  it("quem já pediu horário e espera a loja sai da fila, também a do acompanhamento", async () => {
    const [nina, bia, caio] = [await person(), await person("Bia Melo", "18995550002"), await person("Caio Reis", "18995550003")];
    for (const id of [nina, bia, caio]) await ending(id);
    await db.storeClient.update({ where: { id: bia }, data: { returnOn: addDays(TODAY, -4) } });
    const asks = (customerName: string, customerPhone: string) => order({ customerName, customerPhone, preferredSlot: `${addDays(TODAY, 10)}|10:00`, items: [] });
    const id = await asks("Nina Rocha", PHONE);
    await asks("Bia Melo", "18995550002");
    expect((await toReturn(storeId, TODAY)).map((r) => r.id)).toEqual([caio]);
    expect((await getClientsToday(storeId, "America/Sao_Paulo")).back).toBe(1);
    // "Não é esta pessoa": o pedido é de outra, e ela volta
    await linkToClient(id, null);
    await db.order.update({ where: { id }, data: { clientId: nina } });
    await linkToClient(id, null);
    expect((await toReturn(storeId, TODAY)).map((r) => r.id).sort()).toEqual([caio, nina].sort());
  });
  it("junta quem está acabando com quem tem retorno, sem repetir, e o Início conta igual", async () => {
    const [a, b, c] = [await person("Ana Melo", "18995550001"), await person("Bia Melo", "18995550002"), await person("Caio Reis", "18995550003")];
    await db.storeClient.updateMany({ where: { id: { in: [a, b] } }, data: { returnOn: addDays(TODAY, -3) } });
    const p = await ending(b);
    await ending(c, 5);
    const rows = await toReturn(storeId, TODAY);
    expect(rows.map((r) => [r.id, Boolean(r.plan)])).toEqual([[a, false], [b, true], [c, true]]);
    expect(rows[1]).toMatchObject({ returnOn: addDays(TODAY, -3), plan: { id: p.id, months: 3, text: expect.stringMatching(/^Acaba /) } });
    const calls = await callQueue(storeId, rows);
    expect(calls[2]).toMatchObject({ returnOn: null, plan: { months: 3 }, contact: { phone: "18995550003" } });
    expect((await getClientsToday(storeId, "America/Sao_Paulo")).back).toBe(3);
    expect(await toReturn(other, TODAY)).toEqual([]);
  });
  it("chamado sai por uma semana; não vai voltar encerra e tira o retorno; Desfazer devolve os dois", async () => {
    const id = await person();
    const p = await ending(id);
    const inQueue = async () => (await toReturn(storeId, TODAY)).some((r) => r.id === id);
    expect(await inQueue()).toBe(true);
    expect(await called(id)).toMatchObject({ ok: true });
    expect(await inQueue()).toBe(false);
    const day = addDays(TODAY, -4);
    await db.storeClient.update({ where: { id }, data: { calledOn: null, returnOn: day } });
    expect(await noReturn(id, p.id)).toMatchObject({ ok: true });
    expect(await inQueue()).toBe(false);
    expect(await undoNoReturn(id, day, p.id)).toMatchObject({ ok: true });
    expect((await toReturn(storeId, TODAY)).find((r) => r.id === id)).toMatchObject({ returnOn: day, plan: { id: p.id } });
    // só o acompanhamento, sem retorno
    await db.storeClient.update({ where: { id }, data: { returnOn: null } });
    expect(await noReturn(id, p.id)).toMatchObject({ ok: true });
    expect(await undoNoReturn(id, null, p.id)).toMatchObject({ ok: true });
    expect(await inQueue()).toBe(true);
    me = other;
    expect(await noReturn(id, p.id)).toMatchObject({ ok: false });
    me = storeId;
    expect(await inQueue()).toBe(true);
    // quem não está na fila por nada não é anotado
    await setPlanEnded(storeId, p.id, true);
    expect(await called(id)).toMatchObject({ ok: false });
  });
});

it("a cópia das fichas leva os acompanhamentos, com o nome sem virar etiqueta", async () => {
  const clientId = await person();
  const id = await byHand(clientId, { name: "<b>Plano</b>" });
  await setPlanEnded(storeId, id, true);
  await setArchived(storeId, clientId, true);
  let html = "";
  for await (const part of clientsExport({ id: storeId, state: "SP", proName: null, councilId: null })) html += part;
  expect(html).toContain("<h3>Acompanhamentos por mês</h3>");
  expect(html).toContain("&lt;b&gt;Plano&lt;/b&gt;");
  expect(html).toMatch(/3 meses, de \d\d\/\d\d\/\d{4} a \d\d\/\d\d\/\d{4}, 3 consultas \(encerrado\)/);
  const [block] = [...html.matchAll(/<script type="application\/json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  expect(block.monthlyPlans).toMatchObject([{ name: "<b>Plano</b>", months: 3, visits: 3, endedAt: expect.any(String) }]);
});
