/** Privacidade: o limite de tentativas não guarda IP puro, e a faxina diária cumpre os prazos da página de privacidade. */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { rateLimit, rateLimitStoreKey, resetRateLimit } from "@/lib/rate-limit";
import { purgeOldData, SEARCH_ACCOUNT_DAYS, SEARCH_KEEP_DAYS } from "@/lib/retention";
import { CLIENTS_KEEP_DAYS } from "@/lib/legal";
import { courierWorld } from "./courier-fixtures";

const queue = vi.hoisted(() => ({ down: false, before: async () => {} }));
vi.mock("@/lib/scheduled-queue", async (orig) => {
  const real = await orig<typeof import("@/lib/scheduled-queue")>();
  const queueDueReminders: typeof real.queueDueReminders = async (...a) => {
    await queue.before();
    if (queue.down) throw new Error("fila fora do ar");
    return real.queueDueReminders(...a);
  };
  return { ...real, queueDueReminders };
});
const { GET: nightly } = await import("@/app/api/cron/agendados/route");

const IP = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
const KEY = `login:ip:${IP}:${randomUUID().slice(0, 6)}`;
const DAY = 86_400_000;
const userEmail = `vitest-retencao-${randomUUID().slice(0, 8)}@exemplo.com`;
const logIds: string[] = [];
const requestTerm = `vitest retencao ${randomUUID().slice(0, 8)}`;
const TAG = `vitest-retencao-${randomUUID().slice(0, 8)}`;

const w = courierWorld(TAG);
afterAll(async () => {
  vi.unstubAllEnvs();
  await w.clean();
  await db.errorLog.deleteMany({ where: { fingerprint: { startsWith: TAG } } });
  // as denúncias saem junto com a loja
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.rateLimit.deleteMany({ where: { key: { in: [rateLimitStoreKey(KEY), "vitest-retencao-vencida"] } } });
  await db.searchLog.deleteMany({ where: { id: { in: logIds } } });
  await db.storeRequest.deleteMany({ where: { term: requestTerm } });
  await db.user.deleteMany({ where: { email: userEmail } });
  await db.$disconnect();
});

describe("limite de tentativas sem IP puro", () => {
  it("guarda só um código do endereço, e conta e zera do mesmo jeito", async () => {
    expect((await rateLimit(KEY, 2, 60)).remaining).toBe(1);
    expect((await rateLimit(KEY, 2, 60)).remaining).toBe(0);
    expect(await db.rateLimit.count({ where: { key: { contains: IP } } })).toBe(0);
    expect(await db.rateLimit.count({ where: { key: rateLimitStoreKey(KEY) } })).toBe(1);
    await resetRateLimit(KEY);
    expect((await rateLimit(KEY, 2, 60)).remaining).toBe(1);
  });
});

