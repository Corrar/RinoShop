/**
 * Loja que sai do Vitraa (excluída pelo admin ou junto com a conta do dono): pedidos cancelados,
 * avisos ao cliente e ao entregador, destaques encerrados, e só então WhatsApp e Instagram desligados.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { courierWorld } from "./courier-fixtures";
import { makeDay, makeDeal, makeJob, PROPOSAL, subscribe } from "./courier-ops-kit";

const jobs: (() => unknown)[] = [];
/** o que acontece depois da resposta: os after() começam juntos, como no Next */
const runJobs = () => Promise.all(jobs.splice(0).map((fn) => Promise.resolve().then(fn)));
const pushes: { userId: string; title: string; body?: string; url?: string }[] = [];
/** quantas vezes o cancelamento deste pedido ainda vai falhar */
const failing = new Map<string, number>();

vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void jobs.push(fn) }));
vi.mock("next/navigation", async (orig) => ({ ...(await orig<typeof import("next/navigation")>()), redirect: () => undefined }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/auth", async (orig) => ({ ...(await orig<typeof import("@/lib/auth")>()), requireAdmin: async () => ({ id: "admin" }) }));
vi.mock("@/lib/orders", async (orig) => {
  const real = await orig<typeof import("@/lib/orders")>();
  const cancelOrderWhere: typeof real.cancelOrderWhere = async (where, data) => {
    const left = failing.get(String(where.id)) ?? 0;
    if (left > 0) {
      failing.set(String(where.id), left - 1);
      throw new Error("banco fora do ar por um instante");
    }
    return real.cancelOrderWhere(where, data);
  };
  return { ...real, cancelOrderWhere };
});
vi.mock("web-push", async (orig) => {
  const real = await orig<typeof import("web-push")>();
  const sendNotification = async (sub: { endpoint: string }, body: string) => void pushes.push({ userId: sub.endpoint.split("/").pop()!, ...JSON.parse(body) });
  return { ...real, default: { ...(real as unknown as { default: object }).default, sendNotification }, sendNotification };
});

const { closeStore, finishStoreRemoval } = await import("@/lib/store-removal");
const { deleteStore, setStoreStatus } = await import("@/app/admin/lojas/actions");
const { eraseUserAccount } = await import("@/app/admin/usuarios/actions");
const { eraseAccount } = await import("@/lib/account-deletion");
const { purgeOldData } = await import("@/lib/retention");
const { recordInbound, saveConnection } = await import("@/lib/whatsapp/store");
const { sealToken } = await import("@/lib/oauth");

const TAG = `saida-${randomUUID().slice(0, 8)}`;
const DAY = 86_400_000;
const users: string[] = [];
let categoryId = "";
let adProductId = "";
let n = 0;
/** mensagens que saíram pelo WhatsApp da loja */
let sent: { to: string; body: string }[] = [];
/** contas do WhatsApp que deixaram de mandar avisos ao Vitraa, com quantas mensagens já tinham saído */
let unsubscribed: { url: string; after: number }[] = [];

beforeAll(async () => {
  categoryId = (await db.category.findFirstOrThrow({ select: { id: true } })).id;
  adProductId = (await db.adProduct.create({ data: { type: `TESTE_${TAG}`, name: "Banner teste", pricePerDay: 100, maxActive: 2 }, select: { id: true } })).id;
});
beforeEach(() => {
  jobs.length = 0;
  pushes.length = 0;
  failing.clear();
  sent = [];
  unsubscribed = [];
  // nada sai para a internet: o único destino simulado é a Graph API do WhatsApp
  vi.stubGlobal("fetch", async (url: string, init: RequestInit = {}) => {
    if (init.method === "DELETE") unsubscribed.push({ url: String(url), after: sent.length });
    const b = JSON.parse(String(init.body ?? "{}"));
    if (b.text) sent.push({ to: b.to, body: b.text.body });
    return new Response(JSON.stringify({ messages: [{ id: "wamid.s" }] }), { status: 200 });
  });
});
const w = courierWorld(`${TAG}-moto`);
afterAll(async () => {
  vi.unstubAllGlobals();
  await w.clean();
  const stores = await db.store.findMany({ where: { ownerId: { in: users } }, select: { id: true } });
  const ids = stores.map((s) => s.id);
  await db.transaction.deleteMany({ where: { storeId: { in: ids } } });
  await db.promotion.deleteMany({ where: { adProductId } });
  await db.adProduct.delete({ where: { id: adProductId } });
  await db.order.deleteMany({ where: { storeId: { in: ids } } });
  await db.store.deleteMany({ where: { id: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

async function newUser(role: "CUSTOMER" | "MERCHANT" = "CUSTOMER") {
  const u = await db.user.create({ data: { email: `${TAG}-${++n}@teste.vitraa`, name: `${TAG} pessoa`, passwordHash: "x", role }, select: { id: true } });
  users.push(u.id);
  return u.id;
}
async function newStore(over: { ownerId?: string; status?: "ACTIVE" | "DELETED"; deletedAt?: Date } = {}) {
  const { ownerId = await newUser("MERCHANT"), ...extra } = over;
  return db.store.create({ data: { slug: `${TAG}-${++n}`, ownerId, categoryId, name: `Loja ${n}`, ...extra }, select: { id: true, slug: true, ownerId: true } });
}
/** com entregador, o pedido já foi aceito: antes disso a entrega não aparece para ele, e ele não é avisado */
const newOrder = (storeId: string, over: { customerPhone?: string; courierId?: string } = {}) =>
  db.order.create({
    data: {
      storeId,
      channel: "APP",
      number: ++n,
      items: [],
      itemCount: 1,
      subtotal: 1000,
      total: 1000,
      idemKey: `${TAG}-${randomUUID()}`,
      mode: "DELIVERY",
      ...(over.courierId ? { status: "ACCEPTED", acceptedAt: new Date() } : { status: "NEW" }),
      ...over,
    },
    select: { id: true },
  });
const orderStatus = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id } })).status;

/** WhatsApp e Instagram ligados, com um cliente que escreveu agora (dentro da janela de aviso) */
async function connect(storeId: string, waId: string) {
  await saveConnection(storeId, { wabaId: `W-${storeId}`, phoneNumberId: `PN-${storeId}`, displayPhone: "", verifiedName: "", token: "TOKEN" });
  await recordInbound(storeId, { waId, name: "Maria", messageId: randomUUID(), at: new Date() });
  await db.instagramConnection.create({
    data: { storeId, igUserId: `ig-${storeId}`, username: "loja", accessToken: sealToken("IG"), tokenExpiresAt: new Date(Date.now() + 50 * DAY) },
  });
}
const connections = async (storeId: string) => ({
  whatsapp: await db.storeWhatsApp.count({ where: { storeId } }),
  contacts: await db.whatsAppContact.count({ where: { storeId } }),
  instagram: await db.instagramConnection.count({ where: { storeId } }),
});
const NONE = { whatsapp: 0, contacts: 0, instagram: 0 };

async function newCourier(storeId: string) {
  const userId = await newUser();
  await db.pushSubscription.create({ data: { userId, endpoint: `https://fcm.googleapis.com/fcm/send/${userId}`, p256dh: "k", auth: "a" } });
  const staff = await db.storeStaff.create({ data: { storeId, userId, role: "COURIER", name: "João da moto", joinedAt: new Date() }, select: { id: true } });
  return { userId, staffId: staff.id };
}
const fd = (id: string) => {
  const f = new FormData();
  f.set("id", id);
  return f;
};
const IDLE = { ok: false, message: "" };

describe("closeStore", () => {
  it("um cancelamento que falha não segura os outros, e devolve os que deram certo", async () => {
    const store = await newStore();
    const [a, b, c] = [await newOrder(store.id), await newOrder(store.id), await newOrder(store.id)];
    failing.set(a.id, 1); // passa na segunda tentativa
    failing.set(b.id, 9);
    const cancelled = await closeStore(store);
    expect(cancelled.sort()).toEqual([a.id, c.id].sort());
    expect(await orderStatus(b.id)).toBe("NEW");
    expect(await orderStatus(c.id)).toBe("CANCELLED");
  });

  it("encerra os destaques e cancela as cobranças abertas; o que já foi pago ou avisado fica para o admin", async () => {
    const store = await newStore();
    const now = Date.now();
    const promo = (status: string, start: number, end: number) =>
      db.promotion.create({
        data: { storeId: store.id, adProductId, title: "T", startsAt: new Date(now + start * DAY), endsAt: new Date(now + end * DAY), days: end - start, amount: 1000, status },
        select: { id: true },
      });
    const charge = (promotionId: string | null, status: string, claimedAt: Date | null = null) =>
      db.transaction.create({ data: { type: promotionId ? "AD" : "SUBSCRIPTION", storeId: store.id, promotionId, amount: 1000, status, claimedAt }, select: { id: true } });
    const live = await promo("ACTIVE", -5, 25);
    const ended = await promo("ACTIVE", -9, -2);
    const scheduled = await promo("ACTIVE", 3, 10);
    const unpaid = await promo("PENDING_PAYMENT", 1, 8);
    const claimed = await promo("PENDING_PAYMENT", 1, 8);
    const review = await promo("PENDING_REVIEW", 1, 8);
    const [txScheduled, txReview, txLive, txUnpaid, txClaimed, txPlan] = [
      await charge(scheduled.id, "PAID"),
      await charge(review.id, "PAID"),
      await charge(live.id, "PAID"),
      await charge(unpaid.id, "PENDING"),
      await charge(claimed.id, "PENDING", new Date()),
      await charge(null, "PENDING"),
    ];

    await closeStore(store);

    const p = async (id: string) => db.promotion.findUniqueOrThrow({ where: { id } });
    const t = async (id: string) => (await db.transaction.findUniqueOrThrow({ where: { id } })).status;
    expect((await p(live.id)).status).toBe("EXPIRED");
    expect((await p(live.id)).endsAt.getTime()).toBeLessThanOrEqual(Date.now());
    // já tinha terminado: a data de fim não anda para a frente
    expect((await p(ended.id)).endsAt.getTime()).toBe(now - 2 * DAY);
    expect((await p(scheduled.id)).status).toBe("CANCELLED");
    expect((await p(unpaid.id)).status).toBe("CANCELLED");
    expect((await p(review.id)).status).toBe("PENDING_REVIEW");
    expect([await t(txLive.id), await t(txUnpaid.id), await t(txPlan.id)]).toEqual(["PAID", "CANCELLED", "CANCELLED"]);
    // não chegou a começar: estornado, como no cancelar do admin. Em análise, quem estorna é a recusa
    expect([await t(txScheduled.id), await t(txReview.id)]).toEqual(["REFUNDED", "PAID"]);
    // a loja avisou que pagou: o dinheiro pode ter caído, o admin confere e estorna
    expect(await t(txClaimed.id)).toBe("PENDING");
  });
});

describe("destaque pago que não chegou a começar", () => {
  /** loja com um destaque pago, aprovado, que começa (ou começou) em `start` dias */
  async function withPaidAd(ownerId: string, start: number) {
    const store = await newStore({ ownerId });
    const { id: promotionId } = await db.promotion.create({
      data: { storeId: store.id, adProductId, title: "T", startsAt: new Date(Date.now() + start * DAY), endsAt: new Date(Date.now() + (start + 7) * DAY), days: 7, amount: 3500, status: "ACTIVE" },
      select: { id: true },
    });
    await db.transaction.create({ data: { type: "AD", storeId: store.id, promotionId, amount: 3500, status: "PAID", paidAt: new Date() } });
    return store;
  }
  async function newAdmin() {
    const admin = await newUser();
    await db.user.update({ where: { id: admin }, data: { role: "ADMIN" } });
    await db.pushSubscription.create({ data: { userId: admin, endpoint: `https://fcm.googleapis.com/fcm/send/${admin}`, p256dh: "k", auth: "a" } });
    return admin;
  }

  it("a loja sai pelo admin ou pela conta do dono: o admin é avisado de que falta devolver o Pix", async () => {
    const admin = await newAdmin();
    const owner = await newUser("MERCHANT");
    const [byAdmin, byAccount] = [await withPaidAd(await newUser("MERCHANT"), 3), await withPaidAd(owner, 3)];
    await deleteStore(IDLE, fd(byAdmin.id));
    await eraseAccount(owner);
    await runJobs();
    const notices = pushes.filter((p) => p.userId === admin);
    expect(notices.map((p) => p.url).sort()).toEqual([`/admin/lojas/${byAdmin.id}`, `/admin/lojas/${byAccount.id}`].sort());
    for (const p of notices) expect(`${p.title} ${p.body}`).toMatch(/R\$\s35,00.*devolver o Pix/);
  });

  it("no ar ou já encerrado: não há o que devolver, ninguém é avisado", async () => {
    const admin = await newAdmin();
    const store = await withPaidAd(await newUser("MERCHANT"), -2);
    await deleteStore(IDLE, fd(store.id));
    await runJobs();
    expect(pushes.filter((p) => p.userId === admin)).toEqual([]);
  });
});

describe("admin exclui a loja", () => {
  it("avisa cliente e entregador e só depois desliga WhatsApp e Instagram", async () => {
    const store = await newStore();
    const phone = "5518990001111";
    await connect(store.id, phone);
    const courier = await newCourier(store.id);
    const o = await newOrder(store.id, { customerPhone: "18990001111", courierId: courier.staffId });

    await deleteStore(IDLE, fd(store.id));
    await runJobs();

    expect(await orderStatus(o.id)).toBe("CANCELLED");
    expect(sent.map((m) => m.to)).toEqual([phone]);
    const notice = pushes.find((p) => p.userId === courier.userId);
    expect(notice?.title).toContain("cancelada");
    // a página da equipe saiu do ar com a loja; a do app do motoboy continua abrindo
    expect(notice?.url).toBe("/motoboy/entregas");
    expect(await connections(store.id)).toEqual(NONE);
    // a Meta para de mandar as mensagens dos clientes, e só depois do aviso
    expect(unsubscribed).toEqual([{ url: expect.stringContaining(`/W-${store.id}/subscribed_apps`), after: 1 }]);
  });
});

describe("admin exclui a conta do lojista", () => {
  it("avisa cliente e entregador e desliga as conexões de todas as lojas da pessoa", async () => {
    const ownerId = await newUser("MERCHANT");
    const store = await newStore({ ownerId });
    const old = await newStore({ ownerId, status: "DELETED", deletedAt: new Date() });
    const phone = "5518990002222";
    await connect(store.id, phone);
    await connect(old.id, "5518990003333");
    const courier = await newCourier(store.id);
    const o = await newOrder(store.id, { customerPhone: "18990002222", courierId: courier.staffId });
    // ficou aberto quando a loja antiga foi excluída
    const stuck = await newOrder(old.id, { customerPhone: "18990003333" });

    expect((await eraseUserAccount(IDLE, fd(ownerId)))?.ok).toBe(true);
    await runJobs();

    expect([await orderStatus(o.id), await orderStatus(stuck.id)]).toEqual(["CANCELLED", "CANCELLED"]);
    expect(sent.map((m) => m.to).sort()).toEqual([phone, "5518990003333"]);
    expect(pushes.filter((p) => p.userId === courier.userId)).toHaveLength(1);
    expect(await connections(store.id)).toEqual(NONE);
    expect(await connections(old.id)).toEqual(NONE);
  });
});

describe("faxina diária", () => {
  it("termina o que ficou de loja excluída: cancela o pedido aberto, avisa e desliga as conexões", async () => {
    const gone = await newStore({ status: "DELETED", deletedAt: new Date(Date.now() - DAY) });
    const open = await newStore();
    await connect(gone.id, "5518990004444");
    await connect(open.id, "5518990005555");
    const o = await newOrder(gone.id, { customerPhone: "18990004444" });
    const other = await newOrder(open.id);

    const res = await purgeOldData();

    expect(res.closedStores).toBeGreaterThanOrEqual(1);
    expect(await orderStatus(o.id)).toBe("CANCELLED");
    expect(sent.map((m) => m.to)).toEqual(["5518990004444"]);
    expect(await connections(gone.id)).toEqual(NONE);
    // loja no ar não é tocada
    expect(await orderStatus(other.id)).toBe("NEW");
    expect(await connections(open.id)).toEqual({ whatsapp: 1, contacts: 1, instagram: 1 });
  });
});

describe("rede de motoboys", () => {
  const HOUR = 3_600_000;
  /** loja com um dia que já foi, um em andamento, um marcado para daqui a 2 dias, uma proposta e uma vaga */
  async function hired(over: { status?: "DELETED"; deletedAt?: Date } = {}) {
    const { owner, store } = await w.store(over);
    const { user, profile } = await w.rider();
    await subscribe(user.id);
    const start = new Date(Date.now() + 2 * DAY);
    const deal = await makeDeal(store.id, profile.id, start);
    const staff = await db.storeStaff.create({ data: { storeId: store.id, userId: user.id, role: "COURIER", name: "João", joinedAt: new Date(), endsAt: new Date(start.getTime() + 7 * HOUR) } });
    const day = await makeDay(deal, start);
    // outro contrato, com o dia em andamento: já conferido na porta e com acesso às entregas
    const now = new Date(Date.now() - HOUR);
    const today = await makeDay(await makeDeal(store.id, profile.id, now), now, { doorOkAt: now, staffId: staff.id });
    const past = await makeDay(deal, new Date(Date.now() - 2 * DAY), { endedAt: new Date(Date.now() - 2 * DAY) });
    const job = await makeJob(store.id, start);
    const offer = await makeDeal(store.id, profile.id, new Date(start.getTime() + DAY), { ...PROPOSAL, jobId: job.id });
    return { owner, store, user, deal, staff, day, today, past, job, offer };
  }
  const day = (id: string) => db.courierDay.findUniqueOrThrow({ where: { id } });

  it("loja que sai: desmarca os dias futuros, corta o acesso, fecha vaga e proposta, e o motoboy sabe uma vez", async () => {
    const h = await hired();
    await finishStoreRemoval([h.store.id], await closeStore(h.store));
    await finishStoreRemoval([h.store.id], []);
    expect(await day(h.day.id)).toMatchObject({ cancelledBy: "STORE", cancelledAt: expect.any(Date) });
    expect((await day(h.past.id)).cancelledAt).toBeNull();
    // o dia em andamento acaba, sem ser cancelado: o acerto dele continua
    expect(await day(h.today.id)).toMatchObject({ cancelledAt: null, endedAt: expect.any(Date) });
    expect((await db.storeStaff.findUniqueOrThrow({ where: { id: h.staff.id } })).removedAt).not.toBeNull();
    expect((await db.courierJob.findUniqueOrThrow({ where: { id: h.job.id } })).closedAt).not.toBeNull();
    expect((await db.courierDeal.findUniqueOrThrow({ where: { id: h.offer.id } })).status).toBe("NOT_CHOSEN");
    // o CPF de quem assinava pela loja não fica
    expect(await db.courierStore.count({ where: { storeId: h.store.id } })).toBe(0);
    expect(pushes.filter((p) => p.userId === h.user.id)).toEqual([expect.objectContaining({ title: "Dia desmarcado", body: expect.stringContaining("saiu do Vitraa") })]);
  });

  it("a faxina termina a loja que saiu e ficou com dia marcado", async () => {
    const h = await hired({ status: "DELETED", deletedAt: new Date(Date.now() - 2 * HOUR) });
    expect((await purgeOldData()).closedStores).toBeGreaterThanOrEqual(1);
    expect((await day(h.day.id)).cancelledAt).not.toBeNull();
    expect(pushes.filter((p) => p.userId === h.user.id)).toHaveLength(1);
    // resolvida: não volta na próxima
    pushes.length = 0;
    await purgeOldData();
    expect(pushes).toEqual([]);
  });

  it("falha ao desmarcar não impede a loja de sair", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const h = await hired();
    const jam = vi.spyOn(db.courierDeal, "count").mockRejectedValue(new Error("banco fora do ar"));
    await closeStore(h.store);
    jam.mockRestore();
    log.mockRestore();
    expect((await db.store.findUniqueOrThrow({ where: { id: h.store.id } })).status).toBe("DELETED");
  });

  it("loja suspensa: o que já foi fechado continua", async () => {
    const h = await hired();
    const f = fd(h.store.id);
    f.set("status", "SUSPENDED");
    await setStoreStatus(IDLE, f);
    expect((await db.store.findUniqueOrThrow({ where: { id: h.store.id } })).status).toBe("SUSPENDED");
    expect((await day(h.day.id)).cancelledAt).toBeNull();
    expect((await db.storeStaff.findUniqueOrThrow({ where: { id: h.staff.id } })).removedAt).toBeNull();
  });
});
