/** Concluir direto do aceito: quem pode, o que trava e um aviso só. Lojas só deste teste. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

let me: { id: string } | null = null;
const jobs: Promise<unknown>[] = [];
const told: string[] = [];
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void jobs.push(Promise.resolve().then(fn)) }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => me, requireUser: async () => me, requireMerchant: async () => null }));
vi.mock("@/lib/push", async (orig) => ({ ...(await orig<object>()), notifyOrderStatus: async (id: string) => void told.push((await db.order.findUniqueOrThrow({ where: { id }, select: { status: true } })).status) }));
const { completeOrderAction } = await import("@/app/painel/pedidos/actions");
const { finishOrder } = await import("@/lib/orders");

const TAG = `concluir-${randomUUID().slice(0, 8)}`;
type Who = "owner" | "clerk" | "rider" | "other";
const ids = {} as Record<Who, string>;
let storeId = "", courierId = "", n = 0;
const order = async (data: object = {}) => (await db.order.create({ data: { storeId, channel: "APP", status: "ACCEPTED", acceptedAt: new Date(), number: ++n, items: [], itemCount: 1, subtotal: 1000, total: 1000, customerName: "Ana", ...data }, select: { id: true } })).id;
const row = (id: string) => db.order.findUniqueOrThrow({ where: { id }, select: { status: true, readyAt: true, completedAt: true } });
const finish = async (as: Who | null, orderId: unknown, more: object = {}) => {
  me = as && { id: ids[as] };
  const res = await completeOrderAction({ orderId, from: "ACCEPTED", ...more });
  await Promise.all(jobs.splice(0));
  return res;
};

beforeAll(async () => {
  for (const who of ["owner", "clerk", "rider", "other"] as const) ids[who] = (await db.user.create({ data: { email: `${TAG}-${who}@teste.vitraa`, name: "Pessoa", passwordHash: "x", role: who === "owner" || who === "other" ? "MERCHANT" : "CUSTOMER" }, select: { id: true } })).id;
  const cat = await db.category.findFirstOrThrow({ select: { id: true } });
  const shop = (s: string, ownerId: string) => db.store.create({ data: { slug: `${TAG}${s}`, ownerId, categoryId: cat.id, name: "Loja", status: "ACTIVE" }, select: { id: true } });
  storeId = (await shop("a", ids.owner)).id;
  await shop("b", ids.other);
  const staff = (userId: string, role: "ATTENDANT" | "COURIER") => db.storeStaff.create({ data: { storeId, userId, name: "Equipe", role, joinedAt: new Date() }, select: { id: true } });
  await staff(ids.clerk, "ATTENDANT");
  courierId = (await staff(ids.rider, "COURIER")).id;
});
beforeEach(() => void told.splice(0));
afterAll(async () => {
  await db.order.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("concluir direto do aceito", () => {
  it("dono e atendente concluem; o cliente recebe só o aviso do fim", async () => {
    for (const who of ["owner", "clerk"] as const) {
      const id = await order();
      expect(await finish(who, id)).toMatchObject({ ok: true, status: "COMPLETED" });
      const o = await row(id);
      expect(o.status).toBe("COMPLETED");
      expect(o.readyAt && o.completedAt).toBeTruthy();
    }
    expect(told).toEqual(["COMPLETED", "COMPLETED"]);
  });
  it("quem não cuida dos pedidos da loja não conclui", async () => {
    const id = await order();
    for (const who of ["rider", "other", null] as const) expect((await finish(who, id)).ok).toBe(false);
    for (const bad of [null, 7, "x", { id }]) expect((await finish("owner", bad)).ok).toBe(false);
    expect((await row(id)).status).toBe("ACCEPTED");
    expect(told).toEqual([]);
  });
  it("entregador escolhido no mesmo instante: não conclui pela metade", async () => {
    const id = await order({ courierId, mode: "DELIVERY" });
    await expect(finishOrder(storeId, id, { via: "STORE", userId: ids.owner })).rejects.toThrow(/quem entrega/);
    expect(await row(id)).toMatchObject({ status: "ACCEPTED", readyAt: null, completedAt: null });
  });
  it("com entregador, sem pesar, com o horário trocado ou fora do aceito, nada muda", async () => {
    const cake = { productId: "b", name: "Bolo", qty: 1, unitPrice: 1000, note: "", options: [], measure: { unit: "kg", asked: 2000, amount: 2000, rate: 500, weigh: true } };
    const cases: [string, object, RegExp][] = [
      [await order({ courierId, mode: "DELIVERY" }), {}, /com quem entrega/],
      [await order({ items: [cake] }), {}, /Falta pesar/],
      [await order({ preferredSlot: "2030-01-02|10:00" }), { seen: { slot: "2030-01-01|10:00", pro: null } }, /trocou o horário/],
    ];
    for (const [id, more, message] of cases) {
      expect((await finish("owner", id, more)).message).toMatch(message);
      expect((await row(id)).status).toBe("ACCEPTED");
    }
    const fresh = await order({ status: "NEW", acceptedAt: null });
    expect((await finish("owner", fresh)).ok).toBe(false);
    expect((await finish("owner", fresh, { from: "NEW" })).ok).toBe(false);
    expect((await row(fresh)).status).toBe("NEW");
    expect(told).toEqual([]);
  });
});
