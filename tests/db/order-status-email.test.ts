/** O cliente sem aparelho com aviso recebe a mudança do pedido por e-mail, e o painel sabe por onde ele é avisado. */
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const push = vi.hoisted(() => ({ sent: [] as string[], fail: 0 }));
vi.mock("web-push", () => {
  class WebPushError extends Error {
    statusCode = push.fail;
    body = "";
  }
  const sendNotification = async (_: unknown, body: string) => {
    if (push.fail) throw new WebPushError("falhou");
    push.sent.push(body);
  };
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; html: string; text: string; key?: string }[], enabled: true, ok: true, breaks: false }));
vi.mock("@/lib/email", async (original) => ({
  ...(await original<typeof import("@/lib/email")>()),
  emailEnabled: () => mail.enabled,
  sendEmail: async (to: string, subject: string, html: string, text: string, key?: string) => {
    if (mail.breaks) throw new Error("provedor fora do ar");
    mail.sent.push({ to, subject, html, text, key });
    return mail.ok;
  },
}));
const talk = vi.hoisted(() => ({ ok: false }));
vi.mock("@/lib/whatsapp/status", () => ({ sendOrderStatusWhatsApp: async () => talk.ok }));

let me = { id: "", role: "MERCHANT" };
const jobs: Promise<unknown>[] = [];
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: (job: () => Promise<unknown>) => void jobs.push(Promise.resolve().then(job)) }));
vi.mock("@/lib/public-cache", async (original) => ({ ...(await original<typeof import("@/lib/public-cache")>()), revalidatePath: () => {} }));
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  getCurrentUser: async () => me,
  requireUser: async () => me,
}));

const { notifyOrderStatus } = await import("@/lib/push");
const { getBoardOrder, getOrderBoard, orderToken, searchStoreOrders, unwatchOrder, watchOrder } = await import("@/lib/orders");
const { reachNow } = await import("@/lib/whatsapp/reach");
const { courierDeliveries } = await import("@/lib/staff");
const { advanceOrderAction, cancelOrderAction } = await import("@/app/painel/pedidos/actions");
const { rateLimit, resetRateLimit } = await import("@/lib/rate-limit");
const { mailsOrdersTo, STATUS_EMAIL_ALL, STATUS_EMAILS_PER_DAY, STATUS_EMAILS_PER_PERSON } = await import("@/lib/order-status-email");

const TAG = `avisa-${randomUUID().slice(0, 8)}`;
let storeId = "";
let ownerId = "";
const users: Record<"ana" | "semProva" | "google" | "outroGoogle" | "inativa", string> = { ana: "", semProva: "", google: "", outroGoogle: "", inativa: "" };
const mailOf = (k: string) => `${TAG}-${k}@teste.vitraa`;
let n = 1;

const order = (data: object = {}) =>
  db.order.create({
    data: { storeId, channel: "APP", number: n++, status: "READY", readyAt: new Date(), mode: "PICKUP", items: [], itemCount: 1, subtotal: 1000, total: 1000, idemKey: randomUUID(), customerName: "Ana", customerPhone: "", userId: users.ana, ...data },
    select: { id: true, idemKey: true, readyAt: true },
  });
