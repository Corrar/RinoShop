/** Lembrete de sacola: grava o resumo por aparelho e lembra uma vez, no dia seguinte, só quem permitiu aviso. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const sent: { endpoint: string; body: string; opts: { TTL?: number; urgency?: string } }[] = [];
vi.mock("web-push", () => {
  class WebPushError extends Error {
    statusCode = 0;
    body = "";
    constructor(status: number) {
      super(`push ${status}`);
      this.statusCode = status;
    }
  }
  const sendNotification = async (sub: { endpoint: string }, body: string, opts: { TTL?: number; urgency?: string }) => {
    // o fim do endereço decide a resposta do serviço de push falso
    if (sub.endpoint.endsWith("-gone")) throw new WebPushError(410);
    if (sub.endpoint.endsWith("-down")) throw new WebPushError(500);
    // um pouco de espera: deixa as rodadas paralelas se cruzarem
    await new Promise((r) => setTimeout(r, 20));
    sent.push({ endpoint: sub.endpoint, body, opts });
  };
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});

const { saveCartReminder, sendCartReminders } = await import("@/lib/cart-reminder");

const TAG = `sacola-${randomUUID().slice(0, 8)}`;
const H = 3600_000;
const D = 24 * H;
const NOW = new Date("2026-12-18T13:41:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const ids: { users: string[]; stores: string[]; categories: string[] } = { users: [], stores: [], categories: [] };
const endpoints: string[] = [];

function endpoint(suffix = "") {
  const e = `https://fcm.googleapis.com/fcm/send/${TAG}-${endpoints.length}${suffix}`;
  endpoints.push(e);
  return e;
}
const sub = (e: string) => ({ endpoint: e, p256dh: "k".repeat(30), auth: "a".repeat(10) });

async function makeStore(
  name: string,
  opts: { status?: "ACTIVE" | "PENDING" | "SUSPENDED"; categoryId?: string; deleted?: boolean; serviceKind?: string; offersServices?: boolean } = {},
) {
  const owner = await db.user.create({
    data: { email: `${TAG}-${ids.users.length}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" },
    select: { id: true },
  });
  ids.users.push(owner.id);
  const categoryId = opts.categoryId ?? (await db.category.findFirstOrThrow({ where: { slug: { not: "farmacias" } }, select: { id: true } })).id;
  const store = await db.store.create({
    data: {
      slug: `${TAG}-${ids.stores.length}`,
      ownerId: owner.id,
      categoryId,
      name,
      status: opts.status ?? "ACTIVE",
      deletedAt: opts.deleted ? NOW : null,
      serviceKind: opts.serviceKind ?? null,
      offersServices: opts.offersServices ?? false,
      whatsapp: "18990000000",
      city: "Rinópolis",
      state: "SP",
      address: "Rua A, 1",
      neighborhood: "Centro",
    },
    select: { id: true, slug: true },
  });
  ids.stores.push(store.id);
  return store;
}

/** registro pronto, como se o aparelho tivesse mandado a sacola em `cartAt` */
async function reminder(storeId: string, cartAt: Date, opts: { items?: number; remindedAt?: Date | null; suffix?: string } = {}) {
  const e = endpoint(opts.suffix);
  await db.cartReminder.create({
    data: { ...sub(e), storeId, items: opts.items ?? 3, cartAt, remindedAt: opts.remindedAt ?? null },
  });
  return e;
}

const run = () => sendCartReminders({ now: NOW, endpoints });
const row = (e: string) => db.cartReminder.findUnique({ where: { endpoint: e } });

let zé: { id: string; slug: string };
let farmacia: { id: string; slug: string };

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  zé = await makeStore("Burguer do Zé Teste");
  let farm = await db.category.findUnique({ where: { slug: "farmacias" }, select: { id: true } });
  if (!farm) {
    farm = await db.category.create({ data: { slug: "farmacias", name: "Farmácias" }, select: { id: true } });
    ids.categories.push(farm.id);
  }
  farmacia = await makeStore("Drogaria Teste", { categoryId: farm.id });
});

beforeEach(async () => {
  sent.length = 0;
  await db.cartReminder.deleteMany({ where: { endpoint: { in: endpoints } } });
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await db.cartReminder.deleteMany({ where: { endpoint: { in: endpoints } } });
  await db.store.deleteMany({ where: { id: { in: ids.stores } } });
  await db.user.deleteMany({ where: { id: { in: ids.users } } });
  if (ids.categories.length) await db.category.deleteMany({ where: { id: { in: ids.categories } } });
});

describe("saveCartReminder", () => {
  it("grava o resumo da sacola, um registro por aparelho", async () => {
    const e = endpoint();
    expect(await saveCartReminder(sub(e), zé.id, 3, ago(H))).toBe(true);
    expect(await row(e)).toMatchObject({ storeId: zé.id, items: 3, cartAt: ago(H), remindedAt: null });
    expect(await saveCartReminder(sub(e), zé.id, 5, NOW)).toBe(true);
    expect(await db.cartReminder.count({ where: { endpoint: e } })).toBe(1);
    expect(await row(e)).toMatchObject({ items: 5, cartAt: NOW });
  });

  it("sacola vazia zera o registro e não cria um novo", async () => {
    const e = endpoint();
    await saveCartReminder(sub(e), zé.id, 2, ago(H));
    expect(await saveCartReminder(sub(e), null, 0, NOW)).toBe(true);
    expect(await row(e)).toMatchObject({ items: 0 });
    const fresh = endpoint();
    await saveCartReminder(sub(fresh), null, 0, NOW);
    expect(await row(fresh)).toBeNull();
  });

  it("loja em análise ou apagada não grava", async () => {
    const pending = await makeStore("Loja Em Análise", { status: "PENDING" });
    const gone = await makeStore("Loja Apagada", { deleted: true });
    const a = endpoint();
    const b = endpoint();
    expect(await saveCartReminder(sub(a), pending.id, 2, NOW)).toBe(false);
    expect(await saveCartReminder(sub(b), gone.id, 2, NOW)).toBe(false);
    expect(await saveCartReminder(sub(b), "nao-existe", 2, NOW)).toBe(false);
    expect(await row(a)).toBeNull();
    expect(await row(b)).toBeNull();
  });
});

