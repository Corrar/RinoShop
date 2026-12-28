/** "Não consegui entregar": quem pode, o que a loja responde, a volta para a loja, quem vê o quê e as corridas. */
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
const { reportFailAction } = await import("@/app/motoboy/fail-actions");
const { answerFailAction, cancelOrderAction } = await import("@/app/painel/pedidos/actions");
const { answerFail, reportFail, purgeFails, FAIL_KEEP_DAYS } = await import("@/lib/delivery-fail");
const { arriving, startShare, saveSpot } = await import("@/lib/track");
const orders = await import("@/lib/orders");
const { subscribe } = await import("./courier-ops-kit");

const w = courierWorld(`naodeu-${randomUUID().slice(0, 8)}`);
const CODE = "123456";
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
      address: "Rua das Acácias, 20", items: [], itemCount: 1, total: 5_000, subtotal: 5_000, deliveryCharged: 0, payment: "CASH", courierId: joaoId, handoff: { create: { code: CODE } },
      offer: { create: { staffId: joaoId, acceptedAt: new Date() } }, ...more,
    } as Parameters<typeof db.order.create>[0]["data"],
  });
const row = (id: string) => db.order.findUniqueOrThrow({ where: { id }, include: { fail: true, track: true, offer: true, handoff: true } });
const report = (orderId: string, reason = "NO_ANSWER", note = "", u: TestUser | null = joao) => ((me = u), reportFailAction({ orderId, reason, note }));
const answer = (orderId: string, a: string, u: TestUser | null = shop.owner as TestUser) => ((me = u), answerFailAction({ orderId, answer: a }));
const mine = async (id: string, staffId = joaoId) => (await staff.courierDeliveries(staffId, shop.store.id)).open.find((d) => d.id === id);
const board = async (id: string) => (await orders.getBoardOrder(shop.store.id, id))!;
const seen = async (id: string) => orders.trackingSnapshot((await orders.getTrackedOrder(id, null, client.id))!);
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

describe("o entregador conta que não deu", () => {
  it("a loja recebe o aviso uma vez, com o motivo; o pedido continua com ele, e o código ainda serve", async () => {
    const o = await order();
    expect(await report(o.id, "ADDRESS", "  Não existe\nesse número  ")).toMatchObject({ ok: true });
    expect(await mine(o.id)).toMatchObject({ status: "READY", fail: { reason: "ADDRESS", state: "WAITING" }, handoff: { triesLeft: 5 } });
    expect((await board(o.id)).fail).toMatchObject({ reason: "ADDRESS", note: "Não existe esse número", state: "WAITING", tries: 1 });
    await settle();
    const toShop = pushes.filter((p) => p.url?.includes("/painel/pedidos"));
    expect(toShop).toHaveLength(1);
    expect(`${toShop[0].title} ${toShop[0].body}`).toContain("João da moto");
    // corrigiu o motivo: grava, sem outro aviso
    pushes.length = 0;
    await report(o.id, "NO_ANSWER");
    await settle();
    expect(pushes).toHaveLength(0);
    expect((await board(o.id)).fail).toMatchObject({ reason: "NO_ANSWER", note: null, tries: 1 });
    me = joao;
    expect(await staff.advanceDelivery(joao.id, o.id, "READY", CODE)).toBe("COMPLETED");
    expect((await row(o.id)).fail).toBeNull();
  });
  it("só quem está com o pedido, e só a caminho", async () => {
    const [o, shopStill] = [await order(), await order({ status: "ACCEPTED", readyAt: null })];
    expect((await report(o.id, "NO_ANSWER", "", ze)).ok).toBe(false);
    expect((await report(o.id, "NO_ANSWER", "", null)).ok).toBe(false);
    expect((await report(shopStill.id)).ok).toBe(false);
    expect((await report(o.id, "QUALQUER")).ok).toBe(false);
    expect((await row(o.id)).fail).toBeNull();
  });
  it("outro motivo pede uma explicação", async () => {
    const o = await order();
    expect(await report(o.id, "OTHER", " ")).toMatchObject({ ok: false, message: "Conte o que aconteceu." });
    expect((await report(o.id, "OTHER", "Rua fechada")).ok).toBe(true);
  });
  it("desfaz o pedido de confirmar sem código: ele ainda está com o pacote", async () => {
    const o = await order();
    await staff.askStoreToConfirm(joao.id, o.id, "NO_CODE", "");
    await report(o.id);
    expect((await row(o.id)).handoff).toMatchObject({ askReason: null, askedAt: null });
    // e o contrário: deixou com alguém, então deu certo
    await staff.askStoreToConfirm(joao.id, o.id, "LEFT_WITH", "vizinha");
    expect((await row(o.id)).fail).toBeNull();
  });
  it("dois toques juntos: um aviso só", async () => {
    const o = await order();
    const r = await Promise.all([1, 2, 3, 4].map(() => reportFail(joao.id, o.id, "NO_ANSWER", "")));
    expect(r.filter((x) => x.first)).toHaveLength(1);
    expect((await row(o.id)).fail?.tries).toBe(1);
  });
});

