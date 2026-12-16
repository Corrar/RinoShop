/** Cliente cancelou o pedido: a loja recebe o aviso e as inscrições de acompanhamento do pedido somem. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const sent: { endpoint: string; body: string }[] = [];
vi.mock("web-push", () => {
  class WebPushError extends Error {
    statusCode = 0;
    body = "";
  }
  const sendNotification = async (sub: { endpoint: string }, body: string) => void sent.push({ endpoint: sub.endpoint, body });
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});

const { notifyCustomerCancelled } = await import("@/lib/push");

const TAG = `cancel-${randomUUID().slice(0, 8)}`;
let owner: { id: string };
let storeId: string;

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  owner = await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  storeId = (
    await db.store.create({
      data: { slug: TAG, ownerId: owner.id, categoryId: category.id, name: "Loja Cancelamento", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro" },
      select: { id: true },
    })
  ).id;
  await db.pushSubscription.create({ data: { userId: owner.id, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-loja`, p256dh: "k", auth: "a" } });
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await db.order.deleteMany({ where: { storeId } });
  await db.store.delete({ where: { id: storeId } });
  await db.user.delete({ where: { id: owner.id } });
  await db.$disconnect();
});

describe("cancelamento pelo cliente", () => {
  it("avisa a loja e apaga as inscrições de acompanhamento do pedido", async () => {
    const o = await db.order.create({
      data: {
        storeId,
        channel: "APP",
        status: "CANCELLED",
        cancelledBy: "CUSTOMER",
        number: 12,
        items: [],
        itemCount: 0,
        subtotal: 0,
        total: 0,
        customerName: "Ana",
        customerPhone: "",
      },
      select: { id: true },
    });
    await db.orderWatch.create({ data: { orderId: o.id, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-cliente`, p256dh: "k", auth: "a" } });

    await notifyCustomerCancelled(o.id);

    expect(await db.orderWatch.count({ where: { orderId: o.id } })).toBe(0);
    // o cliente não recebe aviso do próprio cancelamento; a loja recebe
    expect(sent.map((s) => s.endpoint)).toEqual([`https://fcm.googleapis.com/fcm/send/${TAG}-loja`]);
    expect(JSON.parse(sent[0].body)).toMatchObject({ title: expect.stringContaining("cancelado pelo cliente"), url: "/painel/pedidos" });
  });
});
