/** Código de entrega: nasce no aceite, só o cliente vê, o servidor confere, e a loja confirma quando ele falta. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

type U = { id: string; role: string; name: string };
let me: U | null = null;
const as = (u: U | null) => void (me = u);
const pushes: { to: string; title: string; body: string; url?: string }[] = [];
const jobs: Promise<unknown>[] = [];
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void jobs.push(Promise.resolve().then(fn)) }));
vi.mock("@/lib/push-device", () => ({ rememberPushDevice: async () => undefined }));
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => me, renewSession: async () => undefined, requireUser: async () => me, requireMerchant: async () => ({ user: me }) }));
vi.mock("web-push", async (orig) => {
  const real = await orig<typeof import("web-push")>();
  const sendNotification = async (sub: { endpoint: string }, body: string) => void pushes.push({ to: sub.endpoint.split("/").pop()!, ...JSON.parse(body) });
  return { ...real, default: { ...(real as unknown as { default: object }).default, sendNotification }, sendNotification };
});

const staff = await import("@/lib/staff");
const desk = await import("@/app/painel/pedidos/actions");
const team = await import("@/app/equipe/actions");
const { advanceOrder, createAppOrder, getOrderBoard, getTrackedOrder, getUserOrders, orderToken, trackingSnapshot, watchOrder } = await import("@/lib/orders");
const { GET: getDeliveries } = await import("@/app/equipe/[slug]/entregas/route");
const { GET: getBoard } = await import("@/app/api/painel/pedidos/route");
const { GET: getOrder } = await import("@/app/api/pedido/[id]/route");
const { purgeHandoffs, HANDOFF_KEEP_DAYS, CODE_TRIES } = await import("@/lib/handoff");
const { eraseAccount } = await import("@/lib/account-deletion");

const TAG = `codigo-${randomUUID().slice(0, 8)}`;
let owner: U, joao: U, ze: U, client: U;
let storeId = "", productId = "", joaoId = "", zeId = "";
const allDay = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["00:00", "23:59"]]])));
const user = (name: string, role: "MERCHANT" | "CUSTOMER" = "CUSTOMER"): Promise<U> =>
  db.user.create({ data: { email: `${TAG}-${name}@teste.vitraa`, name, passwordHash: "x", role }, select: { id: true, role: true, name: true } });
let phone = 18991300000;
const place = async (mode: "DELIVERY" | "PICKUP" = "DELIVERY", userId: string | null = null) => {
  const idemKey = randomUUID();
  const o = await createAppOrder(
    { idemKey, storeId, lines: [{ productId, qty: 1, note: "" }], mode, coupon: null, customer: { name: "Cliente Silva", phone: String(phone++), address: mode === "DELIVERY" ? "Rua B, 20, Centro" : "", reference: "" }, payment: "CASH", changeFor: null } as Parameters<typeof createAppOrder>[0],
    userId,
  );
  return { id: o.id, token: orderToken(idemKey) };
};
const codeOf = async (orderId: string) => (await db.orderHandoff.findUnique({ where: { orderId } }))?.code ?? null;
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, "0");
const status = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id } })).status;
/** pedido na rua com o João */
const onTheRoad = async (userId: string | null = null) => {
  const o = await place("DELIVERY", userId);
  await staff.assignCourier(storeId, o.id, joaoId);
  await advanceOrder(storeId, o.id, "NEW", 30);
  as(joao);
  expect((await team.advanceDeliveryAction({ orderId: o.id, from: "ACCEPTED" })).ok).toBe(true);
  return { ...o, code: (await codeOf(o.id))! };
};
const deliver = (orderId: string, code?: string) => team.advanceDeliveryAction({ orderId, from: "READY", code });
const settle = async () => void (await Promise.all(jobs.splice(0)));