describe("a loja mandou voltar, e a tela do celular ficou velha", () => {
  it("não conclui, com ou sem código, nem pede para a loja confirmar; se ela mudar de ideia, conclui", async () => {
    const [o, plain] = [await order(), await order({ handoff: undefined })];
    for (const { id } of [o, plain]) {
      await report(id);
      await answer(id, "RETURN");
    }
    await expect(staff.advanceDelivery(joao.id, plain.id, "READY")).rejects.toThrow(/voltar/);
    await expect(staff.advanceDelivery(joao.id, o.id, "READY", CODE)).rejects.toThrow(/voltar/);
    await expect(staff.advanceDelivery(joao.id, o.id, "READY", "000000")).rejects.toThrow(/voltar/);
    await expect(staff.askStoreToConfirm(joao.id, o.id, "LEFT_WITH", "vizinha")).rejects.toThrow(/voltar/);
    expect(await row(o.id)).toMatchObject({ status: "READY", fail: { answer: "RETURN" }, handoff: { misses: 0, askedAt: null } });
    await answer(o.id, "RETRY");
    expect(await staff.advanceDelivery(joao.id, o.id, "READY", CODE)).toBe("COMPLETED");
  });
  it("a resposta que chega no meio também vale", async () => {
    const o = await order();
    await report(o.id);
    let late: Promise<unknown> = Promise.resolve();
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${o.id} FOR UPDATE`;
      late = staff.advanceDelivery(joao.id, o.id, "READY", CODE).catch((e: Error) => e);
      await new Promise((r) => setTimeout(r, 300));
      await tx.deliveryFail.update({ where: { orderId: o.id }, data: { answer: "RETURN" } });
      await tx.order.update({ where: { id: o.id }, data: { updatedAt: new Date() } });
    });
    expect(await late).toBeInstanceOf(Error);
    expect((await row(o.id)).status).toBe("READY");
  });
  it("o recado volta para quem escreveu, para corrigir sem perder", async () => {
    const o = await order();
    await report(o.id, "ADDRESS", "portão azul");
    expect((await mine(o.id))?.fail).toEqual({ reason: "ADDRESS", state: "WAITING", note: "portão azul" });
  });
});

describe("o que vinha de antes não volta a valer", () => {
  it("\"Estou chegando\" é apagado; na outra tentativa avisa de novo. A posição ligada continua", async () => {
    const o = await order();
    await startShare(joao.id, o.id);
    await arriving(joao.id, o.id);
    await report(o.id);
    expect((await row(o.id)).track).toMatchObject({ arrivingAt: null, spotAt: expect.any(Date) });
    await answer(o.id, "RETRY");
    expect((await seen(o.id)).track?.arrivingAt ?? null).toBeNull();
    expect(await arriving(joao.id, o.id)).toEqual({ first: true });
  });
  it("agendado que voltou não recebe mais o lembrete de preparar", async () => {
    const o = await order();
    await report(o.id);
    await answer(o.id, "BACK");
    expect((await row(o.id)).storeRemindedAt).not.toBeNull();
  });
});

describe("a loja responde", () => {
  it("tentar de novo: avisa quem entrega; se não der outra vez, conta a segunda e avisa a loja", async () => {
    const o = await order();
    await report(o.id);
    await settle();
    pushes.length = 0;
    expect(await answer(o.id, "RETRY")).toMatchObject({ ok: true });
    await settle();
    expect(pushes.filter((p) => p.url?.includes("/motoboy/entregas"))).toHaveLength(1);
    expect((await mine(o.id))?.fail).toMatchObject({ state: "RETRY" });
    expect((await seen(o.id)).fail).toBeNull();
    pushes.length = 0;
    await report(o.id, "REFUSED");
    await settle();
    expect(pushes.filter((p) => p.url?.includes("/painel/pedidos"))).toHaveLength(1);
    expect((await board(o.id)).fail).toMatchObject({ state: "WAITING", reason: "REFUSED", tries: 2 });
  });
  it("voltar para a loja: a posição some e não liga de novo; só a loja encerra", async () => {
    const o = await order();
    await startShare(joao.id, o.id);
    expect(await saveSpot(joao.id, o.id, { lat: -21.7, lng: -50.7, accuracy: 5 })).toBe("saved");
    await report(o.id);
    await answer(o.id, "RETURN");
    expect((await row(o.id)).track).toBeNull();
    await expect(startShare(joao.id, o.id)).rejects.toThrow();
    expect(await saveSpot(joao.id, o.id, { lat: -21.7, lng: -50.7, accuracy: 5 })).toBe("stopped");
    expect(await mine(o.id)).toMatchObject({ status: "READY", track: null, fail: { state: "RETURN" } });
    expect(await report(o.id)).toMatchObject({ ok: false });
    expect(await seen(o.id)).toMatchObject({ track: null, fail: { state: "RETURN" } });
    // mudou de ideia com ele ainda na rua
    await answer(o.id, "RETRY");
    await startShare(joao.id, o.id);
    expect((await mine(o.id))?.track?.sharing).toBe(true);
  });
  it("recebeu de volta: o pedido volta para a loja, sem entregador, e pode sair de novo com outra pessoa", async () => {
    const o = await order();
    await report(o.id);
    await answer(o.id, "RETURN");
    expect(await answer(o.id, "BACK")).toMatchObject({ ok: true });
    const now = await row(o.id);
    expect(now).toMatchObject({ status: "ACCEPTED", readyAt: null, courierId: null, track: null, handoff: { code: CODE } });
    expect(now.acceptedAt).not.toBeNull();
    expect(await mine(o.id)).toBeUndefined();
    expect((await board(o.id)).fail).toMatchObject({ state: "BACK" });
    expect((await seen(o.id)).fail).toMatchObject({ state: "BACK" });
    await staff.assignCourier(shop.store.id, o.id, zeId);
    expect(await mine(o.id, zeId)).toMatchObject({ status: "ACCEPTED", fail: null, ask: { accepted: false } });
    await staff.advanceDelivery(ze.id, o.id, "ACCEPTED");
    expect((await row(o.id)).fail).toBeNull();
    expect(await staff.advanceDelivery(ze.id, o.id, "READY", CODE)).toBe("COMPLETED");
  });
  it("sem aviso do entregador não há o que responder; outra loja não responde; resposta inválida não entra", async () => {
    const o = await order();
    expect((await answer(o.id, "RETURN")).ok).toBe(false);
    await report(o.id);
    expect((await answer(o.id, "RETURN", ze)).ok).toBe(false);
    expect((await answer(o.id, "RETURN", null)).ok).toBe(false);
    expect((await answer(o.id, "NADA")).ok).toBe(false);
    expect((await row(o.id)).fail?.answer).toBeNull();
  });
  it("receber de volta ao mesmo tempo que o código certo: um só vale", async () => {
    for (let i = 0; i < 6; i++) {
      const o = await order();
      await report(o.id);
      const [a, b] = await Promise.allSettled([answer(o.id, "BACK"), staff.advanceDelivery(joao.id, o.id, "READY", CODE)]);
      const end = await row(o.id);
      const back = a.status === "fulfilled" && a.value.ok;
      expect(back).not.toBe(b.status === "fulfilled");
      expect(end.status).toBe(back ? "ACCEPTED" : "COMPLETED");
    }
  });
  it("a entrega é concluída enquanto a loja responde: a resposta espera, e não reabre o pedido", async () => {
    const o = await order();
    await report(o.id);
    let late: Promise<unknown> = Promise.resolve();
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${o.id} FOR UPDATE`;
      late = answerFail(shop.store.id, o.id, "BACK").catch((e: Error) => e);
      await new Promise((r) => setTimeout(r, 300));
      await tx.order.update({ where: { id: o.id }, data: { status: "COMPLETED", completedAt: new Date() } });
    });
    expect(await late).toBeInstanceOf(Error);
    expect((await row(o.id)).status).toBe("COMPLETED");
  });
});

