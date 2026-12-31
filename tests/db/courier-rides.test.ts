/** Entrega feita: dinheiro na mão, acerto com a loja, histórico e contato de emergência. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { Shop } from "./courier-day-kit";
import { courierWorld, type TestUser } from "./courier-fixtures";

let me: TestUser | null = null;
const pushes: { to: string; title: string; body: string; url?: string }[] = [];
const jobs: Promise<unknown>[] = [];
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void jobs.push(Promise.resolve().then(fn)) }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), getCurrentUser: async () => me }));
vi.mock("web-push", async (orig) => {
  const real = await orig<typeof import("web-push")>();
  const sendNotification = async (sub: { endpoint: string }, body: string) => void pushes.push({ to: sub.endpoint.split("/").pop()!, ...JSON.parse(body) });
  return { ...real, default: { ...(real as unknown as { default: object }).default, sendNotification }, sendNotification };
});

const staff = await import("@/lib/staff");
const { emergencyContactAction, handCashAction, undoCashAction } = await import("@/app/motoboy/cash-actions");
const { answerCashAction, collectCashAction } = await import("@/app/painel/pedidos/cash-actions");
const { deskCash, rideHistory, riderCash } = await import("@/lib/courier/rides");
const { saveEmergency } = await import("@/lib/courier/deal");
const orders = await import("@/lib/orders");
const { subscribe } = await import("./courier-ops-kit");

const w = courierWorld(`dinheiro-${randomUUID().slice(0, 8)}`);
let shop: Shop;
let joao: TestUser, ze: TestUser, client: TestUser;
let joaoId = "", zeId = "";
async function join(u: TestUser) {
  const { id, token } = await staff.inviteStaff(shop.store.id, u.name, "COURIER");
  await staff.acceptInvite(token, u.id);
  return id;
}
let number = 0;
/** entrega a caminho, com o João */
const order = (more: Record<string, unknown> = {}) =>
  db.order.create({
    data: {
      storeId: shop.store.id, userId: client.id, number: ++number, status: "READY", acceptedAt: new Date(), readyAt: new Date(), channel: "APP", mode: "DELIVERY", customerName: "Fulana Teste", customerPhone: "18900000003",
      address: "Rua das Acácias, 20", items: [], itemCount: 1, total: 5_000, subtotal: 5_000, deliveryCharged: 0, payment: "CASH", courierId: joaoId, handoff: { create: { code: "123456" } },
      offer: { create: { staffId: joaoId, acceptedAt: new Date(), cents: 600 } }, ...more,
    } as Parameters<typeof db.order.create>[0]["data"],
  });
const settle = async () => void (await Promise.all(jobs.splice(0)));

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  shop = await w.store();
  joao = await w.user("João Pereira");
  ze = await w.user("José Lima");
  client = await w.user("Fulana Teste");
  joaoId = await join(joao);
  zeId = await join(ze);
  await db.storeStaff.update({ where: { id: joaoId }, data: { name: "João da moto" } });
  await subscribe(shop.owner.id);
  await subscribe(joao.id);
});
beforeEach(async () => {
  await settle();
  pushes.length = 0;
});
afterAll(async () => {
  await settle();
  await w.clean();
  vi.unstubAllEnvs();
  await db.$disconnect();
});

const done = async (more: Record<string, unknown> = {}) => {
  const o = await order(more);
  await orders.advanceOrder(shop.store.id, o.id, "READY", null, (o.courierId as string | null) ?? undefined);
  return o;
};
const ride = (orderId: string) => db.courierRide.findUnique({ where: { orderId } });
const hand = async (u: TestUser = joao) => (await riderCash(u.id)).find((c) => c.store === shop.store.name);
const desk = async (id = joaoId) => (await deskCash(shop.store.id)).find((c) => c.staffId === id);
const give = (cents: number, u: TestUser | null = joao, staffId = joaoId) => ((me = u), handCashAction({ staffId, cents }));
const check = (dropId: string, counted: number | null = null, u: TestUser | null = shop.owner as TestUser) => ((me = u), answerCashAction({ dropId, counted }));
const wipe = async () => (await db.order.deleteMany({ where: { storeId: shop.store.id } }), void (await db.cashDrop.deleteMany({ where: { staff: { storeId: shop.store.id } } })));

