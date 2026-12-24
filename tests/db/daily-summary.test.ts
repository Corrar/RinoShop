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
