/** Início do painel: pedidos e vendas de hoje, no relógio da cidade da loja. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getStoreToday } from "@/lib/queries/merchant";

const TAG = `hoje-${randomUUID().slice(0, 8)}`;
let ownerId = "", storeId = "", otherId = "";
const now = new Date("2026-12-24T03:30:00Z"); // 00:30 em SP; ainda 23:30 do dia 23 em MS

beforeAll(async () => {
  const cat = await db.category.findFirstOrThrow({ select: { id: true } });
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dona", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const make = async (s: string) => (await db.store.create({ data: { slug: `${TAG}${s}`, ownerId, categoryId: cat.id, name: "Loja", status: "ACTIVE" }, select: { id: true } })).id;
  storeId = await make("a");
  otherId = await make("b");
  const order = (at: string, total: number, over: object = {}) =>
    db.order.create({ data: { storeId, channel: "APP", items: [], itemCount: 1, subtotal: total, total, status: "COMPLETED", createdAt: new Date(at), ...over } });
  await order("2026-12-24T03:10:00Z", 1000, { status: "NEW" }); // hoje em SP
  await order("2026-12-24T03:20:00Z", 500, { status: "CANCELLED" }); // cancelado não conta
  await order("2026-12-24T03:15:00Z", 700, { channel: "WHATSAPP" }); // registro antigo do WhatsApp não conta
  await order("2026-12-23T12:00:00Z", 2000); // ontem em SP
  await order("2026-12-22T12:00:00Z", 9000); // antes de ontem
  await order("2026-12-20T12:00:00Z", 100, { status: "ACCEPTED", payment: "PIX", pixKey: "x@y.z", pixClaimedAt: now }); // na fila, Pix a conferir
  await order("2026-12-20T12:00:00Z", 100, { status: "CANCELLED", payment: "PIX", pixKey: "x@y.z", pixClaimedAt: now });
  await order("2026-12-20T12:00:00Z", 100, { payment: "PIX", pixKey: "x@y.z", pixClaimedAt: now, paidAt: now });
  await order("2026-12-24T03:10:00Z", 8000, { storeId: otherId });
});
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId: { in: [storeId, otherId] } } });
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("getStoreToday", () => {
  it("conta o dia no relógio da loja, sem cancelados, e separa fila e Pix a conferir", async () => {
    expect(await getStoreToday(storeId, "America/Sao_Paulo", now)).toEqual({ orders: 1, revenue: 1000, ordersYesterday: 1, revenueYesterday: 2000, waiting: 1, inProgress: 1, pixToCheck: 1 });
  });
  it("em MS ainda é ontem: tudo cai no dia 23", async () => {
    expect(await getStoreToday(storeId, "America/Campo_Grande", now)).toMatchObject({ orders: 2, revenue: 3000, ordersYesterday: 1, revenueYesterday: 9000 });
  });
});
