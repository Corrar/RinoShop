/** Equipe da loja: convite, o que cada papel alcança e o que nunca alcança, entregas e saída. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { orderNumber } from "@/lib/constants";
import { slotDay } from "@/lib/preferred-slot";

type U = { id: string; role: string; name: string };
let me: U | null = null;
const as = (u: U | null) => void (me = u);
class Redirect extends Error {}
const pushes: { userId: string; title: string; url?: string }[] = [];
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));
const jobs: Promise<unknown>[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void jobs.push(Promise.resolve().then(fn).catch(() => undefined)) }));
vi.mock("@/lib/push-device", () => ({ rememberPushDevice: async () => undefined }));
// o mesmo contrato de lib/auth, sem cookie: requireMerchant é só para dono com papel de lojista
vi.mock("@/lib/auth", () => {
  const requireUser = async (roles?: string[]) => {
    if (!me) throw new Redirect("/entrar");
    if (roles && !roles.includes(me.role)) throw new Redirect("/");
    return me;
  };
  return {
    getCurrentUser: async () => me,
    renewSession: async () => undefined,
    requireUser,
    requireMerchant: async () => {
      const user = await requireUser(["MERCHANT", "ADMIN"]);
      const store = await db.store.findFirst({ where: { ownerId: user.id, deletedAt: null }, include: { category: true } });
      if (!store) throw new Redirect("/cadastro/empresa");
      return { user, store };
    },
  };
});
vi.mock("web-push", async (orig) => {
  const real = await orig<typeof import("web-push")>();
  const sendNotification = async (sub: { endpoint: string }, body: string) => {
    pushes.push({ userId: sub.endpoint.split("/").pop()!, ...JSON.parse(body) });
  };
  return { ...real, default: { ...(real as unknown as { default: object }).default, sendNotification }, sendNotification };
});

const staff = await import("@/lib/staff");
const desk = await import("@/app/painel/pedidos/actions");
const team = await import("@/app/equipe/actions");
const ownerActions = await import("@/app/painel/equipe/actions");
const { toggleProductAvailable } = await import("@/app/painel/produtos/actions");
const { createAppOrder, getOrderBoard } = await import("@/lib/orders");
const { GET } = await import("@/app/api/painel/pedidos/route");
const { GET: getDeliveries } = await import("@/app/equipe/[slug]/entregas/route");
const { notifyNewOrder } = await import("@/lib/push");
const { canAskReview, reviewCheck } = await import("@/lib/ratings");
const { awardReviewStamp, getUserLoyaltyCards, reviewStampOffer } = await import("@/lib/loyalty-server");
const { guestStampOffer } = await import("@/lib/claim-order");
const { eraseAccount } = await import("@/lib/account-deletion");

const TAG = `staff-${randomUUID().slice(0, 8)}`;
let owner: U, other: U, ana: U, joao: U, ze: U, stranger: U;
let storeId = "", otherStoreId = "", productId = "";
const allDay = JSON.stringify(Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [String(d), [["00:00", "23:59"]]])));
const user = (name: string, role: "MERCHANT" | "CUSTOMER" = "CUSTOMER"): Promise<U> =>
  db.user.create({ data: { email: `${TAG}-${name}@teste.vitraa`, name, passwordHash: "x", role }, select: { id: true, role: true, name: true } });
const join = async (u: U, role: "ATTENDANT" | "COURIER", store = storeId) => {
  const { id, token } = await staff.inviteStaff(store, u.name, role);
  await staff.acceptInvite(token, u.id);
  return id;
};
let phone = 18991200000;
const order = async (mode: "DELIVERY" | "PICKUP" = "DELIVERY", store = storeId, userId: string | null = null) => {
  const pid = store === storeId ? productId : (await db.product.findFirstOrThrow({ where: { storeId: store } })).id;
  const o = await createAppOrder(
    {
      idemKey: randomUUID(), storeId: store, lines: [{ productId: pid, qty: 1, note: "" }], mode, coupon: null,
      customer: { name: "Cliente Silva", phone: String(phone++), address: mode === "DELIVERY" ? "Rua B, 20, Centro" : "", reference: "" }, payment: "CASH", changeFor: null,
    } as Parameters<typeof createAppOrder>[0],
    userId,
  );
  return o.id;
};
const status = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id }, select: { status: true } })).status;
const board = (q: string) => GET(new Request(`http://x/api/painel/pedidos${q}`));

beforeAll(async () => {
  [owner, other, ana, joao, ze, stranger] = await Promise.all([user("Dona", "MERCHANT"), user("Outro", "MERCHANT"), user("Ana"), user("Joao"), user("Ze"), user("Estranho")]);
  const category = await db.category.findFirstOrThrow({ where: { slug: { in: ["lanches", "lanchonetes", "restaurantes", "pizzarias"] } }, select: { id: true } });
  const mk = (slug: string, ownerId: string) =>
    db.store.create({
      data: { slug, ownerId, categoryId: category.id, name: `Loja ${slug}`, whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE", openingHours: allDay, acceptingOrders: true, pickupAvailable: true, deliveryAvailable: true, deliveryFee: 0,
        products: { create: { name: "Lanche", description: "", price: 2000, section: "Lanches" } } } as Parameters<typeof db.store.create>[0]["data"],
      select: { id: true },
    });
  storeId = (await mk(TAG, owner.id)).id;
  otherStoreId = (await mk(`${TAG}-b`, other.id)).id;
  productId = (await db.product.findFirstOrThrow({ where: { storeId } })).id;
  await db.pushSubscription.createMany({ data: [owner, ana, joao].map((u) => ({ userId: u.id, endpoint: `https://fcm.googleapis.com/fcm/send/${u.id}`, p256dh: "p", auth: "a" })) });
});
beforeEach(async () => {
  await Promise.all(jobs.splice(0));
  pushes.length = 0;
  await db.order.deleteMany({ where: { storeId: { in: [storeId, otherStoreId] } } });
  await db.storeStaff.deleteMany({ where: { storeId: { in: [storeId, otherStoreId] } } });
  await db.rateLimit.deleteMany({ where: { key: { contains: storeId } } }).catch(() => undefined);
  as(null);
});
afterAll(async () => {
  await Promise.all(jobs.splice(0));
  await db.order.deleteMany({ where: { storeId: { in: [storeId, otherStoreId] } } });
  await db.storeEvent.deleteMany({ where: { storeId: { in: [storeId, otherStoreId] } } });
  await db.product.deleteMany({ where: { storeId: { in: [storeId, otherStoreId] } } });
  await db.store.deleteMany({ where: { id: { in: [storeId, otherStoreId] } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
});

describe("convite", () => {
  it("serve uma vez só, não fica em texto no banco e o dono não entra nele", async () => {
    const { id, token } = await staff.inviteStaff(storeId, "Ana", "ATTENDANT");
    expect(JSON.stringify(await db.storeStaff.findUniqueOrThrow({ where: { id } }))).not.toContain(token);
    await expect(staff.acceptInvite(token, owner.id)).rejects.toThrow("dono");
    const r = await Promise.allSettled([staff.acceptInvite(token, ana.id), staff.acceptInvite(token, joao.id)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    await expect(staff.acceptInvite(token, ze.id)).rejects.toThrow();
  });

  it("vencido, trocado por outro ou de quem foi retirado não entra", async () => {
    const a = await staff.inviteStaff(storeId, "Ana", "ATTENDANT");
    await db.storeStaff.update({ where: { id: a.id }, data: { inviteExpiresAt: new Date(Date.now() - 1000) } });
    await expect(staff.acceptInvite(a.token, ana.id)).rejects.toThrow("venceu");
    const fresh = await staff.renewInvite(storeId, a.id);
    await expect(staff.acceptInvite(a.token, ana.id)).rejects.toThrow();
    await staff.removeStaff(storeId, a.id);
    await expect(staff.acceptInvite(fresh, ana.id)).rejects.toThrow();
    expect(await staff.findInvite("curto")).toBeNull();
  });

  it("só o dono convida, renova e tira; e só na loja dele", async () => {
    const id = await join(ana, "ATTENDANT");
    as(ana);
    await expect(ownerActions.inviteStaffAction({ name: "Amigo", role: "ATTENDANT" })).rejects.toThrow(Redirect);
    await expect(ownerActions.removeStaffAction(id)).rejects.toThrow(Redirect);
    as(other);
    expect((await ownerActions.removeStaffAction(id)).ok).toBe(false);
    as(owner);
    const r = await ownerActions.inviteStaffAction({ name: "Joao", role: "COURIER" });
    expect(r.link).toMatch(/\/equipe\/entrar\/[\w-]{32}$/);
    expect((await ownerActions.inviteStaffAction({ name: "X", role: "ADMIN" })).ok).toBe(false);
  });
});

describe("atendente", () => {
  beforeEach(async () => void (await join(ana, "ATTENDANT")));

  it("cuida dos pedidos da loja: vê o quadro, avança, confere o Pix, cancela e pausa", async () => {
    const [a, b] = [await order(), await order("PICKUP")];
    as(ana);
    const r = await board(`?equipe=${TAG}`);
    expect(r.status).toBe(200);
    expect((await r.json()).orders).toHaveLength(2);
    expect((await desk.advanceOrderAction({ orderId: a, from: "NEW", eta: 30 })).ok).toBe(true);
    expect((await desk.cancelOrderAction({ orderId: b, reason: "Acabou o pão" })).ok).toBe(true);
    expect([await status(a), await status(b)]).toEqual(["ACCEPTED", "CANCELLED"]);
    expect((await desk.setAcceptingOrders(false, null, TAG)).ok).toBe(true);
    expect((await desk.setAcceptingOrders(true, null, TAG)).ok).toBe(true);
    expect((await team.toggleStaffProduct(TAG, productId, false)).ok).toBe(true);
    expect((await db.product.findUniqueOrThrow({ where: { id: productId } })).available).toBe(false);
    await team.toggleStaffProduct(TAG, productId, true);
  });

  it("estoque zerado: o atendente não tem a tela do produto, então a mensagem manda falar com o dono", async () => {
    const p = await db.product.create({ data: { storeId, name: "Bolo", price: 1000, stock: 0, available: false }, select: { id: true } });
    try {
      as(ana);
      expect(await team.toggleStaffProduct(TAG, p.id, true)).toEqual({ ok: false, message: "O estoque está zerado. Peça ao dono da loja para informar a quantidade." });
      as(owner);
      expect(await toggleProductAvailable(p.id, true)).toMatchObject({ ok: false, message: "O estoque está zerado. Abra o produto e informe a quantidade para voltar à venda." });
      expect((await db.product.findUniqueOrThrow({ where: { id: p.id } })).available).toBe(false);
    } finally {
      await db.product.delete({ where: { id: p.id } });
    }
  });

  it("não alcança o que é do dono nem outra loja", async () => {
    const mine = await order();
    const theirs = await order("DELIVERY", otherStoreId);
    const p2 = await db.product.findFirstOrThrow({ where: { storeId: otherStoreId } });
    as(ana);
    await expect(desk.deleteOrderAction({ orderId: mine })).rejects.toThrow(Redirect);
    await expect(desk.setDailySummary(true)).rejects.toThrow(Redirect);
    await expect(desk.setAcceptingOrders(false, null)).rejects.toThrow(Redirect);
    await expect(toggleProductAvailable(productId, false)).rejects.toThrow(Redirect);
    expect((await board("")).status).toBe(401);
    expect((await board(`?equipe=${TAG}-b`)).status).toBe(404);
    expect((await desk.advanceOrderAction({ orderId: theirs, from: "NEW", eta: 30 })).ok).toBe(false);
    expect((await desk.cancelOrderAction({ orderId: theirs, reason: "não quero" })).ok).toBe(false);
    expect((await desk.setPixPaidAction({ orderId: theirs, paid: true })).ok).toBe(false);
    expect((await desk.setAcceptingOrders(false, null, `${TAG}-b`)).ok).toBe(false);
    expect((await team.toggleStaffProduct(TAG, p2.id, false)).ok).toBe(false);
    expect((await team.toggleStaffProduct(`${TAG}-b`, p2.id, false)).ok).toBe(false);
    expect(await status(theirs)).toBe("NEW");
  });

  it("recebe o aviso de pedido novo com o link da página da equipe; o entregador não", async () => {
    await join(joao, "COURIER");
    await notifyNewOrder(await order());
    expect(pushes.map((p) => p.userId).sort()).toEqual([owner.id, ana.id].sort());
    expect(pushes.find((p) => p.userId === ana.id)!.url).toMatch(new RegExp(`^/equipe/${TAG}\\?pedido=`));
    expect(pushes.find((p) => p.userId === owner.id)!.url).toMatch(/^\/painel\/pedidos\?pedido=/);
  });

  it("perde tudo quando sai: quadro, ações e avisos", async () => {
    const a = await order();
    const [row] = await staff.listStaff(storeId);
    await staff.removeStaff(storeId, row.id);
    as(ana);
    expect((await board(`?equipe=${TAG}`)).status).toBe(404);
    expect((await desk.advanceOrderAction({ orderId: a, from: "NEW", eta: 30 })).ok).toBe(false);
    pushes.length = 0;
    await notifyNewOrder(a);
    expect(pushes.map((p) => p.userId)).toEqual([owner.id]);
    expect(await staff.membershipsOf(ana.id)).toEqual([]);
    // pode ser convidada de novo
    await join(ana, "ATTENDANT");
    expect(await staff.membershipsOf(ana.id)).toHaveLength(1);
  });

  it("não avalia a loja em que trabalha", async () => {
    const id = await order("PICKUP", storeId, ana.id);
    await db.order.update({ where: { id }, data: { status: "COMPLETED", completedAt: new Date() } });
    expect(await canAskReview(storeId, id, ana.id)).toBe(false);
    expect(await reviewCheck(id, null, ana.id)).toEqual({ kind: "no" });
  });

  it("não junta selo na loja em que trabalha, mas o prêmio que já tinha continua valendo", async () => {
    await db.store.update({ where: { id: storeId }, data: { loyaltyEnabled: true, loyaltyGoal: 5, loyaltyReviewStamp: true } });
    const card = () => db.loyaltyCard.findUnique({ where: { storeId_userId: { storeId, userId: ana.id } }, select: { stamps: true, rewards: true } });
    const finish = async (id: string) => {
      for (const from of ["NEW", "ACCEPTED", "READY"] as const) await desk.advanceOrderAction({ orderId: id, from, eta: 30 });
    };
    try {
      as(ana);
      const mine = await order("PICKUP", storeId, ana.id);
      await finish(mine);
      expect(await db.order.findUniqueOrThrow({ where: { id: mine }, select: { status: true, loyaltyStamped: true } })).toEqual({ status: "COMPLETED", loyaltyStamped: true });
      expect((await card())?.stamps ?? 0).toBe(0);
      // nem pela avaliação, nem a promessa na tela
      expect(await reviewStampOffer(mine, ana.id)).toBe(false);
      expect((await awardReviewStamp(mine))?.stamped).toBe(false);
      const guest = await order("PICKUP");
      expect(await guestStampOffer(guest, ana.id)).toBeNull();
      expect(await guestStampOffer(guest, ze.id)).not.toBeNull();
      // selos de antes de entrar na equipe não aparecem como "faltam X compras"; o prêmio aparece
      await db.loyaltyCard.update({ where: { storeId_userId: { storeId, userId: ana.id } }, data: { stamps: 2 } });
      expect(await getUserLoyaltyCards(ana.id)).toHaveLength(0);
      await db.loyaltyCard.update({ where: { storeId_userId: { storeId, userId: ana.id } }, data: { rewards: 1 } });
      expect(await getUserLoyaltyCards(ana.id)).toHaveLength(1);
      // saiu da equipe: volta a juntar como qualquer cliente
      const [row] = await staff.listStaff(storeId);
      await staff.removeStaff(storeId, row.id);
      as(owner);
      await finish(await order("PICKUP", storeId, ana.id));
      expect(await card()).toEqual({ stamps: 3, rewards: 1 });
    } finally {
      await db.loyaltyCard.deleteMany({ where: { storeId } });
      await db.store.update({ where: { id: storeId }, data: { loyaltyEnabled: false } });
    }
  });
});

describe("agendado na hora de preparar", () => {
  it("qualquer consulta do painel ou da equipe lembra a loja, uma vez só", async () => {
    await join(ana, "ATTENDANT");
    const o = await order("PICKUP");
    const soon = new Date(Date.now() + 10 * 60_000);
    const time = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(soon);
    await db.order.update({ where: { id: o }, data: { status: "ACCEPTED", acceptedAt: new Date(Date.now() - 8 * 3_600_000), preferredSlot: `${slotDay(soon)}|${time}` } });
    const calls = () => pushes.filter((p) => p.title.startsWith("Hora de preparar"));
    as(owner);
    const { version } = await (await board("")).json();
    await Promise.all(jobs.splice(0));
    expect(calls().map((p) => p.userId).sort()).toEqual([owner.id, ana.id].sort());
    // sem mudança no quadro e nas outras páginas: continua conferindo, sem repetir o aviso
    await board(`?v=${version}`);
    await board("?count=1");
    as(ana);
    await board(`?equipe=${TAG}&count=1`);
    await Promise.all(jobs.splice(0));
    expect(calls()).toHaveLength(2);
    // o quadro que respondeu "nada mudou" também lembra (um minuto depois: as telas não tentam a cada consulta)
    as(owner);
    const now = await (await board("")).json();
    await Promise.all(jobs.splice(0));
    pushes.length = 0;
    await db.order.updateMany({ where: { id: o }, data: { storeRemindedAt: null, updatedAt: new Date(Number(String(now.version).split(".")[0])) } });
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 61_000 });
    try {
      // outra hora no relógio muda a versão: vale a do quadro que perguntou agora
      const later = String(now.version).replace(/\d+$/, String(Math.floor(Date.now() / 3_600_000)));
      expect(await (await board(`?v=${later}`)).json()).toMatchObject({ unchanged: true });
      await Promise.all(jobs.splice(0));
      expect(calls()).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("entregador", () => {
  it("a lista que a tela consulta na rua é só dele; atendente, estranho e sem conta não recebem nada", async () => {
    await join(ana, "ATTENDANT");
    const a = await order();
    await staff.assignCourier(storeId, a, joaoId);
    await db.order.update({ where: { id: a }, data: { status: "ACCEPTED" } });
    const ask = async (u: U | null, slug = TAG) => {
      as(u);
      const r = await getDeliveries(new Request("http://x"), { params: Promise.resolve({ slug }) });
      return { status: r.status, cache: r.headers.get("cache-control"), body: await r.json() };
    };
    const mine = await ask(joao);
    expect(mine).toMatchObject({ status: 200, cache: "private, no-store" });
    expect(mine.body.open.map((d: { id: string }) => d.id)).toEqual([a]);
    expect(await ask(null)).toMatchObject({ status: 401, body: { error: "unauthorized" } });
    for (const r of [await ask(ana), await ask(stranger), await ask(joao, `${TAG}-b`)]) expect(r).toMatchObject({ status: 404, body: { error: "no_access" } });
  });

  let joaoId = "", zeId = "";
  beforeEach(async () => {
    joaoId = await join(joao, "COURIER");
    zeId = await join(ze, "COURIER");
  });

  it("vê e conclui só as entregas dele, sem o quadro da loja", async () => {
    const [a, b] = [await order(), await order()];
    as(owner);
    expect((await desk.assignCourierAction({ orderId: a, courierId: joaoId })).ok).toBe(true);
    expect((await desk.assignCourierAction({ orderId: b, courierId: zeId })).ok).toBe(true);
    for (const o of [a, b]) await desk.advanceOrderAction({ orderId: o, from: "NEW", eta: 30 });

    as(joao);
    expect((await staff.courierDeliveries(joaoId, storeId)).open.map((d) => d.id)).toEqual([a]);
    expect((await board(`?equipe=${TAG}`)).status).toBe(404);
    expect((await desk.advanceOrderAction({ orderId: a, from: "ACCEPTED" })).ok).toBe(false);
    expect((await desk.cancelOrderAction({ orderId: a, reason: "sem gasolina" })).ok).toBe(false);
    expect((await desk.assignCourierAction({ orderId: b, courierId: joaoId })).ok).toBe(false);
    expect((await team.toggleStaffProduct(TAG, productId, false)).ok).toBe(false);
    expect((await team.advanceDeliveryAction({ orderId: b, from: "ACCEPTED" })).ok).toBe(false);
    expect((await team.advanceDeliveryAction({ orderId: a, from: "ACCEPTED" })).ok).toBe(true);
    // sem o código do cliente não conclui
    expect(await team.advanceDeliveryAction({ orderId: a, from: "READY" })).toMatchObject({ ok: false, triesLeft: 5 });
    const { code } = await db.orderHandoff.findUniqueOrThrow({ where: { orderId: a } });
    expect((await team.advanceDeliveryAction({ orderId: a, from: "READY", code })).ok).toBe(true);
    expect([await status(a), await status(b)]).toEqual(["COMPLETED", "ACCEPTED"]);
    // depois de entregue, os dados do cliente somem da tela dele
    const after = await staff.courierDeliveries(joaoId, storeId);
    expect(after.open).toEqual([]);
    expect(JSON.stringify(after.done)).not.toMatch(/Cliente|Rua B|1899/);
  });

  it("taxa de entrega a combinar: o valor a cobrar fica em aberto", async () => {
    const [a, b] = [await order(), await order()];
    for (const o of [a, b]) await staff.assignCourier(storeId, o, joaoId);
    await db.order.updateMany({ where: { id: { in: [a, b] } }, data: { status: "ACCEPTED" } });
    await db.order.update({ where: { id: a }, data: { deliveryCharged: null } });
    const { open } = await staff.courierDeliveries(joaoId, storeId);
    expect(Object.fromEntries(open.map((d) => [d.id, d.openPrice]))).toEqual({ [a]: true, [b]: false });
    expect(open[0]).not.toHaveProperty("deliveryCharged");
  });

  it("não aceita pedido novo no lugar da loja", async () => {
    const a = await order();
    await staff.assignCourier(storeId, a, joaoId);
    as(joao);
    expect((await team.advanceDeliveryAction({ orderId: a, from: "NEW" })).ok).toBe(false);
    expect((await staff.courierDeliveries(joaoId, storeId)).open).toEqual([]);
  });

  it("trocado por outro, perde a entrega na hora", async () => {
    const a = await order();
    await staff.assignCourier(storeId, a, joaoId);
    as(owner);
    await desk.advanceOrderAction({ orderId: a, from: "NEW", eta: 30 });
    await desk.assignCourierAction({ orderId: a, courierId: zeId });
    as(joao);
    expect((await team.advanceDeliveryAction({ orderId: a, from: "ACCEPTED" })).ok).toBe(false);
  });

  it("só entra em entrega aberta, e só entregador da mesma loja", async () => {
    const [a, pickup] = [await order(), await order("PICKUP")];
    const outsider = await join(stranger, "COURIER", otherStoreId);
    const desk2 = await join(ana, "ATTENDANT");
    as(owner);
    expect((await desk.assignCourierAction({ orderId: a, courierId: outsider })).ok).toBe(false);
    expect((await desk.assignCourierAction({ orderId: a, courierId: desk2 })).ok).toBe(false);
    expect((await desk.assignCourierAction({ orderId: pickup, courierId: joaoId })).ok).toBe(false);
    expect((await staff.listCouriers(storeId)).map((c) => c.id).sort()).toEqual([joaoId, zeId].sort());
  });

  it("o quadro diz como está o acesso de quem leva: na equipe, terminando a entrega ou fora", async () => {
    const u = await user(`Prazo${randomUUID().slice(0, 4)}`);
    const id = await join(u, "COURIER");
    const [mine, waiting] = [await order(), await order()];
    for (const o of [mine, waiting]) await staff.assignCourier(storeId, o, id);
    await db.order.update({ where: { id: mine }, data: { status: "READY" } });
    const access = async () => {
      const rows = await getOrderBoard(storeId);
      return [mine, waiting].map((o) => rows.find((r) => r.id === o)?.courier);
    };
    const until = (h: number) => db.storeStaff.update({ where: { id }, data: { endsAt: new Date(Date.now() + h * 3_600_000) } });
    expect(await access()).toEqual([{ name: u.name }, { name: u.name }]);
    await until(1);
    expect(await access()).toEqual([{ name: u.name }, { name: u.name }]);
    // acabou o prazo: o que está na rua ele ainda termina; o que a loja nem aceitou precisa de outra pessoa
    await until(-1);
    expect(await access()).toEqual([{ name: u.name, access: "ending" }, { name: u.name, access: "gone" }]);
    await until(-13);
    expect(await access()).toEqual([{ name: u.name, access: "gone" }, { name: u.name, access: "gone" }]);
  });

  it("sai da equipe: entrega aberta fica sem entregador; a feita guarda o histórico", async () => {
    const [a, b] = [await order(), await order()];
    await staff.assignCourier(storeId, a, joaoId);
    await staff.assignCourier(storeId, b, joaoId);
    await db.order.update({ where: { id: b }, data: { status: "COMPLETED", completedAt: new Date() } });
    as(joao);
    expect((await team.leaveTeamAction(TAG)).ok).toBe(true);
    const rows = await db.order.findMany({ where: { id: { in: [a, b] } }, select: { id: true, courierId: true } });
    expect(Object.fromEntries(rows.map((r) => [r.id, r.courierId]))).toEqual({ [a]: null, [b]: joaoId });
  });

  it("escolhido antes de a loja aceitar: o aviso só vai quando a entrega aparece para ele", async () => {
    const a = await order();
    const told = async () => {
      await Promise.all(jobs.splice(0));
      return pushes.filter((p) => p.userId === joao.id).map((p) => p.title);
    };
    as(owner);
    expect((await desk.assignCourierAction({ orderId: a, courierId: joaoId })).message).toBe("Entregador escolhido. Ele recebe a entrega quando você aceitar o pedido.");
    expect(await told()).toEqual([]);
    expect((await staff.courierDeliveries(joaoId, storeId)).open).toEqual([]);
    await desk.advanceOrderAction({ orderId: a, from: "NEW", eta: 30 });
    expect(await told()).toEqual([expect.stringContaining("Pedido novo")]);
    expect((await staff.courierDeliveries(joaoId, storeId)).open).toHaveLength(1);
    // pronto não avisa outra vez; escolher com o pedido já aceito avisa na hora
    await desk.advanceOrderAction({ orderId: a, from: "ACCEPTED" });
    expect(await told()).toHaveLength(1);
    await desk.assignCourierAction({ orderId: a, courierId: null });
    expect((await desk.assignCourierAction({ orderId: a, courierId: joaoId })).message).toBe("Entregador escolhido. A entrega já aparece para ele.");
    expect(await told()).toHaveLength(2);
  });

  it("cancelada pela loja: o entregador é avisado, menos da que nunca apareceu para ele", async () => {
    const [seen, never] = [await order(), await order()];
    for (const o of [seen, never]) await staff.assignCourier(storeId, o, joaoId);
    as(owner);
    await desk.advanceOrderAction({ orderId: seen, from: "NEW", eta: 30 });
    await Promise.all(jobs.splice(0));
    pushes.length = 0;
    for (const orderId of [seen, never]) expect((await desk.cancelOrderAction({ orderId, reason: "Acabou o pão" })).ok).toBe(true);
    await Promise.all(jobs.splice(0));
    const { number } = await db.order.findUniqueOrThrow({ where: { id: seen }, select: { number: true } });
    expect(pushes.filter((p) => p.userId === joao.id).map((p) => p.title)).toEqual([`Entrega ${orderNumber(number)} cancelada · Loja ${TAG}`]);
  });
});

it("banco novo: dois avisos ao mesmo tempo criam uma chave de push só, e nenhum se perde", async () => {
  // era a falha solta deste arquivo: o primeiro aviso de um banco vazio sai para o dono e o atendente juntos
  const kept = await db.appSecret.findUnique({ where: { id: "vapid" } });
  vi.stubEnv("VAPID_PUBLIC_KEY", "");
  vi.stubEnv("VAPID_PRIVATE_KEY", "");
  try {
    for (let round = 0; round < 5; round++) {
      await db.appSecret.deleteMany({ where: { id: "vapid" } });
      vi.resetModules();
      const { pushPublicKey } = await import("@/lib/push");
      const keys = await Promise.all([1, 2, 3, 4].map(() => pushPublicKey()));
      expect(keys[0]).toBeTruthy();
      expect(new Set(keys).size).toBe(1);
    }
  } finally {
    vi.unstubAllEnvs();
    await db.appSecret.deleteMany({ where: { id: "vapid" } });
    if (kept) await db.appSecret.create({ data: { id: kept.id, value: kept.value } });
  }
});

it("quem não é da equipe não alcança nada nem se inscreve nos avisos", async () => {
  const a = await order();
  as(stranger);
  expect((await desk.advanceOrderAction({ orderId: a, from: "NEW", eta: 30 })).ok).toBe(false);
  expect((await board(`?equipe=${TAG}`)).status).toBe(404);
  expect((await desk.savePushSubscription({ endpoint: "https://fcm.googleapis.com/fcm/send/x", keys: { p256dh: "a", auth: "b" } })).ok).toBe(false);
  as(null);
  expect((await desk.advanceOrderAction({ orderId: a, from: "NEW", eta: 30 })).ok).toBe(false);
  expect((await board(`?equipe=${TAG}`)).status).toBe(401);
  expect((await team.leaveTeamAction(TAG)).ok).toBe(false);
});

it("conta excluída: perde o acesso e o nome sai da equipe", async () => {
  const u = await user(`Sai${randomUUID().slice(0, 4)}`);
  const id = await join(u, "COURIER");
  const a = await order();
  await staff.assignCourier(storeId, a, id);
  expect((await eraseAccount(u.id)).ok).toBe(true);
  const row = await db.storeStaff.findUniqueOrThrow({ where: { id } });
  expect(row).toMatchObject({ userId: null, name: "Pessoa da equipe" });
  expect(row.removedAt).not.toBeNull();
  expect((await db.order.findUniqueOrThrow({ where: { id: a } })).courierId).toBeNull();
});
