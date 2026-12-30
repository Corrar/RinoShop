/** Retorno sozinho: o horário sugerido, a fila de quem chamar e as ações dela. Datas longe, para não depender de hoje. */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addBlock } from "@/lib/agenda-blocks";
import { addDays } from "@/lib/calendar-grid";
import { suggestReturn } from "@/lib/clients/return-slot";
import { listClients, saveClient, saveRecord, setReturnOn } from "@/lib/clients/server";
import { clientDataSchema } from "@/lib/clients/types";
import { db } from "@/lib/db";
import { slotDay } from "@/lib/preferred-slot";
import { getClientsToday } from "@/lib/queries/merchant";
import { autoLinkOrder } from "@/lib/clients/auto-link";
import { bookVisit, linkOrder } from "@/lib/visits";

const me = vi.hoisted(() => ({ store: { id: "", state: "SP" } }));
vi.mock("@/lib/clients/gate", () => ({ requireClients: vi.fn(async () => me) }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), useRouter: () => ({}) }));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
const { called, findSlot, noReturn, undoNoReturn } = await import("@/app/painel/pacientes/return-actions");
const gate = await import("@/lib/clients/gate");
const { callQueue } = await import("@/lib/clients/queue");

const TAG = `volta-${randomUUID().slice(0, 8)}`;
const NOW = new Date("2027-03-08T10:00:00-03:00"); // segunda
const FRI = "2027-03-12";
const WEEK = JSON.stringify(Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [["08:00", "12:00"], ["14:00", "18:00"]]])));
const pro = (id: string, days = [1, 2, 3, 4, 5]) => ({ id, name: id === "ana" ? "Ana" : "Bia", days });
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
const visit = (slot: string, over: Partial<Prisma.StoreVisitUncheckedCreateInput> = {}) => db.storeVisit.create({ data: { storeId, clientId: maria, slot, minutes: 60, status: "DONE", ...over } });
const order = (over: Partial<Prisma.OrderUncheckedCreateInput> = {}) =>
  db.order.create({
    data: { storeId, channel: "APP", number: ++n, status: "ACCEPTED", preferredSlot: `${FRI}|15:00`, slotMinutes: 60, itemCount: 1, subtotal: 0, total: 0, items: [], customerName: "Maria Souza", customerPhone: "18991112222", ...over },
    select: { id: true },
  });