describe("faxina diária", () => {
  it("buscas antigas perdem a conta, muito antigas somem, e janelas vencidas saem", async () => {
    const user = await db.user.create({ data: { email: userEmail, name: "Retenção", passwordHash: "x", role: "CUSTOMER" } });
    const now = Date.now();
    const mk = async (daysAgo: number) => {
      const r = await db.searchLog.create({
        data: { query: "pizza", normalized: "pizza", resultsCount: 1, userId: user.id, visitor: "vitest-visitante", createdAt: new Date(now - daysAgo * DAY) },
        select: { id: true },
      });
      logIds.push(r.id);
      return r.id;
    };
    const recent = await mk(5);
    const old = await mk(SEARCH_ACCOUNT_DAYS + 3);
    const ancient = await mk(SEARCH_KEEP_DAYS + 3);
    await db.rateLimit.create({ data: { key: "vitest-retencao-vencida", count: 1, resetAt: new Date(now - DAY) } });

    await purgeOldData(new Date(now));

    expect((await db.searchLog.findUnique({ where: { id: recent } }))?.userId).toBe(user.id);
    expect((await db.searchLog.findUnique({ where: { id: recent } }))?.visitor).toBe("vitest-visitante");
    // sem a conta e sem o código do visitante: não dá para religar à pessoa pelas buscas novas
    const oldRow = await db.searchLog.findUnique({ where: { id: old } });
    expect(oldRow?.userId).toBeNull();
    expect(oldRow?.visitor).toBeNull();
    expect(await db.searchLog.findUnique({ where: { id: ancient } })).toBeNull();
    expect(await db.rateLimit.count({ where: { key: "vitest-retencao-vencida" } })).toBe(0);
  });

  it("pedidos de loja seguem o mesmo prazo das buscas", async () => {
    const now = Date.now();
    const mk = async (daysAgo: number) =>
      (
        await db.storeRequest.create({
          data: { term: requestTerm, label: "Sushi", citySlug: "piacatu", visitor: `vitest-${daysAgo}`, createdAt: new Date(now - daysAgo * DAY) },
          select: { id: true },
        })
      ).id;
    const recent = await mk(5);
    // dois antigos do mesmo termo e cidade: os dois ficam sem código, sem esbarrar na chave única
    const old = [await mk(SEARCH_ACCOUNT_DAYS + 3), await mk(SEARCH_ACCOUNT_DAYS + 4)];
    const ancient = await mk(SEARCH_KEEP_DAYS + 3);

    const r = await purgeOldData(new Date(now));

    expect(r.storeRequestsUnlinked).toBeGreaterThanOrEqual(2);
    expect(r.storeRequestsDeleted).toBeGreaterThanOrEqual(1);
    expect((await db.storeRequest.findUnique({ where: { id: recent } }))?.visitor).toBe("vitest-5");
    for (const id of old) expect(await db.storeRequest.findUnique({ where: { id } })).toMatchObject({ visitor: null, term: requestTerm });
    expect(await db.storeRequest.findUnique({ where: { id: ancient } })).toBeNull();
  });

  it("fichas de pacientes: saem 90 dias depois de a loja ser removida; antes disso e na loja aberta, ficam", async () => {
    const owner = await db.user.upsert({ where: { email: userEmail }, create: { email: userEmail, name: "Retenção", passwordHash: "x", role: "CUSTOMER" }, update: {} });
    const category = await db.category.findFirstOrThrow({ select: { id: true } });
    const now = Date.now();
    const mk = async (name: string, daysClosed: number | null) => {
      const s = await db.store.create({
        data: { slug: `${TAG}-${name}`, ownerId: owner.id, categoryId: category.id, name, ...(daysClosed === null ? {} : { status: "DELETED" as const, deletedAt: new Date(now - daysClosed * DAY) }) },
        select: { id: true },
      });
      await db.storeClient.create({ data: { id: `${s.id}-f`, storeId: s.id, name: "Paciente", data: "x" } });
      await db.storeVisit.create({ data: { storeId: s.id, clientId: `${s.id}-f`, slot: "2026-01-01|09:00", minutes: 60 } });
      return s.id;
    };
    const [gone, recent, open] = [await mk("antiga", CLIENTS_KEEP_DAYS + 1), await mk("recente", CLIENTS_KEEP_DAYS - 1), await mk("aberta", null)];
    const r = await purgeOldData(new Date(now));
    const left = (storeId: string) => Promise.all([db.storeClient.count({ where: { storeId } }), db.storeVisit.count({ where: { storeId } })]);
    expect(CLIENTS_KEEP_DAYS).toBe(90);
    expect([await left(gone), await left(recent), await left(open)]).toEqual([[0, 0], [1, 1], [1, 1]]);
    expect(r.closedClients).toBe(1);
  });

  it("denúncia sem conta: o código do endereço sai depois de um dia e a denúncia continua na fila", async () => {
    const owner = await db.user.upsert({
      where: { email: userEmail },
      create: { email: userEmail, name: "Retenção", passwordHash: "x", role: "CUSTOMER" },
      update: {},
    });
    const category = await db.category.findFirstOrThrow({ select: { id: true } });
    const store = await db.store.create({
      data: { slug: TAG, ownerId: owner.id, categoryId: category.id, name: "Loja da retenção", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "PENDING" },
      select: { id: true },
    });
    const now = Date.now();
    const mk = async (hoursAgo: number, status: string) =>
      (
        await db.report.create({
          data: { target: "STORE", storeId: store.id, reason: "OTHER", details: "teste", visitor: `${TAG}-${hoursAgo}`, status, createdAt: new Date(now - hoursAgo * 3_600_000) },
          select: { id: true },
        })
      ).id;
    const recent = await mk(1, "OPEN");
    const open = await mk(48, "OPEN");
    const resolved = await mk(400 * 24, "RESOLVED");

    const r = await purgeOldData(new Date(now));

    expect(await db.report.findUnique({ where: { id: recent } })).toMatchObject({ visitor: `${TAG}-1`, status: "OPEN" });
    expect(await db.report.findUnique({ where: { id: open } })).toMatchObject({ visitor: null, status: "OPEN", details: "teste" });
    expect(await db.report.findUnique({ where: { id: resolved } })).toMatchObject({ visitor: null, status: "RESOLVED" });
    expect(r.reportsUnlinked).toBeGreaterThanOrEqual(2);
  });

  it("erro que não acontece há 30 dias é apagado, mesmo sem erro novo", async () => {
    const now = Date.now();
    const mk = async (daysAgo: number) =>
      (
        await db.errorLog.create({
          data: { fingerprint: `${TAG}-${daysAgo}`, source: "SERVER", message: "teste", firstAt: new Date(now - 90 * DAY), lastAt: new Date(now - daysAgo * DAY) },
          select: { id: true },
        })
      ).id;
    const [gone, kept] = [await mk(31), await mk(29)];

    const r = await purgeOldData(new Date(now));

    expect(await db.errorLog.findUnique({ where: { id: gone } })).toBeNull();
    // o prazo conta da última vez: o que ainda acontece fica
    expect(await db.errorLog.findUnique({ where: { id: kept } })).not.toBeNull();
    expect(r.errorsDeleted).toBeGreaterThanOrEqual(1);
  });
});