describe("registro da entrega", () => {
  beforeEach(wipe);
  it("guarda dinheiro e valor combinado; Pix, cartão e pago antes não são dinheiro", async () => {
    expect(await ride((await done()).id)).toMatchObject({ staffId: joaoId, cashCents: 5000, payCents: 600, openPrice: false, dropId: null });
    for (const more of [{ payment: "PIX" }, { payment: "CARD" }, { payment: null }, { paidAt: new Date() }]) expect(await ride((await done(more)).id)).toMatchObject({ cashCents: null });
  });
  it("sem entregador ou retirada não vira entrega de ninguém", async () => {
    expect(await ride((await done({ courierId: null, offer: undefined })).id)).toBeNull();
    expect(await ride((await done({ mode: "PICKUP" })).id)).toBeNull();
  });
  it("valor a combinar fica marcado; valor oferecido a outra pessoa não vale", async () => {
    expect(await ride((await done({ deliveryCharged: null, offer: { create: { staffId: zeId, cents: 900 } } })).id)).toMatchObject({ openPrice: true, payCents: null });
  });
  it("a loja concluindo pelo quadro também registra", async () => {
    const o = await order();
    await orders.advanceOrder(shop.store.id, o.id, "READY");
    expect(await ride(o.id)).toMatchObject({ staffId: joaoId, cashCents: 5000 });
  });
});

