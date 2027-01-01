/** Caixa da loja: o mês no relógio dela, sem contar pedido duas vezes, e cada dono só no seu. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { rateLimitStoreKey } from "@/lib/rate-limit";
import { addCash, monthCash, readCash } from "@/lib/store-cash";
import { monthInfo } from "@/lib/store-cash-rules";

const TAG = `caixa-${randomUUID().slice(0, 8)}`;
let me = "";
vi.mock("@/lib/auth", () => ({
  requireMerchant: async () => {
    if (!me) throw new Error("vai para /entrar");
    return { user: { id: "x" }, store: await db.store.findUniqueOrThrow({ where: { id: me }, include: { category: true } }) };
  },
}));
vi.mock("@/lib/public-cache", async (orig) => ({ ...(await orig<object>()), revalidatePath: () => {} }));
const { addCashAction, changeCashAction, removeCashAction } = await import("@/app/painel/caixa/actions");
const { GET } = await import("@/app/painel/caixa/planilha/route");

const MS = "America/Campo_Grande";
/** 1º de março, 01:30 em Três Lagoas (UTC-4) */
const NOW = new Date("2026-03-01T05:30:00Z");
let ownerId = "";
let mine = "";
let other = "";
let n = 0;
const key = () => `k-${randomUUID()}`;
const today = () => new Date(Date.now() - 4 * 3_600_000).toISOString().slice(0, 10);
const input = (o: object = {}) => ({ kind: "IN", amount: 3500, label: "Corte no balcão", day: today(), ...o });

