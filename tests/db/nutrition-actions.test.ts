/** Avaliar e plano: as ações só mexem na própria loja, conferem tudo de novo no servidor e concluem a consulta certa. */
import { randomUUID } from "node:crypto";
import type { ReactElement } from "react";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const me = vi.hoisted(() => ({ store: { id: "", state: "SP", name: "Espaço de Teste", trade: "nutri", category: { slug: "saude" } } }));
vi.mock("@/lib/clients/gate", () => ({ requireClients: async () => me }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { saveAssessment, voidEntry } from "@/app/painel/pacientes/[id]/avaliar/actions";
import AssessPage from "@/app/painel/pacientes/[id]/avaliar/page";
import { savePlan } from "@/app/painel/pacientes/[id]/plano/actions";
import { getClient, listRecords, saveClient } from "@/lib/clients/server";
import { clientDataSchema } from "@/lib/clients/types";
import { db } from "@/lib/db";
import { slotDay } from "@/lib/preferred-slot";
import { addDays } from "@/lib/calendar-grid";

const TAG = `nutri-${randomUUID().slice(0, 8)}`;
const TODAY = slotDay(new Date(), 0, "America/Sao_Paulo");
let ownerId = "";
let storeId = "";
let otherId = "";
let clientId = "";

const newClient = async (store: string) => {
  const r = await saveClient(store, { name: "Paciente de Teste", phone: "", data: clientDataSchema.parse({ birth: "1990-05-10", sex: "F" }) });
  if (!r.ok) throw new Error(r.error);
  return r.id;
};
const fd = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const assess = (x: Record<string, string> = {}) => saveAssessment(null, fd({ clientId, day: TODAY, weight: "72,4", height: "165", fat: "BIO", back: "0", ...x }));
const plan = (x: Record<string, string> = {}) =>
  savePlan(null, fd({ clientId, day: TODAY, meals: JSON.stringify([{ time: "07:00", name: "Café da manhã", text: "1 ovo", swap: "" }]), notes: "", ...x }));
const records = async (voided = false) => (await listRecords(storeId, clientId, "NUTRI", { voided })).records;
const visit = (x: { clientId?: string; storeId?: string; status?: string; slot?: string } = {}) =>
  db.storeVisit.create({ data: { storeId, clientId, slot: `${TODAY}|09:00`, minutes: 60, ...x } });
const statusOf = async (id: string) => (await db.storeVisit.findUniqueOrThrow({ where: { id } })).status;

beforeAll(async () => {
  // meio da tarde na loja, seja qual for a hora em que o teste roda
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${TODAY}T14:00:00-03:00`) });
  vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  ownerId = (await db.user.create({ data: { name: TAG, email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  const categoryId = (await db.category.create({ data: { slug: TAG, name: TAG, icon: "x" } })).id;
  const make = async (slug: string) => (await db.store.create({ data: { slug, name: slug, description: "", address: "", ownerId, categoryId } })).id;
  storeId = await make(TAG);
  otherId = await make(`${TAG}-2`);
});
beforeEach(async () => {
  me.store.id = storeId;
  clientId = await newClient(storeId);
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { id: { in: [storeId, otherId] } } });
  await db.category.deleteMany({ where: { slug: TAG } });
  await db.user.deleteMany({ where: { id: ownerId } });
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await db.$disconnect();
});

describe("salvar avaliação", () => {
  it("guarda as medidas, a conduta e o retorno contado do dia da consulta", async () => {
    const day = addDays(TODAY, -3);
    expect((await assess({ day, waist: "80,5", conduct: "Beber água", back: "30" }))?.ok).toBe(true);
    const [r] = await records();
    expect(r.day).toBe(day);
    expect(r.data).toMatchObject({ weightG: 72_400, heightMm: 1650, waistMm: 805, conduct: "Beber água" });
    expect((await getClient(storeId, clientId))?.returnOn).toBe(addDays(day, 30));
  });

  it("número impossível, dia futuro e antes do nascimento apontam o campo e não gravam", async () => {
    expect((await assess({ weight: "" }))?.errors).toHaveProperty("weight");
    expect((await assess({ day: addDays(TODAY, 1) }))?.errors).toHaveProperty("day");
    expect((await assess({ day: "1989-01-01" }))?.errors).toHaveProperty("day");
    expect(await records()).toEqual([]);
  });

  it("consulta antiga lançada depois não tira o retorno marcado", async () => {
    await assess({ back: "30" });
    await assess({ day: addDays(TODAY, -60) });
    // duas vezes: o segundo toque também não mexe
    for (const back of ["15", "15"]) await assess({ day: addDays(TODAY, -40), back });
    expect((await getClient(storeId, clientId))?.returnOn).toBe(addDays(TODAY, 30));
    const old = (await records()).find((r) => r.day === addDays(TODAY, -40))!;
    await assess({ id: old.id, day: old.day, weight: "71", back: "15" });
    expect((await getClient(storeId, clientId))?.returnOn).toBe(addDays(TODAY, 30));
  });

  it("a resposta se perdeu e ela tocou de novo: não duplica", async () => {
    await assess({ conduct: "x" });
    expect((await assess({ conduct: "x" }))?.ok).toBe(true);
    expect((await records()).length).toBe(1);
    await assess({ conduct: "y" });
    expect((await records()).length).toBe(2);
  });

  it("segundo toque com dobras, e com a ficha mudada no meio: também não duplica", async () => {
    const folds = { fat: "JP3", foldA: "20", foldB: "20", foldC: "20" };
    await assess(folds);
    await assess(folds);
    await saveClient(storeId, { name: "Paciente de Teste", phone: "", data: clientDataSchema.parse({ birth: "1990-05-10", sex: "F", pregnant: true }) }, clientId);
    await assess(folds);
    const [r, more] = await records();
    expect(more).toBeUndefined();
    expect(r.data).toMatchObject({ pregnant: false, fat: { sex: "F" } });
  });

  it("paciente de outra loja, id torto e ficha ilegível: recusa", async () => {
    const foreign = await newClient(otherId);
    expect((await assess({ clientId: foreign }))?.ok).toBe(false);
    expect((await assess({ clientId: "\0" }))?.ok).toBe(false);
    await db.storeClient.update({ where: { id: clientId }, data: { data: "lixo" } });
    expect((await assess())?.ok).toBe(false);
    expect(await db.clientRecord.count({ where: { clientId: { in: [foreign, clientId] } } })).toBe(0);
  });
});

describe("consulta da agenda", () => {
  it("salvar conclui a consulta deste paciente", async () => {
    const v = await visit();
    await assess({ visita: v.id });
    expect(await statusOf(v.id)).toBe("DONE");
  });
  it("pela ficha, sem dizer qual: conclui a daquele dia quando há só uma", async () => {
    const [today, before] = [await visit(), await visit({ slot: `${addDays(TODAY, -2)}|09:00` })];
    await assess();
    expect([await statusOf(today.id), await statusOf(before.id)]).toEqual(["DONE", "BOOKED"]);
    // lançada depois, com o dia da consulta
    await assess({ day: addDays(TODAY, -2), conduct: "x" });
    expect(await statusOf(before.id)).toBe("DONE");
  });
  it("duas no mesmo dia, uma do app junto, a de outra pessoa ou uma correção: não adivinha", async () => {
    const two = [await visit(), await visit({ slot: `${TODAY}|15:00` })];
    await assess();
    for (const v of two) expect(await statusOf(v.id)).toBe("BOOKED");
    await db.storeVisit.delete({ where: { id: two[1].id } });
    const o = await db.order.create({ data: { storeId, clientId, status: "ACCEPTED", customerName: "Paciente de Teste", items: [], itemCount: 0, subtotal: 0, total: 0, preferredSlot: `${TODAY}|15:00` } });
    const theirs = await visit({ clientId: await newClient(storeId) });
    await assess({ conduct: "x" });
    expect([await statusOf(two[0].id), await statusOf(theirs.id)]).toEqual(["BOOKED", "BOOKED"]);
    await db.order.update({ where: { id: o.id }, data: { status: "CANCELLED" } });
    await assess({ id: (await records())[0].id, conduct: "y" });
    expect(await statusOf(two[0].id)).toBe("BOOKED");
  });
  it("pela ficha, a hora ainda não chegou: continua marcada; chegou, conclui, no relógio da cidade da loja", async () => {
    const v = await visit({ slot: `${TODAY}|23:30` });
    expect((await assess())?.ok).toBe(true);
    expect(await statusOf(v.id)).toBe("BOOKED");
    // 14h em Brasília são 13h em Campo Grande
    await db.storeVisit.update({ where: { id: v.id }, data: { slot: `${TODAY}|13:30` } });
    await db.store.update({ where: { id: storeId }, data: { state: "MS" } });
    await assess({ conduct: "x" });
    expect(await statusOf(v.id)).toBe("BOOKED");
    await db.store.update({ where: { id: storeId }, data: { state: "SP" } });
    await assess({ conduct: "y" });
    expect(await statusOf(v.id)).toBe("DONE");
  });
  it("avaliou na ficha errada e anulou: a consulta que ela concluiu volta para a agenda; desfazer conclui de novo", async () => {
    const [mine, missed, other] = [await visit(), await visit({ slot: `${addDays(TODAY, -2)}|09:00`, status: "MISSED" }), await visit({ slot: `${addDays(TODAY, -3)}|09:00`, status: "DONE" })];
    await assess();
    await assess({ day: addDays(TODAY, -2), visita: missed.id });
    const [a, b] = await records();
    expect([await statusOf(mine.id), await statusOf(missed.id)]).toEqual(["DONE", "DONE"]);
    // corrigir antes de anular não perde a ligação
    await assess({ id: a.id, weight: "70" });
    await voidEntry(clientId, a.id, true);
    await voidEntry(clientId, b.id, true);
    expect([await statusOf(mine.id), await statusOf(missed.id), await statusOf(other.id)]).toEqual(["BOOKED", "MISSED", "DONE"]);
    await voidEntry(clientId, a.id, false);
    expect(await statusOf(mine.id)).toBe("DONE");
    await voidEntry(clientId, a.id, true);
    // remarcada nesse meio-tempo: desfazer não conclui a que ainda vai acontecer
    await db.storeVisit.update({ where: { id: mine.id }, data: { slot: `${addDays(TODAY, 4)}|09:00` } });
    await voidEntry(clientId, a.id, false);
    expect(await statusOf(mine.id)).toBe("BOOKED");
  });
  it("outra avaliação já valeu para a mesma consulta: anular a primeira não a reabre", async () => {
    const v = await visit();
    await assess();
    const [a] = await records();
    await voidEntry(clientId, a.id, true);
    await assess({ conduct: "a certa" });
    expect(await statusOf(v.id)).toBe("DONE");
    await voidEntry(clientId, a.id, false);
    await voidEntry(clientId, a.id, true);
    expect(await statusOf(v.id)).toBe("DONE");
  });
  it.each(["BOOKED", "MISSED"])("lançou errado, lançou de novo e só depois anulou a errada (%s): a consulta segue concluída", async (was) => {
    const v = await visit({ slot: `${TODAY}|13:30`, status: was });
    await assess({ weight: "172,4", visita: v.id });
    const [wrong] = await records();
    await assess();
    const right = (await records()).find((r) => r.id !== wrong.id)!;
    await voidEntry(clientId, wrong.id, true);
    expect(await records()).toHaveLength(1);
    expect(await statusOf(v.id)).toBe("DONE");
    // agora é a certa que segura a consulta: sem nenhuma valendo, ela volta a como estava
    await voidEntry(clientId, right.id, true);
    expect(await statusOf(v.id)).toBe(was);
    await voidEntry(clientId, right.id, false);
    expect(await statusOf(v.id)).toBe("DONE");
  });
  it("a outra avaliação é de outra consulta ou de outro dia: anular devolve a que foi concluída errada", async () => {
    const [a, b] = [await visit(), await visit({ slot: `${TODAY}|11:00` })];
    await assess({ visita: a.id });
    const [first] = await records();
    await assess({ weight: "70", visita: b.id });
    await assess({ weight: "69", day: addDays(TODAY, -4) });
    await voidEntry(clientId, first.id, true);
    expect([await statusOf(a.id), await statusOf(b.id)]).toEqual(["BOOKED", "DONE"]);
  });
  it("a de outro dia à frente continua marcada", async () => {
    const v = await visit({ slot: `${addDays(TODAY, 7)}|09:00` });
    expect((await assess({ visita: v.id }))?.ok).toBe(true);
    expect(await statusOf(v.id)).toBe("BOOKED");
  });
  it("avaliar pela agenda começa no dia da consulta, se ela já passou", async () => {
    const start = async (query: Record<string, string>) => {
      const page = await AssessPage({ params: Promise.resolve({ id: clientId }), searchParams: Promise.resolve(query) });
      return (page.props.children as ReactElement<{ start: { day: string } }>).props.start.day;
    };
    const day = addDays(TODAY, -1);
    expect(await start({ visita: (await visit({ slot: `${day}|09:00` })).id })).toBe(day);
    expect(await start({ visita: (await visit({ slot: `${addDays(TODAY, 7)}|09:00` })).id })).toBe(TODAY);
    expect(await start({ visita: (await visit({ slot: `${day}|09:00`, clientId: await newClient(storeId) })).id })).toBe(TODAY);
    const order = await db.order.create({ data: { storeId, clientId, customerName: "Paciente de Teste", customerPhone: "18990000000", items: [], itemCount: 0, subtotal: 0, total: 0, preferredSlot: `${day}|09:00` } });
    expect(await start({ pedido: order.id })).toBe(day);
    expect(await start({})).toBe(TODAY);
  });
  it("primeira avaliação já sugere o retorno da profissão; depois, vale o que ela escolheu", async () => {
    const back = async () => ((await AssessPage({ params: Promise.resolve({ id: clientId }), searchParams: Promise.resolve({}) })).props.children as ReactElement<{ lastBack: string }>).props.lastBack;
    expect(await back()).toBe("30");
    await assess({ back: "0" });
    expect(await back()).toBe("0");
    await assess({ back: "45" });
    expect(await back()).toBe("45");
  });
  it("não mexe na de outro paciente, de outra loja nem na cancelada, e a avaliação fica salva", async () => {
    const [mine, foreign, cancelled] = [await visit({ clientId: await newClient(storeId) }), await visit({ storeId: otherId, clientId: await newClient(otherId) }), await visit({ status: "CANCELLED" })];
    for (const [i, v] of [mine, foreign, cancelled].entries()) expect((await assess({ visita: v.id, conduct: String(i) }))?.ok).toBe(true);
    expect([await statusOf(mine.id), await statusOf(foreign.id), await statusOf(cancelled.id)]).toEqual(["BOOKED", "BOOKED", "CANCELLED"]);
    expect((await records()).length).toBe(3);
  });
  it("avaliação recusada não conclui", async () => {
    const v = await visit();
    await assess({ visita: v.id, weight: "" });
    expect(await statusOf(v.id)).toBe("BOOKED");
  });
});

describe("corrigir e anular", () => {
  it("corrige guardando a versão anterior, sem mexer no retorno se nada foi escolhido", async () => {
    await assess({ back: "30" });
    const [r] = await records();
    expect((await assess({ id: r.id, weight: "70", back: "" }))?.ok).toBe(true);
    const [now] = await records();
    expect([now.data.weightG, now.data.history.length]).toEqual([70_000, 1]);
    expect((await getClient(storeId, clientId))?.returnOn).toBe(addDays(TODAY, 30));
  });
  it("retorno trocado na correção também sai quando a avaliação é anulada, e volta ao desfazer", async () => {
    const back = async () => (await getClient(storeId, clientId))?.returnOn;
    // lançada na ficha errada, com o prazo que já vinha marcado
    await assess({ back: "30" });
    const [r] = await records();
    await assess({ id: r.id, back: "60" });
    expect(await back()).toBe(addDays(TODAY, 60));
    await voidEntry(clientId, r.id, true);
    expect(await back()).toBeNull();
    await voidEntry(clientId, r.id, false);
    expect(await back()).toBe(addDays(TODAY, 60));
    // corrigida para Não, anulada: o retorno da consulta de antes volta
    await assess({ day: TODAY, weight: "71", back: "15" });
    const newer = (await records()).find((x) => x.id !== r.id)!;
    await assess({ id: newer.id, weight: "71", back: "0" });
    expect(await back()).toBeNull();
    await voidEntry(clientId, newer.id, true);
    expect(await back()).toBe(addDays(TODAY, 60));
  });
  it("corrigir a mais nova escolhendo outro prazo muda o retorno", async () => {
    await assess({ back: "30" });
    const [r] = await records();
    await assess({ id: r.id, back: "15" });
    expect((await getClient(storeId, clientId))?.returnOn).toBe(addDays(TODAY, 15));
  });
  it("não corrige a de outro paciente", async () => {
    await assess();
    const [r] = await records();
    const other = await newClient(storeId);
    expect((await assess({ clientId: other, id: r.id, weight: "50" }))?.ok).toBe(false);
    expect((await records())[0].data.weightG).toBe(72_400);
  });
  it("anula, desfaz, e outra loja não anula", async () => {
    await assess();
    const [r] = await records();
    me.store.id = otherId;
    expect((await voidEntry(clientId, r.id, true)).ok).toBe(false);
    me.store.id = storeId;
    expect((await voidEntry(clientId, r.id, true)).ok).toBe(true);
    expect(await records()).toEqual([]);
    expect((await voidEntry(clientId, r.id, false)).ok).toBe(true);
    expect((await records()).length).toBe(1);
  });
});

describe("plano", () => {
  const plans = async () => (await listRecords(storeId, clientId, "PLAN")).records;
  it("guarda, corrige e não duplica", async () => {
    expect((await plan())?.ok).toBe(true);
    expect((await plan())?.ok).toBe(true);
    const [p, more] = await plans();
    expect(more).toBeUndefined();
    expect(p.data.meals).toEqual([{ time: "07:00", name: "Café da manhã", text: "1 ovo", swap: "" }]);
    expect((await plan({ id: p.id, notes: "Mastigar devagar" }))?.ok).toBe(true);
    expect((await plans())[0].data).toMatchObject({ notes: "Mastigar devagar", history: [{}] });
  });
  it("vazio, dia futuro e outra loja: recusa", async () => {
    expect((await plan({ meals: "[]" }))?.ok).toBe(false);
    expect((await plan({ day: addDays(TODAY, 1) }))?.ok).toBe(false);
    expect((await plan({ clientId: await newClient(otherId) }))?.ok).toBe(false);
    expect(await plans()).toEqual([]);
  });
});
