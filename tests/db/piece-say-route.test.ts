/** A rota da frase difícil: quem pode, as peças certas e a cota. A IA é falsa. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PieceRow } from "@/components/painel/pieces/list";
import { db } from "@/lib/db";
import { rateLimitStoreKey } from "@/lib/rate-limit";

vi.stubEnv("AUTH_SECRET", "segredo-do-teste");
vi.stubEnv("ANTHROPIC_API_KEY", "segredo-do-teste");
vi.stubEnv("PRODUCT_PHOTO_AI", "1");
vi.stubEnv("PIECE_SAY_DAILY_LIMIT", "100000");
const session: { user: { id: string; role: string } | null } = { user: null };
vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => session.user }));
const ask = vi.fn(async (_text: string, rows: PieceRow[]): Promise<object | null> => ({ kind: "moves", moves: [{ do: "show", id: rows[0].id, on: false }], doubts: [] }));
vi.mock("@/lib/piece-agent/say-agent", () => ({ askSay: ask }));

const { POST } = await import("@/app/api/entender-pecas/route");
const { takeSay, backSay } = await import("@/lib/piece-agent/say-budget");
const { setVariants } = await import("@/lib/variants-server");

const TAG = `frase-${randomUUID().slice(0, 8)}`;
const HARD = "vendi pretinha básica nova M";
const users: Record<string, string> = {};
const post = (text: unknown, origin = "http://loja.teste") => {
  const body = JSON.stringify({ text });
  return POST(new Request("http://loja.teste/api/entender-pecas", { method: "POST", body, headers: { origin, host: "loja.teste", "content-length": String(Buffer.byteLength(body)) } }));
};
const keys = () => Object.values(users).flatMap((u) => [`piece-say:${u}`, `piece-say:day:${u}`, `piece-say:pending:${u}`, `piece-say-back:${u}`]).map(rateLimitStoreKey);
const count = async (key: string) => (await db.rateLimit.findUnique({ where: { key: rateLimitStoreKey(key) } }))?.count ?? 0;
const as = (who: string) => void (session.user = { id: users[who], role: "MERCHANT" });

beforeAll(async () => {
  for (const [who, slug, status] of [["dona", "moda", "ACTIVE"], ["nova", "moda", "PENDING"], ["presentes", "presentes", "ACTIVE"], ["suspensa", "moda", "SUSPENDED"]] as const) {
    const cat = await db.category.upsert({ where: { slug }, update: {}, create: { slug, name: slug }, select: { id: true } });
    const u = await db.user.create({ data: { email: `${TAG}-${who}@teste.vitraa`, name: "Teste", passwordHash: "x", role: "MERCHANT" }, select: { id: true } });
    users[who] = u.id;
    const s = await db.store.create({ data: { slug: `${TAG}-${who}`, ownerId: u.id, categoryId: cat.id, name: "Boutique da Praça", status }, select: { id: true } });
    const size = { id: "tam", name: "Tamanho", min: 1, max: 1, axis: "size", choices: ["P", "M"].map((name) => ({ id: name.toLowerCase(), name, price: 0 })) };
    const p = await db.product.create({ data: { storeId: s.id, name: "Blusa preta", section: "Blusas", price: 9_990, options: [size] }, select: { id: true } });
    await db.$transaction((tx) => setVariants(tx, p.id, [{ s: "p", c: "", q: 1 }, { s: "m", c: "", q: 2 }]));
  }
});
beforeEach(async () => {
  ask.mockClear();
  await db.rateLimit.deleteMany({ where: { key: { in: keys() } } });
});
afterAll(async () => {
  await db.rateLimit.deleteMany({ where: { key: { in: keys() } } });
  await db.store.deleteMany({ where: { ownerId: { in: Object.values(users) } } });
  await db.user.deleteMany({ where: { id: { in: Object.values(users) } } });
});

describe("rota da frase", () => {
  it("manda só as peças da própria loja, com as unidades", async () => {
    as("dona");
    const res = await post(HARD);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const rows = ask.mock.lastCall![1];
    expect(rows.map((r) => [r.name, r.kind, r.v.map((v) => v.q)])).toEqual([["Blusa preta", "grid", [1, 2]]]);
    expect(await res.json()).toEqual({ said: { kind: "moves", moves: [{ do: "show", id: rows[0].id, on: false }], doubts: [] } });
    expect(await count(`piece-say:day:${users.dona}`)).toBe(1);
  });
  it("frase que as regras fecham não gasta nada", async () => {
    as("dona");
    expect(await (await post("vendi a blusa preta M")).json()).toMatchObject({ said: { kind: "moves", moves: [{ do: "sell", key: { s: "m", c: "" }, qty: 1 }] } });
    expect(ask).not.toHaveBeenCalled();
    expect(await count(`piece-say:day:${users.dona}`)).toBe(0);
  });
  it("outro site, sem sessão, outro ramo e loja suspensa ficam de fora", async () => {
    as("dona");
    expect((await post(HARD, "http://outro.teste")).status).toBe(403);
    for (const who of ["presentes", "suspensa"]) {
      as(who);
      expect((await post(HARD)).status, who).toBe(403);
    }
    session.user = null;
    expect((await post(HARD)).status).toBe(401);
    expect(ask).not.toHaveBeenCalled();
  });
  it("sem resposta, devolve o que é da pessoa", async () => {
    as("dona");
    ask.mockResolvedValueOnce(null);
    expect(await (await post(HARD)).json()).toEqual({ retry: true });
    expect(await count(`piece-say:day:${users.dona}`)).toBe(0);
  });
  it("sem cota: diz que hoje não lê mais", async () => {
    as("dona");
    vi.stubEnv("PIECE_SAY_DAILY_LIMIT", "0");
    expect(await (await post(HARD)).json()).toEqual({ off: true });
    vi.stubEnv("PIECE_SAY_DAILY_LIMIT", "100000");
    expect(ask).not.toHaveBeenCalled();
  });
  it("nome e telefone de cliente ficam no servidor", async () => {
    as("dona");
    await post("vendi fiado pra Fulana de Tal 18 90000-0000 a pretinha básica M");
    expect(ask.mock.lastCall![0]).toBe("vendi fiado pra [cliente] a pretinha básica M");
  });
});

describe("cota", () => {
  it("40 por hora; loja em análise, 10 por dia", async () => {
    const taken = async (who: string) => {
      let n = 0;
      while (n < 60 && (await takeSay(users[who]))) n++;
      return n;
    };
    expect(await taken("dona")).toBe(40);
    // o que não coube não fica contado no dia
    expect(await count(`piece-say:day:${users.dona}`)).toBe(40);
    expect(await taken("nova")).toBe(10);
  });
  it("devolve no máximo 10 vezes por dia", async () => {
    for (let i = 0; i < 12; i++) await takeSay(users.dona);
    for (let i = 0; i < 12; i++) await backSay(users.dona);
    expect(await count(`piece-say:day:${users.dona}`)).toBe(2);
  });
  it("0 desliga para todos", async () => {
    vi.stubEnv("PIECE_SAY_DAILY_LIMIT", "0");
    expect(await takeSay(users.dona)).toBe(false);
    expect(await takeSay(users.nova)).toBe(false);
    expect(await count(`piece-say:${users.dona}`)).toBe(0);
    vi.stubEnv("PIECE_SAY_DAILY_LIMIT", "100000");
  });
});
