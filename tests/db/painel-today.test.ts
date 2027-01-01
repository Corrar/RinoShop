/** Início do painel: pedidos e vendas de hoje, no relógio da cidade da loja. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getBestSellers, getStoreToday, getWaitingOrders } from "@/lib/queries/merchant";

const TAG = `hoje-${randomUUID().slice(0, 8)}`;
let ownerId = "", storeId = "", otherId = "", pixId = "";
const now = new Date("2026-12-24T03:30:00Z"); // 00:30 em SP; ainda 23:30 do dia 23 em MS

beforeAll(async () => {
  const cat = await db.category.findFirstOrThrow({ select: { id: true } });
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const make = async (s: string) => (await db.store.create({ data: { slug: `${TAG}${s}`, ownerId, categoryId: cat.id, name: "Loja", status: "ACTIVE" }, select: { id: true } })).id;
  storeId = await make("a");
  otherId = await make("b");
  const order = (at: string, total: number, over: object = {}) =>
    db.order.create({ data: { storeId, channel: "APP", items: [], itemCount: 1, subtotal: total, total, status: "COMPLETED", createdAt: new Date(at), ...over } });
  await order("2026-12-24T03:10:00Z", 1000, { status: "NEW" }); // hoje em SP, sem resposta: conta como pedido, não como dinheiro
  await order("2026-12-24T03:05:00Z", 300);
  await order("2026-12-24T03:20:00Z", 500, { status: "CANCELLED" }); // cancelado não conta
  await order("2026-12-24T03:15:00Z", 700, { channel: "WHATSAPP" }); // registro antigo do WhatsApp não conta
  await order("2026-12-23T12:00:00Z", 2000); // ontem em SP
  await order("2026-12-22T12:00:00Z", 9000); // antes de ontem
  await order("2026-12-20T12:00:00Z", 100, { status: "ACCEPTED", payment: "PIX", pixKey: "x@y.z", pixClaimedAt: now }); // na fila, Pix a conferir
  await order("2026-12-20T12:00:00Z", 100, { status: "CANCELLED", payment: "PIX", pixKey: "x@y.z", pixClaimedAt: now });
  await order("2026-12-20T12:00:00Z", 100, { payment: "PIX", pixKey: "x@y.z", pixClaimedAt: now, paidAt: now });
  // concluído, e o cliente disse que pagou: conta por 7 dias a partir do aviso
  pixId = (await order("2026-12-19T12:00:00Z", 100, { payment: "PIX", pixKey: "x@y.z", pixClaimedAt: new Date("2026-12-19T13:00:00Z"), updatedAt: new Date("2026-12-19T13:00:00Z") })).id;
  await order("2026-12-10T12:00:00Z", 100, { payment: "PIX", pixKey: "x@y.z", pixClaimedAt: new Date("2026-12-10T13:00:00Z"), updatedAt: now });
  await order("2026-12-24T03:10:00Z", 8000, { storeId: otherId });
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId: { in: [storeId, otherId] } } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("getStoreToday", () => {
  it("conta o dia no relógio da loja, sem cancelados, e separa a fila", async () => {
    const t = await getStoreToday(storeId, "America/Sao_Paulo", now);
    expect(t).toMatchObject({ waiting: 1, preparing: 1, ready: 0 });
    expect(t.today).toEqual({ day: "2026-12-24", orders: 2, open: 1, revenue: 300 });
    expect(t.yesterday).toEqual({ day: "2026-12-23", orders: 1, open: 0, revenue: 2000 });
    expect(t.week.map((d) => [d.day, d.revenue])).toEqual([
      ["2026-12-18", 0], ["2026-12-19", 100], ["2026-12-20", 200], ["2026-12-21", 0], ["2026-12-22", 9000], ["2026-12-23", 2000], ["2026-12-24", 300],
    ]);
  });
  it("Pix a conferir: na fila ou avisado nos últimos 7 dias depois de concluído, e abre o mais antigo", async () => {
    expect(await getStoreToday(storeId, "America/Sao_Paulo", now)).toMatchObject({ pixToCheck: 2, pixOrderId: pixId });
  });
  it("em MS ainda é ontem: tudo cai no dia 23", async () => {
    const t = await getStoreToday(storeId, "America/Campo_Grande", now);
    expect(t.today).toEqual({ day: "2026-12-23", orders: 3, open: 1, revenue: 2300 });
    expect(t.yesterday.revenue).toBe(9000);
  });
});

describe("Início: pedidos esperando e mais vendidos", () => {
  let bolo = "", torta = "";
  beforeAll(async () => {
    bolo = (await db.product.create({ data: { storeId, name: "Bolo", price: 3000, stock: 2 }, select: { id: true } })).id;
    torta = (await db.product.create({ data: { storeId, name: "Torta", price: 5000 }, select: { id: true } })).id;
    const sale = (at: string, productId: string | null, name: string, qty: number, over: object = {}) =>
      db.order.create({
        data: {
          storeId, channel: "APP", items: [], itemCount: qty, subtotal: 100, total: 100, status: "COMPLETED", createdAt: new Date(at), ...over,
          lines: { create: [{ productId, name, qty, unitPrice: 100 }] },
        },
      });
    await sale("2026-12-23T12:00:00Z", bolo, "Bolo", 2);
    await sale("2026-12-22T12:00:00Z", bolo, "Bolo", 1);
    await sale("2026-12-22T12:00:00Z", torta, "Torta", 4);
    await sale("2026-12-22T12:00:00Z", bolo, "Bolo", 50, { status: "CANCELLED" });
    await sale("2026-12-10T12:00:00Z", bolo, "Bolo", 50); // fora dos 7 dias
    await sale("2026-12-22T12:00:00Z", null, "Apagado", 9); // produto apagado
    await sale("2026-12-24T02:00:00Z", torta, "Torta", 1, { status: "NEW", customerName: "Marina Souza", mode: "PICKUP", number: 7, total: 6800 });
  });

  it("mais vendidos: soma as unidades dos 7 dias, sem cancelados nem apagados", async () => {
    const top = await getBestSellers(storeId, "America/Sao_Paulo", now);
    expect(top.map((p) => [p.id, p.sold, p.stock])).toEqual([[torta, 5, null], [bolo, 3, 2]]);
    expect(await getBestSellers(otherId, "America/Sao_Paulo", now)).toEqual([]);
  });

  it("esperando: o mais antigo primeiro, com o primeiro nome e o que pediu", async () => {
    const list = await getWaitingOrders(storeId, now, 3);
    expect(list).toHaveLength(2);
    expect(list[0]).toMatchObject({ name: "Marina", number: 7, total: expect.stringMatching(/^R\$\s68,00$/), mode: "PICKUP", minutes: 90, items: "1× Torta" });
    expect(await getWaitingOrders(storeId, now, 1)).toHaveLength(1);
  });

  it("esperando: orçamento e \"a partir de\" não viram preço fechado", async () => {
    const item = (priceType: string) => [{ productId: "bolo", name: "Bolo", qty: 1, unitPrice: priceType === "QUOTE" ? 0 : 8500, priceType }];
    const make = (total: number, type: string, at: string) =>
      db.order.create({ data: { storeId: otherId, channel: "APP", items: item(type), itemCount: 1, subtotal: total, total, status: "NEW", createdAt: new Date(at) } });
    await make(0, "QUOTE", "2026-12-24T01:00:00Z");
    await make(8500, "FROM", "2026-12-24T01:10:00Z");
    const list = await getWaitingOrders(otherId, now, 3);
    expect(list.map((o) => o.total.replace(/\s/, " "))).toEqual(["Orçamento", "R$ 85,00+"]);
  });
});
