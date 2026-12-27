/** Lembrete de pedido agendado: o que chega ao lojista (push ou e-mail) e o que acontece quando o envio falha. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const push = vi.hoisted(() => ({ sent: [] as { title: string; body: string; url: string; tag: string }[], topics: [] as string[], down: false }));
vi.mock("web-push", () => {
  class WebPushError extends Error {
    statusCode = 503;
    body = "";
  }
  const sendNotification = async (_s: unknown, body: string, opts: { topic?: string }) => {
    if (push.down) throw new WebPushError();
    push.sent.push(JSON.parse(body));
    push.topics.push(opts.topic ?? "");
  };
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});
const mail = vi.hoisted(() => ({ to: [] as string[], subjects: [] as string[], texts: [] as string[], keys: [] as (string | undefined)[], ok: true, enabled: true }));
vi.mock("@/lib/email", async (original) => ({
  ...(await original<typeof import("@/lib/email")>()),
  emailEnabled: () => mail.enabled,
  sendEmail: async (to: string, subject: string, _html: string, text: string, key?: string) => {
    mail.keys.push(key);
    if (!mail.ok) return false;
    mail.to.push(to);
    mail.subjects.push(subject);
    mail.texts.push(text);
    return true;
  },
}));

const { handleReminder, readReminder, signReminder } = await import("@/lib/scheduled-queue");
const { remindDueScheduled, remindStoreIfWaiting } = await import("@/lib/push");

const TAG = `hora-${randomUUID().slice(0, 8)}`;
const email = `${TAG}@teste.vitraa`;
const at = (hhmm: string, day = "2026-12-23") => new Date(`${day}T${hhmm}:00-03:00`);
const noSend = async () => {
  throw new Error("não era para marcar de novo");
};
let owner: { id: string };
let storeId: string;

const order = async (data: { number: number; status?: "NEW"; createdAt?: Date; acceptedAt?: Date | null; preferredSlot?: string | null }) =>
  (
    await db.order.create({
      data: {
        storeId,
        channel: "APP",
        status: "ACCEPTED",
        acceptedAt: at("10:00"),
        mode: "PICKUP",
        preferredSlot: "2026-12-23|19:00",
        items: [{ productId: "p1", name: "Pastel", qty: 2, unitPrice: 1000, note: "Sabor: queijo", options: [] }],
        itemCount: 2,
        subtotal: 2000,
        total: 2000,
        customerName: "Ana",
        customerPhone: "",
        ...data,
      },
      select: { id: true },
    })
  ).id;
const reminded = async (id: string) => (await db.order.findUniqueOrThrow({ where: { id }, select: { storeRemindedAt: true } })).storeRemindedAt;
const subscribe = () => db.pushSubscription.create({ data: { userId: owner.id, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}`, p256dh: "k", auth: "a" } });

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  owner = await db.user.create({ data: { email, name: "Dono", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  storeId = (
    await db.store.create({
      data: { slug: TAG, ownerId: owner.id, categoryId: category.id, name: "Pastelaria Teste", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro" },
      select: { id: true },
    })
  ).id;
});
beforeEach(() => {
  push.sent.length = push.topics.length = mail.to.length = mail.subjects.length = mail.texts.length = mail.keys.length = 0;
  push.down = false;
  mail.ok = mail.enabled = true;
});
afterEach(async () => {
  await db.order.deleteMany({ where: { storeId } });
  await db.pushSubscription.deleteMany({ where: { userId: owner.id } });
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.store.delete({ where: { id: storeId } });
  await db.user.delete({ where: { id: owner.id } });
  await db.$disconnect();
});

describe("lembrete de pedido agendado", () => {
  it("push com o horário e os itens; dois para a mesma hora não se substituem", async () => {
    await subscribe();
    const [a, b] = [await order({ number: 12 }), await order({ number: 13 })];
    expect(await handleReminder(a, at("18:15"), noSend)).toBe("sent");
    expect(await handleReminder(b, at("18:15"), noSend)).toBe("sent");
    expect(push.sent.map((p) => p.title)).toEqual(["Hora de preparar o pedido #0012 · Pastelaria Teste", "Hora de preparar o pedido #0013 · Pastelaria Teste"]);
    expect(push.sent[0].body).toContain("19:00");
    expect(push.sent[0].body).toContain("2× Pastel (Sabor: queijo)");
    expect(push.sent[0].url).toBe(`/painel/pedidos?pedido=${a}`);
    expect(new Set(push.sent.map((p) => p.tag)).size).toBe(2);
    // o serviço de push também substitui pelo assunto (até 32 letras)
    expect(new Set(push.topics).size).toBe(2);
    expect(mail.to).toEqual([]);
  });
  it("sem aparelho inscrito, vai por e-mail", async () => {
    const id = await order({ number: 1 });
    expect(await handleReminder(id, at("18:15"), noSend)).toBe("sent");
    expect(mail.to).toEqual([email]);
    expect(mail.subjects).toEqual(["Hora de preparar o pedido #0001"]);
    // a data, não "hoje": o e-mail pode ser lido depois
    expect(mail.texts[0]).toContain("para quarta, 23/12, às 19:00.");
  });
  it("nada saiu: desfaz a marca e lança; a próxima tentativa da fila avisa", async () => {
    await subscribe();
    const id = await order({ number: 2 });
    push.down = true;
    mail.ok = false;
    await expect(handleReminder(id, at("18:15"), noSend)).rejects.toThrow("nenhum aviso saiu");
    expect(await reminded(id)).toBeNull();
    push.down = false;
    expect(await handleReminder(id, at("18:16"), noSend)).toBe("sent");
    expect(push.sent).toHaveLength(1);
  });
  it("a nova tentativa da fila usa a mesma chave: o e-mail que saiu sem resposta não se repete", async () => {
    const id = await order({ number: 6 });
    mail.ok = false;
    await expect(handleReminder(id, at("18:15"), noSend)).rejects.toThrow("nenhum aviso saiu");
    mail.ok = true;
    expect(await handleReminder(id, at("18:16"), noSend)).toBe("sent");
    expect(mail.keys).toEqual([`hora-${id}`, `hora-${id}`]);
  });
  it("loja sem push num sistema sem e-mail: não fica tentando à toa", async () => {
    mail.ok = mail.enabled = false;
    expect(await handleReminder(await order({ number: 3 }), at("18:15"), noSend)).toBe("sent");
  });
  it("aceito em cima da hora ou esquecido há muito tempo: nenhum caminho avisa", async () => {
    const fresh = await order({ number: 4, acceptedAt: at("18:20") });
    const old = await order({ number: 5 });
    expect(await remindStoreIfWaiting(fresh, at("18:21"))).toBe(false);
    expect(await remindStoreIfWaiting(old, at("12:00", "2026-12-25"))).toBe(false);
    expect(await handleReminder(old, at("12:00", "2026-12-25"), noSend)).toBe("skipped");
    expect(await remindDueScheduled({ id: storeId, state: "SP" }, at("18:21"))).toBe(1);
    expect(mail.subjects).toEqual(["Hora de preparar o pedido #0005"]);
  });
  it("a tela avisou primeiro e nada saiu: a fila ainda lembra", async () => {
    await subscribe();
    const id = await order({ number: 7 });
    push.down = true;
    mail.ok = false;
    expect(await remindStoreIfWaiting(id, at("18:15"))).toBe(false);
    expect(await reminded(id)).toBeNull();
    push.down = false;
    expect(await handleReminder(id, at("18:16"), noSend)).toBe("sent");
    expect(push.sent).toHaveLength(1);
  });
  it("painel aberto com o aviso falhando: tenta uma vez por minuto, não a cada consulta", async () => {
    await order({ number: 8 });
    mail.ok = false;
    const poll = () => remindDueScheduled({ id: storeId, state: "SP" }, at("18:15"));
    for (let i = 0; i < 3; i++) expect(await poll()).toBe(0);
    expect(mail.keys).toHaveLength(1);
    mail.ok = true;
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 61_000 });
    try {
      expect(await poll()).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

it("mensagem da fila só vale assinada por nós, para aquele pedido", () => {
  expect(readReminder({ orderId: "p1", sig: signReminder("p1") })).toBe("p1");
  for (const m of [null, "p1", {}, { orderId: "p1" }, { orderId: "p1", sig: "" }, { orderId: "p1", sig: signReminder("p2") }, { orderId: 1, sig: signReminder("1") }]) expect(readReminder(m)).toBeNull();
});

describe("pedido parado sem aceite", () => {
  const waiting = (number: number) => order({ number, status: "NEW", createdAt: new Date(Date.now() - 10 * 60_000), acceptedAt: null, preferredSlot: null });
  it("nada saiu: solta a marca, e a próxima consulta lembra", async () => {
    await subscribe();
    const id = await waiting(20);
    push.down = true;
    mail.ok = false;
    expect(await remindStoreIfWaiting(id)).toBe(false);
    expect(await reminded(id)).toBeNull();
    push.down = false;
    expect(await remindStoreIfWaiting(id)).toBe(true);
    expect(push.sent.map((p) => p.title)).toEqual(["Pedido #0020 esperando há 10 min"]);
    expect(await reminded(id)).not.toBeNull();
    expect(await remindStoreIfWaiting(id)).toBe(false);
  });
  it("a nova tentativa usa a mesma chave: o e-mail que saiu sem resposta não se repete", async () => {
    const id = await waiting(21);
    mail.ok = false;
    expect(await remindStoreIfWaiting(id)).toBe(false);
    mail.ok = true;
    expect(await remindStoreIfWaiting(id)).toBe(true);
    expect(mail.keys).toEqual([`parado-${id}`, `parado-${id}`]);
  });
  it("loja sem aparelho num sistema sem e-mail: não fica tentando à toa", async () => {
    mail.ok = mail.enabled = false;
    const id = await waiting(22);
    expect(await remindStoreIfWaiting(id)).toBe(true);
    expect(await reminded(id)).not.toBeNull();
  });
});
