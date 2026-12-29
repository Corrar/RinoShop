/** Pausa do motoboy: a loja vê e ainda pode escolher; acaba sozinha. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { Shop } from "./courier-day-kit";
import { courierWorld, type TestUser } from "./courier-fixtures";

let me: TestUser | null = null;
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => undefined }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), getCurrentUser: async () => me }));
const staff = await import("@/lib/staff");
const { breakAction } = await import("@/app/motoboy/break-actions");
const { assignCourierAction } = await import("@/app/painel/pedidos/actions");
const { riderBoard } = await import("@/lib/courier/app-deliveries");

const w = courierWorld(`pausa-${randomUUID().slice(0, 8)}`);
let shop: Shop, joao: TestUser, client: TestUser, joaoId = "";
beforeAll(async () => {
  shop = await w.store();
  joao = await w.user("João Pereira");
  client = await w.user("Fulana Teste");
  const { id, token } = await staff.inviteStaff(shop.store.id, "João", "COURIER");
  await staff.acceptInvite(token, joao.id);
  joaoId = id;
});
beforeEach(async () => {
  me = joao;
  await db.riderBreak.deleteMany({ where: { userId: joao.id } });
});
afterAll(() => w.clean());

const listed = async (now = new Date()) => (await staff.listCouriers(shop.store.id, now))[0];

describe("pausa", () => {
  it("a loja vê até que hora, e o app da pessoa também; voltar tira", async () => {
    expect((await breakAction("30")).ok).toBe(true);
    expect((await listed()).pause).toMatch(/^em pausa até \d\d:\d\d$/);
    expect((await riderBoard(joao.id, new Date())).pause).toMatch(/^em pausa até/);
    expect((await breakAction(null)).ok).toBe(true);
    expect((await listed()).pause).toBeUndefined();
    expect((await riderBoard(joao.id, new Date())).pause).toBeNull();
  });
  it("acaba sozinha na hora, e a sem hora acaba em 12 horas", async () => {
    await breakAction("15");
    expect((await listed(new Date(Date.now() + 16 * 60_000))).pause).toBeUndefined();
    await breakAction("open");
    expect((await listed()).pause).toBe("em pausa");
    expect((await listed(new Date(Date.now() + 13 * 3_600_000))).pause).toBeUndefined();
  });
  it("a loja ainda pode passar o pedido, e a resposta conta da pausa", async () => {
    await breakAction("open");
    const o = await db.order.create({
      data: { storeId: shop.store.id, userId: client.id, number: 1, status: "ACCEPTED", acceptedAt: new Date(), channel: "APP", mode: "DELIVERY", customerName: "Fulana", customerPhone: "18900000003", address: "Rua das Acácias, 20", items: [], itemCount: 1, total: 5000, subtotal: 5000, deliveryCharged: 0, payment: "PIX" } as Parameters<typeof db.order.create>[0]["data"],
    });
    me = shop.owner;
    const r = await assignCourierAction({ orderId: o.id, courierId: joaoId });
    expect(r).toMatchObject({ ok: true, message: expect.stringMatching(/João está em pausa/) });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).courierId).toBe(joaoId);
  });
  it("sem conta, sem equipe ou com opção inventada, recusa", async () => {
    expect((await breakAction("999")).ok).toBe(false);
    me = client;
    expect((await breakAction("15")).ok).toBe(false);
    me = null;
    expect((await breakAction("15")).ok).toBe(false);
    expect(await db.riderBreak.count({ where: { userId: { in: [joao.id, client.id] } } })).toBe(0);
  });
});
