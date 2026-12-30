/** Lembrete das consultas do pacote para quem comprou: texto neutro em saúde, uma vez só, e só enquanto a consulta é dele. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const push = vi.hoisted(() => ({ sent: [] as { title: string; body: string; url: string; tag: string }[], code: 0 }));
vi.mock("web-push", () => {
  class WebPushError extends Error {
    body = "";
    constructor(public statusCode = 503) {
      super();
    }
  }
  const sendNotification = async (_s: unknown, body: string) => {
    if (push.code) throw new WebPushError(push.code);
    push.sent.push(JSON.parse(body));
  };
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});
const mail = vi.hoisted(() => ({ sent: [] as string[] }));
vi.mock("@/lib/email", async (orig) => ({ ...(await orig<object>()), emailEnabled: () => true, sendEmail: async (...a: unknown[]) => Boolean(mail.sent.push(JSON.stringify(a))) }));

const { handleVisitMessage, isVisitMessage, queueDueVisits, visitMessage, visitsBooked } = await import("@/lib/pack-reminder");
const { planKind } = await import("@/lib/clients/plan-mark");
const { sendReturnReminders } = await import("@/lib/return-reminder");
const { readReminder, signReminder } = await import("@/lib/scheduled-queue");

const TAG = `lembra-pacote-${randomUUID().slice(0, 8)}`;
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00-03:00`);
const SLOT = "2027-03-12|15:00";
const EVE = at("2027-03-11", "15:01");
const queue = () => {
  const sent: { id: string; delay: number }[] = [];
  return { sent, send: async (id: string, delay: number) => void sent.push({ id, delay }) };
};
let ownerId = "";
let nina = "";
let nutri = "";
let barber = "";
let n = 0;

async function pack({ storeId = nutri, watched = true, order = {}, kind }: { storeId?: string; watched?: boolean; order?: object; kind?: string } = {}) {
  const clientId = (await db.storeClient.create({ data: { id: randomUUID(), storeId, name: "Nina Rocha", data: "" } })).id;
  const orderId = (
    await db.order.create({
      data: {
        storeId, clientId, userId: nina, channel: "APP", number: ++n, status: "COMPLETED", completedAt: at("2027-02-12", "16:00"), preferredSlot: "2027-02-12|15:00", slotMinutes: 60, mode: "PICKUP",
        items: [{ productId: "p", name: "Acompanhamento nutricional", qty: 1, unitPrice: 1, note: "", options: [] }], itemCount: 1, subtotal: 1, total: 1, customerName: "Nina", customerPhone: "", ...order,
        ...(watched && { watches: { create: { endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`, p256dh: "k", auth: "a" } } }),
      },
    })
  ).id;
  const planId = (await db.clientPlan.create({ data: { storeId, clientId, orderId, name: "Emagrecimento", months: 3, visits: 3, startsOn: "2027-02-12", endsOn: "2027-05-11" } })).id;
  const visitId = (await db.storeVisit.create({ data: { storeId, clientId, kind: kind ?? planKind(planId), slot: SLOT, minutes: 60, updatedAt: at("2027-02-12", "16:00") } })).id;
  return { clientId, orderId, planId, visitId, go: (now = EVE, send = queue().send) => handleVisitMessage(visitMessage(visitId), now, send) };
}

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  const cat = async (slug: string) => (await db.category.findUniqueOrThrow({ where: { slug } })).id;
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  nina = (await db.user.create({ data: { name: "Nina", email: `${TAG}-n@teste.local`, passwordHash: "x" } })).id;
  const store = async (slug: string, name: string, trade: string, category: string) => (await db.store.create({ data: { slug, ownerId, categoryId: await cat(category), name, trade, state: "SP", offersServices: true, status: "ACTIVE" } })).id;
  nutri = await store(TAG, "Nutri Exemplo", "nutri", "saude");
  barber = await store(`${TAG}-b`, "Barbearia Exemplo", "barbeiro", "beleza");
});
beforeEach(() => {
  push.sent.length = mail.sent.length = push.code = 0;
});
afterEach(async () => {
  await db.order.deleteMany({ where: { storeId: { in: [nutri, barber] } } });
  await db.storeClient.deleteMany({ where: { storeId: { in: [nutri, barber] } } });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.deleteMany({ where: { id: { in: [ownerId, nina] } } });
  await db.$disconnect();
});

describe("lembrete", () => {
  it("na véspera e 2 horas antes, uma vez cada, com o texto neutro da loja de saúde", async () => {
    const p = await pack();
    const q = queue();
    expect(await p.go(EVE, q.send)).toBe("sent");
    // a fila já fica marcada para o de 2 horas antes
    expect(q.sent).toEqual([{ id: visitMessage(p.visitId), delay: 22 * 3600 - 60 }]);
    expect(await p.go()).not.toBe("sent");
    expect(push.sent).toEqual([expect.objectContaining({ title: "Amanhã às 15:00 você tem um horário", body: "Toque para ver os detalhes.", url: `/pedido/${p.orderId}` })]);
    expect(await p.go(at("2027-03-12", "13:01"))).toBe("sent");
    expect(push.sent[1].title).toBe("Hoje às 15:00 você tem um horário");
    expect(JSON.stringify(push.sent)).not.toMatch(/nutri|emagrec|consulta|acompanh/i);
  });
  it("sem aparelho, vai por e-mail, também sem dizer do que se trata", async () => {
    const p = await pack({ watched: false });
    expect(await p.go()).toBe("sent");
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toContain("Seu horário");
    expect(mail.sent[0]).not.toMatch(/nutri|emagrec|consulta|acompanh/i);
  });
  it("loja comum diz o nome dela", async () => {
    const p = await pack({ storeId: barber });
    await p.go();
    expect(push.sent[0].title).toBe("Amanhã às 15:00 · Barbearia Exemplo");
  });
  it("não chegou: a marca sai e a fila tenta de novo", async () => {
    const p = await pack({ order: { userId: null } });
    push.code = 503;
    await expect(p.go()).rejects.toThrow();
    push.code = 0;
    expect(await p.go()).toBe("sent");
  });
});

describe("quem não é lembrado", () => {
  it.each([
    ["avulsa", { kind: "RETURN" }],
    ["do pacote sem saber de qual", { kind: "PLAN" }],
    ["pedido cancelado", { order: { status: "CANCELLED", cancelledBy: "STORE", cancelReason: "Fechamos" } }],
  ] as const)("%s", async (_, over) => {
    expect(await (await pack(over as object)).go()).toBe("skipped");
    expect(push.sent).toEqual([]);
  });
  it("desligado da ficha, cancelada ou remarcada para outro dia", async () => {
    const p = await pack();
    await db.order.update({ where: { id: p.orderId }, data: { clientId: null } });
    expect(await p.go()).toBe("skipped");
    await db.order.update({ where: { id: p.orderId }, data: { clientId: p.clientId } });
    await db.storeVisit.update({ where: { id: p.visitId }, data: { status: "CANCELLED" } });
    expect(await p.go()).toBe("skipped");
    await db.storeVisit.update({ where: { id: p.visitId }, data: { status: "BOOKED", slot: "2027-03-15|15:00", updatedAt: at("2027-03-01", "10:00") } });
    expect(await p.go()).toBe("requeued");
    expect(push.sent).toEqual([]);
  });
  it("marcada em cima da hora: a loja acabou de falar com a pessoa", async () => {
    const p = await pack();
    await db.storeVisit.update({ where: { id: p.visitId }, data: { updatedAt: at("2027-03-11", "14:00") } });
    expect(await p.go()).not.toBe("sent");
  });
});

describe("fila", () => {
  it("a mensagem cabe na assinatura da fila e só a nossa passa", () => {
    vi.stubEnv("AUTH_SECRET", "segredo-de-teste");
    const id = visitMessage("cmabcdefghijklmnopqrstuvw");
    expect(isVisitMessage(id)).toBe(true);
    expect(readReminder({ orderId: id, sig: signReminder(id) })).toBe(id);
    expect(readReminder({ orderId: id, sig: "outra" })).toBeNull();
  });
  it("marcar perto põe na fila já; longe, a passada diária põe", async () => {
    const p = await pack();
    const soon = queue();
    await visitsBooked([p.visitId], at("2027-03-08", "15:00"), soon.send);
    expect(soon.sent).toEqual([{ id: visitMessage(p.visitId), delay: 3 * 86_400 }]);
    const far = queue();
    await visitsBooked([p.visitId], at("2027-02-13", "15:00"), far.send);
    expect(far.sent).toEqual([]);
    const daily = queue();
    await queueDueVisits(at("2027-03-10", "16:00"), daily.send);
    expect(daily.sent).toContainEqual({ id: visitMessage(p.visitId), delay: 23 * 3600 });
  });
});

it("a inscrição do pedido concluído fica enquanto há consulta por vir, até o limite prometido", async () => {
  const p = await pack();
  const left = async (now: Date) => {
    await sendReturnReminders({ now, storeIds: [nutri] });
    return db.orderWatch.count({ where: { orderId: p.orderId } });
  };
  expect(await left(at("2027-03-10", "09:00"))).toBe(1);
  await db.storeVisit.update({ where: { id: p.visitId }, data: { slot: "2027-12-01|15:00" } });
  expect(await left(at("2027-05-20", "09:00"))).toBe(1);
  expect(await left(at("2027-05-28", "09:00"))).toBe(0);
});
