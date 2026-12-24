/**
 * Loja de Três Lagoas (MS) contra o banco: abre e fecha no relógio de lá, 1 hora atrás de Brasília.
 * Cria as próprias lojas e apaga tudo no fim. O relógio do teste é fixo.
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { calendarOrders } from "@/lib/calendar-feed-server";
import { getCartPreview } from "@/lib/cart-preview";
import { db } from "@/lib/db";
import { TERMS_VERSION } from "@/lib/legal";
import { advanceOrder, createAppOrder, getBoardOrder, getTrackedOrder, getUserOrders, trackingSnapshot } from "@/lib/orders";
import { remindStoreIfWaiting } from "@/lib/push";
import { awardStamp } from "@/lib/loyalty-server";
import { getDailySeries, getOrderInsights } from "@/lib/queries/merchant";
import { clearPublicCache } from "@/lib/public-cache";
import { getAllStoreCards } from "@/lib/queries/public";

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => ({ value: "tres-lagoas" }) }) }));

const mark = `fz-${randomUUID().slice(0, 8)}`;
const every = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [["08:00", "18:00"]]])));
/** hora de Brasília numa quarta-feira futura; em MS é uma hora a menos */
const br = (hhmm: string, day = "2027-06-16") => new Date(`${day}T${hhmm}:00-03:00`);
const clock = (d: Date) => vi.useFakeTimers({ now: d, toFake: ["Date"] });

let owner: { id: string };
const stores: Record<"MS" | "SP", { id: string; product: string }> = {} as never;

const place = (uf: "MS" | "SP", preferredSlot: string | null = null, userId: string | null = null) =>
  createAppOrder(
    {
      idemKey: randomUUID(),
      storeId: stores[uf].id,
      lines: [{ productId: stores[uf].product, qty: 1, note: "" }],
      mode: "PICKUP",
      coupon: null,
      customer: { name: mark, phone: "67990007001", address: "", reference: "" },
      payment: "PIX",
      changeFor: null,
      preferredSlot,
    },
    userId,
  );

beforeAll(async () => {
  const food = await db.category.findFirstOrThrow({ where: { slug: { notIn: ["servicos", "beleza", "pet", "outros"] }, active: true }, select: { id: true } });
  owner = await db.user.create({ data: { name: mark, email: `${mark}@teste.local`, passwordHash: "x", role: "MERCHANT", termsVersion: TERMS_VERSION }, select: { id: true } });
  for (const [uf, city] of [["MS", "Três Lagoas"], ["SP", "Rinópolis"]] as const) {
    const s = await db.store.create({
      data: { ownerId: owner.id, status: "ACTIVE", address: "Rua A, 1", neighborhood: "Centro", city, state: uf, openingHours: every, pickupAvailable: true, slug: `${mark}-${uf.toLowerCase()}`, name: `${mark}-${uf}`, categoryId: food.id },
      select: { id: true },
    });
    const p = await db.product.create({ data: { storeId: s.id, name: "Pastel", price: 1000 }, select: { id: true } });
    stores[uf] = { id: s.id, product: p.id };
  }
});

afterEach(() => vi.useRealTimers());

afterAll(async () => {
  const ids = Object.values(stores).map((s) => s.id);
  await db.order.deleteMany({ where: { storeId: { in: ids } } });
  await db.storeEvent.deleteMany({ where: { storeId: { in: ids } } });
  await db.product.deleteMany({ where: { storeId: { in: ids } } });
  await db.store.deleteMany({ where: { id: { in: ids } } });
  if (owner) await db.user.delete({ where: { id: owner.id } });
});