beforeAll(async () => {
  [owner, joao, ze, client] = await Promise.all([user("Dona", "MERCHANT"), user("Joao"), user("Ze"), user("Cliente")]);
  const category = await db.category.findFirstOrThrow({ where: { slug: { in: ["lanches", "lanchonetes", "restaurantes", "pizzarias"] } }, select: { id: true } });
  storeId = (
    await db.store.create({
      data: { slug: TAG, ownerId: owner.id, categoryId: category.id, name: "Loja do Teste", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE", openingHours: allDay, acceptingOrders: true, pickupAvailable: true, deliveryAvailable: true, deliveryFee: 0,
        products: { create: { name: "Lanche", description: "", price: 2000, section: "Lanches" } } } as Parameters<typeof db.store.create>[0]["data"],
    })
  ).id;
  productId = (await db.product.findFirstOrThrow({ where: { storeId } })).id;
  for (const u of [joao, ze]) {
    const { id, token } = await staff.inviteStaff(storeId, u.name, "COURIER");
    await staff.acceptInvite(token, u.id);
    if (u === joao) joaoId = id;
    else zeId = id;
  }
  await db.pushSubscription.createMany({ data: [owner, joao].map((u) => ({ userId: u.id, endpoint: `https://fcm.googleapis.com/fcm/send/${u.id}`, p256dh: "p", auth: "a" })) });
});
beforeEach(async () => {
  await settle();
  pushes.length = 0;
  await db.order.deleteMany({ where: { storeId } });
  await db.store.update({ where: { id: storeId }, data: { offersServices: false } });
});
afterAll(async () => {
  await settle();
  await db.order.deleteMany({ where: { storeId } });
  await db.storeEvent.deleteMany({ where: { storeId } });
  await db.product.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
});

describe("o código nasce no aceite", () => {
  it("6 números, um por pedido, e não muda quando o pedido anda", async () => {
    const o = await place();
    expect(await codeOf(o.id)).toBeNull();
    await advanceOrder(storeId, o.id, "NEW", 30);
    const code = await codeOf(o.id);
    expect(code).toMatch(/^\d{6}$/);
    await advanceOrder(storeId, o.id, "ACCEPTED");
    expect(await codeOf(o.id)).toBe(code);
  });
  it("retirada no balcão e serviço não têm código", async () => {
    const p = await place("PICKUP");
    await advanceOrder(storeId, p.id, "NEW", 30);
    await advanceOrder(storeId, p.id, "ACCEPTED");
    expect(await advanceOrder(storeId, p.id, "READY")).toBe("COMPLETED");
    const s = await place();
    await db.store.update({ where: { id: storeId }, data: { offersServices: true } });
    await advanceOrder(storeId, s.id, "NEW", 30);
    expect(await db.orderHandoff.count({ where: { orderId: { in: [p.id, s.id] } } })).toBe(0);
  });
  it("aceito antes da mudança: ganha o código ao sair; já a caminho: termina sem código", async () => {
    const [a, b] = [await place(), await place()];
    for (const o of [a, b]) await staff.assignCourier(storeId, o.id, joaoId);
    await db.order.update({ where: { id: a.id }, data: { status: "ACCEPTED", acceptedAt: new Date() } });
    await db.order.update({ where: { id: b.id }, data: { status: "READY", acceptedAt: new Date(), readyAt: new Date() } });
    as(joao);
    await team.advanceDeliveryAction({ orderId: a.id, from: "ACCEPTED" });
    expect(await codeOf(a.id)).toMatch(/^\d{6}$/);
    expect((await staff.courierDeliveries(joaoId, storeId)).open.find((d) => d.id === b.id)!.handoff).toBeNull();
    expect((await deliver(b.id)).ok).toBe(true);
    expect(await status(b.id)).toBe("COMPLETED");
  });
});

