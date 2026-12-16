/**
 * Pedidos contra o banco, numa loja criada só para estes testes (o banco local é
 * compartilhado): tudo leva o prefixo "pedidos-vt" e é apagado no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { createAppOrder, type CheckoutInput } from "@/lib/orders";

const TAG = `pedidos-vt-${randomUUID().slice(0, 8)}`;
const NAME = "Pedidos Vitest";

let ownerId = "";
let storeId = "";
let productA = "";

const input = (over: Partial<CheckoutInput> = {}): CheckoutInput => ({
  idemKey: randomUUID(),
  storeId,
  lines: [{ productId: productA, qty: 1, note: "" }],
  mode: "PICKUP",
  coupon: null,
  customer: { name: NAME, phone: "18990001000", address: "", reference: "" },
  payment: "PIX",
  changeFor: null,
  ...over,
});

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  const owner = await db.user.create({ data: { name: NAME, email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } });
  ownerId = owner.id;
  const store = await db.store.create({
    data: { slug: TAG, ownerId, categoryId: category.id, name: "Pedidos Vitest", deliveryAvailable: true, pickupAvailable: true, deliveryFee: 500 },
  });
  storeId = store.id;
  productA = (await db.product.create({ data: { storeId, name: "Bolo A", price: 1000 }, select: { id: true } })).id;
});

afterAll(async () => {
  if (storeId) {
    await db.order.deleteMany({ where: { storeId } });
    await db.coupon.deleteMany({ where: { storeId } });
    await db.storeEvent.deleteMany({ where: { storeId } });
    await db.product.deleteMany({ where: { storeId } });
    await db.store.delete({ where: { id: storeId } }).catch(() => {});
  }
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("endereço de entrega", () => {
  it("endereço sem rua (', s/n, s/n') é recusado; com rua entra", async () => {
    const lixo = input({ mode: "DELIVERY", customer: { name: NAME, phone: "18990001001", address: ", s/n, s/n — Centro", reference: "" } });
    await expect(createAppOrder(lixo, null)).rejects.toThrow("Informe a rua do endereço de entrega.");
    const ok = await createAppOrder(
      input({ mode: "DELIVERY", customer: { name: NAME, phone: "18990001001", address: "Rua das Flores, 123", reference: "" } }),
      null,
    );
    expect((await db.order.findUniqueOrThrow({ where: { id: ok.id } })).address).toBe("Rua das Flores, 123");
  });
});
