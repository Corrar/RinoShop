/** Pix da loja dentro do pedido: chave congelada no pedido, aviso do cliente e confirmação da loja. */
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

const { advanceOrder, claimOrderPix, createAppOrder, getTrackedOrder, setOrderPixPaid } = await import("@/lib/orders");
const { notifyPixClaimed } = await import("@/lib/push");

const NAME = "Teste Vitest pix";
const KEY = "pix-da-loja@teste.vitraa";
const OPEN_ALL = JSON.stringify(Object.fromEntries(Array.from({ length: 7 }, (_, d) => [d, [["00:00", "00:00"]]])));

let store: { id: string; openingHours: string; acceptingOrders: boolean; pickupAvailable: boolean; pixKey: string | null };
let product: { id: string };

const order = (payment: "PIX" | "CARD" | "CASH" = "PIX") =>
  createAppOrder(
    {
      idemKey: randomUUID(),
      storeId: store.id,
      lines: [{ productId: product.id, qty: 1, note: "" }],
      mode: "PICKUP",
      coupon: null,
      customer: { name: NAME, phone: "18990000094", address: "", reference: "" },
      payment,
      changeFor: null,
      preferredSlot: null,
      professionalId: null,
    },
    null,
  );
const frozenKey = (id: string) => db.order.findUniqueOrThrow({ where: { id }, select: { pixKey: true } }).then((o) => o.pixKey);

beforeAll(async () => {
  store = await db.store.findFirstOrThrow({
    where: { slug: "cantina-da-nonna" },
    select: { id: true, openingHours: true, acceptingOrders: true, pickupAvailable: true, pixKey: true },
  });
  product = await db.product.create({ data: { storeId: store.id, name: "Teste Vitest pix bolo", price: 2550, section: "Teste" }, select: { id: true } });
  await db.store.update({ where: { id: store.id }, data: { openingHours: OPEN_ALL, acceptingOrders: true, pickupAvailable: true, pixKey: KEY } });
});

afterAll(async () => {
  await db.order.deleteMany({ where: { storeId: store.id, customerName: NAME } });
  await db.product.delete({ where: { id: product.id } });
  const { id, ...back } = store;
  await db.store.update({ where: { id }, data: back });
  await db.$disconnect();
});

describe("chave Pix congelada no pedido", () => {
  it("pedido com Pix numa loja com chave guarda a chave", async () => {
    const o = await order("PIX");
    expect(await frozenKey(o.id)).toBe(KEY);
  });

  it("cartão ou loja sem chave: sem Pix pelo app", async () => {
    expect(await frozenKey((await order("CARD")).id)).toBeNull();
    await db.store.update({ where: { id: store.id }, data: { pixKey: null } });
    try {
      expect(await frozenKey((await order("PIX")).id)).toBeNull();
    } finally {
      await db.store.update({ where: { id: store.id }, data: { pixKey: KEY } });
    }
  });

  it("a loja apagar a chave depois não muda o pedido; o código aparece depois do aceite", async () => {
    const o = await order("PIX");
    await db.store.update({ where: { id: store.id }, data: { pixKey: null } });
    try {
      const before = await getTrackedOrder(o.id, o.token, null);
      expect(before?.pix).toMatchObject({ state: "WAITING", payload: null, amount: 2550 });
      expect(before).not.toHaveProperty("pixKey");
      await advanceOrder(store.id, o.id, "NEW");
      const after = await getTrackedOrder(o.id, o.token, null);
      expect(after?.pix?.state).toBe("PAY");
      expect(after?.pix?.payload).toContain(KEY);
    } finally {
      await db.store.update({ where: { id: store.id }, data: { pixKey: KEY } });
    }
  });
});

describe("formas de pagamento que a loja aceita", () => {
  it("recusa a que a loja não aceita e não grava o pedido", async () => {
    await db.store.update({ where: { id: store.id }, data: { payments: "PIX,CASH" } });
    try {
      const before = await db.order.count({ where: { storeId: store.id, customerName: NAME } });
      await expect(order("CARD")).rejects.toThrow("Esta loja aceita Pix ou dinheiro. Escolha de novo.");
      expect(await db.order.count({ where: { storeId: store.id, customerName: NAME } })).toBe(before);
      expect((await order("CASH")).number).toBeTruthy();
    } finally {
      await db.store.update({ where: { id: store.id }, data: { payments: "PIX,CARD,CASH" } });
    }
  });
});

describe("Já paguei e Pix recebido", () => {
  it("cliente só avisa depois do aceite, uma vez, e com o link certo", async () => {
    const o = await order("PIX");
    await expect(claimOrderPix(o.id, o.token, null)).rejects.toThrow("O Pix aparece depois que a loja aceitar o pedido.");
    await advanceOrder(store.id, o.id, "NEW");
    await expect(claimOrderPix(o.id, "token-errado", null)).rejects.toThrow("Pedido não encontrado.");
    expect(await claimOrderPix(o.id, o.token, null)).toEqual({ first: true });
    const at = (await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { pixClaimedAt: true } })).pixClaimedAt;
    expect(at).not.toBeNull();
    expect(await claimOrderPix(o.id, o.token, null)).toEqual({ first: false });
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { pixClaimedAt: true } })).pixClaimedAt).toEqual(at);
    expect((await getTrackedOrder(o.id, o.token, null))?.pix?.state).toBe("CLAIMED");
  });

  it("pedido sem Pix pelo app não aceita o aviso", async () => {
    const o = await order("CARD");
    await advanceOrder(store.id, o.id, "NEW");
    await expect(claimOrderPix(o.id, o.token, null)).rejects.toThrow("Este pedido não tem Pix pelo app.");
  });

  it("só a loja do pedido confirma; e pode desfazer", async () => {
    const o = await order("PIX");
    await advanceOrder(store.id, o.id, "NEW");
    const other = await db.store.findFirstOrThrow({ where: { id: { not: store.id } }, select: { id: true } });
    await expect(setOrderPixPaid(other.id, o.id, true)).rejects.toThrow("Pedido não encontrado.");
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { paidAt: true } })).paidAt).toBeNull();
    await setOrderPixPaid(store.id, o.id, true);
    expect((await getTrackedOrder(o.id, o.token, null))?.pix).toMatchObject({ state: "PAID", payload: null });
    await expect(claimOrderPix(o.id, o.token, null)).rejects.toThrow();
    await setOrderPixPaid(store.id, o.id, false);
    expect((await getTrackedOrder(o.id, o.token, null))?.pix?.state).toBe("PAY");
  });

  it("aviso do cliente chega no celular do dono da loja", async () => {
    vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
    vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
    const { ownerId } = await db.store.findUniqueOrThrow({ where: { id: store.id }, select: { ownerId: true } });
    const endpoint = `https://fcm.googleapis.com/fcm/send/pix-${randomUUID().slice(0, 8)}`;
    await db.pushSubscription.create({ data: { userId: ownerId, endpoint, p256dh: "k", auth: "a" } });
    try {
      const o = await order("PIX");
      await notifyPixClaimed(o.id);
      const mine = sent.filter((x) => x.endpoint === endpoint);
      expect(mine).toHaveLength(1);
      expect(JSON.parse(mine[0].body)).toMatchObject({ title: expect.stringContaining("Cliente avisou que pagou"), url: expect.stringMatching(/^\/painel\/pedidos\?pedido=\w+$/) });
    } finally {
      vi.unstubAllEnvs();
      await db.pushSubscription.deleteMany({ where: { endpoint } });
    }
  });
});
