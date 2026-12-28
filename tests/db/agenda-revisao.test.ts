/**
 * Revisão da agenda: corridas na mesma vaga, cancelar um horário aceito devolvendo tudo uma vez só, fuso de MS e o
 * que se perdia nos lembretes. Loja própria, apagada no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { slotDay } from "@/lib/preferred-slot";

const push = vi.hoisted(() => ({ sent: [] as { title: string }[] }));
vi.mock("web-push", () => {
  class WebPushError extends Error {
    statusCode = 0;
    body = "";
  }
  return { default: { sendNotification: async (_s: unknown, body: string) => void push.sent.push(JSON.parse(body)), generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<typeof import("@/lib/email")>()), emailEnabled: () => true, sendEmail: async () => true }));

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: () => undefined }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/rate-limit", async (orig) => ({ ...(await orig<typeof import("@/lib/rate-limit")>()), rateLimit: async () => ({ ok: true, remaining: 1, retryAfterSec: 1 }) }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), requireMerchant: async () => ({ store: await db.store.findUniqueOrThrow({ where: { slug: TAG } }) }) }));

const { addBlock, removeBlock } = await import("@/lib/agenda-blocks");
const { cancelOrderByCustomer, createAppOrder, getTrackedOrder } = await import("@/lib/orders");
const { moveOptions, moveSlot } = await import("@/lib/slot-move");
const { remindStoreIfWaiting } = await import("@/lib/push");
const { returnsDue } = await import("@/lib/return-reminder");
const { remindCustomerSlot } = await import("@/lib/slot-reminder");

const { updateStore } = await import("@/app/painel/loja/actions");

const TAG = `revisao-${randomUUID().slice(0, 8)}`;
const EVERY = [0, 1, 2, 3, 4, 5, 6];
const HOURS = JSON.stringify(Object.fromEntries(EVERY.map((d) => [d, [["00:00", "00:00"]]])));
const DAY = slotDay(new Date(), 5);
const auto = { mode: "TIME", step: 30, pros: [], auto: true, changeHours: 12 };
let ownerId = "";
let anaId = "";
let storeId = "";
let productId = "";

const bag = (preferredSlot: string, o: { phone?: string; coupon?: string | null; pro?: string | null } = {}) => ({
  idemKey: randomUUID(),
  storeId,
  lines: [{ productId, qty: 1, note: "" }],
  mode: "PICKUP" as const,
  coupon: o.coupon ?? null,
  customer: { name: "Maria", phone: o.phone ?? "18990000000", address: "", reference: "" },
  payment: "CASH" as const,
  changeFor: null,
  preferredSlot,
  professionalId: o.pro ?? null,
});
const book = (slot: string, o: Parameters<typeof bag>[1] = {}, userId: string | null = null) => createAppOrder(bag(slot, o), userId);
const move = (o: { id: string; token: string }, slot: string) => moveSlot({ orderId: o.id, token: o.token, viewerId: null, slot, professionalId: null });
const row = (id: string) => db.order.findUniqueOrThrow({ where: { id } });
const ok = (r: PromiseSettledResult<unknown>[]) => r.filter((x) => x.status === "fulfilled").length;

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  const category = await db.category.findUniqueOrThrow({ where: { slug: "beleza" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  anaId = (await db.user.create({ data: { name: "Maria", email: `${TAG}-m@teste.local`, passwordHash: "x" }, select: { id: true } })).id;
  storeId = (
    await db.store.create({
      data: { slug: TAG, ownerId, categoryId: category.id, name: "Studio Exemplo", pickupAvailable: true, offersServices: true, openingHours: HOURS, state: "SP" },
      select: { id: true },
    })
  ).id;
  productId = (await db.product.create({ data: { storeId, name: "Manicure", price: 4000, durationMin: 60, returnDays: 20 }, select: { id: true } })).id;
});
beforeEach(() => db.store.update({ where: { id: storeId }, data: { booking: auto, state: "SP" } }));
afterEach(async () => {
  push.sent.length = 0;
  await db.order.deleteMany({ where: { storeId } });
  await db.agendaBlock.deleteMany({ where: { storeId } });
  await db.coupon.deleteMany({ where: { storeId } });
  await db.product.update({ where: { id: productId }, data: { stock: null, available: true } });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.storeEvent.deleteMany({ where: { storeId } });
  await db.product.deleteMany({ where: { storeId } });
  await db.store.delete({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: { in: [ownerId, anaId] } } });
  await db.$disconnect();
});

describe("corridas na agenda", () => {
  it("um marca e outro remarca para a mesma hora: só um fica com ela", async () => {
    for (const hour of ["09", "12", "15"]) {
      const a = await book(`${DAY}|0${Number(hour) % 9}:00`, { phone: "18990000001" });
      const r = await Promise.allSettled([move(a, `${DAY}|${hour}:00`), book(`${DAY}|${hour}:30`, { phone: "18990000002" })]);
      expect(ok(r)).toBe(1);
      await db.order.deleteMany({ where: { storeId } });
    }
  });
  it("seis envios juntos da mesma pessoa: cinco entram", async () => {
    const r = await Promise.allSettled(["01", "03", "05", "07", "09", "11"].map((h) => book(`${DAY}|${h}:00`)));
    expect(ok(r)).toBe(5);
  });
  it("bloquear e marcar juntos: ou respeita o bloqueio, ou aparece na lista dele", async () => {
    for (let i = 0; i < 4; i++) {
      const slot = `${DAY}|0${i + 1}:00`;
      const start = (i + 1) * 60;
      const [b, o] = await Promise.allSettled([addBlock(storeId, { day: DAY, endDay: DAY, start, end: start + 60, proId: null, note: "" }), book(slot)]);
      if (b.status === "rejected") throw b.reason;
      expect(b.value.conflicts).toHaveLength(o.status === "fulfilled" ? 1 : 0);
      await db.order.deleteMany({ where: { storeId } });
      await db.agendaBlock.deleteMany({ where: { storeId } });
    }
  });
});

describe("cancelar um horário já aceito", () => {
  it("devolve estoque e cupom uma vez só, mesmo com três toques", async () => {
    await db.product.update({ where: { id: productId }, data: { stock: 1 } });
    const c = await db.coupon.create({ data: { storeId, code: "VOLTA10", title: "Volta", discountType: "PERCENT", discountValue: 10, endsAt: new Date(Date.now() + 86_400_000 * 30) }, select: { id: true } });
    const o = await book(`${DAY}|09:00`, { coupon: "VOLTA10" }, anaId);
    expect(o.status).toBe("ACCEPTED");
    expect((await db.product.findUniqueOrThrow({ where: { id: productId } })).stock).toBe(0);
    expect((await db.coupon.findUniqueOrThrow({ where: { id: c.id } })).uses).toBe(1);
    const r = await Promise.allSettled([1, 2, 3].map(() => cancelOrderByCustomer(o.id, o.token, null)));
    expect(ok(r)).toBe(1);
    expect(await db.product.findUniqueOrThrow({ where: { id: productId } })).toMatchObject({ stock: 1, available: true });
    expect((await db.coupon.findUniqueOrThrow({ where: { id: c.id } })).uses).toBe(0);
  });
  it("cancelar e remarcar juntos: um dos dois vale, e o cancelado não volta", async () => {
    for (let i = 0; i < 4; i++) {
      const o = await book(`${DAY}|09:00`);
      const [c, m] = await Promise.allSettled([cancelOrderByCustomer(o.id, o.token, null), move(o, `${DAY}|14:00`)]);
      expect([c.status, m.status]).toContain("fulfilled");
      const now = await row(o.id);
      expect(now.status).toBe(c.status === "fulfilled" ? "CANCELLED" : "ACCEPTED");
      await db.order.deleteMany({ where: { storeId } });
    }
  });
});

describe("loja de MS", () => {
  it("prazo e lembrete contam pelo relógio de lá (uma hora depois de SP)", async () => {
    await db.store.update({ where: { id: storeId }, data: { state: "MS" } });
    const o = await book(`${DAY}|15:00`);
    const at = new Date(`${DAY}T15:00:00-04:00`).getTime();
    expect((await getTrackedOrder(o.id, o.token, null))?.change?.until).toBe(new Date(at - 12 * 3_600_000).toISOString());
    await expect(moveOptions({ orderId: o.id, token: o.token, viewerId: null }, new Date(at - 12 * 3_600_000 + 1000))).rejects.toThrow("até 12 horas antes");
    await db.orderWatch.create({ data: { orderId: o.id, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}`, p256dh: "k", auth: "a" } });
    expect(await remindCustomerSlot(o.id, new Date(at - 24 * 3_600_000 - 1000))).toBe(false);
    expect(await remindCustomerSlot(o.id, new Date(at - 24 * 3_600_000))).toBe(true);
    expect(push.sent[0].title).toBe("Amanhã às 15:00 · Studio Exemplo");
  });
});

describe("horário remarcado que espera a loja", () => {
  it("lembrar a loja não zera há quanto tempo o cliente espera", async () => {
    await db.store.update({ where: { id: storeId }, data: { booking: { ...auto, auto: false } } });
    const o = await book(`${DAY}|09:00`);
    await db.order.update({ where: { id: o.id }, data: { status: "ACCEPTED", acceptedAt: new Date() } });
    expect((await move(o, `${DAY}|14:00`)).status).toBe("NEW");
    const moved = new Date(Date.now() - 20 * 60_000);
    await db.order.update({ where: { id: o.id }, data: { createdAt: new Date(Date.now() - 86_400_000), updatedAt: moved } });
    expect(await remindStoreIfWaiting(o.id)).toBe(true);
    const now = await row(o.id);
    expect(now.storeRemindedAt).not.toBeNull();
    // muda só o bastante para a tela do cliente saber que a loja foi lembrada
    expect(now.updatedAt.getTime() - moved.getTime()).toBe(1);
  });
});

describe("hora de voltar", () => {
  it("dois atendimentos concluídos fora da ordem do pedido: o último ainda lembra", async () => {
    const days = (n: number) => new Date(Date.now() - n * 86_400_000);
    const done = async (n: number, createdAt: Date, completedAt: Date) =>
      (
        await db.order.create({
          data: {
            storeId, channel: "APP", number: n, status: "COMPLETED", mode: "PICKUP", createdAt, completedAt, items: [], itemCount: 1, subtotal: 4000, total: 4000, customerName: "Maria", customerPhone: "18990000000",
            lines: { create: [{ productId, name: "Manicure", qty: 1, unitPrice: 4000 }] },
          },
          select: { id: true },
        })
      ).id;
    // marcou o de longe primeiro; o encaixe veio depois e aconteceu antes
    const last = await done(1, days(40), days(21));
    await done(2, days(35), days(30));
    expect((await returnsDue(storeId)).map((r) => r.orderId)).toEqual([last]);
  });
});

describe("férias de uma profissional", () => {
  it("tirar e cadastrar de novo na mesma tela não solta as férias dela", async () => {
    const ana = { id: "ana", name: "Ana", days: EVERY };
    await db.store.update({ where: { id: storeId }, data: { booking: { ...auto, pros: [ana] } } });
    await addBlock(storeId, { day: DAY, endDay: DAY, start: 0, end: 1440, proId: "ana", note: "Férias" });
    await expect(book(`${DAY}|09:00`, { pro: "ana" })).rejects.toThrow();
    const { categoryId } = await db.store.findUniqueOrThrow({ where: { id: storeId } });
    const f = new FormData();
    const sent = { categoryId, name: "Studio Exemplo", brandColor: "#112233", whatsapp: "18990000000", address: "Rua A, 1", neighborhood: "Centro", priceLevel: "2", tags: "", description: "", tagline: "", pickupAvailable: "on", offersServices: "on", openingHours: HOURS };
    for (const [k, v] of Object.entries(sent)) f.set(k, v);
    f.set("booking", JSON.stringify({ ...auto, pros: [{ ...ana, id: "p-novo", name: "ana " }] }));
    expect(await updateStore(null as never, f)).toMatchObject({ ok: true });
    await expect(book(`${DAY}|09:00`)).rejects.toThrow();
    expect((await db.store.findUniqueOrThrow({ where: { id: storeId } })).booking).toMatchObject({ pros: [{ id: "ana", name: "ana" }] });
  });
});

describe("quem pode mexer e loja que mudou de ideia", () => {
  it("sem link, link de outro pedido ou outra conta: não vê horários, não troca e não cancela", async () => {
    const o = await book(`${DAY}|09:00`, {}, anaId);
    const other = await book(`${DAY}|11:00`, { phone: "18990000003" });
    for (const [token, viewerId] of [[null, null], ["", null], [other.token, null], [null, ownerId]] as const) {
      await expect(moveOptions({ orderId: o.id, token, viewerId })).rejects.toThrow();
      await expect(moveSlot({ orderId: o.id, token, viewerId, slot: `${DAY}|14:00`, professionalId: null })).rejects.toThrow();
      await expect(cancelOrderByCustomer(o.id, token as string, viewerId)).rejects.toThrow();
      expect(await getTrackedOrder(o.id, token as string, viewerId)).toBeNull();
    }
    expect(await row(o.id)).toMatchObject({ status: "ACCEPTED", preferredSlot: `${DAY}|09:00`, slotMoves: 0 });
    // a conta dona do pedido pode, sem o link
    expect((await moveOptions({ orderId: o.id, token: null, viewerId: anaId })).auto).toBe(true);
  });
  it("a folga de uma loja não sai pela mão de outra", async () => {
    const { id } = await addBlock(storeId, { day: DAY, endDay: DAY, start: 0, end: 1440, proId: null, note: "" });
    expect(await removeBlock("outra-loja", id)).toBe(false);
    expect(await db.agendaBlock.count({ where: { id } })).toBe(1);
  });
  it("loja que não ligou nada: espera o aceite, e depois de aceito só falando com ela", async () => {
    await db.store.update({ where: { id: storeId }, data: { booking: { mode: "TIME", step: 30, pros: [] } } });
    const o = await book(`${DAY}|09:00`);
    expect(o.status).toBe("NEW");
    await db.order.update({ where: { id: o.id }, data: { status: "ACCEPTED", acceptedAt: new Date() } });
    expect((await getTrackedOrder(o.id, o.token, null))?.change ?? null).toBeNull();
    await expect(move(o, `${DAY}|14:00`)).rejects.toThrow("fale com a loja");
    await expect(cancelOrderByCustomer(o.id, o.token, null)).rejects.toThrow();
  });
  it("a loja desligou tudo com a página do cliente aberta: vale o que está ligado agora", async () => {
    const o = await book(`${DAY}|09:00`);
    await db.store.update({ where: { id: storeId }, data: { booking: { ...auto, auto: false } } });
    expect((await book(`${DAY}|11:00`, { phone: "18990000003" })).status).toBe("NEW");
    expect((await moveOptions({ orderId: o.id, token: o.token, viewerId: null })).auto).toBe(false);
    await db.store.update({ where: { id: storeId }, data: { booking: {} } });
    await expect(move(o, `${DAY}|14:00`)).rejects.toThrow("fale com a loja");
    expect((await row(o.id)).status).toBe("ACCEPTED");
  });
});