/** a chave do e-mail do Pronto: cada vez que o pedido fica pronto é um aviso */
const readyMail = (o: { id: string; readyAt: Date | null }) => `pedido-status-${o.id}-READY-${o.readyAt!.getTime()}`;
const watch = (orderId: string) => db.orderWatch.create({ data: { orderId, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-${orderId}`, p256dh: "k", auth: "a" } });
const reach = async (id: string) => (await getBoardOrder(storeId, id))?.reach;

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://vitraa.teste");
  const category = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dono", email: mailOf("dono"), passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: category.id, name: "Pastelaria Teste", city: "Cidade", state: "SP" } })).id;
  const proved = { emailConfirmedAt: new Date() };
  const google = (email: string) => ({ oauthAccounts: { create: { provider: "GOOGLE", subject: `${TAG}-${email}`, email } } });
  for (const [k, data] of Object.entries({
    ana: proved,
    semProva: {},
    google: google(mailOf("google")),
    outroGoogle: google("outra@teste.vitraa"),
    inativa: { ...proved, active: false },
  }))
    users[k as keyof typeof users] = (await db.user.create({ data: { name: k, email: mailOf(k), passwordHash: "x", ...data } })).id;
  me = { id: ownerId, role: "MERCHANT" };
});
beforeEach(async () => {
  Object.assign(mail, { enabled: true, ok: true, breaks: false });
  mail.sent.length = push.sent.length = push.fail = 0;
  talk.ok = false;
  await resetRateLimit(STATUS_EMAIL_ALL);
  await resetRateLimit(`order-status-email:pessoa:${users.ana}`);
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await resetRateLimit(STATUS_EMAIL_ALL);
  for (const id of Object.values(users)) await resetRateLimit(`order-status-email:pessoa:${id}`);
  await db.order.deleteMany({ where: { storeId } });
  await db.store.deleteMany({ where: { slug: TAG } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("e-mail da mudança do pedido", () => {
  it("sem aparelho: vai para o e-mail da conta, com o link do pedido e sem o código de entrega", async () => {
    const o = await order({ mode: "DELIVERY", handoff: { create: { code: "7391" } } });
    await notifyOrderStatus(o.id);
    expect(mail.sent).toHaveLength(1);
    const [m] = mail.sent;
    expect(m).toMatchObject({ to: mailOf("ana"), subject: "Seu pedido saiu para entrega · Pastelaria Teste", key: readyMail(o) });
    expect(m.text).toContain(`https://vitraa.teste/pedido/${o.id}?t=${orderToken(o.idemKey!)}`);
    expect(m.text).toContain("O código de entrega está na tela do pedido.");
    expect(m.text.replace(o.id, "")).not.toMatch(/\b7391\b/);
  });

  it("o push chegou, ou o WhatsApp da loja entregou: nada de e-mail", async () => {
    const o = await order();
    await watch(o.id);
    await notifyOrderStatus(o.id);
    expect(push.sent).toHaveLength(1);
    talk.ok = true;
    await notifyOrderStatus((await order()).id);
    expect(mail.sent).toEqual([]);
  });

  it("aparelho inscrito que não recebeu (inscrição vencida ou serviço fora do ar): vai por e-mail", async () => {
    for (const fail of [410, 500]) {
      push.fail = fail;
      const o = await order();
      await watch(o.id);
      await notifyOrderStatus(o.id);
      expect(mail.sent.map((m) => m.key)).toEqual([readyMail(o)]);
      mail.sent.length = 0;
    }
  });

  it("um por mudança: o mesmo aviso de novo, e dois ao mesmo tempo, não repetem", async () => {
    const o = await order();
    await Promise.all([notifyOrderStatus(o.id), notifyOrderStatus(o.id)]);
    await notifyOrderStatus(o.id);
    expect(mail.sent).toHaveLength(1);
    await db.order.update({ where: { id: o.id }, data: { status: "CANCELLED", cancelledBy: "STORE", cancelReason: "Acabou a massa" } });
    await notifyOrderStatus(o.id);
    expect(mail.sent[1]).toMatchObject({ subject: "Pastelaria Teste cancelou o pedido", key: `pedido-status-${o.id}-CANCELLED` });
    expect(mail.sent[1].text).toContain("Motivo: Acabou a massa");
  });

  it("aceite só na encomenda e no agendado; remarcado e aceito de novo avisa outra vez", async () => {
    const accepted = { status: "ACCEPTED", acceptedAt: new Date(), readyAt: null };
    await notifyOrderStatus((await order(accepted)).id);
    expect(mail.sent).toEqual([]);
    await notifyOrderStatus((await order({ ...accepted, leadTimeDays: 3 })).id);
    const o = await order({ ...accepted, preferredSlot: "2030-01-10|18:30" });
    await notifyOrderStatus(o.id);
    await db.order.update({ where: { id: o.id }, data: { preferredSlot: "2030-01-11|18:30" } });
    await notifyOrderStatus(o.id);
    expect(mail.sent.map((m) => m.subject)).toEqual(["Pastelaria Teste confirmou sua encomenda", ...Array(2).fill("Pastelaria Teste confirmou seu pedido agendado")]);
  });

  it("sem conta, e-mail sem prova, conta desativada, concluído e cancelado pelo cliente: não manda", async () => {
    for (const data of [{ userId: null }, { userId: users.semProva }, { userId: users.outroGoogle }, { userId: users.inativa }, { status: "COMPLETED", completedAt: new Date() }, { status: "CANCELLED", cancelledBy: "CUSTOMER" }]) await notifyOrderStatus((await order(data)).id);
    expect(mail.sent).toEqual([]);
    await notifyOrderStatus((await order({ userId: users.google })).id);
    expect(mail.sent.map((m) => m.to)).toEqual([mailOf("google")]);
  });

  it("a tela do cliente só promete e-mail a quem recebe", async () => {
    expect(await Promise.all([users.ana, users.google, users.semProva, users.outroGoogle, users.inativa, null].map(mailsOrdersTo))).toEqual([true, true, false, false, false, false]);
    mail.enabled = false;
    expect(await mailsOrdersTo(users.ana)).toBe(false);
  });

  it("limite por pessoa e do app inteiro no dia: passou, não manda e o painel diz a verdade", async () => {
    for (let i = 0; i < STATUS_EMAILS_PER_PERSON; i++) await notifyOrderStatus((await order()).id);
    expect(mail.sent).toHaveLength(STATUS_EMAILS_PER_PERSON);
    const next = await order({ status: "ACCEPTED", readyAt: null });
    expect(await reach(next.id)).toBeNull();
    const over = await order();
    expect(await reachNow(over.id)).toBeNull();
    await notifyOrderStatus(over.id);
    expect(mail.sent).toHaveLength(STATUS_EMAILS_PER_PERSON);

    await resetRateLimit(`order-status-email:pessoa:${users.ana}`);
    expect(await reach(next.id)).toBe("email");
    await rateLimit(STATUS_EMAIL_ALL, STATUS_EMAILS_PER_DAY, 86_400, STATUS_EMAILS_PER_DAY);
    expect(await reach(next.id)).toBeNull();
    await notifyOrderStatus((await order()).id);
    expect(mail.sent).toHaveLength(STATUS_EMAILS_PER_PERSON);
  });
});

