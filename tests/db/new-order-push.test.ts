/** Pedido novo: o aviso do lojista traz os itens (com sabor e observação) e abre o pedido certo. */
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

const { notifyNewOrder } = await import("@/lib/push");

const TAG = `novo-${randomUUID().slice(0, 8)}`;
let owner: { id: string };
let storeId: string;

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  owner = await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  storeId = (
    await db.store.create({
      data: { slug: TAG, ownerId: owner.id, categoryId: category.id, name: "Pastelaria Teste", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro" },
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

describe("aviso de pedido novo", () => {
  it("lista os itens com o sabor e abre o pedido no painel", async () => {
    const o = await db.order.create({
      data: {
        storeId,
        channel: "APP",
        status: "NEW",
        number: 7,
        mode: "PICKUP",
        items: [
          { productId: "p1", name: "Crepes no palito", qty: 2, unitPrice: 1400, note: "Sabor: frango", options: [] },
          { productId: "p2", name: "Batata frita", qty: 1, unitPrice: 2000, note: "", options: [{ id: "c", group: "Adicionais", name: "Cheddar", price: 0 }] },
        ],
        itemCount: 3,
        subtotal: 4800,
        total: 4800,
        customerName: "Ana",
        customerPhone: "",
      },
      select: { id: true },
    });
    await notifyNewOrder(o.id);
    const mine = sent.filter((x) => x.endpoint.includes(TAG));
    expect(mine).toHaveLength(1);
    const msg = JSON.parse(mine[0].body) as { title: string; body: string; url: string };
    expect(msg.title).toContain("Pedido novo #0007");
    expect(msg.body).toContain("2× Crepes no palito (Sabor: frango) · 1× Batata frita (Cheddar)");
    expect(msg.url).toBe(`/painel/pedidos?pedido=${o.id}`);
  });
});
