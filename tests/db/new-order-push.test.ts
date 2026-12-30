/** Pedido novo: o aviso do lojista traz os itens (com sabor e observação) e abre o pedido certo. Sem aparelho, vai por e-mail. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const sent: { endpoint: string; body: string }[] = [];
vi.mock("web-push", () => {
  class WebPushError extends Error {
    statusCode = 0;
    body = "";
  }
  const sendNotification = async (sub: { endpoint: string }, body: string) => void sent.push({ endpoint: sub.endpoint, body });
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});

const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; html: string; text: string; key?: string }[], enabled: true, breaks: false, ok: true }));
vi.mock("@/lib/email", async (original) => ({
  ...(await original<typeof import("@/lib/email")>()),
  emailEnabled: () => mail.enabled,
  sendEmail: async (to: string, subject: string, html: string, text: string, key?: string) => {
    if (mail.breaks) throw new Error("provedor fora do ar");
    mail.sent.push({ to, subject, html, text, key });
    return mail.ok;
  },
}));

const { notifyCustomerCancelled, notifyNewOrder, notifyOrderStatus, notifyPixClaimed, remindScheduledDue, remindStoreIfWaiting } = await import("@/lib/push");
const { rateLimitStoreKey, resetRateLimit } = await import("@/lib/rate-limit");
const { slotDay } = await import("@/lib/preferred-slot");

const TAG = `novo-${randomUUID().slice(0, 8)}`;
let owner: { id: string };
let storeId: string;

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  owner = await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  storeId = (
    await db.store.create({
      data: { slug: TAG, ownerId: owner.id, categoryId: category.id, name: "Pastelaria Teste", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro" },
      select: { id: true },
    })
  ).id;
  await db.pushSubscription.create({ data: { userId: owner.id, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-loja`, p256dh: "k", auth: "a" } });
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await resetRateLimit(`order-email:${storeId}`);
  const orders = await db.order.findMany({ where: { storeId }, select: { id: true } });
  await db.rateLimit.deleteMany({ where: { key: { in: orders.map((o) => rateLimitStoreKey(`order-email-once:${o.id}`)) } } });
  await db.order.deleteMany({ where: { storeId } });
  await db.store.delete({ where: { id: storeId } });
  await db.user.delete({ where: { id: owner.id } });
  await db.$disconnect();
});

describe("aviso de pedido novo", () => {
  it("lista os itens com o sabor e abre o pedido no painel", async () => {
    const o = await db.order.create({
      data: {
        storeId,
        channel: "APP",
        status: "NEW",
        number: 7,
        mode: "PICKUP",
        items: [
          { productId: "p1", name: "Crepes no palito", qty: 2, unitPrice: 1400, note: "Sabor: frango", options: [] },
          { productId: "p2", name: "Batata frita", qty: 1, unitPrice: 2000, note: "", options: [{ id: "c", group: "Adicionais", name: "Cheddar", price: 0 }] },
        ],
        itemCount: 3,
        subtotal: 4800,
        total: 4800,
        customerName: "Ana",
        customerPhone: "",
      },
      select: { id: true },
    });
    await notifyNewOrder(o.id);
    const mine = sent.filter((x) => x.endpoint.includes(TAG));
    expect(mine).toHaveLength(1);
    const msg = JSON.parse(mine[0].body) as { title: string; body: string; url: string };
    expect(msg.title).toContain("Pedido novo #0007");
    expect(msg.body).toContain("2× Crepes no palito (Sabor: frango) · 1× Batata frita (Cheddar)");
    expect(msg.url).toBe(`/painel/pedidos?pedido=${o.id}`);
    expect(mail.sent).toEqual([]); // o push chegou: nada de e-mail
  });
});

describe("loja de saúde ou farmácia: só número, dia e hora", () => {
  const day = slotDay(new Date(), 5);
  const ddmm = `${day.slice(8)}/${day.slice(5, 7)}`;
  const HERS = /Ana|Souza|diabetes|Consulta|Remédio|Bia|R\$|Pastelaria/;
  let number = 900;
  const make = (data: object) =>
    db.order.create({
      data: {
        storeId,
        channel: "APP",
        status: "NEW",
        number: ++number,
        mode: "PICKUP",
        items: [{ productId: "p1", name: "Consulta nutricional", qty: 1, unitPrice: 9000, note: "tenho diabetes", options: [] }],
        itemCount: 1,
        subtotal: 9000,
        total: 9000,
        customerName: "Ana Souza",
        customerPhone: "",
        preferredSlot: `${day}|09:00`,
        slotMinutes: 60,
        professionalId: "bia",
        professionalName: "Bia",
        ...data,
      },
      select: { id: true },
    });
  const last = () => JSON.parse(sent.at(-1)!.body) as { title: string; body: string; url: string };
  const shop = (d: object) => db.store.update({ where: { id: storeId }, data: d });
  afterEach(async () => {
    await shop({ trade: null, extraCategoryId: null });
    mail.sent.length = 0;
  });

  it("pela profissão e pela categoria farmácia; o toque ainda abre o pedido", async () => {
    await shop({ trade: "nutri" });
    const o = await make({});
    await notifyNewOrder(o.id);
    expect(last()).toMatchObject({ title: "Pedido novo #0901", url: `/painel/pedidos?pedido=${o.id}` });
    expect(last().body).toMatch(new RegExp(`^Marcado para \\S+, ${ddmm}, às 09:00\nToque para ver\\.$`));
    const { id } = await db.category.findUniqueOrThrow({ where: { slug: "farmacias" }, select: { id: true } });
    await shop({ trade: null, extraCategoryId: id });
    await notifyNewOrder((await make({ items: [{ productId: "p", name: "Remédio de teste", qty: 1, unitPrice: 9000, note: "", options: [] }], preferredSlot: null, slotMinutes: null, professionalName: null })).id);
    expect(last()).toMatchObject({ title: "Pedido novo #0902", body: "Toque para ver." });
  });

  it("os avisos seguintes do mesmo pedido também não dizem quem é", async () => {
    await shop({ trade: "nutri" });
    const before = sent.length;
    const wait = await make({ createdAt: new Date(Date.now() - 30 * 60_000) });
    await shop({ openingHours: "{}" });
    expect(await remindStoreIfWaiting(wait.id)).toBe(true);
    await notifyPixClaimed(wait.id);
    await db.order.update({ where: { id: wait.id }, data: { status: "CANCELLED", cancelledBy: "CUSTOMER", acceptedAt: new Date() } });
    await notifyCustomerCancelled(wait.id);
    const due = await make({ status: "ACCEPTED", acceptedAt: new Date("2027-01-10T10:00:00-03:00"), slotMinutes: null, professionalName: null, preferredSlot: "2027-01-12|19:00" });
    expect(await remindScheduledDue(due.id, new Date("2027-01-12T18:15:00-03:00"))).toBe(true);
    const told = sent.slice(before).map((x) => JSON.parse(x.body) as { title: string; body: string });
    expect(told).toHaveLength(4);
    for (const t of told) expect(`${t.title} ${t.body}`).not.toMatch(HERS);
    expect(told[2].body).toMatch(/^O horário de .*09:00 ficou livre\.$/);
    expect(told[3].body).toMatch(/19:00/);
  });

  it("sem aparelho, o e-mail também não: nem nome, nem itens, nem observação, nem valor", async () => {
    const subs = await db.pushSubscription.findMany({ where: { userId: owner.id } });
    await db.pushSubscription.deleteMany({ where: { userId: owner.id } });
    await shop({ trade: "nutri" });
    try {
      const o = await make({});
      await notifyNewOrder(o.id);
      expect(mail.sent).toHaveLength(1);
      const [m] = mail.sent;
      expect(m.subject).toBe(`Pedido novo #0${number} · Pastelaria Teste`);
      expect(m.text).toMatch(new RegExp(`Marcado para \\S+, ${ddmm}, às 09:00\\.`));
      expect(m.text).toContain(`/painel/pedidos?pedido=${o.id}`);
      for (const body of [m.html, m.text]) expect(body).not.toMatch(/Ana|Souza|diabetes|Consulta|Bia|R\$/);
    } finally {
      await db.pushSubscription.createMany({ data: subs });
    }
  });
});

describe("dia e hora do atendimento nos avisos", () => {
  const day = slotDay(new Date(), 5);
  const ddmm = `${day.slice(8)}/${day.slice(5, 7)}`;
  let n = 8;
  const make = async (data: object) =>
    (
      await db.order.create({
        data: { storeId, channel: "APP", status: "NEW", number: n++, mode: "PICKUP", items: [], itemCount: 1, subtotal: 4000, total: 4000, customerName: "Ana", customerPhone: "", ...data },
        select: { id: true },
      })
    ).id;
  const last = () => JSON.parse(sent.at(-1)!.body) as { title: string; body: string };

  it("a loja lê para quando é: hora marcada, com quem e quanto dura; período é preferência", async () => {
    await notifyNewOrder(await make({ preferredSlot: `${day}|09:00`, slotMinutes: 60, professionalId: "bia", professionalName: "Bia" }));
    expect(last().title).toContain("Pedido novo #0008");
    expect(last().body).toMatch(new RegExp(`^Marcado para \\S+, ${ddmm}, às 09:00 · com Bia · 1h\nAna`));
    await notifyNewOrder(await make({ preferredSlot: `${day}|MORNING` }));
    expect(last().body).toMatch(new RegExp(`^Prefere \\S+, ${ddmm}, de manhã\nAna`));
    // o agendado continua como era
    await notifyNewOrder(await make({ preferredSlot: `${day}|19:00` }));
    expect(last().title).toContain("Pedido agendado #0010");
    expect(last().body).toMatch(new RegExp(`^Para \\S+, ${ddmm}, às 19:00\nAna`));
  });

  it("o cliente lê o dia e a hora na confirmação; período não vira combinado", async () => {
    const accepted = { status: "ACCEPTED", acceptedAt: new Date() };
    const watch = async (id: string) => {
      await db.orderWatch.create({ data: { orderId: id, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-cliente`, p256dh: "k", auth: "a" } });
      await notifyOrderStatus(id);
    };
    await watch(await make({ ...accepted, preferredSlot: `${day}|09:00`, slotMinutes: 60, professionalName: "Bia" }));
    expect(last().body).toMatch(new RegExp(`^Combinado para \\S+, ${ddmm}, às 09:00 · com Bia · 1h\\.`));
    await watch(await make({ ...accepted, preferredSlot: `${day}|MORNING` }));
    expect(last().body).not.toContain("Combinado");
  });
});

describe("pedido novo sem nenhum aparelho com avisos", () => {
  beforeEach(async () => {
    await db.pushSubscription.deleteMany({ where: { userId: owner.id } });
    await resetRateLimit(`order-email:${storeId}`);
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://vitraa.teste");
    mail.sent.length = sent.length = 0;
    mail.enabled = true;
    mail.breaks = false;
    mail.ok = true;
  });
  let n = 100;
  const order = async (data: Partial<Parameters<typeof db.order.create>[0]["data"]> = {}) =>
    (
      await db.order.create({
        data: {
          storeId,
          channel: "APP",
          status: "NEW",
          number: n++,
          mode: "DELIVERY",
          items: [
            { productId: "p1", name: "Pastel <b>grande</b>", qty: 2, unitPrice: 1400, note: "Sabor: <i>queijo</i>", options: [] },
            { productId: "p2", name: "Caldo de cana", qty: 1, unitPrice: 2000, note: "", options: [] },
          ],
          itemCount: 3,
          subtotal: 4800,
          total: 4800,
          customerName: "Ana <script> Souza",
          customerPhone: "18991234567",
          address: "Rua das Flores, 45, Centro",
          ...data,
        } as Parameters<typeof db.order.create>[0]["data"],
        select: { id: true, number: true },
      })
    );

  it("manda e-mail ao dono com itens, total, modo e o link do pedido; nunca telefone, endereço ou sobrenome", async () => {
    const o = await order();
    await notifyNewOrder(o.id);
    expect(mail.sent).toHaveLength(1);
    const [m] = mail.sent;
    expect(m.to).toBe(`${TAG}@teste.vitraa`);
    expect(m.subject).toBe(`Pedido novo #0${o.number} · Pastelaria Teste`);
    expect(m.text).toContain("Ana fez um pedido para entrega.");
    expect(m.text).toMatch(/Total: R\$\s48,00\./);
    expect(m.text).toContain("- 2× Pastel <b>grande</b> (Sabor: <i>queijo</i>)\n- 1× Caldo de cana");
    expect(m.text).toContain(`https://vitraa.teste/painel/pedidos?pedido=${o.id}`);
    expect(m.text).toContain("ligue os avisos");
    for (const body of [m.html, m.text]) for (const secret of ["18991234567", "Rua das Flores", "Souza"]) expect(body).not.toContain(secret);
    for (const tag of ["<b>grande", "<i>queijo"]) expect(m.html).not.toContain(tag);
  });

  it("agendado e encomenda: assunto e texto dizem", async () => {
    const day = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    await notifyNewOrder((await order({ mode: "PICKUP", preferredSlot: `${day}|19:00` })).id);
    await notifyNewOrder((await order({ leadTimeDays: 3 })).id);
    expect(mail.sent[0].subject).toContain("Pedido agendado #");
    expect(mail.sent[0].text).toMatch(/para retirada\. Agendado para .*19:00/);
    expect(mail.sent[1].subject).toContain("Encomenda nova #");
    expect(mail.sent[1].text).toContain("confirme o prazo");
  });

  it("atendimento marcado e período preferido: o e-mail diz a data", async () => {
    const day = slotDay(new Date(), 1);
    const ddmm = `${day.slice(8)}/${day.slice(5, 7)}`;
    await notifyNewOrder((await order({ preferredSlot: `${day}|10:00`, slotMinutes: 90, professionalName: "Bia" })).id);
    await notifyNewOrder((await order({ preferredSlot: `${day}|AFTERNOON` })).id);
    expect(mail.sent[0].text).toMatch(new RegExp(`Marcado para \\S+, ${ddmm}, às 10:00 · com Bia · 1h30\\.`));
    expect(mail.sent[1].text).toMatch(new RegExp(`Prefere \\S+, ${ddmm}, à tarde\\.`));
  });

  it("inscrição vencida também cai no e-mail", async () => {
    await db.pushSubscription.create({ data: { userId: owner.id, endpoint: `https://exemplo.invalido/${TAG}`, p256dh: "k", auth: "a" } });
    await notifyNewOrder((await order()).id);
    expect(mail.sent).toHaveLength(1);
  });

  it("dono desativado ou e-mail desligado no servidor: nada sai", async () => {
    mail.enabled = false;
    await notifyNewOrder((await order()).id);
    mail.enabled = true;
    await db.user.update({ where: { id: owner.id }, data: { active: false } });
    await notifyNewOrder((await order()).id);
    await db.user.update({ where: { id: owner.id }, data: { active: true } });
    expect(mail.sent).toEqual([]);
  });

  it("agendado: o e-mail diz a data, não 'hoje' ou 'amanhã' (pode ser lido no dia seguinte)", async () => {
    const day = slotDay(new Date(), 1);
    await notifyNewOrder((await order({ preferredSlot: `${day}|10:00` })).id);
    expect(mail.sent[0].text).toMatch(new RegExp(`Agendado para (domingo|segunda|terça|quarta|quinta|sexta|sábado), ${day.slice(8)}/${day.slice(5, 7)}, às 10:00`));
    expect(mail.sent[0].text).not.toMatch(/hoje|amanhã/);
  });

  it("um e-mail por pedido: o reenvio não repete nem gasta o limite da loja", async () => {
    const o = await order();
    for (let i = 0; i < 22; i++) await notifyNewOrder(o.id);
    expect(mail.sent.map((m) => m.key)).toEqual([`pedido-${o.id}`]);
    await notifyNewOrder((await order()).id);
    expect(mail.sent).toHaveLength(2);
  });

  it("o e-mail não saiu: o reenvio do pedido tenta de novo, com a mesma chave", async () => {
    const o = await order();
    mail.ok = false;
    await notifyNewOrder(o.id);
    mail.ok = true;
    for (let i = 0; i < 2; i++) await notifyNewOrder(o.id);
    expect(mail.sent.map((m) => m.key)).toEqual([`pedido-${o.id}`, `pedido-${o.id}`]);
  });

  it("no máximo 20 por loja por hora", async () => {
    for (let i = 0; i < 22; i++) await notifyNewOrder((await order()).id);
    expect(mail.sent).toHaveLength(20);
  });

  it("falha do e-mail não chega ao pedido", async () => {
    mail.breaks = true;
    await expect(notifyNewOrder((await order()).id)).resolves.toBeUndefined();
  });
});