describe("o painel sabe por onde o cliente é avisado", () => {
  it("aparelho antes de e-mail; sem conta ou sem e-mail provado, nada", async () => {
    const base = { status: "ACCEPTED", readyAt: null };
    const o = await order(base);
    expect(await reach(o.id)).toBe("email");
    await watch(o.id);
    expect(await reach(o.id)).toBe("device");
    expect(await reach((await order({ ...base, userId: null })).id)).toBeNull();
    expect(await reach((await order({ ...base, userId: users.semProva })).id)).toBeNull();
    mail.enabled = false;
    expect(await reach((await order(base)).id)).toBeNull();
  });

  it("pedido novo de quem recebe o Pronto por e-mail não é 'sem avisos'", async () => {
    const base = { status: "NEW", readyAt: null };
    expect(await reach((await order(base)).id)).toBe("email");
    expect(await reach((await order({ ...base, userId: null })).id)).toBeNull();
    const o = await order({ ...base, userId: null });
    await watch(o.id);
    expect(await reach(o.id)).toBe("device");
  });

  it("ligar e desligar os avisos muda a versão do quadro; no remarcado, a hora da espera fica", async () => {
    const at = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id } })).updatedAt.getTime();
    const sub = { endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-liga`, p256dh: "k", auth: "a" };
    const old = new Date(Date.now() - 60_000);
    const o = await order({ status: "NEW", readyAt: null, userId: null, updatedAt: old });
    const token = orderToken(o.idemKey!);
    await db.order.update({ where: { id: o.id }, data: { tokenHash: createHash("sha256").update(token).digest("hex"), updatedAt: old } });
    await watchOrder(o.id, token, null, sub);
    const on = await at(o.id);
    expect(on).toBeGreaterThan(old.getTime());
    await new Promise((r) => setTimeout(r, 5));
    // o mesmo aparelho de novo não muda nada
    await watchOrder(o.id, token, null, sub);
    expect(await at(o.id)).toBe(on);
    await unwatchOrder(o.id, sub.endpoint);
    expect(await at(o.id)).toBeGreaterThan(on);
    await db.order.update({ where: { id: o.id }, data: { slotMoves: 1, updatedAt: old } });
    await watchOrder(o.id, token, null, sub);
    expect(await at(o.id)).toBe(old.getTime());
  });

  it("push que falhou sem a inscrição vencer: o Pronto não diz que chegou; ligar de novo depois vale", async () => {
    push.fail = 500;
    const o = await order({ userId: null });
    await watch(o.id);
    expect(await reach(o.id)).toBe("device");
    const { updatedAt } = await db.order.findUniqueOrThrow({ where: { id: o.id } });
    await notifyOrderStatus(o.id);
    expect(await reach(o.id)).toBeNull();
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).updatedAt.getTime()).toBeGreaterThan(updatedAt.getTime());
    await db.orderWatch.updateMany({ where: { orderId: o.id }, data: { createdAt: new Date(Date.now() + 1000) } });
    expect(await reach(o.id)).toBe("device");
    // com conta, o e-mail cobre
    const mine = await order();
    await watch(mine.id);
    await notifyOrderStatus(mine.id);
    expect(await reach(mine.id)).toBe("email");
  });

  it("voltou para a loja e ficou pronto outra vez: é outro aviso, e sai", async () => {
    const o = await order({ mode: "DELIVERY" });
    await notifyOrderStatus(o.id);
    await db.order.update({ where: { id: o.id }, data: { status: "ACCEPTED", readyAt: null } });
    expect(await reach(o.id)).toBe("email");
    await db.order.update({ where: { id: o.id }, data: { status: "READY", readyAt: new Date(Date.now() + 1000) } });
    expect(await reachNow(o.id)).toBe("email");
    await notifyOrderStatus(o.id);
    expect(mail.sent).toHaveLength(2);
    expect(new Set(mail.sent.map((m) => m.key)).size).toBe(2);
  });

  it("no Pronto, diz se o e-mail saiu: falhou, o quadro muda e a loja avisa", async () => {
    const o = await order({ readyAt: new Date(Date.now() - 5 * 60_000) });
    expect(await reach(o.id)).toBeNull();
    await notifyOrderStatus(o.id);
    expect(await reach(o.id)).toBe("email");

    for (const how of [{ ok: false }, { breaks: true }]) {
      Object.assign(mail, { ok: true, breaks: false }, how);
      const bad = await order();
      expect(await reach(bad.id)).toBe("email"); // acabou de ficar pronto: o aviso está saindo
      const { updatedAt } = await db.order.findUniqueOrThrow({ where: { id: bad.id } });
      await notifyOrderStatus(bad.id);
      expect(await reach(bad.id)).toBeNull();
      expect((await db.order.findUniqueOrThrow({ where: { id: bad.id } })).updatedAt.getTime()).toBeGreaterThan(updatedAt.getTime());
    }
  });

  it("aparelho com a inscrição vencida e sem conta: some do quadro e a loja fica sabendo", async () => {
    push.fail = 410;
    const o = await order({ userId: null });
    await watch(o.id);
    const { updatedAt } = await db.order.findUniqueOrThrow({ where: { id: o.id } });
    await notifyOrderStatus(o.id);
    expect(await reach(o.id)).toBeNull();
    expect((await db.order.findUniqueOrThrow({ where: { id: o.id } })).updatedAt.getTime()).toBeGreaterThan(updatedAt.getTime());
  });

  it("aceitar, marcar pronto, concluir e cancelar devolvem por onde o aviso sai, e ele sai", async () => {
    const o = await order({ status: "NEW", readyAt: null });
    // o aceite de um pedido comum não vai por e-mail
    expect(await advanceOrderAction({ orderId: o.id, from: "NEW", eta: 30 })).toMatchObject({ ok: true, status: "ACCEPTED", told: null });
    expect(await advanceOrderAction({ orderId: o.id, from: "ACCEPTED" })).toMatchObject({ ok: true, status: "READY", told: "email" });
    await Promise.all(jobs.splice(0));
    expect(mail.sent.map((m) => m.subject)).toEqual(["Seu pedido está pronto · Pastelaria Teste"]);
    await watch(o.id);
    expect(await advanceOrderAction({ orderId: o.id, from: "READY" })).toMatchObject({ ok: true, status: "COMPLETED", told: "device" });
    const gone = await order({ status: "ACCEPTED", readyAt: null });
    expect(await cancelOrderAction({ orderId: gone.id, reason: "Acabou a massa" })).toMatchObject({ ok: true, told: "email" });
    await Promise.all(jobs.splice(0));
    expect(mail.sent.at(-1)!.subject).toBe("Pastelaria Teste cancelou o pedido");
  });
});

describe("link do pedido no painel", () => {
  it("a mesa recebe o link do cliente, sem a chave do pedido; o entregador não recebe", async () => {
    const member = await db.storeStaff.create({ data: { storeId, userId: users.google, name: "Entregador", role: "COURIER" } });
    const o = await order({ status: "ACCEPTED", readyAt: null, mode: "DELIVERY", courierId: member.id });
    const old = await order({ status: "ACCEPTED", readyAt: null, idemKey: null });
    const path = `/pedido/${o.id}?t=${orderToken(o.idemKey!)}`;
    const board = await getOrderBoard(storeId);
    expect(board.find((x) => x.id === o.id)!.trackPath).toBe(path);
    expect(board.find((x) => x.id === old.id)!.trackPath).toBeNull();
    expect((await searchStoreOrders(storeId, "")).find((x) => x.id === o.id)!.trackPath).toBe(path);
    expect(JSON.stringify(board)).not.toContain(o.idemKey!);
    const mine = await courierDeliveries(member.id, storeId);
    expect(mine.open).toHaveLength(1);
    expect(JSON.stringify(mine)).not.toMatch(new RegExp(`trackPath|${orderToken(o.idemKey!)}`));
  });
});

it("loja de saúde: o e-mail não diz a loja nem o motivo do cancelamento, como o aviso do celular", async () => {
  await db.store.update({ where: { id: storeId }, data: { trade: "nutri" } });
  try {
    const o = await order({ status: "CANCELLED", cancelledAt: new Date(), cancelledBy: "STORE", cancelReason: "Depois do laudo" });
    await notifyOrderStatus(o.id);
    const sent = mail.sent.at(-1)!;
    expect(sent.subject).toMatch(/foi cancelad[oa]$/);
    expect(`${sent.subject} ${sent.html} ${sent.text}`).not.toMatch(/Pastelaria|laudo/);
  } finally {
    await db.store.update({ where: { id: storeId }, data: { trade: null } });
  }
});
