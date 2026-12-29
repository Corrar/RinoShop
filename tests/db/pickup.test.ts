/** Coleta: "cheguei na loja" avisa a loja, e "pronto para buscar" avisa quem entrega. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { Shop } from "./courier-day-kit";
import { courierWorld, type TestUser } from "./courier-fixtures";

let me: TestUser | null = null;
const pushes: { to: string; title: string; body: string; url?: string }[] = [];
const jobs: Promise<unknown>[] = [];
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void jobs.push(Promise.resolve().then(fn)) }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), getCurrentUser: async () => me }));
vi.mock("web-push", async (orig) => {
  const real = await orig<typeof import("web-push")>();
  const sendNotification = async (sub: { endpoint: string }, body: string) => void pushes.push({ to: sub.endpoint.split("/").pop()!, ...JSON.parse(body) });
  return { ...real, default: { ...(real as unknown as { default: object }).default, sendNotification }, sendNotification };
});
const staff = await import("@/lib/staff");
const { acceptDelivery } = await import("@/lib/courier/offer");
const { arrivedAtStoreAction } = await import("@/app/motoboy/offer-actions");
const { packedAction } = await import("@/app/painel/pedidos/actions");
const { getBoardOrder } = await import("@/lib/orders");

const w = courierWorld(`coleta-${randomUUID().slice(0, 8)}`);
let shop: Shop, joao: TestUser, ze: TestUser, joaoId = "", zeId = "", number = 0;
const join = async (u: TestUser) => {
  const { id, token } = await staff.inviteStaff(shop.store.id, u.name, "COURIER");
  await staff.acceptInvite(token, u.id);
  return id;
};
const order = async (more: Record<string, unknown> = {}, accept = true) => {
  const o = await db.order.create({
    data: { storeId: shop.store.id, number: ++number, status: "ACCEPTED", acceptedAt: new Date(), channel: "APP", mode: "DELIVERY", customerName: "Fulana Teste", customerPhone: "18900000003", address: "Rua das Acácias, 20", items: [], itemCount: 1, total: 5_000, subtotal: 5_000, ...more } as Parameters<typeof db.order.create>[0]["data"],
  });
  await staff.assignCourier(shop.store.id, o.id, joaoId);
  if (accept) await acceptDelivery(joao.id, o.id);
  return o;
};
const settle = async () => void (await Promise.all(jobs.splice(0)));
const ask = async (orderId: string, id = joaoId) => (await staff.courierDeliveries(id, shop.store.id)).open.find((d) => d.id === orderId)?.ask;
const seen = async (orderId: string) => (await getBoardOrder(shop.store.id, orderId))!.offer;
const stamp = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id } })).updatedAt.getTime();

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  shop = await w.store();
  [joao, ze] = [await w.user("João"), await w.user("Zé")];
  [joaoId, zeId] = [await join(joao), await join(ze)];
  await db.pushSubscription.createMany({ data: [shop.owner, joao, ze].map((u) => ({ userId: u.id, endpoint: `https://fcm.googleapis.com/fcm/send/${u.id}`, p256dh: "p", auth: "a" })) });
});
beforeEach(async () => {
  await settle();
  pushes.length = 0;
  me = joao;
  await db.order.deleteMany({ where: { storeId: shop.store.id } });
});
afterAll(async () => {
  await settle();
  await w.clean();
});

describe("cheguei na loja", () => {
  it("vale para todos os pedidos aceitos que a pessoa busca ali, avisa uma vez e atualiza o quadro", async () => {
    const [a, b, c] = [await order(), await order(), await order({}, false)];
    const before = await stamp(b.id);
    expect((await arrivedAtStoreAction(a.id)).ok).toBe(true);
    expect((await arrivedAtStoreAction(b.id)).ok).toBe(true);
    await settle();
    expect(pushes.map((p) => [p.to, p.title])).toEqual([[shop.owner.id, "João chegou para buscar"]]);
    expect([(await ask(a.id))?.arrived, (await ask(b.id))?.arrived, (await ask(c.id))?.arrived]).toEqual([true, true, undefined]);
    expect((await seen(a.id))?.arrived).toBe(true);
    expect(await stamp(b.id)).toBeGreaterThan(before);
  });
  it("outra pessoa, pedido que já saiu ou sem conta: recusa e ninguém é avisado", async () => {
    const o = await order(), gone = await order({ status: "READY", readyAt: new Date() });
    expect((await arrivedAtStoreAction(gone.id)).ok).toBe(false);
    me = ze;
    expect((await arrivedAtStoreAction(o.id)).ok).toBe(false);
    me = null;
    expect((await arrivedAtStoreAction(o.id)).ok).toBe(false);
    await settle();
    expect(pushes).toEqual([]);
  });
  it("a loja trocou a pessoa: a chegada da anterior não vale, mas o pedido continua pronto", async () => {
    const o = await order();
    await arrivedAtStoreAction(o.id);
    me = shop.owner;
    await packedAction({ orderId: o.id, packed: true });
    await staff.assignCourier(shop.store.id, o.id, zeId);
    expect(await ask(o.id, zeId)).toMatchObject({ accepted: false, packed: true });
    expect((await ask(o.id, zeId))?.arrived).toBeUndefined();
  });
});

describe("pronto para buscar", () => {
  it("avisa quem entrega uma vez; desfazer não avisa", async () => {
    const o = await order();
    me = shop.owner;
    expect((await packedAction({ orderId: o.id, packed: true })).ok).toBe(true);
    await packedAction({ orderId: o.id, packed: true });
    await settle();
    expect(pushes).toHaveLength(1);
    expect(pushes[0]).toMatchObject({ to: joao.id, title: expect.stringMatching(/^Pronto para buscar #/), url: `/motoboy/entregas?pedido=${o.id}` });
    expect(pushes[0].body).not.toMatch(/Fulana|Acácias/);
    expect((await ask(o.id))?.packed).toBe(true);
    expect((await seen(o.id))?.packed).toBe(true);
    await packedAction({ orderId: o.id, packed: false });
    await settle();
    expect(pushes).toHaveLength(1);
    expect((await ask(o.id))?.packed).toBeUndefined();
  });
  it("só a loja do pedido, e só enquanto ele não saiu", async () => {
    const o = await order(), gone = await order({ status: "READY", readyAt: new Date() });
    expect((await packedAction({ orderId: o.id, packed: true })).ok).toBe(false);
    me = shop.owner;
    expect((await packedAction({ orderId: gone.id, packed: true })).ok).toBe(false);
    expect((await ask(gone.id))?.packed).toBeUndefined();
  });
});
