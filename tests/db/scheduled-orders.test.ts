/**
 * Pedido agendado contra o banco: com a loja fechada, o pedido só entra com um horário em que ela abre.
 * Cria a própria loja e apaga tudo no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { TERMS_VERSION } from "@/lib/legal";
import { advanceOrder, createAppOrder, getTrackedOrder, trackingSnapshot } from "@/lib/orders";
import { remindDueScheduled, remindStoreIfWaiting } from "@/lib/push";
import { slotDay } from "@/lib/preferred-slot";

const mark = `ag-${randomUUID().slice(0, 8)}`;
const tomorrow = slotDay(new Date(), 1);
const weekday = new Date(`${tomorrow}T12:00:00Z`).getUTCDay();
/** aberta só amanhã, das 18h às 23h: hoje está fechada a qualquer hora em que o teste rode */
const hours = JSON.stringify({ [String(weekday)]: [["18:00", "23:00"]] });
const at = (hhmm: string) => new Date(`${tomorrow}T${hhmm}:00-03:00`);

let owner: { id: string };
let store: { id: string };
let product: { id: string };
let lead: { id: string };
let service: { id: string };
let serviceProduct: { id: string };

const place = (preferredSlot: string | null, storeId = store.id, productId = product.id, idemKey: string = randomUUID()) =>
  createAppOrder(
    {
      idemKey,
      storeId,
      lines: [{ productId, qty: 1, note: "" }],
      mode: "PICKUP",
      coupon: null,
      customer: { name: mark, phone: "18990007001", address: "", reference: "" },
      payment: "PIX",
      changeFor: null,
      preferredSlot,
    },
    null,
  );

beforeAll(async () => {
  const [food, services] = await Promise.all([
    db.category.findFirstOrThrow({ where: { slug: { notIn: ["servicos", "beleza", "pet", "outros"] }, active: true }, select: { id: true } }),
    db.category.findFirstOrThrow({ where: { slug: "servicos" }, select: { id: true } }),
  ]);
  owner = await db.user.create({ data: { name: mark, email: `${mark}@teste.local`, passwordHash: "x", role: "MERCHANT", termsVersion: TERMS_VERSION }, select: { id: true } });
  const base = { ownerId: owner.id, status: "ACTIVE" as const, address: "Rua A, 1", neighborhood: "Centro", openingHours: hours, pickupAvailable: true };
  store = await db.store.create({ data: { ...base, slug: mark, name: mark, categoryId: food.id }, select: { id: true } });
  service = await db.store.create({ data: { ...base, slug: `${mark}-s`, name: `${mark}-s`, categoryId: services.id, offersServices: true }, select: { id: true } });
  product = await db.product.create({ data: { storeId: store.id, name: "Pastel", price: 1000 }, select: { id: true } });
  lead = await db.product.create({ data: { storeId: store.id, name: "Bolo", price: 5000, leadTimeDays: 2 }, select: { id: true } });
  serviceProduct = await db.product.create({ data: { storeId: service.id, name: "Visita", price: 5000 }, select: { id: true } });
});

afterAll(async () => {
  const ids = [store?.id, service?.id].filter(Boolean) as string[];
  await db.order.deleteMany({ where: { storeId: { in: ids } } });
  await db.storeEvent.deleteMany({ where: { storeId: { in: ids } } });
  await db.product.deleteMany({ where: { storeId: { in: ids } } });
  await db.store.deleteMany({ where: { id: { in: ids } } });
  if (owner) await db.user.delete({ where: { id: owner.id } });
});

describe("criar", () => {
  it("fechada sem horário escolhido: recusa como sempre", async () => {
    await expect(place(null)).rejects.toThrow(/fechada agora/);
  });
  it("fechada com horário em que abre: entra e guarda o horário", async () => {
    const o = await place(`${tomorrow}|18:30`);
    const saved = await db.order.findUniqueOrThrow({ where: { id: o.id }, select: { preferredSlot: true, slotMinutes: true, status: true } });
    expect(saved).toEqual({ preferredSlot: `${tomorrow}|18:30`, slotMinutes: null, status: "NEW" });
    const t = await getTrackedOrder(o.id, o.token, null);
    expect(trackingSnapshot(t!).scheduledSlot).toBe(`${tomorrow}|18:30`);
  });
  it("horário em que a loja não abre, ou só o período do dia: recusa", async () => {
    await expect(place(`${tomorrow}|10:00`)).rejects.toThrow(/não atende mais nesse horário/);
    await expect(place(`${tomorrow}|EVENING`)).rejects.toThrow(/fechada agora/);
  });
  it("loja que desligou o agendamento: recusa", async () => {
    await db.store.update({ where: { id: store.id }, data: { acceptsScheduled: false } });
    try {
      await expect(place(`${tomorrow}|18:30`)).rejects.toThrow(/pedido agendado/);
    } finally {
      await db.store.update({ where: { id: store.id }, data: { acceptsScheduled: true } });
    }
  });
  it("pausada: não entra nem agendado", async () => {
    await db.store.update({ where: { id: store.id }, data: { acceptingOrders: false } });
    try {
      await expect(place(`${tomorrow}|18:30`)).rejects.toThrow(/pausou/);
    } finally {
      await db.store.update({ where: { id: store.id }, data: { acceptingOrders: true } });
    }
  });
  it("encomenda segue a regra dela (não agenda)", async () => {
    await expect(place(`${tomorrow}|18:30`, store.id, lead.id)).rejects.toThrow(/pedido agendado/);
    await expect(place(null, store.id, lead.id)).resolves.toBeTruthy();
  });
  it("loja de serviço continua com as regras da agenda dela", async () => {
    await expect(place(`${tomorrow}|18:30`, service.id, serviceProduct.id)).rejects.toThrow();
  });
});