const watch = (orderId: string) => db.orderWatch.create({ data: { orderId, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-${orderId}`, p256dh: "k", auth: "a" } });
const suggest = (returnOn: string | null, now = NOW, store = storeId) => suggestReturn(store, { id: maria, returnOn }, now);
const setStore = (data: Prisma.StoreUpdateInput) => db.store.update({ where: { id: storeId }, data });

beforeAll(async () => {
  vi.stubEnv("COURIER_SECRET", "chave-falsa-do-teste-chave-falsa-do-teste");
  const { id: categoryId } = await db.category.findUniqueOrThrow({ where: { slug: "saude" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const store = async (slug: string) =>
    (await db.store.create({ data: { slug, ownerId, categoryId, name: "Consultório Exemplo", state: "SP", status: "ACTIVE", offersServices: true, trade: "nutri", clientsTermsAt: new Date(), openingHours: WEEK, booking: { mode: "TIME", step: 30, pros: [] } }, select: { id: true } })).id;
  storeId = await store(TAG);
  other = await store(`${TAG}-b`);
});
beforeEach(async () => {
  me.store.id = storeId;
  maria = await person("Maria Souza", "18991112222");
});
afterEach(async () => {
  await db.order.deleteMany({ where: { storeId: { in: [storeId, other] } } });
  await db.storeClient.deleteMany({ where: { storeId: { in: [storeId, other] } } });
  await db.agendaBlock.deleteMany({ where: { storeId } });
  await db.product.deleteMany({ where: { storeId } });
  await setStore({ openingHours: WEEK, booking: { mode: "TIME", step: 30, pros: [] }, status: "ACTIVE" });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: { in: [storeId, other] } } });
  await db.user.delete({ where: { id: ownerId } });
  vi.unstubAllEnvs();
  await db.$disconnect();
});

describe("horário sugerido", () => {
  it("no dia do retorno, na hora e com a duração da última consulta; a que faltou não conta", async () => {
    await visit("2027-02-12|10:00", { minutes: 45 });
    await visit("2027-02-19|16:00", { status: "MISSED" });
    expect(await suggest(FRI)).toEqual({ day: FRI, time: "10:00", minutes: 45, proId: null });
  });
  it("vale a hora do pedido do app e a que não cai no passo da agenda", async () => {
    await order({ status: "COMPLETED", preferredSlot: "2027-02-12|14:10", slotMinutes: 50, clientId: maria });
    expect(await suggest(FRI)).toMatchObject({ time: "14:10", minutes: 50 });
  });
  it("ocupado: guarda a hora e vai para o dia seguinte aberto; fim de semana não abre", async () => {
    await visit("2027-02-12|10:00");
    await order({ preferredSlot: `${FRI}|10:30`, customerPhone: "18990000009", customerName: "Outra" });
    expect(await suggest(FRI)).toMatchObject({ day: "2027-03-15", time: "10:00" });
  });
  it("a mesma hora nunca livre: a mais perto dela, no primeiro dia; bloqueio e férias contam", async () => {
    await visit("2027-02-12|10:00");
    await addBlock(storeId, { day: FRI, endDay: "2027-03-15", start: 0, end: 1440, proId: null, note: "" }, NOW);
    await addBlock(storeId, { day: "2027-03-16", endDay: "2027-04-10", start: 540, end: 720, proId: null, note: "" }, NOW);
    expect(await suggest(FRI)).toMatchObject({ day: "2027-03-16", time: "08:00" });
  });
  it("sem vaga nos 10 dias depois, olha até 3 antes; nem assim, nada", async () => {
    await visit("2027-02-12|10:00");
    await addBlock(storeId, { day: FRI, endDay: "2027-04-10", start: 0, end: 1440, proId: null, note: "" }, NOW);
    expect(await suggest(FRI)).toMatchObject({ day: "2027-03-11", time: "10:00" });
    await addBlock(storeId, { day: "2027-03-09", endDay: "2027-03-11", start: 0, end: 1440, proId: null, note: "" }, NOW);
    expect(await suggest(FRI)).toBeNull();
  });
  it("retorno que já passou: de amanhã em diante, mesmo com hora livre hoje; o de hoje ainda pode ser hoje", async () => {
    await visit("2027-01-12|10:30");
    expect(await suggest("2027-02-10")).toMatchObject({ day: "2027-03-09", time: "10:30" });
    expect(await suggest("2027-03-08")).toMatchObject({ day: "2027-03-08", time: "10:30" });
    // nada livre de amanhã em diante: hoje também não volta pela porta dos fundos
    await addBlock(storeId, { day: "2027-03-09", endDay: "2027-04-10", start: 0, end: 1440, proId: null, note: "" }, NOW);
    expect(await suggest("2027-02-10")).toBeNull();
  });
  it("depois da primeira consulta, dura o que o serviço Retorno dura; o retorno de antes manda no próximo", async () => {
    await visit("2027-02-12|10:00", { kind: "FIRST" });
    expect(await suggest(FRI)).toMatchObject({ time: "10:00", minutes: 30 });
    await db.product.create({ data: { storeId, name: "Retorno", price: 1000, durationMin: 40 } });
    expect(await suggest(FRI)).toMatchObject({ time: "10:00", minutes: 40 });
    // pelo app: a consulta não é o retorno; o retorno marcado por lá vale o tempo dele
    const items = (name: string) => [{ productId: "x", name, unitPrice: 100, qty: 1 }];
    const o = await order({ status: "COMPLETED", preferredSlot: "2027-02-15|14:00", slotMinutes: 60, clientId: maria, items: items("Consulta") });
    expect(await suggest(FRI)).toMatchObject({ time: "14:00", minutes: 40 });
    await db.order.update({ where: { id: o.id }, data: { items: items("Retorno online"), slotMinutes: 20 } });
    expect(await suggest(FRI)).toMatchObject({ time: "14:00", minutes: 20 });
    await visit("2027-02-19|16:00", { minutes: 50 });
    expect(await suggest(FRI)).toMatchObject({ time: "16:00", minutes: 50 });
  });
  it("o relógio é o da cidade da loja", async () => {
    await setStore({ state: "MS" });
    try {
      // 8h20 em Brasília, 7h20 lá: o primeiro horário ainda dá tempo
      expect(await suggest("2027-03-08", new Date("2027-03-08T08:20:00-03:00"))).toMatchObject({ day: "2027-03-08", time: "08:00" });
    } finally {
      await setStore({ state: "SP" });
    }
  });
  it("com o mesmo profissional, nos dias dele; recadastrado, vale o nome", async () => {
    await setStore({ booking: { mode: "TIME", step: 30, pros: [pro("ana"), pro("bia-nova", [2, 4])] } });
    await visit("2027-02-12|10:00", { professionalId: "bia", professionalName: "Bia" });
    expect(await suggest(FRI)).toMatchObject({ day: "2027-03-16", time: "10:00", proId: "bia-nova" });
    // sem consulta antes: quem estiver livre
    await db.storeVisit.deleteMany({ where: { clientId: maria } });
    expect(await suggest(FRI)).toMatchObject({ day: FRI, time: "08:00", proId: "ana" });
  });
  it("sem consulta antes: a duração do serviço de retorno, senão 30", async () => {
    expect(await suggest(FRI)).toEqual({ day: FRI, time: "08:00", minutes: 30, proId: null });
    await db.product.create({ data: { storeId, name: "Consulta", price: 1000, durationMin: 60 } });
    await db.product.create({ data: { storeId, name: "Retorno presencial", price: 1000, durationMin: 40 } });
    expect(await suggest(FRI)).toMatchObject({ minutes: 40 });
  });
  it("sem horário cadastrado: só a hora da última consulta, se estiver livre", async () => {
    await setStore({ openingHours: "{}" });
    expect(await suggest(FRI)).toBeNull();
    await visit("2027-02-12|19:00");
    expect(await suggest(FRI)).toMatchObject({ day: FRI, time: "19:00" });
    await addBlock(storeId, { day: FRI, endDay: "2027-04-30", start: 0, end: 1440, proId: null, note: "" }, NOW);
    await addBlock(storeId, { day: "2027-03-08", endDay: "2027-03-11", start: 0, end: 1440, proId: null, note: "" }, NOW);
    expect(await suggest(FRI)).toBeNull();
  });
  it("sem data de retorno, ou de outra loja, nada; o sugerido pode ser marcado", async () => {
    await visit("2027-02-12|10:00");
    expect(await suggest(null)).toBeNull();
    // a última consulta é da loja da ficha: outra loja não a enxerga
    expect(await suggest(FRI, NOW, other)).toMatchObject({ time: "08:00" });
    const s = (await suggest(FRI))!;
    expect(await bookVisit(storeId, { ...s, clientId: maria, kind: "RETURN" }, NOW)).toMatchObject({ ok: true });
  });
});

describe("fila Para voltar", () => {
  const T = "2027-03-08";
  const queue = async (today = T) => (await listClients(storeId, { back: today })).map((c) => c.id);
  const callOn = (calledOn: string | null) => db.storeClient.update({ where: { id: maria }, data: { calledOn } });
  beforeEach(() => setReturnOn(storeId, maria, "2027-03-01"));

  it("chamado sai por 7 dias e depois volta; chamado de um retorno antigo não esconde o novo", async () => {
    expect(await queue()).toEqual([maria]);
    await callOn(T);
    expect(await queue()).toEqual([]);
    expect(await queue(addDays(T, 7))).toEqual([]);
    expect(await queue(addDays(T, 8))).toEqual([maria]);
    await callOn("2027-03-05");
    await setReturnOn(storeId, maria, "2027-03-07");
    expect(await queue()).toEqual([maria]);
  });
  it("marcou sozinha pelo app, com a ficha ainda sem ligar: sai; o filho com o mesmo número fica", async () => {
    const kid = await person("Davi Souza", "18991112222");
    await setReturnOn(storeId, kid, "2027-03-02");
    await order({ status: "NEW", customerPhone: "5518991112222" });
    expect(await queue()).toEqual([kid]);
  });
  it("já veio, mesmo sem avaliação lançada: não chama de novo; faltou, chama; a consulta que gerou o retorno não conta", async () => {
    await saveRecord(storeId, maria, { kind: "NUTRI", day: "2027-02-01", data: { weightG: 70_000, heightMm: 1650 }, returnOn: "2027-03-01" });
    await visit("2027-02-01|09:00");
    expect(await queue()).toEqual([maria]);
    const v = await visit("2027-03-04|09:00");
    expect(await queue()).toEqual([]);
    await db.storeVisit.update({ where: { id: v.id }, data: { status: "BOOKED" } });
    expect(await queue()).toEqual([]);
    await db.storeVisit.update({ where: { id: v.id }, data: { status: "MISSED" } });
    expect(await queue()).toEqual([maria]);
    await order({ status: "COMPLETED", preferredSlot: "2027-03-04|09:00", clientId: maria });
    expect(await queue()).toEqual([]);
  });
  it("pedido que a loja nunca aceitou não conta como vinda", async () => {
    await order({ status: "NEW", preferredSlot: "2027-03-05|09:00", clientId: maria });
    expect(await queue()).toEqual([maria]);
    // nem esconde a vinda de verdade que está antes dele
    const came = await order({ status: "ACCEPTED", preferredSlot: "2027-03-04|09:00", clientId: maria });
    expect(await queue()).toEqual([]);
    await db.order.update({ where: { id: came.id }, data: { status: "CANCELLED" } });
    expect(await queue()).toEqual([maria]);
  });
  it("Não é esta pessoa: ela volta para a fila, e continua nela se a outra trocar o horário", async () => {
    const o = await order();
    expect(await autoLinkOrder(o.id)).toBe(maria);
    expect(await queue()).toEqual([]);
    await linkOrder(storeId, o.id, null);
    expect(await queue()).toEqual([maria]);
    await db.order.update({ where: { id: o.id }, data: { status: "NEW" } });
    expect(await queue()).toEqual([maria]);
    // o pedido novo que ela ainda não viu tira, como antes
    await order({ status: "NEW", preferredSlot: `${FRI}|17:00` });
    expect(await queue()).toEqual([]);
  });
  it("quem recebe o aviso sozinho não aparece no dia nem no seguinte; depois, sim, e em loja fora do ar também", async () => {
    await setReturnOn(storeId, maria, T);
    const o = await order({ status: "COMPLETED", preferredSlot: "2027-02-05|09:00", clientId: maria });
    await watch(o.id);
    expect(await queue()).toEqual([]);
    expect(await queue(addDays(T, 1))).toEqual([]);
    expect(await queue(addDays(T, 2))).toEqual([maria]);
    await setStore({ status: "SUSPENDED" });
    expect(await queue()).toEqual([maria]);
  });
  it("o número do Início é o tamanho da fila", async () => {
    const [today, now] = [slotDay(new Date(), 0, "America/Sao_Paulo"), new Date()];
    await setReturnOn(storeId, maria, addDays(today, -20));
    const back = async () => [(await getClientsToday(storeId, "America/Sao_Paulo", now)).back, (await callQueue(storeId, await listClients(storeId, { back: today }))).length, (await queue(today)).length];
    expect(await back()).toEqual([1, 1, 1]);
    await callOn(today);
    expect(await back()).toEqual([0, 0, 0]);
  });
  it("quem faltou não conta em Vêm hoje", async () => {
    await visit(`${T}|09:00`, { status: "MISSED" });
    await visit(`${T}|15:00`, { status: "BOOKED" });
    expect((await getClientsToday(storeId, "America/Sao_Paulo", NOW)).visits).toBe(1);
  });
  it("com quem falar: o telefone da pessoa, senão o do responsável, senão ninguém", async () => {
    const kid = await person("Davi", "", storeId, { guardian: { name: "Rui", phone: "18990001111" } });
    const none = await person("Zé");
    for (const id of [kid, none]) await setReturnOn(storeId, id, "2027-03-02");
    expect(await callQueue(storeId, await listClients(storeId, { back: T }))).toEqual([
      { id: maria, name: "Maria Souza", returnOn: "2027-03-01", calledOn: null, contact: { name: "Maria Souza", phone: "18991112222" } },
      { id: kid, name: "Davi", returnOn: "2027-03-02", calledOn: null, contact: { name: "Rui", phone: "18990001111", of: "Davi" } },
      { id: none, name: "Zé", returnOn: "2027-03-02", calledOn: null, contact: null },
    ]);
  });
});

describe("a página", () => {
  const day = slotDay(new Date(), 0, "America/Sao_Paulo");
  const page = async (filtro?: string) => {
    const store = await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } });
    vi.mocked(gate.requireClients).mockResolvedValue({ store, kit: { people: { one: "Paciente", many: "Pacientes" } } } as never);
    const { default: Page } = await import("@/app/painel/pacientes/page");
    const view = await Page({ params: Promise.resolve({}), searchParams: Promise.resolve(filtro ? { filtro } : {}) } as never);
    return renderToStaticMarkup(view).replace(/<!-- -->/g, "");
  };
  afterEach(() => void vi.mocked(gate.requireClients).mockImplementation((async () => me) as never));

  it("o botão da fila aparece só na aba Para voltar, com o mesmo número dela", async () => {
    await setReturnOn(storeId, maria, addDays(day, -3));
    const davi = await person("Davi");
    await setReturnOn(storeId, davi, addDays(day, -2));
    expect(await page("voltar")).toContain("Chamar todos (2)");
    expect(await page()).not.toContain("Chamar todos");
    for (const id of [maria, davi]) await called(id);
    const empty = await page("voltar");
    expect(empty).not.toContain("Chamar todos");
    expect(empty).toContain("Ninguém para chamar agora");
  });
});

describe("a etiqueta e a sugestão seguem a fila", () => {
  const day = slotDay(new Date(), 0, "America/Sao_Paulo");
  const open = async (path: "list" | "sheet") => {
    const store = await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } });
    vi.mocked(gate.requireClients).mockResolvedValue({ store, kit: { people: { one: "Paciente", many: "Pacientes" } } } as never);
    const { default: Page } = path === "list" ? await import("@/app/painel/pacientes/page") : await import("@/app/painel/pacientes/[id]/page");
    const view = await (Page as (p: unknown) => Promise<ReactNode>)({ params: Promise.resolve({ id: maria }), searchParams: Promise.resolve({}) });
    return renderToStaticMarkup(view).replace(/<!-- -->/g, "").replace(/&amp;/g, "&");
  };
  const seen = async (returnIn: number) => {
    await saveRecord(storeId, maria, { kind: "NUTRI", day: addDays(day, -30), data: { weightG: 70_000, heightMm: 1650 }, returnOn: addDays(day, returnIn) });
  };
  beforeEach(() => setStore({ openingHours: JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "18:00"]]]))) }));
  afterEach(() => void vi.mocked(gate.requireClients).mockImplementation((async () => me) as never));

  it("na fila: amarela e com sugestão de amanhã em diante; já veio ou já marcou: nem uma nem outra", async () => {
    await seen(-5);
    expect(await open("list")).toMatch(/bg-amber-soft[^>]*>Voltar/);
    expect(await open("sheet")).toContain("Sugestão: amanhã");
    const v = await visit(`${addDays(day, -2)}|09:00`);
    expect(await open("list")).not.toContain("Voltar");
    const sheet = await open("sheet");
    expect(sheet).not.toMatch(/Sugestão|Voltar \d/);
    // na tela só "Marcar"; o leitor de tela ouve o resto
    expect(sheet.replace(/<[^>]+>/g, "")).toContain("Marcar consulta");
    // faltou: volta para a fila, para a etiqueta e para a sugestão
    await db.storeVisit.update({ where: { id: v.id }, data: { status: "MISSED" } });
    expect(await open("list")).toMatch(/bg-amber-soft[^>]*>Voltar/);
    expect(await open("sheet")).toContain("Sugestão:");
    await visit(`${addDays(day, 3)}|09:00`, { status: "BOOKED" });
    expect(await open("list")).not.toContain("bg-amber-soft");
  });
  it("pediu pelo app e a loja ainda não respondeu: a ficha também não oferece outro horário", async () => {
    await seen(-5);
    await order({ status: "NEW", preferredSlot: `${addDays(day, 2)}|09:00` });
    expect(await open("sheet")).not.toContain("Sugestão");
  });
  it("retorno que ainda vem: cinza na lista, sugestão na ficha e outro horário no dia do retorno; chamado continua com sugestão", async () => {
    await seen(20);
    const list = await open("list");
    expect(list).toContain("Voltar");
    expect(list).not.toContain("bg-amber-soft");
    const sheet = await open("sheet");
    expect(sheet).toContain("Sugestão:");
    expect(sheet).toContain(`/painel/agenda?novo=1&paciente=${maria}&dia=${addDays(day, 20)}`);
    await setReturnOn(storeId, maria, addDays(day, -5));
    await db.storeClient.update({ where: { id: maria }, data: { calledOn: day } });
    expect(await open("sheet")).toContain("Sugestão:");
    expect(await open("list")).not.toContain("bg-amber-soft");
  });
});

describe("ações da fila", () => {
  const today = slotDay(new Date(), 0, "America/Sao_Paulo");
  const row = (id: string) => db.storeClient.findUniqueOrThrow({ where: { id } });

  it("chamou: grava o dia; não vai voltar: tira o retorno, e desfazer põe de volta", async () => {
    await setReturnOn(storeId, maria, addDays(today, -3));
    expect(await called(maria)).toMatchObject({ ok: true });
    expect((await row(maria)).calledOn).toBe(today);
    expect(await noReturn(maria)).toMatchObject({ ok: true });
    expect((await row(maria)).returnOn).toBeNull();
    // o toque que chegou depois não marca quem já saiu
    await db.storeClient.update({ where: { id: maria }, data: { calledOn: null } });
    expect(await called(maria)).toMatchObject({ ok: false });
    expect(await undoNoReturn(maria, addDays(today, -3))).toMatchObject({ ok: true });
    expect((await row(maria)).returnOn).toBe(addDays(today, -3));
    // outra data já valendo: desfazer não passa por cima
    expect(await undoNoReturn(maria, addDays(today, 9))).toMatchObject({ ok: false });
    expect(await undoNoReturn(maria, "amanhã")).toMatchObject({ ok: false });
  });
  it("horário: só com retorno, sem consulta marcada e fora do arquivo", async () => {
    expect(await findSlot(maria)).toBeNull();
    await setReturnOn(storeId, maria, today);
    const s = await findSlot(maria);
    expect(s).toMatchObject({ minutes: 30, time: expect.stringMatching(/^\d\d:\d\d$/) });
    await bookVisit(storeId, { ...s!, clientId: maria, kind: "RETURN" });
    expect(await findSlot(maria)).toBeNull();
  });
  it("ficha de outra loja, ou o que não é um código: nada muda", async () => {
    const theirs = await person("Alheia", "18990000000", other);
    await setReturnOn(other, theirs, today);
    for (const id of [theirs, "x", null, { id: theirs }]) {
      expect(await called(id)).toMatchObject({ ok: false });
      expect(await noReturn(id)).toMatchObject({ ok: false });
      expect(await undoNoReturn(id, today)).toMatchObject({ ok: false });
      expect(await findSlot(id)).toBeNull();
    }
    expect(await row(theirs)).toMatchObject({ returnOn: today, calledOn: null });
  });
});
