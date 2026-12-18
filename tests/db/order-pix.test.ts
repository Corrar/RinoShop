/** Pix da loja dentro do pedido: chave congelada no pedido, aviso do cliente e confirmação da loja. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { advanceOrder, createAppOrder, getTrackedOrder } from "@/lib/orders";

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
