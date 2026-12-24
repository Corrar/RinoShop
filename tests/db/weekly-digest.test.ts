/** Lembrete semanal do lojista: números da semana, um envio por semana e só para quem tem aparelho. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const sent: { endpoint: string; body: string; opts: { TTL?: number; urgency?: string; timeout?: number } }[] = [];
vi.mock("web-push", () => {
  class WebPushError extends Error {
    statusCode = 0;
    body = "";
  }
  const sendNotification = async (sub: { endpoint: string }, body: string, opts: { TTL?: number; urgency?: string; timeout?: number }) =>
    void sent.push({ endpoint: sub.endpoint, body, opts });
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});

const { sendWeeklyDigests } = await import("@/lib/queries/weekly-digest");

const TAG = `semana-${randomUUID().slice(0, 8)}`;
// segunda, 09:41 em Brasília; a semana é de 14/12 00:00 a 21/12 00:00 (horário local)
const NOW = new Date("2026-12-21T12:41:00Z");
const IN_WEEK = new Date("2026-12-17T15:00:00Z");
const BEFORE_WEEK = new Date("2026-12-13T15:00:00Z");
const ids: { users: string[]; stores: string[] } = { users: [], stores: [] };

async function makeStore(name: string, opts: { device?: boolean; status?: "ACTIVE" | "PENDING"; ownerActive?: boolean } = {}) {
  const owner = await db.user.create({
    data: { email: `${TAG}-${ids.users.length}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT", active: opts.ownerActive ?? true },
    select: { id: true },
  });
  ids.users.push(owner.id);
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  const store = await db.store.create({
    data: {
      slug: `${TAG}-${ids.stores.length}`,
      ownerId: owner.id,
      categoryId: category.id,
      name,
      status: opts.status ?? "ACTIVE",
      whatsapp: "18990000000",
      city: "Rinópolis",
      state: "SP",
      address: "Rua A, 1",
      neighborhood: "Centro",
    },
    select: { id: true },
  });
  ids.stores.push(store.id);
  if (opts.device ?? true)
    await db.pushSubscription.create({ data: { userId: owner.id, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-${store.id}`, p256dh: "k", auth: "a" } });
  return store.id;
}

const order = (storeId: string, number: number, status: "NEW" | "CANCELLED" | "COMPLETED", createdAt: Date) =>
  db.order.create({
    data: { storeId, channel: "APP", status, number, items: [], itemCount: 0, subtotal: 0, total: 0, customerName: "Ana", customerPhone: "", createdAt },
  });

let main: string, noDevice: string, pending: string, inactiveOwner: string;

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  main = await makeStore("Loja Semana");
  noDevice = await makeStore("Loja Sem Aparelho", { device: false });
  pending = await makeStore("Loja Em Análise", { status: "PENDING" });
  inactiveOwner = await makeStore("Loja Dono Inativo", { ownerActive: false });

  const ev = (type: string, createdAt: Date, refId: string | null = null) => ({ storeId: main, type, source: "DIRECT", refId, createdAt });
  await db.storeEvent.createMany({
    data: [
      ev("VIEW", IN_WEEK),
      ev("VIEW", IN_WEEK),
      ev("VIEW", IN_WEEK),
      ev("VIEW", BEFORE_WEEK), // fora da semana
      ev("WHATSAPP_CLICK", IN_WEEK),
      ev("WHATSAPP_CLICK", IN_WEEK, "order"), // envio do pedido não é contato
      ev("PHONE_CLICK", IN_WEEK),
      ev("VIEW", NOW), // hoje: fica para a próxima semana
    ],
  });
  await order(main, 1, "COMPLETED", IN_WEEK);
  await order(main, 2, "CANCELLED", IN_WEEK); // cancelado não conta
  await order(main, 3, "NEW", BEFORE_WEEK); // fora da semana
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await db.order.deleteMany({ where: { storeId: { in: ids.stores } } });
  await db.store.deleteMany({ where: { id: { in: ids.stores } } });
  await db.user.deleteMany({ where: { id: { in: ids.users } } });
  await db.$disconnect();
});

describe("lembrete semanal", () => {
  it("manda os números da semana e o próximo passo só para lojas ativas com aparelho", async () => {
    const r = await sendWeeklyDigests({ now: NOW, storeIds: ids.stores });
    expect(r).toEqual({ sent: 1, skipped: 0, failed: 0, remaining: 0 });
    expect(sent).toHaveLength(1);
    const p = JSON.parse(sent[0].body);
    expect(p.title).toBe("Sua semana · Loja Semana");
    expect(p.body).toMatch(/^3 visitas, 2 contatos e 1 pedido\. Próximo passo: /);
    // loja nova sem logo: o primeiro passo que falta do checklist
    expect(p.body).toContain("envie o logo");
    expect(p).toMatchObject({ url: "/painel/loja?secao=visual", tag: `vitraa-semana-${main}`, quiet: true });
    // aviso de rotina: urgência normal e validade longa (o celular pode estar desligado)
    expect(sent[0].opts).toMatchObject({ urgency: "normal", TTL: 12 * 3600, timeout: 10_000 });
    expect((await db.store.findUniqueOrThrow({ where: { id: main }, select: { weeklyDigestAt: true } })).weeklyDigestAt).toEqual(NOW);
    for (const id of [noDevice, pending, inactiveOwner])
      expect((await db.store.findUniqueOrThrow({ where: { id }, select: { weeklyDigestAt: true } })).weeklyDigestAt).toBeNull();
  });

  it("não repete na mesma semana; volta a mandar na semana seguinte", async () => {
    sent.length = 0;
    const again = await sendWeeklyDigests({ now: new Date(NOW.getTime() + 3600_000), storeIds: ids.stores });
    expect(again.sent).toBe(0);
    expect(sent).toHaveLength(0);

    const nextWeek = await sendWeeklyDigests({ now: new Date(NOW.getTime() + 7 * 86_400_000), storeIds: ids.stores });
    expect(nextWeek.sent).toBe(1);
    expect(JSON.parse(sent[0].body).body).toMatch(/^1 visita, 0 contatos e 0 pedidos\./);
  });

  it("aparelho que venceu: conta como pulada e a inscrição some", async () => {
    sent.length = 0;
    const store = await makeStore("Loja Aparelho Vencido");
    const wp = (await import("web-push")) as unknown as { default: { sendNotification: unknown }; WebPushError: new () => Error & { statusCode: number } };
    const original = wp.default.sendNotification;
    wp.default.sendNotification = async () => {
      const e = new wp.WebPushError();
      e.statusCode = 410;
      throw e;
    };
    try {
      const r = await sendWeeklyDigests({ now: NOW, storeIds: [store] });
      expect(r).toEqual({ sent: 0, skipped: 1, failed: 0, remaining: 0 });
      expect(await db.pushSubscription.count({ where: { user: { stores: { some: { id: store } } } } })).toBe(0);
    } finally {
      wp.default.sendNotification = original;
    }
  });

  it("erro do serviço de push: conta como falha e desfaz a marca para tentar de novo", async () => {
    sent.length = 0;
    const store = await makeStore("Loja Push Fora do Ar");
    const wp = (await import("web-push")) as unknown as { default: { sendNotification: unknown }; WebPushError: new () => Error & { statusCode: number } };
    const original = wp.default.sendNotification;
    wp.default.sendNotification = async () => {
      const e = new wp.WebPushError();
      e.statusCode = 500;
      throw e;
    };
    try {
      const r = await sendWeeklyDigests({ now: NOW, storeIds: [store] });
      expect(r).toEqual({ sent: 0, skipped: 0, failed: 1, remaining: 0 });
      expect((await db.store.findUniqueOrThrow({ where: { id: store }, select: { weeklyDigestAt: true } })).weeklyDigestAt).toBeNull();
      // o aparelho continua inscrito: o problema foi do serviço, não da inscrição
      expect(await db.pushSubscription.count({ where: { user: { stores: { some: { id: store } } } } })).toBe(1);
    } finally {
      wp.default.sendNotification = original;
    }
    // a segunda rodada da segunda-feira manda
    const retry = await sendWeeklyDigests({ now: new Date(NOW.getTime() + 90 * 60_000), storeIds: [store] });
    expect(retry.sent).toBe(1);
  });

  it("sem tempo sobrando: não pega mais lojas e diz quantas ficaram", async () => {
    const store = await makeStore("Loja Sem Tempo");
    const r = await sendWeeklyDigests({ now: NOW, storeIds: [store], budgetMs: 0 });
    expect(r).toEqual({ sent: 0, skipped: 0, failed: 0, remaining: 1 });
    expect((await db.store.findUniqueOrThrow({ where: { id: store }, select: { weeklyDigestAt: true } })).weeklyDigestAt).toBeNull();
  });

  it("chamada fora da segunda não impede o envio da segunda seguinte", async () => {
    sent.length = 0;
    const store = await makeStore("Loja Chamada Avulsa");
    const thursday = new Date("2026-12-24T15:00:00Z");
    expect((await sendWeeklyDigests({ now: thursday, storeIds: [store] })).sent).toBe(1);
    expect((await sendWeeklyDigests({ now: new Date(thursday.getTime() + 3600_000), storeIds: [store] })).sent).toBe(0);
    const monday = new Date("2026-12-28T12:41:00Z");
    expect((await sendWeeklyDigests({ now: monday, storeIds: [store] })).sent).toBe(1);
  });
});

describe("rota do cron", () => {
  it("recusa sem o segredo certo", async () => {
    const { GET } = await import("@/app/api/cron/lembrete-semanal/route");
    const call = (auth?: string) => GET(new Request("http://localhost/api/cron/lembrete-semanal", { headers: auth ? { authorization: auth } : {} }));
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "segredo-de-teste");
    expect((await call()).status).toBe(401);
    expect((await call("Bearer errado")).status).toBe(401);
  });
});