describe("documentos de motoboy saem mesmo com o resto da faxina parado", () => {
  /** cadastro cujos documentos já passaram dos 4 dias */
  async function late() {
    const at = new Date(Date.now() - 4 * DAY - 60_000);
    const { profile } = await w.rider({ status: "PENDING", checkedAt: null, submittedAt: at });
    await db.courierFile.create({ data: { profileId: profile.id, kind: "CNH", type: "image/webp", size: 1, data: new Uint8Array([1]), createdAt: at } });
    return () => db.courierFile.count({ where: { profileId: profile.id } });
  }

  it("a passada das lojas falha", async () => {
    const files = await late();
    const jam = vi.spyOn(db.store, "findMany").mockRejectedValueOnce(new Error("banco fora do ar"));
    await expect(purgeOldData()).rejects.toThrow("banco fora do ar");
    jam.mockRestore();
    expect(await files()).toBe(0);
  });

  it("marca vencida sai também na faxina geral", async () => {
    const hash = `${TAG}-geral`;
    await db.erasedMark.create({ data: { hash, expiresAt: new Date(Date.now() - 60_000) } });
    expect((await purgeOldData()).erasedMarks).toBeGreaterThanOrEqual(1);
    expect(await db.erasedMark.count({ where: { hash } })).toBe(0);
  });

  it("a fila está fora do ar: a passada da madrugada responde erro, mas já apagou", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("CRON_SECRET", "segredo-de-teste");
    const call = () => nightly(new Request("http://localhost/api/cron/agendados", { headers: { authorization: "Bearer segredo-de-teste" } }));
    const files = await late();
    queue.down = true;
    const res = await call();
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ ok: false, orders: null, courierDays: { queued: 0, failed: 0 } });
    expect(await files()).toBe(0);
    queue.down = false;
    expect((await call()).status).toBe(200);
    expect((await nightly(new Request("http://localhost/api/cron/agendados"))).status).toBe(401);
    log.mockRestore();
  });

  it("marcas de conta apagada: saem as vencidas, mesmo com a fila fora do ar, e um erro nelas não segura o resto", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("CRON_SECRET", "segredo-de-teste");
    const call = () => nightly(new Request("http://localhost/api/cron/agendados", { headers: { authorization: "Bearer segredo-de-teste" } }));
    const marks = [`${TAG}-vencida`, `${TAG}-no-prazo`];
    await db.erasedMark.createMany({ data: marks.map((hash, i) => ({ hash, expiresAt: new Date(Date.now() + (i ? 1 : -1) * 60_000) })) });
    queue.down = true;
    // antes da fila: se ela demorar e o tempo da função acabar, as marcas já saíram
    let left = -1;
    queue.before = async () => void (left = await db.erasedMark.count({ where: { hash: marks[0] } }));
    expect((await call()).status).toBe(500);
    expect(left).toBe(0);
    queue.before = async () => {};
    expect(await db.erasedMark.findMany({ where: { hash: { in: marks } }, select: { hash: true } })).toEqual([{ hash: marks[1] }]);
    queue.down = false;
    const jam = vi.spyOn(db.erasedMark, "deleteMany").mockRejectedValueOnce(new Error("banco fora do ar"));
    const files = await late();
    const res = await call();
    expect(res.status).toBe(500);
    expect(await res.json()).toMatchObject({ ok: false, marks: null, orders: expect.anything(), courierDays: expect.anything() });
    expect(await files()).toBe(0);
    jam.mockRestore();
    expect((await call()).status).toBe(200);
    await db.erasedMark.deleteMany({ where: { hash: { in: marks } } });
    log.mockRestore();
  });
});
