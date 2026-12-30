/** Resumo de ontem para o lojista: só quem teve pedido, uma vez por dia, e quem desligou não recebe. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const sent: { endpoint: string; body: string; opts: { TTL?: number; urgency?: string } }[] = [];
vi.mock("web-push", () => {
  class WebPushError extends Error {
    statusCode = 0;
    body = "";
  }
  const sendNotification = async (sub: { endpoint: string }, body: string, opts: { TTL?: number; urgency?: string }) =>
    void sent.push({ endpoint: sub.endpoint, body, opts });
  return { default: { sendNotification, generateVAPIDKeys: () => ({ publicKey: "p", privateKey: "k" }) }, WebPushError };
});

const { sendDailySummaries } = await import("@/lib/queries/daily-summary");

const TAG = `dia-${randomUUID().slice(0, 8)}`;
// 08:37 de 21/12 em Brasília: "ontem" é 20/12 inteiro (horário local)
const NOW = new Date("2026-12-21T11:37:00Z");
const YESTERDAY = new Date("2026-12-20T22:00:00Z"); // 19:00 de 20/12
const TWO_DAYS = new Date("2026-12-19T22:00:00Z");
const ids: { users: string[]; stores: string[] } = { users: [], stores: [] };

async function makeStore(name: string, opts: { device?: boolean; off?: boolean; ms?: boolean } = {}) {
  const owner = await db.user.create({
    data: { email: `${TAG}-${ids.users.length}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" },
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
      status: "ACTIVE",
      dailySummary: !opts.off,
      whatsapp: "18990000000",
      city: opts.ms ? "Três Lagoas" : "Rinópolis",
      state: opts.ms ? "MS" : "SP",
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

let n = 0;
const order = (storeId: string, status: "NEW" | "CANCELLED" | "COMPLETED", createdAt: Date, total: number, items: { productId: string; name: string; qty: number }[]) =>
  db.order.create({
    data: {
      storeId,
      channel: "APP",
      status,
      number: ++n,
      items: items.map((i) => ({ ...i, unitPrice: 1000, note: "" })),
      itemCount: items.reduce((s, i) => s + i.qty, 0),
      subtotal: total,
      total,
      customerName: "Ana",
      customerPhone: "",
      createdAt,
    },
  });

let main: string, quiet: string, off: string, noDevice: string;

beforeAll(async () => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "pub");
  vi.stubEnv("VAPID_PRIVATE_KEY", "priv");
  main = await makeStore("Burguer Resumo");
  quiet = await makeStore("Loja Sem Pedido");
  off = await makeStore("Loja Desligou", { off: true });
  noDevice = await makeStore("Loja Sem Aparelho", { device: false });
  const x = { productId: "px", name: "X-Burguer", qty: 2 };
  const r = { productId: "pr", name: "Refri", qty: 1 };
  await order(main, "COMPLETED", YESTERDAY, 3000, [x, r]);
  await order(main, "NEW", YESTERDAY, 2000, [{ ...x, qty: 1 }]);
  await order(main, "CANCELLED", YESTERDAY, 9000, [{ ...r, qty: 9 }]); // cancelado não conta
  await order(main, "COMPLETED", TWO_DAYS, 5000, [r]); // anteontem
  await order(quiet, "COMPLETED", TWO_DAYS, 1000, [r]);
  await order(off, "COMPLETED", YESTERDAY, 1000, [r]);
  await order(noDevice, "COMPLETED", YESTERDAY, 1000, [r]);
});

beforeEach(() => {
  sent.length = 0;
});

afterAll(async () => {
  vi.unstubAllEnvs();
  await db.order.deleteMany({ where: { storeId: { in: ids.stores } } });
  await db.store.deleteMany({ where: { id: { in: ids.stores } } });
  await db.user.deleteMany({ where: { id: { in: ids.users } } });
  await db.$disconnect();
});

describe("resumo de ontem", () => {
  it("manda só para quem teve pedido ontem, tem aparelho e não desligou", async () => {
    const r = await sendDailySummaries({ now: NOW, storeIds: ids.stores });
    expect(r).toMatchObject({ sent: 1, failed: 0 });
    expect(sent).toHaveLength(1);
    const p = JSON.parse(sent[0].body);
    expect(p.title).toBe("Ontem · Burguer Resumo");
    expect(p.body).toBe("2 pedidos · R$\u00a050,00. Mais pedido: X-Burguer (3).");
    expect(p).toMatchObject({ url: "/painel/pedidos/historico", tag: `vitraa-dia-${main}`, quiet: true, calm: true });
    expect(sent[0].opts).toMatchObject({ urgency: "normal" });
  });

  it("não repete no mesmo dia; no dia seguinte, sem pedido, não manda", async () => {
    expect((await sendDailySummaries({ now: new Date(NOW.getTime() + 3600_000), storeIds: ids.stores })).sent).toBe(0);
    expect((await sendDailySummaries({ now: new Date(NOW.getTime() + 86_400_000), storeIds: ids.stores })).sent).toBe(0);
    expect(sent).toHaveLength(0);
  });
});

describe("loja de MS", () => {
  it("o pedido das 23:30 de ontem lá entra no resumo; em SP a mesma hora já é hoje", async () => {
    const late = new Date("2026-12-20T23:30:00-04:00");
    const [ms, sp] = [await makeStore("Loja MS", { ms: true }), await makeStore("Loja SP")];
    for (const id of [ms, sp]) {
      await order(id, "COMPLETED", YESTERDAY, 1000, [{ productId: "p", name: "Bolo", qty: 1 }]);
      await order(id, "COMPLETED", late, 2000, [{ productId: "p", name: "Bolo", qty: 1 }]);
    }
    expect(await sendDailySummaries({ now: NOW, storeIds: [ms, sp] })).toEqual({ sent: 2, skipped: 0, failed: 0, remaining: 0 });
    const body = (id: string) => sent.map((s) => JSON.parse(s.body)).find((p) => p.tag === `vitraa-dia-${id}`).body;
    expect(body(ms)).toBe("2 pedidos · R$\u00a030,00. Mais pedido: Bolo (2).");
    expect(body(sp)).toBe("1 pedido · R$\u00a010,00. Mais pedido: Bolo (1).");
  });
});

describe("loja com fichas: o dia de hoje, só em números", () => {
  const TODAY = "2026-12-21";
  const clinic = async (off = false) => {
    const id = await makeStore("Consultório Exemplo", { off });
    await db.store.update({ where: { id }, data: { trade: "nutri", clientsTermsAt: new Date("2026-01-01T12:00:00Z") } });
    return id;
  };
  const person = (storeId: string, data: object = {}) => db.storeClient.create({ data: { id: randomUUID(), storeId, name: "Lia Prado", phone: "18990000001", data: "x", ...data } });
  const visit = async (storeId: string, slot: string) => db.storeVisit.create({ data: { storeId, clientId: (await person(storeId)).id, slot, minutes: 30 } });
  const run = (storeIds: string[], now = NOW) => sendDailySummaries({ now, storeIds });

  it("consultas e quem chamar, sem nome de ninguém, no lugar do resumo de ontem; uma vez no dia", async () => {
    const id = await clinic();
    await order(id, "COMPLETED", YESTERDAY, 9000, [{ productId: "p", name: "Consulta nutricional", qty: 1 }]);
    await visit(id, `${TODAY}|09:00`);
    await visit(id, `${TODAY}|10:00`);
    await visit(id, "2026-12-22|10:00");
    await person(id, { returnOn: "2026-12-10" });
    expect(await run([id])).toMatchObject({ sent: 1, failed: 0 });
    const p = JSON.parse(sent[0].body);
    expect(p).toMatchObject({ title: "Consultório Exemplo", body: "Hoje: 2 consultas. 1 para chamar de volta.", url: "/painel/pacientes?filtro=voltar" });
    expect(sent[0].body).not.toMatch(/Lia|nutri/i);
    expect((await run([id], new Date(NOW.getTime() + 3600_000))).sent).toBe(0);
  });
  it("só consultas abre a agenda; nada hoje cai no resumo de ontem; sem nada, ou desligado, não manda", async () => {
    const [busy, past, empty, off] = [await clinic(), await clinic(), await clinic(), await clinic(true)];
    await visit(busy, `${TODAY}|09:00`);
    await visit(off, `${TODAY}|09:00`);
    await order(past, "COMPLETED", YESTERDAY, 9000, [{ productId: "p", name: "Consulta", qty: 1 }]);
    expect(await run([busy, past, empty, off])).toEqual({ sent: 2, skipped: 0, failed: 0, remaining: 0 });
    const all = sent.map((x) => JSON.parse(x.body));
    expect(all.find((p) => p.tag === `vitraa-dia-${busy}`)).toMatchObject({ body: "Hoje: 1 consulta.", url: "/painel/agenda" });
    expect(all.find((p) => p.tag === `vitraa-dia-${past}`).title).toBe("Ontem · Consultório Exemplo");
    expect((await db.store.findUniqueOrThrow({ where: { id: empty } })).dailySummaryAt).toBeNull();
  });
});

describe("rota do cron", () => {
  it("recusa sem o segredo certo", async () => {
    const { GET } = await import("@/app/api/cron/resumo-do-dia/route");
    const call = (auth?: string) => GET(new Request("http://localhost/api/cron/resumo-do-dia", { headers: auth ? { authorization: auth } : {} }));
    vi.stubEnv("CRON_SECRET", "");
    expect((await call("Bearer ")).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "segredo-de-teste");
    expect((await call()).status).toBe(401);
    expect((await call("Bearer errado")).status).toBe(401);
  });
});