const order = (o: { storeId?: string; total?: number; status?: "COMPLETED" | "READY" | "CANCELLED"; completedAt?: string | null; createdAt?: string; channel?: string }) =>
  db.order.create({
    data: {
      storeId: o.storeId ?? mine, channel: o.channel ?? "APP", number: ++n, status: o.status ?? "COMPLETED", items: [], itemCount: 1, subtotal: o.total ?? 1000, total: o.total ?? 1000,
      completedAt: o.completedAt ? new Date(o.completedAt) : null, createdAt: new Date(o.createdAt ?? "2026-02-10T12:00:00Z"),
    },
  });

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "beleza" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dona", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const store = async (slug: string) => (await db.store.create({ data: { slug, ownerId, categoryId: category.id, name: "Barbearia Exemplo", state: "MS", city: "Três Lagoas" }, select: { id: true } })).id;
  mine = await store(TAG);
  other = await store(`${TAG}-b`);
  me = mine;
});
afterEach(async () => {
  me = mine;
  await db.order.deleteMany({ where: { storeId: { in: [mine, other] } } });
  await db.storeCashEntry.deleteMany({ where: { storeId: { in: [mine, other] } } });
  await db.rateLimit.deleteMany({ where: { key: rateLimitStoreKey(`store-cash:${mine}`) } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("o mês", () => {
  it("vira à meia-noite de Três Lagoas, e o pedido conta no dia em que foi concluído", async () => {
    await order({ completedAt: "2026-03-01T03:59:59Z", total: 100 }); // 28/02, 23:59
    await order({ completedAt: "2026-03-01T04:00:00Z", total: 2000 }); // 01/03, 00:00
    await addCash(mine, { kind: "IN", amount: 30, label: "", day: "2026-02-28" }, key());
    await addCash(mine, { kind: "IN", amount: 500, label: "", day: "2026-03-01" }, key());
    await addCash(mine, { kind: "OUT", amount: 4000, label: "", day: "2026-03-01" }, key());
    expect(await monthCash(mine, MS, NOW)).toEqual({ in: 2500, out: 4000, left: -1500, entries: 2 });
    expect(await monthCash(mine, MS, new Date("2026-03-01T03:30:00Z"))).toEqual({ in: 130, out: 0, left: 130, entries: 1 });
    expect((await readCash(mine, MS, monthInfo("2026-02", "2026-03-01"))).app).toEqual([{ day: "2026-02-28", orders: 1, total: 100, unpriced: 0 }]);
  });

  it("só concluído do app, uma vez cada; o antigo sem hora de conclusão conta no dia em que chegou", async () => {
    await order({ completedAt: "2026-02-20T15:00:00Z" });
    await order({ completedAt: "2026-02-20T16:00:00Z", total: 0 });
    await order({ completedAt: null, createdAt: "2026-02-03T12:00:00Z", total: 700 });
    await order({ completedAt: "2026-03-01T12:00:00Z", createdAt: "2026-02-28T12:00:00Z" });
    await order({ status: "READY" });
    await order({ status: "CANCELLED" });
    await order({ channel: "WHATSAPP", completedAt: "2026-02-20T15:00:00Z" });
    await order({ storeId: other, completedAt: "2026-02-20T15:00:00Z" });
    const { app } = await readCash(mine, MS, monthInfo("2026-02", "2026-03-01"));
    expect(app.sort((a, b) => a.day.localeCompare(b.day))).toEqual([
      { day: "2026-02-03", orders: 1, total: 700, unpriced: 0 },
      { day: "2026-02-20", orders: 2, total: 1000, unpriced: 1 },
    ]);
  });

  it("loja sem nada", async () => expect(await monthCash(mine, MS, NOW)).toEqual({ in: 0, out: 0, left: 0, entries: 0 }));
});

describe("anotar", () => {
  const rows = (storeId = mine) => db.storeCashEntry.findMany({ where: { storeId } });

  it("anota, corrige e apaga", async () => {
    expect(await addCashAction(key(), input())).toEqual({ ok: true });
    const [row] = await rows();
    expect(row).toMatchObject({ kind: "IN", amount: 3500, label: "Corte no balcão", day: today() });
    expect(await changeCashAction(row.id, input({ kind: "OUT", amount: 900, label: "Lâminas" }))).toEqual({ ok: true });
    expect(await rows()).toMatchObject([{ id: row.id, kind: "OUT", amount: 900, label: "Lâminas" }]);
    expect(await removeCashAction(row.id)).toEqual({ ok: true });
    expect(await removeCashAction(row.id)).toEqual({ ok: true });
    expect(await rows()).toEqual([]);
    expect(await changeCashAction(row.id, input())).toMatchObject({ ok: false, message: "Esta anotação não existe mais." });
  });

  it("corrigir ou desfazer não passa por cima do que mudou em outro aparelho", async () => {
    await addCashAction(key(), input({ amount: 5000 }));
    const [row] = await rows();
    const at = (amount: number) => input({ amount });
    expect(await changeCashAction(row.id, at(6000), at(5000))).toEqual({ ok: true });
    await changeCashAction(row.id, at(6500), at(6000));
    expect(await changeCashAction(row.id, at(5000), at(6000))).toMatchObject({ ok: false, message: expect.stringContaining("outro aparelho") });
    expect(await rows()).toMatchObject([{ amount: 6500 }]);
  });

  it("tentar de novo com a mesma chave não anota duas vezes: fica o último valor", async () => {
    const k = key();
    await addCashAction(k, input());
    await addCashAction(k, input({ amount: 4000 }));
    expect(await rows()).toMatchObject([{ amount: 4000 }]);
  });

  it("recusa o que não serve, sem gravar", async () => {
    const tomorrow = new Date(Date.now() + 86_400_000 - 4 * 3_600_000).toISOString().slice(0, 10);
    for (const bad of [{ amount: 0 }, { amount: -5 }, { amount: 1e12 }, { day: tomorrow }, { day: "2026-02-30" }, { kind: "X" }]) expect((await addCashAction(key(), input(bad))).ok, JSON.stringify(bad)).toBe(false);
    for (const k of [null, "", { in: [] }, "curta"]) expect((await addCashAction(k, input())).ok).toBe(false);
    for (const id of [null, { not: "" }, undefined]) expect([(await changeCashAction(id, input())).ok, (await removeCashAction(id)).ok]).toEqual([false, false]);
    expect(await rows()).toEqual([]);
  });

  it("o dono da loja não vem do navegador", async () => {
    await addCashAction(key(), input({ storeId: other, id: "escolhido-por-mim" }));
    expect(await rows(other)).toEqual([]);
    expect((await rows())[0].id).not.toBe("escolhido-por-mim");
  });

  it("tem limite de tentativas", async () => {
    await db.rateLimit.create({ data: { key: rateLimitStoreKey(`store-cash:${mine}`), count: 300, resetAt: new Date(Date.now() + 600_000) } });
    expect(await addCashAction(key(), input())).toMatchObject({ ok: false, message: expect.stringContaining("Muitas anotações") });
    expect(await rows()).toEqual([]);
  });
});

describe("cada loja no seu caixa", () => {
  const theirs = async () => {
    const k = key();
    await addCash(other, { kind: "OUT", amount: 777, label: "Segredo da outra", day: today() }, k);
    return { k, row: await db.storeCashEntry.findFirstOrThrow({ where: { storeId: other } }) };
  };

  it("não lê", async () => {
    await theirs();
    await order({ storeId: other, completedAt: new Date().toISOString(), total: 888 });
    expect(await monthCash(mine, MS)).toEqual({ in: 0, out: 0, left: 0, entries: 0 });
    const csv = await (await GET({ nextUrl: new URL("http://x/painel/caixa/planilha") } as never)).text();
    expect(csv).not.toMatch(/Segredo|8,88|7,77/);
  });

  it("não muda nem apaga, nem com a mesma chave", async () => {
    const { k, row } = await theirs();
    expect((await changeCashAction(row.id, input())).ok).toBe(false);
    await removeCashAction(row.id);
    await addCashAction(k, input());
    expect(await db.storeCashEntry.findUnique({ where: { id: row.id } })).toEqual(row);
  });

  it("sem ser dono, nada roda", async () => {
    me = "";
    await expect(addCashAction(key(), input())).rejects.toThrow("/entrar");
    await expect(GET({ nextUrl: new URL("http://x/painel/caixa/planilha") } as never)).rejects.toThrow("/entrar");
  });
});

describe("planilha", () => {
  it("baixa o mês pedido, sem ficar guardada no caminho", async () => {
    await addCash(mine, { kind: "OUT", amount: 1250, label: "=Gás", day: "2026-02-10" }, key());
    await order({ completedAt: "2026-02-20T15:00:00Z", total: 9900 });
    const r = await GET({ nextUrl: new URL("http://x/painel/caixa/planilha?mes=2026-02") } as never);
    expect(r.headers.get("content-disposition")).toBe('attachment; filename="caixa-2026-02.csv"');
    expect(r.headers.get("cache-control")).toContain("no-store");
    const bytes = new Uint8Array(await r.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes).split("\r\n").slice(1, 5)).toEqual(["10/02/2026;'=Gás;;12,50", "20/02/2026;1 agendamento do app;99,00;", ";Total;99,00;12,50", ";Sobrou;86,50;"]);
  });
});

it("a loja que some leva o caixa junto", async () => {
  const { id } = await db.store.create({ data: { slug: `${TAG}-c`, ownerId, categoryId: (await db.store.findUniqueOrThrow({ where: { id: mine } })).categoryId, name: "Vai sair" } });
  await addCash(id, { kind: "IN", amount: 1, label: "", day: "2026-02-10" }, key());
  await db.store.delete({ where: { id } });
  expect(await db.storeCashEntry.count({ where: { storeId: id } })).toBe(0);
});
