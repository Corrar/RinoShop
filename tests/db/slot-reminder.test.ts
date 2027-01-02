/** Lembretes do horário marcado (véspera e 2 horas antes) e "Hora de voltar": o que sai, para quem, e uma vez só. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import type { Prisma } from "@prisma/client";

const push = vi.hoisted(() => ({ sent: [] as { title: string; body: string; url: string; tag: string }[], to: [] as string[], code: 0 }));
vi.mock("web-push", () => {
  class WebPushError extends Error {
    body = "";
    constructor(public statusCode = 503) {
      super();
    }
  }
  const sendNotification = async (s: { endpoint: string }, body: string) => {
    if (push.code) throw new WebPushError(push.code);
    push.to.push(s.endpoint);
    push.sent.push(JSON.parse(body));
  };
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; text: string; key?: string }[], ok: true }));
vi.mock("@/lib/email", async (orig) => ({
  ...(await orig<typeof import("@/lib/email")>()),
  emailEnabled: () => true,
  sendEmail: async (to: string, subject: string, _h: string, text: string, key?: string) => {
    if (!mail.ok) return false;
    mail.sent.push({ to, subject, text, key });
    return true;
  },
}));

const { handleReminder, queueDueReminders, queueReminder } = await import("@/lib/scheduled-queue");
const { remindCustomerSlot } = await import("@/lib/slot-reminder");
const { markReturnSent, returnsDue, sendReturnReminders } = await import("@/lib/return-reminder");
const { notifyOrderStatus } = await import("@/lib/push");
const { listClients } = await import("@/lib/clients/server");
const { orderToken } = await import("@/lib/orders");

const TAG = `lembra-${randomUUID().slice(0, 8)}`;
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00-03:00`);
const SLOT = "2027-03-12|15:00"; // sexta
const queue = () => {
  const sent: { id: string; delay: number }[] = [];
  return { sent, send: async (id: string, delay: number) => void sent.push({ id, delay }) };
};
let ownerId = "";
let anaId = "";
let storeId = "";
let nails = "";
let plain = "";
let n = 0;

const order = async (data: Partial<Prisma.OrderUncheckedCreateInput> = {}, productId = nails) =>
  (
    await db.order.create({
      data: {
        storeId,
        channel: "APP",
        number: ++n,
        idemKey: `${TAG}-${n}-chave-longa`,
        status: "ACCEPTED",
        acceptedAt: at("2027-03-08", "10:00"),
        mode: "PICKUP",
        preferredSlot: SLOT,
        slotMinutes: 60,
        items: [{ productId, name: "Manicure", qty: 1, unitPrice: 4000, note: "", options: [] }],
        itemCount: 1,
        subtotal: 4000,
        total: 4000,
        customerName: "Maria",
        customerPhone: "18990000000",
        lines: { create: [{ productId, name: "Manicure", qty: 1, unitPrice: 4000 }] },
        ...data,
      },
      select: { id: true },
    })
  ).id;
const watch = (orderId: string, name = "a") => db.orderWatch.create({ data: { orderId, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-${name}`, p256dh: "k", auth: "a" } });
const row = (id: string) => db.order.findUniqueOrThrow({ where: { id }, include: { watches: true } });

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  const category = await db.category.findUniqueOrThrow({ where: { slug: "beleza" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  anaId = (await db.user.create({ data: { name: "Maria", email: `${TAG}-m@teste.local`, passwordHash: "x" }, select: { id: true } })).id;
  storeId = (
    await db.store.create({
      data: { slug: TAG, ownerId, categoryId: category.id, name: "Studio Exemplo", state: "SP", offersServices: true, booking: { mode: "TIME", step: 30, pros: [], changeHours: 12 } },
      select: { id: true },
    })
  ).id;
  nails = (await db.product.create({ data: { storeId, name: "Manicure", price: 4000, durationMin: 60, returnDays: 20 }, select: { id: true } })).id;
  plain = (await db.product.create({ data: { storeId, name: "Esmalte", price: 1000 }, select: { id: true } })).id;
});
beforeEach(() => {
  push.sent.length = push.to.length = mail.sent.length = 0;
  push.code = 0;
  mail.ok = true;
});
afterEach(async () => {
  await db.order.deleteMany({ where: { storeId } });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.product.deleteMany({ where: { storeId } });
  await db.store.delete({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: { in: [ownerId, anaId] } } });
  await db.$disconnect();
});

describe("mudança do pedido em loja de saúde", () => {
  it("o aviso na tela não diz a loja nem o serviço; nas outras lojas, diz", async () => {
    const id = await order();
    await watch(id);
    await notifyOrderStatus(id);
    expect(push.sent[0].title).toContain("Studio Exemplo");
    await db.store.update({ where: { id: storeId }, data: { trade: "nutri" } });
    try {
      await notifyOrderStatus(id);
      expect(push.sent[1]).toMatchObject({ title: "Vitraa", body: "Sua consulta foi confirmada." });
      expect(JSON.stringify(push.sent[1])).not.toMatch(/Studio|Manicure/);
    } finally {
      await db.store.update({ where: { id: storeId }, data: { trade: null } });
    }
  });
});

describe("nutricionista cadastrada em Serviços, com o ramo antigo", () => {
  it("nem o lembrete do horário nem o Hora de voltar dizem a loja ou o serviço", async () => {
    const [services, before] = await Promise.all([db.category.findUniqueOrThrow({ where: { slug: "servicos" } }), db.store.findUniqueOrThrow({ where: { id: storeId } })]);
    await db.store.update({ where: { id: storeId }, data: { categoryId: services.id, serviceKind: "install", name: "Studio Exemplo Nutricionista" } });
    try {
      const id = await order();
      await watch(id);
      expect(await remindCustomerSlot(id, at("2027-03-11", "15:00"))).toBe(true);
      const done = await order({ status: "COMPLETED", completedAt: at("2027-03-01", "10:00"), customerPhone: "18990000002" });
      await watch(done, "b");
      expect(await sendReturnReminders({ now: at("2027-03-22", "10:00"), storeIds: [storeId] })).toMatchObject({ sent: 1 });
      expect(push.sent).toHaveLength(2);
      expect(JSON.stringify(push.sent.map(({ title, body }) => [title, body]))).not.toMatch(/Studio|Manicure/);
      // e a conversa pronta do WhatsApp não leva o nome do serviço
      await order({ status: "COMPLETED", completedAt: at("2027-03-01", "10:00"), customerPhone: "18990000001" });
      const [due] = await returnsDue(storeId, at("2027-03-22", "10:00"));
      expect(due.service).toBe("Manicure");
      expect(due.text).toContain("dias do seu atendimento. Quer marcar");
    } finally {
      await db.store.update({ where: { id: storeId }, data: { categoryId: before.categoryId, serviceKind: null, name: before.name } });
    }
  });
});

describe("lembretes do horário marcado", () => {
  it("a fila manda a véspera, marca o de 2 horas antes, manda esse e para", async () => {
    const id = await order();
    await watch(id);
    const q = queue();
    expect(await queueReminder(id, at("2027-03-08", "15:00"), q.send)).toBe(true);
    expect(q.sent).toEqual([{ id, delay: 3 * 86_400 }]);
    // chegou antes da hora: espera de novo
    expect(await handleReminder(id, at("2027-03-11", "14:00"), q.send)).toBe("requeued");
    expect(push.sent).toHaveLength(0);
    expect(await handleReminder(id, at("2027-03-11", "15:00"), q.send)).toBe("sent");
    expect(q.sent.at(-1)).toEqual({ id, delay: 22 * 3600 });
    expect(push.sent[0]).toMatchObject({
      title: "Amanhã às 15:00 · Studio Exemplo",
      body: "Manicure.\nPrecisa trocar? Toque para remarcar.",
      url: `/pedido/${id}?t=${orderToken(`${TAG}-${n}-chave-longa`)}`,
    });
    // a mesma mensagem duas vezes não repete o aviso
    expect(await handleReminder(id, at("2027-03-11", "15:01"), q.send)).toBe("requeued");
    const before = q.sent.length;
    expect(await handleReminder(id, at("2027-03-12", "13:00"), q.send)).toBe("sent");
    // já passou do prazo de troca da loja: não oferece
    expect(push.sent[1]).toMatchObject({ title: "Hoje às 15:00 · Studio Exemplo", body: "Manicure." });
    expect(q.sent).toHaveLength(before);
    expect(await handleReminder(id, at("2027-03-12", "13:01"), q.send)).toBe("skipped");
    expect(push.sent).toHaveLength(2);
  });
  it("marcado com 60 dias: a mensagem vai de 6 em 6 dias, avisa duas vezes e para", async () => {
    const booked = at("2027-01-12", "15:00");
    const id = await order({ preferredSlot: SLOT, acceptedAt: booked });
    await watch(id);
    const q = queue();
    let now = booked;
    expect(await queueReminder(id, now, q.send)).toBe(true);
    const seen: string[] = [];
    while (q.sent.length) {
      const next = q.sent.shift()!;
      // a fila guarda no máximo 7 dias
      expect(next.delay).toBeLessThanOrEqual(6 * 86_400);
      now = new Date(now.getTime() + next.delay * 1000);
      seen.push(await handleReminder(id, now, q.send));
      expect(seen.length).toBeLessThan(20);
    }
    expect(seen.filter((s) => s === "sent")).toHaveLength(2);
    expect(seen.filter((s) => s === "requeued")).toHaveLength(9);
    expect(push.sent.map((p) => p.title)).toEqual([expect.stringMatching(/^Amanhã às 15:00/), expect.stringMatching(/^Hoje às 15:00/)]);
  });
  it("duas entregas juntas mandam um aviso só", async () => {
    const id = await order();
    await watch(id);
    const r = await Promise.all([1, 2, 3].map(() => remindCustomerSlot(id, at("2027-03-11", "15:00"))));
    expect(r.filter(Boolean)).toHaveLength(1);
    expect(push.sent).toHaveLength(1);
  });
  it("sem aparelho, vai por e-mail com a data escrita", async () => {
    const id = await order({ userId: anaId, professionalName: "Ana" });
    expect(await remindCustomerSlot(id, at("2027-03-11", "15:00"))).toBe(true);
    expect(mail.sent).toHaveLength(1);
    expect(mail.sent[0]).toMatchObject({ to: `${TAG}-m@teste.local`, subject: "Seu horário: sexta, 12/03, às 15:00 · Studio Exemplo" });
    expect(mail.sent[0].text).toContain("Manicure com Ana.");
    expect((await row(id)).slotDayRemindedAt).not.toBeNull();
  });
  it("e-mail nunca confirmado: o aviso sai, mas sem a chave que abre o pedido", async () => {
    const id = await order({ userId: anaId });
    expect(await remindCustomerSlot(id, at("2027-03-11", "15:00"))).toBe(true);
    expect(mail.sent[0].text).not.toContain("?t=");
    expect(mail.sent[0].text).toContain(`/entrar?next=${encodeURIComponent(`/pedido/${id}`)}`);
    await db.user.update({ where: { id: anaId }, data: { emailConfirmedAt: new Date() } });
    try {
      const other = await order({ userId: anaId });
      expect(await remindCustomerSlot(other, at("2027-03-11", "15:00"))).toBe(true);
      expect(mail.sent[1].text).toContain(`/pedido/${other}?t=`);
    } finally {
      await db.user.update({ where: { id: anaId }, data: { emailConfirmedAt: null } });
    }
  });
  it("saúde: o e-mail também não diz a loja, o serviço nem quem atende", async () => {
    await db.store.update({ where: { id: storeId }, data: { trade: "nutri" } });
    try {
      const id = await order({ userId: anaId, professionalName: "Ana" });
      expect(await remindCustomerSlot(id, at("2027-03-11", "15:00"))).toBe(true);
      expect(mail.sent[0].subject).toBe("Seu horário: sexta, 12/03, às 15:00");
      expect(mail.sent[0].text).not.toMatch(/Studio|Manicure|com Ana/);
    } finally {
      await db.store.update({ where: { id: storeId }, data: { trade: null } });
    }
  });
  it("sem aparelho e sem conta: não é erro, e o pedido não fica como lembrado", async () => {
    const id = await order();
    const q = queue();
    expect(await handleReminder(id, at("2027-03-11", "15:00"), q.send)).toBe("requeued");
    expect((await row(id)).slotDayRemindedAt).toBeNull();
  });
  it("falha no envio: desfaz a marca e lança; a nova tentativa avisa", async () => {
    const id = await order({ userId: anaId });
    await watch(id);
    push.code = 503;
    mail.ok = false;
    const q = queue();
    await expect(handleReminder(id, at("2027-03-11", "15:00"), q.send)).rejects.toThrow("nenhum aviso saiu");
    expect(q.sent).toHaveLength(0);
    expect(await row(id)).toMatchObject({ slotDayRemindedAt: null, watches: [expect.anything()] });
    push.code = 0;
    expect(await handleReminder(id, at("2027-03-11", "15:01"), q.send)).toBe("sent");
  });
  it("aparelho que cancelou sai, e o e-mail cobre", async () => {
    const id = await order({ userId: anaId });
    await watch(id);
    push.code = 410;
    expect(await remindCustomerSlot(id, at("2027-03-12", "13:00"), { retry: true })).toBe(true);
    expect((await row(id)).watches).toEqual([]);
    expect(mail.sent).toHaveLength(1);
  });
  it("esperando o aceite, cancelado, remarcado para longe ou marcado em cima da hora: nada sai", async () => {
    const ids = [
      await order({ status: "NEW", acceptedAt: null }),
      await order({ status: "CANCELLED" }),
      await order({ preferredSlot: "2027-03-15|15:00" }),
      await order({ acceptedAt: at("2027-03-11", "14:30") }),
    ];
    for (const id of ids) {
      await watch(id);
      expect(await remindCustomerSlot(id, at("2027-03-11", "15:00"))).toBe(false);
    }
    expect(push.sent).toHaveLength(0);
  });
  it("a passada diária marca o horário marcado das próximas horas", async () => {
    const id = await order();
    const far = await order({ preferredSlot: "2027-03-18|15:00" });
    const q = queue();
    await queueDueReminders(at("2027-03-11", "03:13"), q.send);
    expect(q.sent.filter((s) => [id, far].includes(s.id))).toEqual([{ id, delay: 11 * 3600 + 47 * 60 }]);
    // com um dia de folga, a véspera de quem é de depois de amanhã também entra
    const early = queue();
    await queueDueReminders(at("2027-03-10", "12:30"), early.send);
    expect(early.sent.map((s) => s.id)).toContain(id);
  });
});

describe("hora de voltar", () => {
  const DONE = at("2027-01-10", "16:00");
  const done = (data: Partial<Prisma.OrderUncheckedCreateInput> = {}, productId = nails) =>
    order({ status: "COMPLETED", createdAt: at("2027-01-08", "10:00"), completedAt: DONE, preferredSlot: "2027-01-10|15:00", ...data }, productId);
  const plus = (days: number, ms = 0) => new Date(DONE.getTime() + days * 86_400_000 + ms);
  const run = (now: Date) => sendReturnReminders({ now, storeIds: [storeId] });
  const listed = async (now: Date) => (await returnsDue(storeId, now)).map((r) => r.orderId);

  it("a conclusão guarda o aparelho só quando o serviço tem prazo de volta", async () => {
    const [a, b] = [await done(), await done({}, plain)];
    await watch(a);
    await watch(b);
    await notifyOrderStatus(a);
    await notifyOrderStatus(b);
    expect((await row(a)).watches).toHaveLength(1);
    expect((await row(b)).watches).toHaveLength(0);
  });
  it("na hora, avisa uma vez e apaga a inscrição", async () => {
    const id = await done();
    await watch(id);
    expect(await run(plus(20, -1000))).toMatchObject({ sent: 0, pruned: 0 });
    // tem aparelho: quem avisa é a rotina, não a loja
    expect(await listed(plus(20))).toEqual([]);
    expect(await run(plus(20))).toMatchObject({ sent: 1, failed: 0 });
    expect(push.sent[0]).toMatchObject({ title: "Hora de voltar? · Studio Exemplo", body: "Já faz 20 dias do seu atendimento. Toque para marcar o próximo.", url: `/loja/${TAG}` });
    expect((await row(id)).watches).toEqual([]);
    expect(await run(plus(21))).toMatchObject({ sent: 0 });
    expect(push.sent).toHaveLength(1);
  });
  it("sem aparelho: aparece para a loja com a conversa pronta, até ela chamar ou passarem 14 dias", async () => {
    const id = await done();
    expect(await listed(plus(19))).toEqual([]);
    const [r] = await returnsDue(storeId, plus(22));
    expect(r).toMatchObject({ orderId: id, name: "Maria", phone: "18990000000", service: "Manicure", days: 20 });
    expect(r.text).toBe("Oi, Maria! Aqui é Studio Exemplo. Já faz 22 dias do seu atendimento (Manicure). Quer marcar o próximo?");
    expect(await listed(plus(34))).toEqual([]);
    expect(await markReturnSent("outra-loja", id)).toBe(false);
    expect(await markReturnSent(storeId, id)).toBe(true);
    expect(await listed(plus(22))).toEqual([]);
  });
  it("quem já marcou de novo não é lembrado: pedido mais novo, em aberto ou concluído depois; cancelado não conta", async () => {
    const id = await done({ userId: anaId });
    const other = async (data: Partial<Prisma.OrderUncheckedCreateInput>) => {
      const x = await order({ createdAt: at("2027-01-01", "10:00"), ...data }, plain);
      const now = await listed(plus(20));
      await db.order.delete({ where: { id: x } });
      return now;
    };
    expect(await other({ status: "NEW", createdAt: plus(3) })).toEqual([]);
    expect(await other({ status: "ACCEPTED" })).toEqual([]);
    expect(await other({ status: "COMPLETED", completedAt: plus(5) })).toEqual([]);
    expect(await other({ status: "COMPLETED", createdAt: plus(3), completedAt: plus(5), userId: anaId, customerPhone: "18990000009" })).toEqual([]);
    expect(await other({ status: "CANCELLED", createdAt: plus(3) })).toEqual([id]);
    expect(await other({ status: "NEW", createdAt: plus(3), customerPhone: "18990000009" })).toEqual([id]);
  });
  it("serviço fora do ar tenta amanhã; aparelho que cancelou passa para a lista da loja; 14 dias depois a inscrição sai", async () => {
    const id = await done();
    await watch(id);
    push.code = 503;
    expect(await run(plus(20))).toMatchObject({ sent: 0, failed: 1 });
    expect(await row(id)).toMatchObject({ returnRemindedAt: null, watches: [expect.anything()] });
    push.code = 410;
    expect(await run(plus(21))).toMatchObject({ sent: 0, removed: 1 });
    expect(await listed(plus(21))).toEqual([id]);
    await watch(id, "b");
    expect(await run(plus(34))).toMatchObject({ sent: 0, pruned: 1 });
  });
});

describe("hora de voltar de quem tem ficha: vale a data que a profissional marcou", () => {
  const DONE = at("2027-01-10", "16:00");
  const run = (now: Date) => sendReturnReminders({ now, storeIds: [storeId] });
  const day = (d: string) => at(d, "10:41");
  const listed = async (now: Date) => (await returnsDue(storeId, now)).map((r) => r.orderId);
  const client = (data: object = {}) =>
    db.storeClient.create({ data: { id: randomUUID(), storeId, name: "Maria Lima", phone: "18990000000", data: "x", lastSeenOn: "2027-01-10", returnOn: "2027-02-09", ...data } });
  const done = (clientId: string | null, data: Partial<Prisma.OrderUncheckedCreateInput> = {}, productId = nails) =>
    order({ status: "COMPLETED", createdAt: at("2027-01-08", "10:00"), completedAt: DONE, preferredSlot: "2027-01-10|15:00", clientId, ...data }, productId);
  const sheet = (id: string) => db.storeClient.findUniqueOrThrow({ where: { id } });
  afterEach(async () => {
    await db.order.deleteMany({ where: { storeId } });
    await db.storeClient.deleteMany({ where: { storeId } });
  });

  it("o endereço do aparelho sai em 104 dias, como diz a privacidade, mesmo com um retorno mais longe", async () => {
    const c = await client({ returnOn: "2027-06-20" });
    const id = await done(c.id);
    await watch(id);
    const after = (days: number) => new Date(DONE.getTime() + days * 86_400_000);
    expect(await run(after(103))).toMatchObject({ sent: 0, pruned: 0 });
    expect(await run(after(104))).toMatchObject({ sent: 0, pruned: 1 });
  });

  it("a ficha curta da área Clientes não cala o lembrete do serviço; a de paciente, com a mesma pessoa, cala", async () => {
    const who = { customerName: "Maria Lima", customerPhone: "18990000000" };
    const id = await done(null, who);
    await client({ light: true });
    expect(await listed(day("2027-02-01"))).toEqual([id]);
    await client();
    expect(await listed(day("2027-02-01"))).toEqual([]);
  });

  it("avisa no dia da ficha, e não no do serviço, com texto que não diz a loja; a ficha anota e ninguém recebe duas vezes", async () => {
    const c = await client();
    // a mesma conta, nos dois aparelhos dela
    const [a, b] = [await done(c.id, { userId: anaId }), await done(c.id, { userId: anaId }, plain)];
    await watch(a);
    await watch(b, "b");
    // 20 dias do serviço: ainda não
    expect(await run(day("2027-01-31"))).toMatchObject({ sent: 0, pruned: 0 });
    expect(await run(day("2027-02-09"))).toMatchObject({ sent: 1, failed: 0 });
    // os dois aparelhos, uma vez cada
    expect(push.sent).toHaveLength(2);
    expect(push.sent[0]).toMatchObject({ title: "Hora de voltar?", body: "Já dá para marcar o próximo horário. Toque para escolher.", url: `/loja/${TAG}` });
    expect((await sheet(c.id)).calledOn).toBe("2027-02-09");
    expect([(await row(a)).watches, (await row(b)).watches]).toEqual([[], []]);
    for (const d of ["2027-02-09", "2027-02-10", "2027-02-20"]) expect(await run(day(d))).toMatchObject({ sent: 0 });
    // nem a Agenda pede para chamar: é a fila de pacientes que cuida
    expect(await listed(day("2027-02-12"))).toEqual([]);
  });
  it("só a conta ou o aparelho da última consulta concluída: quem marcou antes com o nome dela não recebe", async () => {
    const c = await client();
    const older = { completedAt: at("2026-12-01", "16:00"), preferredSlot: "2026-12-01|15:00", createdAt: at("2026-11-28", "10:00") };
    const other = await done(c.id, { ...older, userId: ownerId });
    await watch(other, "outro");
    await watch(await done(c.id, { ...older, userId: anaId }), "tablet");
    await watch(await done(c.id, { userId: anaId }), "celular");
    // marcou e ainda não veio: não prova de quem é
    const open = await order({ clientId: c.id, preferredSlot: "2027-01-05|15:00", userId: ownerId });
    await watch(open, "aberto");
    expect(await run(day("2027-02-09"))).toMatchObject({ sent: 1 });
    expect(push.to.map((e) => e.split(`${TAG}-`)[1]).sort()).toEqual(["celular", "tablet"]);
    expect((await row(other)).returnRemindedAt).toBeNull();
    expect((await row(open)).watches).toHaveLength(1);
  });
  it("a última concluída não ligou o aviso: ninguém recebe, e a pessoa já está na fila no dia", async () => {
    const c = await client();
    await watch(await done(c.id, { completedAt: at("2026-12-01", "16:00"), preferredSlot: "2026-12-01|15:00" }), "outro");
    await done(c.id);
    expect((await listClients(storeId, { back: "2027-02-09" })).map((x) => x.id)).toEqual([c.id]);
    expect(await run(day("2027-02-09"))).toMatchObject({ sent: 0, failed: 0 });
    expect(push.sent).toEqual([]);
    expect((await sheet(c.id)).calledOn).toBeNull();
  });
  it("quem já marcou, já foi chamado, não vai voltar ou está no arquivo não recebe", async () => {
    const cases: object[] = [{ calledOn: "2027-02-09" }, { returnOn: null }, { archivedAt: new Date() }];
    for (const data of cases) {
      const c = await client(data);
      await watch(await done(c.id), c.id);
      expect(await run(day("2027-02-10")), JSON.stringify(data)).toMatchObject({ sent: 0 });
    }
    const c = await client();
    await watch(await done(c.id), "marcou");
    await db.storeVisit.create({ data: { storeId, clientId: c.id, slot: "2027-02-20|10:00", minutes: 30 } });
    expect(await run(day("2027-02-10"))).toMatchObject({ sent: 0 });
    expect(push.sent).toEqual([]);
  });
  it("não chegou: a ficha não fica como chamada e tenta amanhã; aparelho que cancelou passa para a fila", async () => {
    const c = await client();
    const id = await done(c.id);
    await watch(id);
    push.code = 503;
    expect(await run(day("2027-02-09"))).toMatchObject({ sent: 0, failed: 1 });
    expect((await sheet(c.id)).calledOn).toBeNull();
    push.code = 410;
    expect(await run(day("2027-02-10"))).toMatchObject({ sent: 0, removed: 1 });
    expect((await sheet(c.id)).calledOn).toBeNull();
    expect((await row(id)).watches).toEqual([]);
  });
  it("a conclusão guarda o aparelho de quem tem ficha; sem retorno marcado, a inscrição sai em 14 dias", async () => {
    const c = await client({ returnOn: null });
    const id = await done(c.id, {}, plain);
    await watch(id);
    await notifyOrderStatus(id);
    push.sent.length = 0;
    expect(await run(day("2027-01-20"))).toMatchObject({ pruned: 0 });
    expect(await run(day("2027-01-25"))).toMatchObject({ sent: 0, pruned: 1 });
  });
  it("retorno longe segura a inscrição; 14 dias depois dele, sai", async () => {
    const c = await client({ returnOn: "2027-03-11" });
    await watch(await done(c.id, {}, plain));
    expect(await run(day("2027-02-28"))).toMatchObject({ pruned: 0 });
    expect(await run(day("2027-03-27"))).toMatchObject({ sent: 0, pruned: 1 });
  });
  it("ficha sem avaliação ainda: vale o prazo do serviço, menos para quem a loja já marcou", async () => {
    const c = await client({ returnOn: null, lastSeenOn: null });
    const id = await done(c.id);
    expect(await listed(day("2027-01-31"))).toEqual([id]);
    await db.storeVisit.create({ data: { storeId, clientId: c.id, slot: "2027-02-05|10:00", minutes: 30 } });
    expect(await listed(day("2027-01-31"))).toEqual([]);
  });
  it("pedido solto de quem tem ficha avaliada não aparece na Agenda: a pessoa já está na fila; o filho com o mesmo número aparece", async () => {
    await client();
    const own = await done(null, { customerName: "maria" });
    expect(await listed(day("2027-02-01"))).toEqual([]);
    await db.order.update({ where: { id: own }, data: { customerName: "Davi" } });
    expect(await listed(day("2027-02-01"))).toEqual([own]);
  });
});
