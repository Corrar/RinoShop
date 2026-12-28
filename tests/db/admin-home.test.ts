/**
 * Início do admin: as consultas de getAdminHome. O relógio dos testes fica em 2001, onde não há outros dados;
 * o que é foto do momento (lojas no ar, cobranças abertas) é medido antes e depois.
 */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { compareText, moneyView, moveTotal, storesText, todoItems, weekMood } from "@/lib/admin-home";
import { db } from "@/lib/db";
import { getAdminBadges } from "@/lib/queries/admin";
import { getAdminHome } from "@/lib/queries/admin-home";
import { activationRows } from "@/lib/queries/readiness";

const TAG = `vitest-inicio-${randomUUID().slice(0, 8)}`;
/** 28/02/2001, 23h30 em Rinópolis: em UTC já é março */
const NOW = new Date("2001-03-01T02:30:00Z");
const HOUR = 3_600_000;
const ago = (hours: number, from = NOW) => new Date(from.getTime() - hours * HOUR);

let base: { ownerId: string; categoryId: string };
let n = 0;

async function store(name: string, data: Partial<Prisma.StoreUncheckedCreateInput> = {}) {
  return (await db.store.create({ data: { ...base, slug: `${TAG}-${++n}`, name, status: "ACTIVE", createdAt: ago(24 * 60), ...data } })).id;
}
const events = (storeId: string, type: string, at: (Date | string)[], refId: string | null = null) =>
  db.storeEvent.createMany({ data: at.map((createdAt) => ({ storeId, type, refId, createdAt: new Date(createdAt) })) });
const order = (storeId: string, createdAt: Date | string, data: Partial<Prisma.OrderUncheckedCreateInput> = {}) =>
  db.order.create({ data: { storeId, items: [], itemCount: 1, subtotal: 1000, total: 1000, channel: "APP", createdAt: new Date(createdAt), ...data } });
const quote = (storeId: string, createdAt: Date) =>
  db.quote.create({ data: { storeId, text: TAG, customerName: "Cliente", customerPhone: "18900000000", tokenHash: randomUUID(), idemKey: randomUUID(), createdAt } });

async function clean() {
  await db.order.deleteMany({ where: { store: { slug: { startsWith: TAG } } } });
  await db.transaction.deleteMany({ where: { description: TAG } });
  await db.expense.deleteMany({ where: { description: TAG } });
  await db.searchLog.deleteMany({ where: { visitor: { startsWith: TAG } } });
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
}

beforeAll(async () => {
  base = await db.store.findUniqueOrThrow({ where: { slug: "pizzaria-forno-a-lenha" }, select: { ownerId: true, categoryId: true } });
});
afterEach(clean);
afterAll(async () => {
  await clean();
  await db.$disconnect();
});