describe("quem vê o código", () => {
  it("o cliente vê com o link, sem conta, e com a conta; quem não tem o link não", async () => {
    const o = await onTheRoad(client.id);
    expect(trackingSnapshot((await getTrackedOrder(o.id, o.token, null))!).code).toBe(o.code);
    expect(trackingSnapshot((await getTrackedOrder(o.id, null, client.id))!).code).toBe(o.code);
    expect(await getTrackedOrder(o.id, null, joao.id)).toBeNull();
    as(null);
    const r = await getOrder(new (await import("next/server")).NextRequest(`http://x/api/pedido/${o.id}?t=${o.token}`), { params: Promise.resolve({ id: o.id }) });
    expect((await r.json()).code).toBe(o.code);
  });
  it("antes do aceite e depois de entregue não há código na tela", async () => {
    const o = await place();
    expect(trackingSnapshot((await getTrackedOrder(o.id, o.token, null))!).code).toBeNull();
    const p = await onTheRoad();
    await deliver(p.id, p.code);
    expect(trackingSnapshot((await getTrackedOrder(p.id, p.token, null))!).code).toBeNull();
    expect(await codeOf(p.id)).toBeNull();
  });
  it("não vai para o entregador nem para a loja: nem na lista, nem na resposta, nem no aviso", async () => {
    const o = await onTheRoad(client.id);
    const { code } = o;
    // um código que não aparece por acaso em outro campo (preço, telefone, número)
    const rare = "940718";
    await db.orderHandoff.update({ where: { orderId: o.id }, data: { code: rare } });
    const list = await getDeliveries(new Request("http://x"), { params: Promise.resolve({ slug: TAG }) });
    const answers = [await list.text(), JSON.stringify(await deliver(o.id, wrong(rare))), JSON.stringify(await team.askStoreAction({ orderId: o.id, reason: "NO_CODE" }))];
    as(owner);
    answers.push(await (await getBoard(new Request("http://x/api/painel/pedidos"))).text(), JSON.stringify(await getOrderBoard(storeId)), JSON.stringify(await getUserOrders(client.id)));
    await settle();
    answers.push(JSON.stringify(pushes.filter((p) => p.to === joao.id || p.to === owner.id)));
    for (const a of answers) expect(a).not.toContain(rare);
    expect(answers[0]).toContain(o.id);
    expect(code).toMatch(/^\d{6}$/);
  });
  it("vai no aviso ao aparelho do cliente quando o pedido sai (serve sem internet)", async () => {
    const o = await place();
    await watchOrder(o.id, o.token, null, { endpoint: "https://fcm.googleapis.com/fcm/send/cliente", p256dh: "p", auth: "a" });
    await staff.assignCourier(storeId, o.id, joaoId);
    await advanceOrder(storeId, o.id, "NEW", 30);
    as(joao);
    await team.advanceDeliveryAction({ orderId: o.id, from: "ACCEPTED" });
    await settle();
    expect(pushes.find((p) => p.to === "cliente")!.body).toContain(`Código de entrega: ${await codeOf(o.id)}`);
  });
});

describe("o entregador marca entregue", () => {
  it("com o código certo, com espaço no meio; fica registrado", async () => {
    const o = await onTheRoad();
    expect(await deliver(o.id, `${o.code.slice(0, 3)} ${o.code.slice(3)}`)).toMatchObject({ ok: true });
    expect(await status(o.id)).toBe("COMPLETED");
    expect(await db.orderHandoff.findUniqueOrThrow({ where: { orderId: o.id } })).toMatchObject({ via: "CODE", confirmedById: joao.id, code: null, misses: 0 });
  });
  it("sem código ou com o formato errado não conclui e não gasta tentativa", async () => {
    const o = await onTheRoad();
    for (const c of [undefined, "", "12", "abcdef", "1234", "12345", "1234567"]) expect((await deliver(o.id, c)).ok).toBe(false);
    expect(await status(o.id)).toBe("READY");
    expect((await db.orderHandoff.findUniqueOrThrow({ where: { orderId: o.id } })).misses).toBe(0);
  });
  it("errado: diz quantas faltam; no limite, nem o certo passa e só a loja confirma", async () => {
    const o = await onTheRoad();
    for (let left = CODE_TRIES - 1; left >= 0; left--) expect(await deliver(o.id, wrong(o.code))).toMatchObject({ ok: false, triesLeft: left });
    expect(await deliver(o.id, o.code)).toMatchObject({ ok: false, triesLeft: 0 });
    expect(await status(o.id)).toBe("READY");
    as(owner);
    expect((await desk.advanceOrderAction({ orderId: o.id, from: "READY" })).ok).toBe(true);
  });
  it("muitos palpites ao mesmo tempo não passam do limite", async () => {
    const o = await onTheRoad();
    const r = await Promise.all(Array.from({ length: 20 }, () => deliver(o.id, wrong(o.code))));
    expect(r.every((x) => !x.ok)).toBe(true);
    expect((await db.orderHandoff.findUniqueOrThrow({ where: { orderId: o.id } })).misses).toBe(CODE_TRIES);
  });
  it("dois toques com o código certo: conclui uma vez, sem mostrar erro", async () => {
    const o = await onTheRoad();
    const r = await Promise.all([deliver(o.id, o.code), deliver(o.id, o.code)]);
    expect(r.map((x) => x.ok)).toEqual([true, true]);
    expect(await status(o.id)).toBe("COMPLETED");
  });
  it("trocar de entregador não devolve tentativas nem deixa o antigo concluir", async () => {
    const o = await onTheRoad();
    await deliver(o.id, wrong(o.code));
    await team.askStoreAction({ orderId: o.id, reason: "LEFT_WITH", leftWith: "Maria" });
    await staff.assignCourier(storeId, o.id, zeId);
    expect((await deliver(o.id, o.code)).ok).toBe(false);
    expect((await staff.courierDeliveries(zeId, storeId)).open[0].handoff).toEqual({ triesLeft: CODE_TRIES - 1, asked: null });
  });
});

