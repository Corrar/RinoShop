/** O toque único da linha do Início: os mesmos passos do quadro, sem avisar "já podemos atender" depois do atendimento. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const state = vi.hoisted(() => ({ storeId: "", me: { id: "", role: "MERCHANT" }, told: [] as string[] }));
vi.mock("next/server", async (orig) => ({ ...(await orig<object>()), after: (job: () => unknown) => void job() }));
vi.mock("@/lib/public-cache", async (orig) => ({ ...(await orig<object>()), revalidatePath: () => {} }));
vi.mock("@/lib/push", async (orig) => ({ ...(await orig<object>()), notifyCourier: async () => {}, notifyOrderStatus: async (id: string) => void state.told.push((await db.order.findUniqueOrThrow({ where: { id } })).status) }));
vi.mock("@/lib/google-calendar-sync", async (orig) => ({ ...(await orig<object>()), syncOrderToGoogle: async () => {} }));
vi.mock("@/lib/auth", async (orig) => ({
  ...(await orig<object>()),
  getCurrentUser: async () => state.me,
  requireMerchant: async () => ({ user: state.me, store: await db.store.findUniqueOrThrow({ where: { id: state.storeId }, include: { category: true } }) }),
}));
const { stepRow } = await import("@/app/painel/agenda/today-actions");

const TAG = `passo-${randomUUID().slice(0, 8)}`;
let n = 0;
const make = async () => {
  const { id: categoryId } = await db.category.findUniqueOrThrow({ where: { slug: "beleza" }, select: { id: true } });
  return (await db.store.create({ data: { slug: `${TAG}-${++n}`, ownerId: state.me.id, categoryId, name: "Barbearia do Téo", status: "ACTIVE", offersServices: true } })).id;
};
const SLOT = "2027-03-12|09:00";
const order = (data: object = {}) =>
  db.order.create({ data: { storeId: state.storeId, channel: "APP", number: ++n, status: "ACCEPTED", preferredSlot: SLOT, customerName: "Rui Lopes", customerPhone: "18990000000", items: [{ productId: "x", name: "Corte", unitPrice: 100, qty: 1 }], itemCount: 1, subtotal: 100, total: 100, ...data }, select: { id: true } });
const step = (orderId: string, from: string, to: string, slot: string | null = SLOT) => stepRow({ orderId, from, to, seen: { slot, pro: null } });
const now = (id: string) => db.order.findUniqueOrThrow({ where: { id } });
/** o aviso lê o pedido depois da resposta */
const settle = () => new Promise((r) => setTimeout(r, 30));

beforeAll(async () => {
  state.me.id = (await db.user.create({ data: { name: "Lia Prado", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } })).id;
  state.storeId = await make();
});
beforeEach(() => void (state.told = []));
afterAll(async () => {
  await db.order.deleteMany({ where: { store: { ownerId: state.me.id } } });
  await db.store.deleteMany({ where: { ownerId: state.me.id } });
  await db.user.delete({ where: { id: state.me.id } });
  await db.$disconnect();
});

describe("stepRow", () => {
  it("Atendi: de aceito a concluído, com um aviso só, o de concluído", async () => {
    const o = await order();
    expect(await step(o.id, "ACCEPTED", "COMPLETED")).toMatchObject({ ok: true });
    expect(await now(o.id)).toMatchObject({ status: "COMPLETED", readyAt: expect.any(Date), completedAt: expect.any(Date) });
    await settle();
    expect(state.told).toEqual(["COMPLETED"]);
    // segundo toque: nada de novo
    expect(await step(o.id, "ACCEPTED", "COMPLETED")).toMatchObject({ ok: false });
  });
  it("Aceitar: cliente sem aviso, a mensagem pronta vem junto", async () => {
    const o = await order({ status: "NEW" });
    const r = await step(o.id, "NEW", "ACCEPTED");
    expect(r).toMatchObject({ ok: true, message: expect.stringContaining("aceito") });
    expect(decodeURIComponent(r.tell!)).toContain("Aqui é Barbearia do Téo");
    expect((await now(o.id)).status).toBe("ACCEPTED");
  });
  it("o cliente trocou o horário: recusa e não mexe", async () => {
    const o = await order({ preferredSlot: "2027-03-13|10:00" });
    expect(await step(o.id, "ACCEPTED", "COMPLETED")).toMatchObject({ ok: false, message: expect.stringContaining("trocou o horário") });
    expect((await now(o.id)).status).toBe("ACCEPTED");
  });
  it("Pix avisado, peso e entregador: só na tela completa", async () => {
    const pix = await order({ payment: "PIX", pixKey: "lia@teste.local", pixClaimedAt: new Date(), acceptedAt: new Date() });
    expect(await step(pix.id, "ACCEPTED", "COMPLETED")).toMatchObject({ ok: false, message: expect.stringContaining("Pix") });
    const kilo = await order({ items: [{ productId: "x", name: "Torta", unitPrice: 100, qty: 1, measure: { unit: "kg", asked: 1000, amount: 1000, rate: 100, weigh: true } }] });
    expect(await step(kilo.id, "ACCEPTED", "READY")).toMatchObject({ ok: false, message: expect.stringContaining("pesar") });
    for (const o of [pix, kilo]) expect((await now(o.id)).status).toBe("ACCEPTED");
  });
  it("pedido de outra loja, caminho de volta e dado torto: nada acontece", async () => {
    const o = await order();
    const mine = state.storeId;
    state.storeId = await make();
    expect(await step(o.id, "ACCEPTED", "COMPLETED")).toMatchObject({ ok: false });
    state.storeId = mine;
    for (const raw of [null, { orderId: o.id }, { orderId: o.id, from: "READY", to: "ACCEPTED", seen: { slot: SLOT, pro: null } }]) expect(await stepRow(raw)).toMatchObject({ ok: false, message: "Pedido inválido." });
    expect((await now(o.id)).status).toBe("ACCEPTED");
  });
});