describe("movimento", () => {
  it("30 dias seguidos no dia de Rinópolis; o que é depois de agora ou de antes não entra", async () => {
    const s = await store("Loja A");
    await events(s, "VIEW", [
      "2001-01-30T02:59:59.999Z", // 29/01 às 23h59: fora
      "2001-01-30T03:00:00Z", // primeiro instante dos 30 dias
      "2001-02-28T02:59:59.999Z", // ainda dia 27
      "2001-02-28T03:00:00Z", // dia 28
      NOW,
      "2001-03-01T02:31:00Z", // daqui a um minuto
    ]);
    const { days } = (await getAdminHome("7d", NOW)).movement;
    expect(days).toHaveLength(30);
    expect([days[0], days[28], days[29]].map((d) => [d.day, d.visits])).toEqual([["2001-01-30", 1], ["2001-02-27", 1], ["2001-02-28", 2]]);
    expect(days.reduce((sum, d) => sum + d.visits, 0)).toBe(4);
  });

  it("loja de teste e apagada fora; pedido cancelado e WhatsApp do próprio pedido não contam", async () => {
    const s = await store("Loja A");
    const hidden = [await store("Loja Teste", { isTest: true }), await store("Loja Apagada", { deletedAt: NOW, status: "DELETED" })];
    for (const id of [s, ...hidden]) {
      await events(id, "VIEW", [ago(1)]);
      await events(id, "WHATSAPP_CLICK", [ago(1)]);
      await order(id, ago(1), { status: "COMPLETED" });
    }
    await events(s, "PHONE_CLICK", [ago(1)]);
    await events(s, "WHATSAPP_CLICK", [ago(1)], "item-ask");
    for (const ref of ["order", "order-auto", "quote"]) await events(s, "WHATSAPP_CLICK", [ago(1)], ref);
    await events(s, "MAP_CLICK", [ago(1)]);
    await order(s, ago(1), { status: "CANCELLED" });
    const h = await getAdminHome("7d", NOW);
    expect(h.movement.days[29]).toEqual({ day: "2001-02-28", visits: 1, contacts: 3, orders: 1 });
    expect(h.stores.top).toEqual([{ id: s, name: "Loja A", logoUrl: null, brandColor: "#EE5641", visits: 1, orders: 1 }]);
  });

  it("compara com o mesmo trecho de antes, que para na mesma hora", async () => {
    const s = await store("Loja A");
    await events(s, "VIEW", [
      "2000-12-31T03:00:00Z", // primeiro instante dos 30 dias de antes
      "2001-01-30T02:30:00Z", // último
      "2001-01-30T02:30:01Z", // já passou da hora de agora
      "2001-02-15T02:59:59Z", // antes da semana anterior
      "2001-02-15T03:00:00Z", // primeiro da semana anterior
      "2001-02-22T02:30:00Z", // último
      "2001-02-22T02:45:00Z", // depois da hora de agora
    ]);
    await order(s, "2001-02-20T12:00:00Z");
    await order(s, "2001-02-20T12:00:00Z", { status: "CANCELLED" });
    const { previous } = (await getAdminHome("7d", NOW)).movement;
    expect(previous).toEqual({ 7: { visits: 2, contacts: 0, orders: 1 }, 30: { visits: 2, contacts: 0, orders: 0 } });
  });

  it("medição que começou no meio do período anterior não serve para comparar", async () => {
    const s = await store("Loja A");
    await events(s, "VIEW", ["2001-02-15T03:00:01Z"]);
    expect((await getAdminHome("7d", NOW)).movement.previous).toEqual({ 7: null, 30: null });
    await events(s, "VIEW", ["2001-02-15T03:00:00Z"]);
    expect((await getAdminHome("7d", NOW)).movement.previous).toEqual({ 7: { visits: 2, contacts: 0, orders: 0 }, 30: null });
  });
});

describe("dinheiro", () => {
  const tx = (data: Partial<Prisma.TransactionUncheckedCreateInput>) => db.transaction.create({ data: { type: "AD", description: TAG, amount: 1000, status: "PAID", ...data } });

  it("mês no relógio de Rinópolis, pela data do pagamento; estorno não é receita e as taxas entram no que saiu", async () => {
    await tx({ amount: 5000, fee: 100, createdAt: ago(24 * 90), paidAt: new Date("2001-02-01T03:00:00Z") });
    await tx({ amount: 700, paidAt: new Date("2001-02-01T02:59:59Z") }); // 31/01 às 23h59
    await tx({ amount: 900, status: "REFUNDED", paidAt: ago(1) });
    await db.expense.createMany({
      data: [
        { description: TAG, amount: 2000, date: ago(5) },
        { description: TAG, amount: 300, date: new Date("2001-02-01T02:00:00Z") },
      ],
    });
    expect((await getAdminHome("7d", NOW)).money).toMatchObject({ month: "fevereiro", in: 5000, out: 2100 });
    // uma hora depois já é março: começa do zero
    expect((await getAdminHome("7d", new Date(NOW.getTime() + HOUR))).money).toMatchObject({ month: "março", in: 0, out: 0 });
  });

  it("a receber soma toda cobrança aberta; para conferir, só a que a loja avisou que pagou", async () => {
    const before = await getAdminHome("7d", NOW);
    await tx({ status: "PENDING", amount: 3000, claimedAt: ago(1) });
    await tx({ status: "PENDING", amount: 500 });
    await tx({ status: "PAID", amount: 100, claimedAt: ago(1), paidAt: ago(1) });
    const h = await getAdminHome("7d", NOW);
    expect(h.money.receivable - before.money.receivable).toBe(3500);
    expect([h.todo.claims.count - before.todo.claims.count, h.todo.claims.amount - before.todo.claims.amount]).toEqual([1, 3000]);
  });
});