describe("acerto do dinheiro", () => {
  beforeEach(wipe);
  const say = async () => {
    await done();
    await done({ total: 2550 });
    expect(await give(7550)).toMatchObject({ ok: true });
    await settle();
    return (await hand())!.drops[0]!;
  };
  it("quem entrega marca, a loja é avisada sem o valor e confirma", async () => {
    const drop = await say();
    expect(await hand()).toMatchObject({ cents: 0, rides: 0, drops: [{ cents: 7550, rides: 2, state: "SAID" }] });
    expect(pushes).toEqual([expect.objectContaining({ to: shop.owner.id, url: "/painel/pedidos#dinheiro" })]);
    // sem o `to`: o código da conta é sorteado e às vezes tem "75"
    expect(JSON.stringify(pushes.map(({ title, body, url }) => [title, body, url]))).not.toMatch(/75|R\$/);
    pushes.length = 0;
    expect(await check(drop.id)).toEqual({ ok: true, message: "Dinheiro conferido." });
    expect(await check(drop.id)).toMatchObject({ ok: true });
    await settle();
    expect(pushes).toEqual([expect.objectContaining({ to: joao.id, url: "/motoboy/dinheiro", title: "Dinheiro conferido" })]);
    expect((await desk())!.drops[0]).toMatchObject({ state: "OK", countedCents: null });
  });
  it("loja contou outro valor: os dois veem; depois ela marca que acertaram", async () => {
    const drop = await say();
    expect(await check(drop.id, 7000)).toMatchObject({ ok: true });
    expect((await hand())!.drops[0]).toMatchObject({ state: "DIFF", countedCents: 7000 });
    me = joao;
    expect(await undoCashAction(drop.id)).toMatchObject({ ok: false });
    expect(await check(drop.id)).toMatchObject({ ok: true });
    expect((await hand())!.drops[0]).toMatchObject({ state: "OK", countedCents: 7000 });
  });
  it("contar o mesmo valor é o mesmo que confirmar", async () => {
    const drop = await say();
    await check(drop.id, 7550);
    expect((await hand())!.drops[0]).toMatchObject({ state: "OK", countedCents: null });
  });
  it("desfazer devolve o dinheiro para a mão, só antes da resposta", async () => {
    const drop = await say();
    me = ze;
    expect(await undoCashAction(drop.id)).toMatchObject({ ok: false });
    me = joao;
    expect(await undoCashAction(drop.id)).toMatchObject({ ok: true });
    expect(await hand()).toMatchObject({ cents: 7550, rides: 2, drops: [] });
    expect(await check(drop.id)).toMatchObject({ ok: false });
  });
  it("a loja marca direto que recebeu, e a pessoa não desfaz", async () => {
    await done();
    me = shop.owner as TestUser;
    expect(await collectCashAction({ staffId: joaoId, cents: 5000 })).toMatchObject({ ok: true });
    const drop = (await hand())!.drops[0]!;
    expect(drop).toMatchObject({ state: "OK", byStore: true });
    me = joao;
    expect(await undoCashAction(drop.id)).toMatchObject({ ok: false });
  });
  it("tela velha: valor diferente do atual não fecha acerto", async () => {
    await done();
    expect(await give(4000)).toMatchObject({ ok: false, message: expect.stringContaining("mudou") });
    expect(await hand()).toMatchObject({ cents: 5000 });
  });
  it("dois toques juntos, da pessoa e da loja, fecham um acerto só", async () => {
    await done();
    const { collectCash, handCash } = await import("@/lib/courier/rides");
    const r = await Promise.allSettled([handCash(joao.id, joaoId, 5000), handCash(joao.id, joaoId, 5000), collectCash(shop.store.id, joaoId, shop.owner.id, 5000)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await db.cashDrop.count({ where: { staffId: joaoId } })).toBe(1);
  });
  it("cada um só mexe no que é seu", async () => {
    const drop = await say();
    await done();
    const other = await w.store();
    expect(await give(5000, ze)).toMatchObject({ ok: false });
    expect(await give(5000, null)).toMatchObject({ ok: false });
    for (const u of [ze, joao, client, null, other.owner as TestUser]) {
      expect(await check(drop.id, null, u)).toMatchObject({ ok: false });
      me = u;
      expect(await collectCashAction({ staffId: joaoId, cents: 5000 })).toMatchObject({ ok: false });
    }
    expect(await deskCash(other.store.id)).toEqual([]);
    expect(await riderCash(ze.id)).toEqual([]);
    expect((await hand())!.drops[0]).toMatchObject({ state: "SAID" });
  });
  it("fim do trabalho não esconde o dinheiro; retirada da equipe, a loja ainda vê", async () => {
    const id = await join(await w.user("Rita Alves"));
    const rita = (await db.storeStaff.findUniqueOrThrow({ where: { id } })).userId!;
    await done({ courierId: id, offer: undefined });
    await db.storeStaff.update({ where: { id }, data: { endsAt: new Date(Date.now() - 9 * 86_400_000) } });
    expect(await riderCash(rita)).toMatchObject([{ cents: 5000 }]);
    await staff.removeStaff(shop.store.id, id);
    expect(await riderCash(rita)).toEqual([]);
    expect(await desk(id)).toMatchObject({ cents: 5000, active: false });
  });
  it("acerto certo some depois de 7 dias; o que falta conferir continua", async () => {
    const drop = await say();
    await db.cashDrop.update({ where: { id: drop.id }, data: { saidAt: new Date(Date.now() - 30 * 86_400_000) } });
    expect((await hand())!.drops).toHaveLength(1);
    await db.cashDrop.update({ where: { id: drop.id }, data: { okAt: new Date(Date.now() - 8 * 86_400_000), answeredAt: new Date() } });
    expect(await hand()).toBeUndefined();
  });
  it("valores inválidos não passam", async () => {
    const drop = await say();
    for (const bad of [-1, 1.5, Number.NaN, 1e12]) expect(await check(drop.id, bad)).toMatchObject({ ok: false });
    for (const bad of [0, -5, 2.5]) expect(await give(bad)).toMatchObject({ ok: false });
  });
});

describe("histórico", () => {
  beforeEach(wipe);
  it("mês da pessoa, por dia e por loja, sem dado do cliente", async () => {
    const o = await done({ neighborhood: "Centro" });
    await done({ payment: "PIX" });
    await done({ courierId: zeId, offer: undefined });
    await order();
    const h = await rideHistory(joao.id, null);
    expect(h).toMatchObject({ total: 2, next: null, cut: false, stores: [{ store: shop.store.name, rides: 2 }] });
    expect(h.days.flatMap((d) => d.rides).find((r) => r.id === o.id)).toMatchObject({ neighborhood: "Centro", payCents: 600, cash: { cents: 5000, state: "HAND" } });
    expect(JSON.stringify(h)).not.toMatch(/Fulana|Acácias|18900000003/);
  });
  it("entrega antiga, sem registro, aparece sem valores; o mês vira no relógio da loja", async () => {
    // 1h da manhã em UTC do dia 1º ainda é o último dia do mês em SP
    const old = await order({ status: "COMPLETED", completedAt: new Date("2026-06-01T01:00:00Z") });
    const at = new Date("2026-08-10T12:00:00Z");
    const may = await rideHistory(joao.id, "2026-05", at);
    expect(may).toMatchObject({ month: "2026-05", prev: "2026-04", next: "2026-06", days: [{ day: "2026-05-31", rides: [{ id: old.id, payCents: null, cash: null }] }] });
    expect((await rideHistory(joao.id, "2026-06", at)).total).toBe(0);
    for (const bad of ["2026-13", "2027-01", "x", null, 7, "2020-01"]) expect((await rideHistory(joao.id, bad, at)).month).toBe("2026-08");
  });
});

describe("contato de emergência", () => {
  it("só a própria pessoa lê o dela", async () => {
    const c = await w.rider();
    me = { id: c.user.id } as TestUser;
    expect(await emergencyContactAction()).toBeNull();
    expect(await saveEmergency(c.user.id, { contactName: "Rosa, a mãe", contactPhone: "(18) 90000-0009" })).toMatchObject({ ok: true });
    expect(await emergencyContactAction()).toEqual({ name: "Rosa, a mãe", phone: "18900000009" });
    me = joao;
    expect(await emergencyContactAction()).toBeNull();
    me = null;
    expect(await emergencyContactAction()).toBeNull();
  });
});