describe("quem vê o quê, e o fim", () => {
  it("o cliente sabe que não foi achado, sem o texto do entregador; recusou ou outro motivo, só que não deu", async () => {
    const o = await order();
    await report(o.id, "NO_ANSWER", "portão azul");
    expect((await seen(o.id)).fail).toEqual({ state: "WAITING", reason: "NO_ANSWER" });
    expect(JSON.stringify(await seen(o.id))).not.toContain("portão azul");
    await report(o.id, "REFUSED", "falou que não quer");
    expect((await seen(o.id)).fail).toEqual({ state: "WAITING", reason: null });
  });
  it("trocar o entregador na rua apaga o relato do anterior", async () => {
    const o = await order();
    await report(o.id);
    await staff.assignCourier(shop.store.id, o.id, zeId);
    expect((await row(o.id)).fail).toBeNull();
    expect((await mine(o.id, zeId))?.fail).toBeNull();
  });
  it("cancelar apaga; a faxina leva o que sobrou", async () => {
    const [a, b] = [await order(), await order()];
    await report(a.id);
    await report(b.id);
    me = shop.owner as TestUser;
    expect((await cancelOrderAction({ orderId: a.id, reason: "Cliente não atendeu" })).ok).toBe(true);
    expect((await row(a.id)).fail).toBeNull();
    await purgeFails(new Date());
    expect((await row(b.id)).fail).not.toBeNull();
    await purgeFails(new Date(Date.now() + (FAIL_KEEP_DAYS + 1) * 86_400_000));
    expect((await row(b.id)).fail).toBeNull();
  });
});