describe("reenvio depois de a rede cair", () => {
  it("mesmo horário: o mesmo pedido; outro horário: avisa que o que chegou é o primeiro", async () => {
    const key = randomUUID();
    const a = await place(`${tomorrow}|18:30`, store.id, product.id, key);
    const same = await place(`${tomorrow}|18:30`, store.id, product.id, key);
    expect([same.id, same.changed]).toEqual([a.id, undefined]);
    const other = await place(`${tomorrow}|20:00`, store.id, product.id, key);
    expect([other.id, other.changed]).toEqual([a.id, true]);
    expect((await place(null, store.id, product.id, key)).changed).toBe(true);
    expect((await db.order.findUniqueOrThrow({ where: { id: a.id }, select: { preferredSlot: true } })).preferredSlot).toBe(`${tomorrow}|18:30`);
  });
  it("horário que já passou quando o reenvio chega: continua igual", async () => {
    const key = randomUUID();
    const a = await place(`${tomorrow}|18:30`, store.id, product.id, key);
    const past = `${slotDay(new Date(), -1)}|18:30`;
    await db.order.update({ where: { id: a.id }, data: { preferredSlot: past } });
    expect((await place(past, store.id, product.id, key)).changed).toBeFalsy();
  });
  it("entrou para agora (sem horário) e o reenvio pede um horário: avisa", async () => {
    const key = randomUUID();
    const a = await place(`${tomorrow}|18:30`, store.id, product.id, key);
    await db.order.update({ where: { id: a.id }, data: { preferredSlot: null } });
    expect((await place(`${tomorrow}|18:30`, store.id, product.id, key)).changed).toBe(true);
    // dia que já tinha passado no primeiro envio: o servidor gravou sem horário, não é mudança
    expect((await place(`${slotDay(new Date(), -1)}|18:30`, store.id, product.id, key)).changed).toBeFalsy();
  });
});

describe("lembrar a loja", () => {
  it("novo: não lembra com ela fechada; lembra quando abrir", async () => {
    const o = await place(`${tomorrow}|19:00`);
    await db.order.update({ where: { id: o.id }, data: { createdAt: new Date(Date.now() - 60 * 60_000) } });
    expect(await remindStoreIfWaiting(o.id, at("12:00"))).toBe(false);
    expect(await remindStoreIfWaiting(o.id, at("18:05"))).toBe(true);
  });
  it("aceito: lembra uma vez na hora de preparar, mesmo que já tenha lembrado do aceite", async () => {
    const o = await place(`${tomorrow}|21:00`);
    await advanceOrder(store.id, o.id, "NEW");
    await db.order.update({ where: { id: o.id }, data: { storeRemindedAt: new Date(Date.now() - 60 * 60_000) } });
    expect(await remindStoreIfWaiting(o.id, at("20:00"))).toBe(false);
    expect(await remindStoreIfWaiting(o.id, at("20:20"))).toBe(true);
    expect(await remindStoreIfWaiting(o.id, at("20:25"))).toBe(false);
  });
  it("painel aberto: acha os agendados na hora de preparar, uma vez cada", async () => {
    await db.order.deleteMany({ where: { storeId: store.id } });
    const mk = async (time: string, accept = true) => {
      const o = await place(`${tomorrow}|${time}`);
      if (accept) await advanceOrder(store.id, o.id, "NEW");
      return o.id;
    };
    const [due, , fresh, old] = [await mk("19:00"), await mk("21:00"), await mk("19:30", false), await mk("20:00")];
    // aceito e esquecido há dias: não toca hoje
    await db.order.update({ where: { id: old }, data: { preferredSlot: `${slotDay(new Date(), -3)}|20:00` } });
    const shop = { id: store.id, state: "SP" };
    const marked = async () => (await db.order.findMany({ where: { storeId: store.id, storeRemindedAt: { not: null } }, select: { id: true } })).map((o) => o.id);
    expect(await remindDueScheduled(shop, at("18:10"))).toBe(0);
    const [a, b] = await Promise.all([remindDueScheduled(shop, at("18:20")), remindDueScheduled(shop, at("18:20"))]);
    expect(a + b).toBe(1);
    expect(await marked()).toEqual([due]);
    expect(await remindDueScheduled(shop, at("18:50"))).toBe(0);
    expect(await marked()).not.toContain(fresh);
    // aceito já na hora de preparar: a loja acabou de ver, não precisa do aviso
    await db.order.update({ where: { id: fresh }, data: { status: "ACCEPTED", acceptedAt: at("18:55") } });
    expect(await remindDueScheduled(shop, at("18:56"))).toBe(0);
  });
});
