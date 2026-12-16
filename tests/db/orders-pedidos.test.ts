/**
 * Pedidos contra o banco, numa loja criada só para estes testes (o banco local é
 * compartilhado): tudo leva o prefixo "pedidos-vt" e é apagado no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { createAppOrder, type CheckoutInput } from "@/lib/orders";
import { slotDay } from "@/lib/preferred-slot";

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

describe("dia preferido", () => {
  it("'Hoje, Manhã' às 21h é recusado com o motivo; a noite de hoje entra", async () => {
    const today = slotDay(new Date());
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${today}T21:30:00-03:00`));
    try {
      await expect(createAppOrder(input({ preferredSlot: `${today}|MORNING` }), null)).rejects.toThrow(
        "Esse período de hoje já passou. Escolha outro dia ou horário.",
      );
      const ok = await createAppOrder(input({ preferredSlot: `${today}|EVENING` }), null);
      expect((await db.order.findUniqueOrThrow({ where: { id: ok.id } })).preferredSlot).toBe(`${today}|EVENING`);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("entrega ou retirada nunca muda calada", () => {
  it("loja desligou a entrega com a sacola aberta: recusa em vez de gravar sem endereço", async () => {
    await db.store.update({ where: { id: storeId }, data: { deliveryAvailable: false, deliveryFee: 0 } });
    try {
      const delivery = input({ mode: "DELIVERY", customer: { name: NAME, phone: "18990001002", address: "Rua das Flores, 123", reference: "" } });
      await expect(createAppOrder({ ...delivery, expectedTotal: 1000 }, null)).rejects.toThrow(
        "A loja não está mais fazendo entrega agora. Atualize a página e escolha outra forma de receber.",
      );
      expect(await db.order.count({ where: { storeId, customerPhone: "18990001002" } })).toBe(0);
    } finally {
      await db.store.update({ where: { id: storeId }, data: { deliveryAvailable: true, deliveryFee: 500 } });
    }
  });

  it("retirada desligada também recusa; sem escolher o modo, recusa quando a loja oferece algum", async () => {
    await db.store.update({ where: { id: storeId }, data: { pickupAvailable: false } });
    try {
      await expect(createAppOrder(input({ mode: "PICKUP" }), null)).rejects.toThrow("A loja não está mais fazendo retirada agora.");
    } finally {
      await db.store.update({ where: { id: storeId }, data: { pickupAvailable: true } });
    }
    await expect(createAppOrder(input({ mode: null }), null)).rejects.toThrow("Escolha entrega ou retirada antes de enviar.");
  });
});