describe("tudo zerado", () => {
  it("nenhuma conta vira NaN e os textos saem inteiros", async () => {
    const h = await getAdminHome("30d", NOW);
    expect(h.period).toBe("30d");
    expect(h.movement.previous).toEqual({ 7: null, 30: null });
    expect(h.stores.top).toEqual([]);
    expect(h.todo.silent).toEqual([]);
    expect(moveTotal(h.movement, "visits", 30)).toBe(0);
    expect(weekMood(h.movement)).toBeNull();
    const texts = [compareText(h.movement, "orders", 7), compareText(h.movement, "visits", 30), moneyView({ ...h.money, receivable: 0 }), storesText(h.stores)];
    expect(JSON.stringify([h, texts])).not.toMatch(/NaN|Infinity|undefined/);
    expect(texts[0]).toEqual({ strong: "", rest: "Nenhum pedido em 7 dias" });
    expect(texts[2]).toEqual({ title: "Nada entrou nem saiu", hint: "Fevereiro", cells: [] });
  });
});

describe("lojas", () => {
  it("no ar e novas: só ACTIVE, sem teste nem apagada; as três mais visitadas da semana", async () => {
    const before = (await getAdminHome("7d", NOW)).stores;
    const ids = [];
    for (let i = 1; i <= 4; i++) {
      const id = await store(`Loja ${i}`, { createdAt: ago(i === 1 ? 1 : 24 * 30) });
      await events(id, "VIEW", Array(i).fill(ago(2)));
      ids.push(id);
    }
    await events(ids[0], "VIEW", Array(9).fill("2001-02-22T02:59:59Z")); // antes dos 7 dias
    const paused = await store("Loja Suspensa", { status: "SUSPENDED", createdAt: ago(1) });
    const test = await store("Loja Teste", { isTest: true, createdAt: ago(1) });
    for (const id of [paused, test]) await events(id, "VIEW", Array(9).fill(ago(2)));
    await order(ids[3], ago(2));
    await order(ids[3], ago(2), { status: "CANCELLED" });
    const s = (await getAdminHome("7d", NOW)).stores;
    expect([s.live - before.live, s.fresh - before.fresh]).toEqual([4, 1]);
    expect(s.top.map((t) => [t.name, t.visits, t.orders])).toEqual([["Loja 4", 4, 1], ["Loja 3", 3, 0], ["Loja 2", 2, 0]]);
  });
});

