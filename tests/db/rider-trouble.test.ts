/** Problema no caminho: avisa as lojas com pedido na mão, uma vez, e some quando resolve. Folga: sai da lista e volta sozinho. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { Shop } from "./courier-day-kit";
import { courierWorld, type TestUser } from "./courier-fixtures";

let me: TestUser | null = null;
const jobs: Promise<unknown>[] = [];
const pushes: { to: string; title: string; body: string }[] = [];
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void jobs.push(Promise.resolve().then(fn)) }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), getCurrentUser: async () => me }));
vi.mock("web-push", async (orig) => {
  const real = await orig<typeof import("web-push")>();
  const sendNotification = async (sub: { endpoint: string }, body: string) => void pushes.push({ to: sub.endpoint.split("/").pop()!, ...JSON.parse(body) });
  return { ...real, default: { ...(real as unknown as { default: object }).default, sendNotification }, sendNotification };
});
const staff = await import("@/lib/staff");
const { troubleAction } = await import("@/app/motoboy/trouble-actions");
const { awayAction, availableAction } = await import("@/app/(site)/motoboys/actions");
const { riderBoard } = await import("@/lib/courier/app-deliveries");
const { getOrderBoard } = await import("@/lib/orders");
const { storeRiders, riderCard } = await import("@/lib/courier/queries-store");
const { courierProfileView } = await import("@/lib/courier/queries-courier");
const { localDayKey } = await import("@/lib/dates");
const { subscribe } = await import("./courier-ops-kit");

const w = courierWorld(`problema-${randomUUID().slice(0, 8)}`);
let a: Shop, b: Shop, joao: TestUser, client: TestUser;
const ids = new Map<string, string>();
const join = async (s: Shop, u: TestUser) => {
  const { id, token } = await staff.inviteStaff(s.store.id, "João", "COURIER");
  await staff.acceptInvite(token, u.id);
  ids.set(s.store.id, id);
};
const order = (s: Shop, status: "ACCEPTED" | "READY" | "COMPLETED", mine = true) =>
  db.order.create({
    data: { storeId: s.store.id, userId: client.id, number: 1, status, acceptedAt: new Date(), completedAt: status === "COMPLETED" ? new Date() : null, courierId: mine ? ids.get(s.store.id) : null, channel: "APP", mode: "DELIVERY", customerName: "Fulana", customerPhone: "18900000003", address: "Rua das Acácias, 20", items: [], itemCount: 1, total: 5000, subtotal: 5000, deliveryCharged: 0, payment: "PIX" } as Parameters<typeof db.order.create>[0]["data"],
  });
const settle = async () => void (await Promise.all(jobs.splice(0)));

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  await w.network();
  [a, b, joao, client] = [await w.store(), await w.store(), await w.user("João Pereira"), await w.user("Fulana Teste")];
  await join(a, joao);
  await join(b, joao);
  await Promise.all([subscribe(a.owner.id), subscribe(b.owner.id)]);
});
beforeEach(async () => {
  me = joao;
  pushes.length = 0;
  await db.riderTrouble.deleteMany({ where: { userId: joao.id } });
  await db.order.deleteMany({ where: { storeId: { in: [a.store.id, b.store.id] } } });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await w.clean();
});

describe("problema no caminho", () => {
  it("avisa só a loja com pedido na mão; o quadro dela muda na hora e o app da pessoa também", async () => {
    const o = await order(a, "READY");
    await order(b, "COMPLETED");
    expect(await troubleAction("TIRE", "")).toMatchObject({ ok: true });
    await settle();
    expect(pushes.map((p) => p.to)).toEqual([a.owner.id]);
    expect(pushes[0].body).toContain("o pneu furou");
    expect((await getOrderBoard(a.store.id))[0].courier).toMatchObject({ name: "João", trouble: "o pneu furou" });
    expect((await getOrderBoard(b.store.id))[0].courier?.trouble).toBeUndefined();
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).updatedAt.getTime()).toBeGreaterThan(o.updatedAt.getTime());
    expect((await riderBoard(joao.id, new Date())).trouble).toBe("o pneu furou");
  });
  it("o mesmo aviso de novo não toca outra vez; já resolvi tira de tudo", async () => {
    await order(a, "ACCEPTED");
    await troubleAction("BIKE", "");
    await troubleAction("BIKE", "");
    await settle();
    expect(pushes).toHaveLength(1);
    expect((await troubleAction(null, "")).ok).toBe(true);
    await settle();
    expect(pushes).toHaveLength(1);
    expect((await getOrderBoard(a.store.id))[0].courier?.trouble).toBeUndefined();
    expect((await riderBoard(joao.id, new Date())).trouble).toBeNull();
  });
  it("vale só para os pedidos que estavam na mão: o seguinte, de outra loja, não herda", async () => {
    const first = await order(a, "READY");
    await troubleAction("TIRE", "");
    await settle();
    await db.order.update({ where: { id: first.id }, data: { status: "COMPLETED", completedAt: new Date() } });
    await order(b, "READY");
    expect((await getOrderBoard(b.store.id))[0].courier?.trouble).toBeUndefined();
    // nada mais a resolver: o atalho volta, e o mesmo motivo avisa a loja nova
    expect((await riderBoard(joao.id, new Date())).trouble).toBeNull();
    pushes.length = 0;
    await troubleAction("TIRE", "");
    await settle();
    expect(pushes.map((p) => p.to)).toEqual([b.owner.id]);
    expect((await getOrderBoard(b.store.id))[0].courier?.trouble).toBe("o pneu furou");
  });
  it("a loja passou o pedido para outra pessoa: o aviso sai da tela de quem avisou", async () => {
    const o = await order(a, "READY");
    await troubleAction("TIRE", "");
    await staff.assignCourier(a.store.id, o.id, null);
    expect((await riderBoard(joao.id, new Date())).trouble).toBeNull();
    expect((await getOrderBoard(a.store.id))[0].courier).toBeNull();
  });
  it("sem pedido na mão, sem conta, motivo inventado ou Outro sem contar: recusa", async () => {
    expect((await troubleAction("TIRE", "")).ok).toBe(false);
    await order(a, "READY");
    expect((await troubleAction("FOGUETE", "")).ok).toBe(false);
    expect((await troubleAction("OTHER", " ")).ok).toBe(false);
    me = client;
    expect((await troubleAction("TIRE", "")).ok).toBe(false);
    me = null;
    expect((await troubleAction("TIRE", "")).ok).toBe(false);
    expect(await db.riderTrouble.count({ where: { userId: { in: [joao.id, client.id] } } })).toBe(0);
  });
});

describe("folga", () => {
  it("some da lista da loja até a data, e a loja não vê o motivo; voltar antes também funciona", async () => {
    const r = await w.rider();
    me = r.user;
    const day = (n: number) => localDayKey(new Date(Date.now() + n * 86_400_000));
    const seen = async (now = new Date()) => (await storeRiders(a.store.id, now)).groups.some((g) => g.riders.some((x) => x.id === r.profile.id));
    expect(await seen()).toBe(true);
    expect((await awayAction(day(5))).ok).toBe(true);
    expect(await seen()).toBe(false);
    expect(await courierProfileView(r.profile.id, new Date())).toMatchObject({ available: false, awayUntil: day(5) });
    const card = await riderCard(a.store.id, r.profile.id, new Date());
    expect(card.ok && card.rider.invite).toContain("não está disponível agora");
    expect(JSON.stringify(card)).not.toContain(day(5));
    expect(await seen(new Date(Date.now() + 5 * 86_400_000 + 1))).toBe(true);
    for (const bad of [day(0), day(-1), day(120), "amanhã", ""]) expect((await awayAction(bad)).ok, bad).toBe(false);
    await availableAction(true);
    expect(await seen()).toBe(true);
    expect((await db.courierProfile.findUniqueOrThrow({ where: { id: r.profile.id } })).awayUntil).toBeNull();
  });
});