describe("sendCartReminders", () => {
  it("lembra a sacola parada há 13 h, uma vez só", async () => {
    const e = await reminder(zé.id, ago(13 * H));
    const r = await run();
    expect(r.sent).toBe(1);
    expect(sent).toHaveLength(1);
    const payload = JSON.parse(sent[0].body);
    expect(payload.title).toBe("Sua sacola ficou esperando");
    expect(payload.body).toBe("Burguer do Zé Teste: você deixou 3 itens na sacola. É só continuar de onde parou.");
    expect(payload.url).toBe(`/loja/${zé.slug}?sacola=1`);
    expect(sent[0].opts).toMatchObject({ TTL: 12 * 3600, urgency: "normal" });
    expect((await row(e))?.remindedAt).toEqual(NOW);
    expect((await run()).sent).toBe(0);
    expect(sent).toHaveLength(1);
  });

  it("duas rodadas ao mesmo tempo mandam uma notificação só", async () => {
    await reminder(zé.id, ago(13 * H));
    const [a, b] = await Promise.all([run(), run()]);
    expect(a.sent + b.sent).toBe(1);
    expect(sent).toHaveLength(1);
  });

  it("fora da janela, sacola vazia ou loja fora do ar não lembram", async () => {
    const suspended = await makeStore("Loja Suspensa");
    await reminder(zé.id, ago(11 * H));
    await reminder(zé.id, ago(80 * H));
    await reminder(zé.id, ago(13 * H), { items: 0 });
    await reminder(suspended.id, ago(13 * H));
    await db.store.update({ where: { id: suspended.id }, data: { status: "SUSPENDED" } });
    expect((await run()).sent).toBe(0);
    expect(sent).toHaveLength(0);
  });

  it("farmácia: a notificação não diz o nome da loja", async () => {
    await reminder(farmacia.id, ago(13 * H), { items: 1 });
    await run();
    const payload = JSON.parse(sent[0].body);
    expect(payload.body).toBe("Você deixou 1 item na sacola. É só continuar de onde parou.");
    expect(payload.body).not.toContain("Drogaria");
  });

  it("loja de saúde: a notificação também não diz o nome", async () => {
    const clinica = await makeStore("Clínica Mente Sã Teste", { serviceKind: "health", offersServices: true });
    await reminder(clinica.id, ago(13 * H), { items: 1 });
    await run();
    expect(JSON.parse(sent[0].body).body).toBe("Você deixou 1 item na sacola. É só continuar de onde parou.");
  });

  it("nutricionista cadastrada em Serviços: também não diz o nome", async () => {
    const nutri = await makeStore("Lívia Exemplo Nutricionista", { categoryId: (await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } })).id, serviceKind: "install" });
    await reminder(nutri.id, ago(13 * H), { items: 1 });
    await run();
    expect(sent[0].body).not.toContain("Lívia");
  });

  it("aparelho que cancelou (410) some; erro do serviço deixa para a próxima rodada", async () => {
    const gone = await reminder(zé.id, ago(13 * H), { suffix: "-gone" });
    const down = await reminder(zé.id, ago(13 * H), { suffix: "-down" });
    const r = await run();
    expect(r).toMatchObject({ sent: 0, removed: 1, failed: 1 });
    expect(await row(gone)).toBeNull();
    expect((await row(down))?.remindedAt).toBeNull();
  });

  it("registro parado há 30 dias é apagado", async () => {
    const old = await reminder(zé.id, ago(31 * D));
    const r = await run();
    expect(r.pruned).toBe(1);
    expect(await row(old)).toBeNull();
  });

  it("uma vez por semana e só para sacola nova", async () => {
    const sameCart = await reminder(zé.id, ago(13 * H), { remindedAt: ago(6 * D) });
    const newCart = await reminder(zé.id, ago(13 * H), { remindedAt: ago(8 * D) });
    const r = await run();
    expect(r.sent).toBe(1);
    expect(sent.map((s) => s.endpoint)).toEqual([newCart]);
    expect((await row(sameCart))?.remindedAt).toEqual(ago(6 * D));
  });
});

describe("rota do cron", () => {
  it("recusa sem o segredo certo", async () => {
    const { GET } = await import("@/app/api/cron/lembrete-sacola/route");
    const call = (auth?: string) => GET(new Request("http://localhost/api/cron/lembrete-sacola", { headers: auth ? { authorization: auth } : {} }));
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "segredo-de-teste");
    expect((await call()).status).toBe(401);
    expect((await call("Bearer errado")).status).toBe(401);
  });
});