describe("loja que não respondeu", () => {
  /** quarta, 28/02/2001: aberta das 8h às 22h, então às 23h30 já fechou */
  const hours = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "22:00"]]])));
  const silent = async (now = NOW) => (await getAdminHome("7d", now)).todo.silent;

  it("pedido espera 30 minutos; orçamento, encomenda, dia marcado e loja fechada, um dia", async () => {
    const cases: [string, number, Partial<Prisma.OrderUncheckedCreateInput>, string | null][] = [
      ["31 min", 31 / 60, {}, null],
      ["29 min", 29 / 60, {}, null],
      ["encomenda 5 h", 5, { leadTimeDays: 3 }, null],
      ["encomenda 25 h", 25, { leadTimeDays: 3 }, null],
      ["marcado 5 h", 5, { preferredSlot: "2001-03-05T14:00" }, null],
      ["feito com a loja fechada", 1, {}, hours],
      ["feito com a loja aberta", 2, {}, hours],
    ];
    for (const [name, h, data, openingHours] of cases) await order(await store(name, openingHours ? { openingHours } : {}), ago(h), data);
    await quote(await store("orçamento 23 h"), ago(23));
    await quote(await store("orçamento 26 h"), ago(26));
    expect((await silent()).map((s) => [s.name, s.orders, s.quotes, s.minutes])).toEqual([
      ["orçamento 26 h", 0, 1, 26 * 60],
      ["encomenda 25 h", 1, 0, 25 * 60],
      ["feito com a loja aberta", 1, 0, 120],
      ["31 min", 1, 0, 31],
    ]);
  });

  it("horário no relógio da loja: em Mato Grosso do Sul ainda estava aberta", async () => {
    // 22h30 em Rinópolis, 21h30 em MS
    await order(await store("Loja SP", { openingHours: hours }), ago(1));
    await order(await store("Loja MS", { openingHours: hours, state: "MS" }), ago(1));
    expect((await silent()).map((s) => s.name)).toEqual(["Loja MS"]);
  });

  it("junta o que espera na mesma loja e só devolve dados da loja", async () => {
    const id = await store("Loja A", { whatsapp: "18999990000" });
    await order(id, ago(1), { customerName: "Cliente Sigiloso", customerPhone: "18911112222" });
    await order(id, ago(3));
    await quote(id, ago(30));
    await order(id, ago(0.1)); // ainda dá tempo
    expect(await silent()).toEqual([{ id, name: "Loja A", whatsapp: "18999990000", orders: 2, quotes: 1, minutes: 30 * 60 }]);
    expect(JSON.stringify(await getAdminHome("7d", NOW))).not.toMatch(/Sigiloso|18911112222/);
  });

  it("respondido, do WhatsApp, com mais de uma semana, de loja de teste, apagada ou suspensa: fora", async () => {
    const id = await store("Loja A");
    await order(id, ago(2), { status: "ACCEPTED" });
    await order(id, ago(2), { channel: "WHATSAPP" });
    await order(id, ago(24 * 8));
    for (const data of [{ isTest: true }, { deletedAt: NOW }, { status: "SUSPENDED" as const }]) await order(await store("Fora", data), ago(2));
    expect(await silent()).toEqual([]);
  });
});

describe("lojas sem produto e paradas", () => {
  it("batem com a tela de Ativação, que é o que o toque abre", async () => {
    const product = (storeId: string) => db.product.create({ data: { storeId, name: "Item", price: 100, available: false } });
    await store("Vazia Velha", { createdAt: new Date("2099-01-01") });
    await store("Vazia Nova", { createdAt: new Date("2099-01-02") });
    await store("Vazia de Teste", { isTest: true });
    const esgotada = await store("Só Esgotado");
    await product(esgotada);
    const withOrder = await store("Com pedido");
    await product(withOrder);
    await order(withOrder, ago(24 * 14)); // no limite: ainda não está parada
    await order(await store("Pedido velho"), ago(24 * 14 + 1));
    await order(await store("Só cancelado"), ago(1), { status: "CANCELLED" });
    await quote(await store("Com orçamento"), ago(24));
    await events(await store("Garagem viva", { sellsVehicles: true }), "PHONE_CLICK", [ago(24)]);
    await events(await store("Garagem só pedido", { sellsVehicles: true }), "WHATSAPP_CLICK", [ago(24)], "order");
    await events(await store("Sob consulta parada", { catalogOnRequest: true }), "WHATSAPP_CLICK", [ago(24 * 20)]);
    await events(await store("Contato não basta"), "WHATSAPP_CLICK", [ago(24)]);

    const [{ todo }, rows] = [await getAdminHome("7d", NOW), await activationRows(NOW)];
    expect(todo.empty).toEqual({ count: rows.filter((r) => r.noProducts).length, names: ["Vazia Nova", "Vazia Velha"] });
    expect(todo.stalled).toEqual({ count: rows.filter((r) => r.stalled).length, days: 14 });
    const mine = rows.filter((r) => r.slug.startsWith(TAG) && !r.stalled).map((r) => r.name);
    expect(mine.sort()).toEqual(["Com orçamento", "Com pedido", "Garagem viva"]);
  });
});