describe("pedido na loja de MS", () => {
  it("18:30 em Brasília: a de SP já fechou, a de MS ainda atende (17:30 lá)", async () => {
    clock(br("18:30"));
    await expect(place("SP")).rejects.toThrow(/fechada agora/);
    await expect(place("MS")).resolves.toBeTruthy();
  });
  it("08:30 em Brasília: a de SP abriu, a de MS ainda não (07:30 lá)", async () => {
    clock(br("08:30"));
    await expect(place("SP")).resolves.toBeTruthy();
    await expect(place("MS")).rejects.toThrow(/fechada agora/);
  });
  it("agendado para 09:00: guarda a hora de lá e lembra a loja 45 min antes, no relógio dela", async () => {
    clock(br("08:30"));
    const o = await place("MS", "2027-06-16|09:00");
    const t = await getTrackedOrder(o.id, o.token, null);
    expect(trackingSnapshot(t!)).toMatchObject({ scheduledSlot: "2027-06-16|09:00", tz: "America/Campo_Grande" });
    const board = await getBoardOrder(stores.MS.id, o.id);
    expect(board).toMatchObject({ tz: "America/Campo_Grande" });
    expect(board).not.toHaveProperty("store");
    await advanceOrder(stores.MS.id, o.id, "NEW");
    // 09:00 em MS = 10:00 em Brasília
    expect(await remindStoreIfWaiting(o.id, br("09:10"))).toBe(false);
    expect(await remindStoreIfWaiting(o.id, br("09:20"))).toBe(true);
    expect((await calendarOrders(stores.MS.id, br("08:30"), "America/Campo_Grande")).find((c) => c.id === o.id)?.tz).toBe("America/Campo_Grande");
  });
  it("histórico do cliente, prévia da sacola e relatório levam o fuso da loja", async () => {
    clock(br("15:20"));
    // os pedidos dos testes acima têm a hora real do banco: compara com o que já havia
    const hours = async () => (await getOrderInsights(stores.MS.id, null, "America/Campo_Grande")).byHour;
    const before = await hours();
    const o = await place("MS", null, owner.id);
    await db.order.update({ where: { id: o.id }, data: { createdAt: br("15:20") } });
    expect((await getUserOrders(owner.id)).find((x) => x.id === o.id)?.tz).toBe("America/Campo_Grande");
    expect((await getCartPreview(stores.MS.id, [{ productId: stores.MS.product, qty: 1, options: [] }]))?.store.tz).toBe("America/Campo_Grande");
    const after = await hours();
    expect(after[14] - before[14]).toBe(1);
    expect(after[15] - before[15]).toBe(0);
  });
  it("cartão fidelidade: 1 selo por dia no relógio de lá, também guardando pedido fora de ordem", async () => {
    const customer = await db.user.create({ data: { name: mark, email: `${mark}-selo@teste.local`, passwordHash: "x" }, select: { id: true } });
    const storeId = stores.MS.id;
    let n = 9000;
    const done = async (iso: string) =>
      (await db.order.create({
        data: { storeId, channel: "APP", status: "COMPLETED", number: ++n, userId: customer.id, items: [], itemCount: 0, subtotal: 1000, total: 1000, customerName: mark, customerPhone: "", completedAt: new Date(`${iso}-04:00`) },
        select: { id: true },
      })).id;
    const stamped = async (iso: string) => (await awardStamp(await done(iso)))?.stamped;
    try {
      await db.store.update({ where: { id: storeId }, data: { loyaltyEnabled: true } });
      expect(await stamped("2027-06-18T23:20:00")).toBe(true);
      expect(await stamped("2027-06-19T20:00:00")).toBe(true);
      expect(await stamped("2027-06-19T23:20:00")).toBe(false);
      // pedido antigo guardado depois: 22:10 do dia 18 é o mesmo dia do selo das 23:20
      expect(await stamped("2027-06-18T22:10:00")).toBe(false);
      expect(await stamped("2027-06-17T23:30:00")).toBe(true);
    } finally {
      await db.order.deleteMany({ where: { userId: customer.id } });
      await db.user.delete({ where: { id: customer.id } });
      await db.store.update({ where: { id: storeId }, data: { loyaltyEnabled: false } });
    }
  });
  it("gráfico por dia do painel: visita das 23:30 conta no dia de lá", async () => {
    clock(br("12:00"));
    await db.storeEvent.create({ data: { storeId: stores.MS.id, type: "VIEW", source: "DIRECT", createdAt: new Date("2027-06-15T23:30:00-04:00") } });
    const day = async (tz: "America/Campo_Grande" | "America/Sao_Paulo") => (await getDailySeries(stores.MS.id, 7, tz)).filter((p) => p.views).map((p) => p.day);
    expect(await day("America/Campo_Grande")).toEqual(["2027-06-15"]);
    expect(await day("America/Sao_Paulo")).toEqual(["2027-06-16"]);
  });
  it("cartão da vitrine: aberta no relógio de lá", async () => {
    clock(br("18:30"));
    clearPublicCache();
    expect((await getAllStoreCards()).find((c) => c.id === stores.MS.id)?.open).toBe(true);
    clock(br("08:30"));
    clearPublicCache();
    expect((await getAllStoreCards()).find((c) => c.id === stores.MS.id)?.open).toBe(false);
  });
});
