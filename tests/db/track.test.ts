/** Acompanhamento da entrega: "Estou chegando" e a última posição, só de quem está com o pedido, só enquanto está a caminho. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

type U = { id: string; role: string; name: string };
let me: U | null = null;
const as = (u: U | null) => void (me = u);
const pushes: { to: string; title: string; body: string; url?: string }[] = [];
const jobs: Promise<unknown>[] = [];
const ended: string[] = [];
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), redirect: (to: string) => { throw new Error(`foi para ${to}`); } }));
const whats = vi.hoisted(() => ({ send: vi.fn(async () => undefined) }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void jobs.push(Promise.resolve().then(fn)) }));
vi.mock("@/lib/push-device", () => ({ rememberPushDevice: async () => undefined }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), getCurrentUser: async () => me, destroySession: async () => void ended.push(me?.id ?? "ninguém"), renewSession: async () => undefined, requireUser: async () => me, requireMerchant: async () => ({ user: me }) }));
vi.mock("@/lib/whatsapp/status", async (orig) => ({ ...(await orig<typeof import("@/lib/whatsapp/status")>()), sendOrderStatusWhatsApp: whats.send }));
vi.mock("web-push", async (orig) => {
  const real = await orig<typeof import("web-push")>();
  const sendNotification = async (sub: { endpoint: string }, body: string) => void pushes.push({ to: sub.endpoint.split("/").pop()!, ...JSON.parse(body) });
  return { ...real, default: { ...(real as unknown as { default: object }).default, sendNotification }, sendNotification };
});

const { NextRequest } = await import("next/server");
const staff = await import("@/lib/staff");
const track = await import("@/lib/track");
const { notifyArriving, notifyCourier } = await import("@/lib/push");
const actions = await import("@/app/motoboy/track-actions");
const { POST } = await import("@/app/api/motoboy/posicao/route");
const { GET: getSpot } = await import("@/app/api/painel/pedidos/[id]/posicao/route");
const { GET: getBoard } = await import("@/app/api/painel/pedidos/route");
const { GET: getMine } = await import("@/app/api/pedido/[id]/posicao/route");
const { GET: getOrder } = await import("@/app/api/pedido/[id]/route");
const { advanceOrder, cancelOrderByStore, createAppOrder, deleteOrderByStore, getOrderBoard, getTrackedOrder, orderToken, pageSnapshot, trackingSnapshot, watchOrder } = await import("@/lib/orders");
const { cutAccess } = await import("@/lib/courier/access");
const { purgeOldData } = await import("@/lib/retention");
const { eraseAccount } = await import("@/lib/account-deletion");

const TAG = `posicao-${randomUUID().slice(0, 8)}`;
const MIN = 60_000;
const HERE = { lat: -21.92345, lng: -50.71234, accuracy: 12 };
const THERE = { lat: -21.93456, lng: -50.72345, accuracy: 20 };
let owner: U, joao: U, ze: U, client: U;
type Shop = { id: string; productId: string; joao: string; ze: string };
let a: Shop, b: Shop;
const allDay = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["00:00", "23:59"]]])));
const user = (name: string, role: "MERCHANT" | "CUSTOMER" = "CUSTOMER"): Promise<U> =>
  db.user.create({ data: { email: `${TAG}-${name}@teste.vitraa`, name, passwordHash: "x", role }, select: { id: true, role: true, name: true } });
async function join(storeId: string, u: U) {
  const { id, token } = await staff.inviteStaff(storeId, u.name, "COURIER");
  await staff.acceptInvite(token, u.id);
  // quem volta depois de um acesso com data fica na linha antiga
  return (await db.storeStaff.findUnique({ where: { id } }))?.id ?? (await db.storeStaff.findFirstOrThrow({ where: { storeId, userId: u.id } })).id;
}
async function shop(slug: string): Promise<Shop> {
  const category = await db.category.findFirstOrThrow({ where: { slug: { in: ["lanches", "lanchonetes", "restaurantes", "pizzarias"] } }, select: { id: true } });
  const s = await db.store.create({
    data: { slug, ownerId: owner.id, categoryId: category.id, name: "Loja do Teste", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE", openingHours: allDay, acceptingOrders: true, pickupAvailable: true, deliveryAvailable: true, deliveryFee: 0,
      products: { create: { name: "Lanche", description: "", price: 2000, section: "Lanches" } } } as Parameters<typeof db.store.create>[0]["data"],
  });
  return { id: s.id, productId: (await db.product.findFirstOrThrow({ where: { storeId: s.id } })).id, joao: await join(s.id, joao), ze: await join(s.id, ze) };
}
let phone = 18991400000;
/** pedido aceito com o João; `road`: já saiu para entrega */
async function order(s: Shop, { road = true, mode = "DELIVERY" as "DELIVERY" | "PICKUP" } = {}) {
  const idemKey = randomUUID();
  const o = await createAppOrder(
    { idemKey, storeId: s.id, lines: [{ productId: s.productId, qty: 1, note: "" }], mode, coupon: null, customer: { name: "Cliente Silva", phone: String(phone++), address: mode === "DELIVERY" ? "Rua B, 20, Centro" : "", reference: "" }, payment: "CASH", changeFor: null } as Parameters<typeof createAppOrder>[0],
    null,
  );
  if (mode === "DELIVERY") await staff.assignCourier(s.id, o.id, s.joao);
  await advanceOrder(s.id, o.id, "NEW", 30);
  if (road) await advanceOrder(s.id, o.id, "ACCEPTED");
  return { id: o.id, token: orderToken(idemKey)! };
}
/** a caminho, com a posição do João */
async function shared(s = a, now = new Date()) {
  const o = await order(s);
  await track.startShare(joao.id, o.id);
  expect(await track.saveSpot(joao.id, o.id, HERE, now)).toBe("saved");
  return o;
}
const row = (orderId: string) => db.orderTrack.findUnique({ where: { orderId } });
const seen = async (o: { id: string; token: string }) => trackingSnapshot((await getTrackedOrder(o.id, o.token, null))!).track;
const settle = async () => void (await Promise.all(jobs.splice(0)));
const stamp = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id } })).updatedAt.getTime();
const watch = (o: { id: string; token: string }) => watchOrder(o.id, o.token, null, { endpoint: "https://fcm.googleapis.com/fcm/send/cliente", p256dh: "p", auth: "a" });
const send = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request("http://loja.teste/api/motoboy/posicao", { method: "POST", headers: { host: "loja.teste", origin: "http://loja.teste", "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) }));

beforeAll(async () => {
  [owner, joao, ze, client] = await Promise.all([user("Dona", "MERCHANT"), user("Joao"), user("Ze"), user("Cliente")]);
  a = await shop(TAG);
  b = await shop(`${TAG}-b`);
});
beforeEach(async () => {
  await settle();
  pushes.length = 0;
  whats.send.mockClear();
  as(joao);
  await db.order.deleteMany({ where: { storeId: { in: [a.id, b.id] } } });
  await db.rateLimit.deleteMany({});
});
afterAll(async () => {
  await settle();
  const stores = { storeId: { in: [a.id, b.id] } };
  await db.order.deleteMany({ where: stores });
  await db.storeEvent.deleteMany({ where: stores });
  await db.product.deleteMany({ where: stores });
  await db.store.deleteMany({ where: { id: { in: [a.id, b.id] } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
});

describe("estou chegando", () => {
  it("marca uma vez e avisa o cliente uma vez, com o código e sem WhatsApp", async () => {
    const o = await order(a);
    await watch(o);
    const code = (await db.orderHandoff.findUniqueOrThrow({ where: { orderId: o.id } })).code;
    const both = await Promise.all([actions.arrivingAction({ orderId: o.id }), actions.arrivingAction({ orderId: o.id })]);
    expect(both.map((r) => r.ok)).toEqual([true, true]);
    const at = (await row(o.id))!.arrivingAt;
    expect(await actions.arrivingAction({ orderId: o.id })).toMatchObject({ ok: true });
    await settle();
    expect((await row(o.id))!.arrivingAt).toEqual(at);
    expect(pushes).toHaveLength(1);
    expect(pushes[0]).toMatchObject({ to: "cliente", title: expect.stringContaining("Quem entrega está chegando"), body: expect.stringContaining(`Código de entrega: ${code}`) });
    expect(whats.send).not.toHaveBeenCalled();
    expect(await seen(o)).toEqual({ arrivingAt: at!.toISOString(), spot: null });
  });
  it("a resposta ao entregador não leva o código", async () => {
    const o = await order(a);
    await db.orderHandoff.update({ where: { orderId: o.id }, data: { code: "9407" } });
    expect(JSON.stringify(await actions.arrivingAction({ orderId: o.id }))).not.toContain("9407");
  });
  it("concluído antes de o aviso sair: não avisa", async () => {
    const o = await order(a);
    await watch(o);
    await track.arriving(joao.id, o.id);
    await advanceOrder(a.id, o.id, "READY");
    await notifyArriving(o.id);
    expect(pushes).toHaveLength(0);
  });
});

describe("aviso ao entregador", () => {
  it("abre a entrega no app; a cancelada abre a lista", async () => {
    await db.pushSubscription.create({ data: { userId: joao.id, endpoint: "https://fcm.googleapis.com/fcm/send/joao", p256dh: "p", auth: "a" } });
    const o = await order(a);
    await notifyCourier(o.id, "ASSIGNED");
    await cancelOrderByStore(a.id, o.id, "Acabou o gás");
    await notifyCourier(o.id, "CANCELLED");
    expect(pushes.map((p) => p.url)).toEqual([`/motoboy/entregas?pedido=${o.id}`, "/motoboy/entregas"]);
    await db.pushSubscription.deleteMany({ where: { userId: joao.id } });
  });
});

describe("quem pode", () => {
  it("só quem está com o pedido, na entrega a caminho", async () => {
    const [road, waiting, pickup] = [await order(a), await order(a, { road: false }), await order(a, { mode: "PICKUP" })];
    const tries: [U, string][] = [[ze, road.id], [owner, road.id], [client, road.id], [joao, waiting.id], [joao, pickup.id], [joao, "nao-existe"]];
    for (const [u, id] of tries) {
      as(u);
      expect((await actions.arrivingAction({ orderId: id })).ok).toBe(false);
      expect((await actions.startShareAction({ orderId: id })).ok).toBe(false);
      expect(await track.saveSpot(u.id, id, HERE)).toBe("stopped");
    }
    as(null);
    expect((await actions.arrivingAction({ orderId: road.id })).ok).toBe(false);
    expect((await actions.stopShareAction({ orderId: road.id })).ok).toBe(false);
    expect(await db.orderTrack.count({ where: { orderId: { in: [road.id, waiting.id, pickup.id] } } })).toBe(0);
  });
  it("outra pessoa não desliga nem manda no lugar de quem compartilha", async () => {
    const o = await shared();
    await track.stopShare(ze.id, o.id);
    expect(await track.saveSpot(ze.id, o.id, THERE, new Date(Date.now() + MIN))).toBe("stopped");
    expect(await row(o.id)).toMatchObject({ lat: HERE.lat, lng: HERE.lng });
  });
  it("acesso com data: vale enquanto termina a entrega, e não depois disso", async () => {
    const o = await shared();
    try {
      await db.storeStaff.update({ where: { id: a.joao }, data: { endsAt: new Date(Date.now() - MIN) } });
      expect(await track.saveSpot(joao.id, o.id, THERE, new Date(Date.now() + MIN))).toBe("saved");
      await db.storeStaff.update({ where: { id: a.joao }, data: { endsAt: new Date(Date.now() - 13 * 60 * MIN) } });
      expect(await track.saveSpot(joao.id, o.id, HERE, new Date(Date.now() + 2 * MIN))).toBe("stopped");
    } finally {
      await db.storeStaff.update({ where: { id: a.joao }, data: { endsAt: null } });
    }
  });
});

describe("a posição", () => {
  it("sem ligar, não guarda nada", async () => {
    const o = await order(a);
    expect(await track.saveSpot(joao.id, o.id, HERE)).toBe("stopped");
    await track.arriving(joao.id, o.id);
    expect(await track.saveSpot(joao.id, o.id, HERE)).toBe("stopped");
    expect((await row(o.id))!.lat).toBeNull();
  });
  it("guarda só a última, de 5 em 5 segundos; antes disso, ignora", async () => {
    const t = Date.now();
    const o = await shared(a, new Date(t));
    expect(await track.saveSpot(joao.id, o.id, THERE, new Date(t + 2_000))).toBe("ignored");
    expect(await row(o.id)).toMatchObject(HERE);
    expect(await track.saveSpot(joao.id, o.id, THERE, new Date(t + 5_000))).toBe("saved");
    expect(await row(o.id)).toMatchObject({ ...THERE, spotAt: new Date(t + 5_000) });
    expect(await db.orderTrack.count({ where: { orderId: o.id } })).toBe(1);
  });
  it("ligar de novo no mesmo pedido não perde a posição", async () => {
    const o = await shared();
    await track.startShare(joao.id, o.id);
    expect(await row(o.id)).toMatchObject(HERE);
  });
  it("recusa número inválido e precisão ruim", async () => {
    const o = await order(a);
    await track.startShare(joao.id, o.id);
    for (const bad of [{ lat: NaN }, { lng: NaN }, { accuracy: NaN }, { lat: 91 }, { lat: -91 }, { lng: 181 }, { lng: -Infinity }, { accuracy: -1 }, { lat: "1" as unknown as number }])
      expect(await track.saveSpot(joao.id, o.id, { ...HERE, ...bad })).toBe("invalid");
    expect(await track.saveSpot(joao.id, o.id, { ...HERE, accuracy: 501 })).toBe("imprecise");
    expect((await row(o.id))!.lat).toBeNull();
    expect(await track.saveSpot(joao.id, o.id, { ...HERE, accuracy: 500 })).toBe("saved");
  });
  it("um pedido por vez, em todas as lojas: ligar em um apaga a posição do outro", async () => {
    const first = await shared(a);
    const second = await order(b);
    expect((await actions.startShareAction({ orderId: second.id })).ok).toBe(true);
    expect(await row(first.id)).toMatchObject({ lat: null, lng: null, accuracy: null, spotAt: null });
    expect(await track.saveSpot(joao.id, first.id, HERE, new Date(Date.now() + MIN))).toBe("stopped");
    expect(await seen(first)).toBeNull();
  });
  it("ligar em dois ao mesmo tempo termina com um só", async () => {
    const [x, y] = [await order(a), await order(b)];
    for (let i = 0; i < 5; i++) {
      await Promise.all([track.startShare(joao.id, x.id), track.startShare(joao.id, y.id)]);
      expect(await db.orderTrack.count({ where: { orderId: { in: [x.id, y.id] }, spotAt: { not: null } } })).toBe(1);
    }
  });
  it("parar apaga; de novo não é erro; sem dizer o pedido, para todos", async () => {
    const o = await shared();
    await track.arriving(joao.id, o.id);
    for (let i = 0; i < 2; i++) expect(await actions.stopShareAction({ orderId: o.id })).toMatchObject({ ok: true });
    expect(await row(o.id)).toMatchObject({ lat: null, lng: null, accuracy: null, spotAt: null, arrivingAt: expect.any(Date) });
    expect(await track.saveSpot(joao.id, o.id, THERE, new Date(Date.now() + MIN))).toBe("stopped");
    await track.startShare(joao.id, o.id);
    await track.stopShare(joao.id);
    expect((await row(o.id))!.spotAt).toBeNull();
  });
});

describe("a posição some com o fim da entrega", () => {
  const ends: [string, (id: string) => Promise<unknown>][] = [
    ["concluída pela loja", (id) => advanceOrder(a.id, id, "READY")],
    ["concluída pelo entregador", async (id) => staff.advanceDelivery(joao.id, id, "READY", (await db.orderHandoff.findUniqueOrThrow({ where: { orderId: id } })).code)],
    ["cancelada", (id) => cancelOrderByStore(a.id, id, "Acabou o gás")],
    ["pedido apagado", (id) => deleteOrderByStore(a.id, id)],
    ["troca de entregador", (id) => staff.assignCourier(a.id, id, a.ze)],
    ["sem entregador", (id) => staff.assignCourier(a.id, id, null)],
  ];
  it.each(ends)("%s", async (_name, end) => {
    const o = await shared();
    await end(o.id);
    expect(await row(o.id)).toBeNull();
    expect(await track.saveSpot(joao.id, o.id, THERE, new Date(Date.now() + MIN))).toBe("stopped");
    expect(await row(o.id)).toBeNull();
  });
  it("escolher de novo a mesma pessoa não interrompe", async () => {
    const o = await shared();
    await staff.assignCourier(a.id, o.id, a.joao);
    expect(await row(o.id)).toMatchObject(HERE);
  });
  it("ligar a posição, parar ou trocar a pessoa não trava quem está concluindo", async () => {
    const { recordRide } = await import("@/lib/courier/rides");
    for (const other of [(id: string) => track.startShare(joao.id, id), (id: string) => track.stopShare(joao.id, id), async (id: string) => staff.assignCourier(a.id, id, (await db.order.findUniqueOrThrow({ where: { id } })).courierId)]) {
      const o = await shared();
      let waits: Promise<unknown> = Promise.resolve();
      await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${o.id} FOR UPDATE`;
        // já segura a pessoa e espera o pedido
        waits = other(o.id).catch((e: unknown) => e);
        await new Promise((r) => setTimeout(r, 300));
        await recordRide(tx, o.id);
      });
      expect(String(await waits)).not.toMatch(/deadlock|40P01/);
      expect(await db.courierRide.count({ where: { orderId: o.id } })).toBe(1);
    }
  });
  it("posição e conclusão ao mesmo tempo: não sobra nada", async () => {
    for (let i = 0; i < 5; i++) {
      const o = await shared();
      await Promise.all([track.saveSpot(joao.id, o.id, THERE, new Date(Date.now() + MIN)), advanceOrder(a.id, o.id, "READY"), track.startShare(joao.id, o.id).catch(() => undefined)]);
      expect(await row(o.id)).toBeNull();
    }
  });
  it("retirado da equipe, acesso cortado e conta apagada", async () => {
    const rider = await user("Rui");
    const enter = async () => {
      const id = await join(a.id, rider);
      const o = await order(a);
      await staff.assignCourier(a.id, o.id, id);
      await track.startShare(rider.id, o.id);
      expect(await track.saveSpot(rider.id, o.id, HERE)).toBe("saved");
      return { id, o };
    };
    const x = await enter();
    await staff.removeStaff(a.id, x.id);
    expect(await row(x.o.id)).toBeNull();
    const y = await enter();
    await db.storeStaff.update({ where: { id: y.id }, data: { endsAt: new Date(Date.now() + 60 * MIN) } });
    await db.$transaction((tx) => cutAccess(tx, y.id, new Date()));
    expect(await row(y.o.id)).toBeNull();
    const z = await enter();
    await db.courierEntry.create({ data: { userId: rider.id, kind: "FUEL", cents: 3000, day: new Date("2027-01-10") } });
    expect(await eraseAccount(rider.id)).toMatchObject({ ok: true, mode: "deleted" });
    expect(await row(z.o.id)).toBeNull();
    expect(await db.courierEntry.count({ where: { userId: rider.id } })).toBe(0);
  });
  it("conta de quem também tem loja, que só fica sem dados: as anotações e a posição saem", async () => {
    const both = await user("Lia", "MERCHANT");
    const { categoryId } = await db.store.findUniqueOrThrow({ where: { id: a.id } });
    await db.store.create({ data: { slug: `${TAG}-lia`, ownerId: both.id, categoryId, name: "Loja da Lia", whatsapp: "18990000001", city: "Rinópolis", state: "SP", address: "Rua C, 1", neighborhood: "Centro", status: "ACTIVE" } as Parameters<typeof db.store.create>[0]["data"] });
    try {
      const id = await join(a.id, both);
      const o = await order(a);
      await staff.assignCourier(a.id, o.id, id);
      await track.startShare(both.id, o.id);
      await track.saveSpot(both.id, o.id, HERE);
      await db.courierEntry.create({ data: { userId: both.id, kind: "INCOME", cents: 3000, day: new Date("2027-01-10") } });
      expect(await eraseAccount(both.id)).toMatchObject({ ok: true, mode: "anonymized" });
      expect(await row(o.id)).toBeNull();
      expect(await db.courierEntry.count({ where: { userId: both.id } })).toBe(0);
    } finally {
      await db.store.deleteMany({ where: { ownerId: both.id } });
      await db.user.deleteMany({ where: { id: both.id } });
    }
  });
  it("a faxina tira o que sobrou há mais de um dia e deixa o de hoje", async () => {
    const [old, fresh, mark] = [await order(a), await order(a), await order(a)];
    const day = new Date(Date.now() - 25 * 60 * MIN);
    await db.orderTrack.createMany({
      data: [
        { orderId: old.id, staffId: a.joao, ...HERE, spotAt: day, createdAt: day },
        { orderId: fresh.id, staffId: a.joao, ...HERE, spotAt: new Date(), createdAt: day },
        { orderId: mark.id, staffId: a.joao, arrivingAt: day, createdAt: day },
      ],
    });
    expect((await purgeOldData()).tracks).toBeGreaterThanOrEqual(2);
    expect([await row(old.id), await row(mark.id)]).toEqual([null, null]);
    expect(await row(fresh.id)).not.toBeNull();
  });
});

describe("sair da conta", () => {
  const outs = async () => {
    const [auth, painel] = [await import("@/app/(auth)/actions"), await import("@/app/painel/conta/actions")];
    return { sair: auth.logout, "sair de todos": auth.logoutEverywhere, "sair pelo painel": painel.logout, "trocar de conta": (await import("@/app/motoboy/comecar/actions")).switchAccountAction };
  };
  it("apaga a posição no servidor antes de encerrar a sessão", async () => {
    for (const [name, out] of Object.entries(await outs())) {
      const o = await shared();
      as(joao);
      ended.length = 0;
      await expect(out(), name).rejects.toThrow(/foi para/);
      expect(ended, name).toEqual([joao.id]);
      expect(await row(o.id), name).toMatchObject({ lat: null, spotAt: null });
    }
  });
  it("se apagar falhar, ou sem conta, a pessoa sai do mesmo jeito", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = vi.spyOn(db, "$transaction").mockRejectedValueOnce(new Error("banco fora"));
    as(joao);
    ended.length = 0;
    await expect((await outs()).sair()).rejects.toThrow("foi para /");
    expect(broken).toHaveBeenCalled();
    broken.mockRestore();
    as(null);
    await expect((await outs()).sair()).rejects.toThrow("foi para /");
    expect(ended).toEqual([joao.id, "ninguém"]);
    log.mockRestore();
  });
});

describe("quem vê", () => {
  it("o cliente e a loja, com a hora; o entregador só sabe que está ligado", async () => {
    const o = await shared();
    const view = { arrivingAt: null, spot: { lat: HERE.lat, lng: HERE.lng, at: (await row(o.id))!.spotAt!.toISOString() } };
    expect(await seen(o)).toEqual(view);
    expect((await getOrderBoard(a.id))[0].track).toEqual(view);
    const list = await staff.courierDeliveries(a.joao, a.id);
    expect(list.open[0].track).toEqual({ arriving: false, sharing: true });
    expect(JSON.stringify(list)).not.toContain("21.92");
  });
  it("aceito e ainda não saiu: a entrega não tem acompanhamento", async () => {
    await order(a, { road: false });
    expect((await staff.courierDeliveries(a.joao, a.id)).open[0].track).toBeNull();
  });
  it("sem o link nem a conta, não abre", async () => {
    const o = await shared();
    const get = (t: string) => getOrder(new NextRequest(`http://x/api/pedido/${o.id}?t=${t}`), { params: Promise.resolve({ id: o.id }) });
    as(ze);
    expect((await get("errado")).status).toBe(404);
    expect((await (await get(o.token)).json()).track.spot.lat).toBe(HERE.lat);
  });
  it("mais de 15 minutos, outra pessoa ou outro status: é como se não existisse", async () => {
    const o = await shared();
    const set = (data: Parameters<typeof db.orderTrack.update>[0]["data"]) => db.orderTrack.update({ where: { orderId: o.id }, data });
    await set({ spotAt: new Date(Date.now() - 14 * MIN) });
    expect((await seen(o))!.spot).not.toBeNull();
    await set({ spotAt: new Date(Date.now() - 16 * MIN) });
    expect(await seen(o)).toBeNull();
    expect((await getOrderBoard(a.id))[0].track).toBeNull();
    await set({ spotAt: new Date(), arrivingAt: new Date(), staffId: a.ze });
    expect(await seen(o)).toBeNull();
    expect((await staff.courierDeliveries(a.joao, a.id)).open[0].track).toEqual({ arriving: false, sharing: false });
    await set({ staffId: a.joao });
    await db.order.update({ where: { id: o.id }, data: { status: "COMPLETED" } });
    expect(await seen(o)).toBeNull();
  });
  it("o pedido lido para a página não leva a linha crua nem o entregador", async () => {
    const o = await shared();
    const t = (await getTrackedOrder(o.id, o.token, null))!;
    expect(t).not.toHaveProperty("courierId");
    expect(JSON.stringify(t)).not.toContain(a.joao);
  });
  it("a loja consulta só a posição do pedido aberto; outras pessoas não", async () => {
    const o = await shared();
    const get = () => getSpot(new Request("http://x"), { params: Promise.resolve({ id: o.id }) });
    for (const u of [null, joao, ze, client]) {
      as(u);
      expect((await get()).status).toBe(404);
    }
    as(owner);
    const r = await get();
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect((await r.json()).track.spot.lat).toBe(HERE.lat);
    await advanceOrder(a.id, o.id, "READY");
    expect(await (await get()).json()).toEqual({ track: null, now: expect.any(String) });
  });
  it("o cliente busca só a posição: ponto, hora e a hora do servidor; quem não pode ver o pedido não vê nada", async () => {
    const o = await shared();
    const get = async (t: string | null, id = o.id) => {
      const r = await getMine(new NextRequest(`http://x/api/pedido/x/posicao${t ? `?t=${t}` : ""}`), { params: Promise.resolve({ id }) });
      return { status: r.status, cache: r.headers.get("cache-control"), text: await r.text() };
    };
    for (const [u, t] of [[null, null], [null, "errado"], [joao, null], [ze, "errado"], [client, null], [owner, null]] as const) {
      as(u);
      expect((await get(t)).status).toBe(404);
    }
    as(null);
    expect((await get(o.token, "a\0b")).status).toBe(404);
    const r = await get(o.token);
    expect([r.status, r.cache]).toEqual([200, "private, no-store"]);
    expect(JSON.parse(r.text)).toEqual({ track: { arrivingAt: null, spot: { lat: HERE.lat, lng: HERE.lng, at: expect.any(String) } }, now: expect.any(String) });
    await db.order.update({ where: { id: o.id }, data: { userId: client.id } });
    as(client);
    expect((await get(null)).status).toBe(200);
    as(null);
    const gone = { track: null, now: expect.any(String) };
    await track.stopShare(joao.id, o.id);
    expect(JSON.parse((await get(o.token)).text)).toEqual(gone);
    await track.startShare(joao.id, o.id);
    await track.saveSpot(joao.id, o.id, THERE);
    expect(JSON.parse((await get(o.token)).text).track.spot.lat).toBe(THERE.lat);
    await db.orderTrack.update({ where: { orderId: o.id }, data: { spotAt: new Date(Date.now() - 16 * MIN) } });
    expect(JSON.parse((await get(o.token)).text)).toEqual(gone);
    await db.orderTrack.update({ where: { orderId: o.id }, data: { spotAt: new Date() } });
    await advanceOrder(a.id, o.id, "READY");
    expect(JSON.parse((await get(o.token)).text)).toEqual(gone);
  });
  it("a posição voltou depois de vencida: o quadro da loja busca a lista de novo", async () => {
    const o = await shared();
    await db.orderTrack.update({ where: { orderId: o.id }, data: { spotAt: new Date(Date.now() - 16 * MIN) } });
    const before = await stamp(o.id);
    await track.saveSpot(joao.id, o.id, THERE);
    expect(await stamp(o.id)).toBeGreaterThan(before);
  });
});

describe("o quadro da loja não recarrega a cada posição", () => {
  it("muda na primeira posição, no 'estou chegando' e ao parar; nas seguintes, não", async () => {
    const o = await order(a);
    await track.startShare(joao.id, o.id);
    let last = await stamp(o.id);
    const moved = async () => {
      const now = await stamp(o.id);
      const did = now > last;
      last = now;
      return did;
    };
    const t = Date.now();
    await track.saveSpot(joao.id, o.id, HERE, new Date(t));
    expect(await moved()).toBe(true);
    as(owner);
    const { version } = await (await getBoard(new Request("http://x/api/painel/pedidos"))).json();
    await track.saveSpot(joao.id, o.id, THERE, new Date(t + 15_000));
    expect(await moved()).toBe(false);
    expect(await (await getBoard(new Request(`http://x/api/painel/pedidos?v=${version}`))).json()).toMatchObject({ unchanged: true });
    await track.arriving(joao.id, o.id);
    expect(await moved()).toBe(true);
    await track.stopShare(joao.id, o.id);
    expect(await moved()).toBe(true);
  });
});

describe("POST /api/motoboy/posicao", () => {
  it("guarda, responde o mínimo e não fica em cache nem em log", async () => {
    const logs = (["log", "warn", "error", "info"] as const).map((k) => vi.spyOn(console, k).mockImplementation(() => {}));
    const o = await order(a);
    await track.startShare(joao.id, o.id);
    const r = await send({ orderId: o.id, ...HERE });
    expect([r.status, await r.json(), r.headers.get("cache-control")]).toEqual([200, { ok: true }, "no-store"]);
    expect(await row(o.id)).toMatchObject(HERE);
    expect((await send({ orderId: o.id, ...THERE })).status).toBe(200);
    expect(await row(o.id)).toMatchObject(HERE);
    expect(JSON.stringify(logs.flatMap((l) => l.mock.calls))).not.toContain("21.9");
    logs.forEach((l) => l.mockRestore());
  });
  it("cada recusa tem o seu código", async () => {
    const o = await order(a);
    const body = { orderId: o.id, ...HERE };
    const stopped = await send(body);
    expect([stopped.status, await stopped.json()]).toEqual([409, { error: "stopped" }]);
    await track.startShare(joao.id, o.id);
    expect((await send({ ...body, accuracy: 900 })).status).toBe(422);
    for (const bad of [{ ...body, lat: 200 }, { ...body, lng: null }, { orderId: o.id }, "{", "null", { ...body, orderId: 1 }]) expect((await send(bad)).status).toBe(400);
    expect((await send({ ...body, x: "a".repeat(2_000) })).status).toBe(413);
    for (const origin of ["http://outro.teste", "null", ""]) expect((await send(body, { origin })).status).toBe(403);
    as(null);
    expect((await send(body)).status).toBe(401);
    expect((await row(o.id))!.lat).toBeNull();
  });
  it("guarda a hora da leitura, não a da chegada; idade sem sentido é recusada", async () => {
    const o = await order(a);
    await track.startShare(joao.id, o.id);
    const t = Date.now();
    expect((await send({ orderId: o.id, ...HERE, age: 8_000 })).status).toBe(200);
    const at = (await row(o.id))!.spotAt!.getTime();
    expect(at - (t - 8_000)).toBeGreaterThanOrEqual(0);
    expect(at - (t - 8_000)).toBeLessThan(5_000);
    for (const age of [-1, 60_001, "1", null]) expect((await send({ orderId: o.id, ...HERE, age })).status).toBe(400);
  });
  it("a página do pedido, que o aparelho guarda para abrir sem internet, não leva a posição", async () => {
    const o = await shared();
    const order = (await getTrackedOrder(o.id, o.token, null))!;
    expect(trackingSnapshot(order).track!.spot).toMatchObject({ lat: HERE.lat, lng: HERE.lng });
    const page = pageSnapshot(order);
    expect(page.track).toEqual({ arrivingAt: null, spot: null, later: true });
    expect(JSON.stringify(page)).not.toContain(String(HERE.lat));
    await track.stopShare(joao.id, o.id);
    expect(pageSnapshot((await getTrackedOrder(o.id, o.token, null))!).track).toBeNull();
  });
  it("a hora da leitura não estica o acesso de quem já saiu", async () => {
    const o = await order(a);
    await track.startShare(joao.id, o.id);
    try {
      await db.storeStaff.update({ where: { id: a.joao }, data: { endsAt: new Date(Date.now() - 12 * 60 * MIN - 30_000) } });
      expect((await send({ orderId: o.id, ...HERE, age: 55_000 })).status).toBe(409);
      expect((await row(o.id))!.lat).toBeNull();
    } finally {
      await db.storeStaff.update({ where: { id: a.joao }, data: { endsAt: null } });
    }
  });
  it("limite por pessoa", async () => {
    // este limite conta na memória; os casos de cima já enviaram pela mesma pessoa
    (globalThis as unknown as { __memLimits: Map<string, unknown> }).__memLimits.clear();
    const o = await order(a);
    await track.startShare(joao.id, o.id);
    const codes: number[] = [];
    for (let i = 0; i < 26; i++) codes.push((await send({ orderId: o.id, ...HERE })).status);
    expect(codes.slice(0, 24)).toEqual(Array(24).fill(200));
    expect(codes.slice(24)).toEqual([429, 429]);
  });
  it("o limite não grava no banco: cada envio é uma escrita só", async () => {
    as(await user("Rui"));
    const before = await db.rateLimit.count();
    await send({ orderId: "nao-existe", ...HERE });
    expect(await db.rateLimit.count()).toBe(before);
  });
});