describe("o que mais procuram e não acham", () => {
  // aqui o relógio vai para a frente: as buscas de hoje do banco ficam fora dos 30 dias
  const later = new Date("2099-06-01T15:00:00Z");
  const search = (person: string) =>
    db.searchLog.create({ data: { query: "Chaveiro", normalized: "chaveiro", resultsCount: 0, visitor: `${TAG}-${person}`, citySlug: "piacatu", createdAt: ago(24, later) } });

  it("uma pessoa só não é procura; duas são", async () => {
    await search("a");
    await search("a");
    expect((await getAdminHome("7d", later)).todo.wanted).toBeNull();
    await search("b");
    expect((await getAdminHome("7d", later)).todo.wanted).toEqual({ label: "Chaveiro", people: 2, city: "Piacatu" });
  });
});

describe("para resolver", () => {
  it("selo da barra: loja de teste ou apagada não espera ninguém", async () => {
    const before = await getAdminBadges();
    const ad = await db.adProduct.findFirstOrThrow({ select: { id: true } });
    const promo = (storeId: string) =>
      db.promotion.create({ data: { storeId, adProductId: ad.id, title: TAG, startsAt: NOW, endsAt: NOW, days: 1, amount: 100, status: "PENDING_REVIEW" } });
    await store("Em análise", { status: "PENDING", createdAt: ago(2) });
    await store("Análise de teste", { status: "PENDING", isTest: true });
    await store("Análise apagada", { status: "PENDING", deletedAt: NOW });
    await promo(await store("Com destaque"));
    await promo(await store("Destaque de teste", { isTest: true }));
    await promo(await store("Destaque apagado", { deletedAt: NOW }));
    const [after, { todo }] = [await getAdminBadges(), await getAdminHome("7d", NOW)];
    expect([after.pendingStores - before.pendingStores, after.pendingPromos - before.pendingPromos]).toEqual([1, 1]);
    expect(after.openReports).toBe(after.reports + after.photos);
    // a de 2001 é a mais antiga da fila
    expect(todo.approvals).toMatchObject({ count: after.pendingStores, minutes: 120 });
    expect(todo.approvals.names[0]).toBe("Em análise");
    expect(todo.promos.count).toBe(after.pendingPromos);
    expect(todo.promos.names).toContain("Com destaque");
    expect(todo.promos.names.join()).not.toMatch(/teste|apagado/);
  });

  it("primeiro quem espera a dona, depois o que faz crescer", async () => {
    const id = await store("Loja A"); // sem produto e com pedido parado
    await order(id, ago(2));
    await store("Loja B", { status: "PENDING" });
    await db.transaction.create({ data: { type: "AD", description: TAG, amount: 1000, status: "PENDING", claimedAt: ago(1) } });
    const ad = await db.adProduct.findFirstOrThrow({ select: { id: true } });
    await db.promotion.create({ data: { storeId: id, adProductId: ad.id, title: TAG, startsAt: NOW, endsAt: NOW, days: 1, amount: 100, status: "PENDING_REVIEW" } });
    await db.report.create({ data: { target: "STORE", storeId: id, reason: "OTHER" } });
    const { todo } = await getAdminHome("7d", NOW);
    const items = todoItems({ ...todo, couriers: 1, wanted: { label: "Padaria", people: 2, city: null } });
    expect(items.map((i) => i.key)).toEqual(["silent", "claims", "approvals", "promos", "couriers", "reports", "empty", "wanted"]);
    expect(items.map((i) => i.urgent)).toEqual([true, true, true, true, true, true, false, false]);
  });
});