describe("quando falta o código", () => {
  it("cliente sem o código: a loja é avisada, vê o motivo no quadro e confirma; fica o nome de quem confirmou", async () => {
    const o = await onTheRoad();
    expect(await team.askStoreAction({ orderId: o.id, reason: "NO_CODE" })).toMatchObject({ ok: true });
    await settle();
    expect(pushes.filter((p) => p.to === owner.id).at(-1)).toMatchObject({ title: expect.stringContaining("Confirme a entrega"), url: `/painel/pedidos?pedido=${o.id}` });
    expect((await staff.courierDeliveries(joaoId, storeId)).open[0].handoff).toMatchObject({ asked: "NO_CODE" });
    expect((await getOrderBoard(storeId))[0].handoff).toMatchObject({ waiting: true, asked: "NO_CODE", leftWith: null, via: null });
    as(owner);
    expect((await desk.advanceOrderAction({ orderId: o.id, from: "READY" })).ok).toBe(true);
    expect((await getOrderBoard(storeId))[0].handoff).toMatchObject({ waiting: false, via: "STORE", by: owner.name });
    // o entregador que tocou de novo com a tela velha não vê erro
    as(joao);
    expect((await deliver(o.id, o.code)).ok).toBe(true);
  });
  it("deixou com outra pessoa: precisa dizer com quem, e o cliente vê depois de confirmado", async () => {
    const o = await onTheRoad();
    expect((await team.askStoreAction({ orderId: o.id, reason: "LEFT_WITH", leftWith: " " })).ok).toBe(false);
    expect((await team.askStoreAction({ orderId: o.id, reason: "LEFT_WITH", leftWith: "Maria, portaria" })).ok).toBe(true);
    as(owner);
    await desk.advanceOrderAction({ orderId: o.id, from: "READY" });
    expect(trackingSnapshot((await getTrackedOrder(o.id, o.token, null))!).leftWith).toBe("Maria, portaria");
  });
  it("pedir duas vezes avisa a loja uma vez; quem não leva o pedido não pede", async () => {
    const o = await onTheRoad();
    await team.askStoreAction({ orderId: o.id, reason: "NO_CODE" });
    await team.askStoreAction({ orderId: o.id, reason: "NO_CODE" });
    await settle();
    expect(pushes.filter((p) => p.title.includes("Confirme a entrega"))).toHaveLength(1);
    for (const u of [ze, client, null]) {
      as(u);
      expect((await team.askStoreAction({ orderId: o.id, reason: "NO_CODE" })).ok).toBe(false);
    }
  });
  it("o quadro percebe o pedido de confirmação sem esperar (muda a versão)", async () => {
    const o = await onTheRoad();
    as(owner);
    const { version } = await (await getBoard(new Request("http://x/api/painel/pedidos"))).json();
    as(joao);
    await team.askStoreAction({ orderId: o.id, reason: "NO_CODE" });
    as(owner);
    expect((await (await getBoard(new Request(`http://x/api/painel/pedidos?v=${version}`))).json()).unchanged).toBeUndefined();
  });
});

describe("o que fica guardado", () => {
  it("o nome de quem recebeu sai depois do prazo; o de agora fica", async () => {
    const [a, b] = [await onTheRoad(), await onTheRoad()];
    for (const o of [a, b]) await team.askStoreAction({ orderId: o.id, reason: "LEFT_WITH", leftWith: "Maria" });
    await db.orderHandoff.update({ where: { orderId: a.id }, data: { createdAt: new Date(Date.now() - (HANDOFF_KEEP_DAYS + 1) * 86_400_000) } });
    await purgeHandoffs(new Date());
    const rows = await db.orderHandoff.findMany({ where: { orderId: { in: [a.id, b.id] } } });
    expect(Object.fromEntries(rows.map((r) => [r.orderId, r.leftWith]))).toEqual({ [a.id]: null, [b.id]: "Maria" });
  });
  it("cliente que apaga a conta leva junto o nome de quem recebeu", async () => {
    const u = await user(`Sai${randomUUID().slice(0, 4)}`);
    const o = await onTheRoad(u.id);
    await team.askStoreAction({ orderId: o.id, reason: "LEFT_WITH", leftWith: "Maria" });
    as(owner);
    await desk.advanceOrderAction({ orderId: o.id, from: "READY" });
    await eraseAccount(u.id);
    expect((await db.orderHandoff.findUniqueOrThrow({ where: { orderId: o.id } })).leftWith).toBeNull();
  });
});
