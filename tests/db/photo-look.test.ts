/**
 * Fotos do Início: cada foto é lida uma vez só, a leitura muda a ordem da vitrine e uma falha não marca ninguém.
 */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { LOOK_BATCH, readNewLooks } from "@/lib/photo-look/read";
import { resetRateLimit } from "@/lib/rate-limit";

const url = () => `/api/uploads/${randomUUID()}.webp`;
let made: string[] = [];
const urls = (n: number) => { const l = Array.from({ length: n }, url); made.push(...l); return l; };
const bytes = async () => "AA";
const saved = async (l: string[]) => new Map((await db.photoLook.findMany({ where: { url: { in: l } } })).map((r) => [r.url, r.flyer]));

const clear = () => Promise.all([resetRateLimit("photo-look:turn"), resetRateLimit("photo-look:day")]);
beforeEach(async () => { await clear(); });
afterEach(async () => { await db.photoLook.deleteMany({ where: { url: { in: made } } }); made = []; await clear(); });
afterAll(() => db.$disconnect());

describe("readNewLooks", () => {
  it("guarda o que a IA disse e não lê de novo", async () => {
    const l = urls(3);
    const ask = vi.fn(async (d: readonly string[]) => d.map((x) => x === l[1]));
    const load = async (u: string) => u;
    expect(await readNewLooks(l, { load, ask })).toBe(3);
    expect([...(await saved(l)).values()].filter(Boolean)).toHaveLength(1);
    expect((await saved(l)).get(l[1])).toBe(true);
    await clear();
    expect(await readNewLooks(l, { load, ask })).toBe(0);
    expect(ask).toHaveBeenCalledTimes(1);
  });
  it("divide em levas e uma visita ao mesmo tempo não repete o trabalho", async () => {
    const l = urls(LOOK_BATCH + 2);
    const ask = vi.fn(async (d: readonly string[]) => d.map(() => false));
    const [a, b] = await Promise.all([readNewLooks(l, { load: bytes, ask }), readNewLooks(l, { load: bytes, ask })]);
    expect(a + b).toBe(l.length);
    expect(ask).toHaveBeenCalledTimes(2);
  });
  it("IA fora do ar: nada fica marcado; foto que não abre não é tentada para sempre", async () => {
    const l = urls(2);
    expect(await readNewLooks(l, { load: bytes, ask: async () => null })).toBe(0);
    expect((await saved(l)).size).toBe(0);
    await clear();
    expect(await readNewLooks(l, { load: async (u) => (u === l[0] ? null : "AA"), ask: async (d) => d.map(() => true) })).toBe(1);
    expect((await saved(l)).get(l[0])).toBeNull();
    expect((await saved(l)).get(l[1])).toBe(true);
  });
  it("queda de rede ao abrir a foto: tenta de novo depois", async () => {
    const l = urls(2);
    const load = async (u: string) => { if (u === l[0]) throw new Error("rede"); return "AA"; };
    expect(await readNewLooks(l, { load, ask: async (d) => d.map(() => false) })).toBe(1);
    expect((await saved(l)).has(l[0])).toBe(false);
  });
});
