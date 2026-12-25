/** "Quero essa loja no Vitraa": o pedido do cliente e a lista "Lojas que a cidade pede" do admin. */
import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const req = vi.hoisted(() => ({ ip: "" as string | null, city: "piacatu" }));
vi.mock("next/headers", () => ({
  headers: async () => {
    if (req.ip === null) throw new Error("sem requisição");
    return new Headers({ "x-forwarded-for": req.ip });
  },
  cookies: async () => ({ get: () => ({ value: req.city }) }),
}));

const { requestStore } = await import("@/app/(site)/buscar/actions");
const { logSearch, visitorHash } = await import("@/lib/search");
const { getStoreDemand } = await import("@/lib/queries/admin");
const { rateLimitStoreKey } = await import("@/lib/rate-limit");

// só letras com vogal, para não cair na regra de ruído
const word = () => [...randomUUID().replace(/\D/g, "").slice(0, 6)].map((d) => "bcdfglmnpr"[Number(d)] + "aeiou"[Number(d) % 5]).join("");
const TAG = `tst${word()}`;
const ips: string[] = [];
const newIp = () => {
  const ip = `vitest-${randomUUID().slice(0, 12)}`;
  ips.push(ip);
  return ip;
};
const rows = (term: string) => db.storeRequest.findMany({ where: { term } });

beforeEach(() => {
  req.ip = newIp();
  req.city = "piacatu";
});
afterEach(() => vi.restoreAllMocks());

afterAll(async () => {
  await db.storeRequest.deleteMany({ where: { term: { contains: TAG } } });
  await db.searchLog.deleteMany({ where: { normalized: { contains: TAG } } });
  await db.hiddenSearchTerm.deleteMany({ where: { normalized: { contains: TAG } } });
  const visitors = ips.map(visitorHash);
  await db.rateLimit.deleteMany({ where: { key: { in: [...visitors.flatMap((v) => [`store-request:${v}`, `search:${v}`]), "store-request:anon"].map(rateLimitStoreKey) } } });
  await db.$disconnect();
});

describe("requestStore", () => {
  it("guarda termo, texto, cidade do servidor e o código do visitante; repetir não duplica", async () => {
    const term = `sushi ${TAG}`;
    expect(await requestStore(`Sushi ${TAG}`)).toEqual({ ok: true });
    expect(await requestStore(` SUSHI  ${TAG}`)).toEqual({ ok: true });
    const saved = await rows(term);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ term, label: `SUSHI ${TAG}`, citySlug: "piacatu", visitor: visitorHash(req.ip!) });

    req.city = "parapua";
    await requestStore(term);
    req.ip = newIp();
    await requestStore(term);
    expect(await rows(term)).toHaveLength(3);
  });

  it("cidade escrita no pedido vale mais que a do app, e sai do texto", async () => {
    req.city = "rinopolis";
    expect(await requestStore(`Chaveiro ${TAG} em Piacatu`)).toEqual({ ok: true });
    expect(await rows(`chaveiro ${TAG}`)).toMatchObject([{ label: `Chaveiro ${TAG}`, citySlug: "piacatu" }]);
  });

  it("pedir de novo renova a data e o texto do mesmo pedido", async () => {
    const term = `renova ${TAG}`;
    await requestStore(term);
    const before = new Date(Date.now() - 40 * 86_400_000);
    await db.storeRequest.updateMany({ where: { term }, data: { createdAt: before } });
    expect(await requestStore(`Renova ${TAG}`)).toEqual({ ok: true });
    const saved = await rows(term);
    expect(saved).toHaveLength(1);
    expect(saved[0].label).toBe(`Renova ${TAG}`);
    expect(Date.now() - saved[0].createdAt.getTime()).toBeLessThan(60_000);
  });

  it("dois toques ao mesmo tempo: um pedido só", async () => {
    const term = `duplo ${TAG}`;
    const res = await Promise.all([requestStore(term), requestStore(term), requestStore(term)]);
    expect(res.every((r) => r.ok)).toBe(true);
    expect(await rows(term)).toHaveLength(1);
  });

  it("recusa ruído, palavrão e o que não é texto, sem gravar nem lançar erro", async () => {
    for (const t of [`porra ${TAG}`, `aaaaaa ${TAG}`, "", null, { a: 1 }]) expect((await requestStore(t as string)).ok).toBe(false);
    expect(await db.storeRequest.count({ where: { visitor: visitorHash(req.ip!) } })).toBe(0);
  });

  it("limita a 10 pedidos por hora por visitante", async () => {
    const res = [];
    for (let i = 0; i < 11; i++) res.push(await requestStore(`limite ${"abcdefghijk"[i]}o ${TAG}`));
    expect(res.slice(0, 10).every((r) => r.ok)).toBe(true);
    expect(res[10]).toMatchObject({ ok: false, message: expect.any(String) });
    expect(await db.storeRequest.count({ where: { visitor: visitorHash(req.ip!) } })).toBe(10);
  });

  it("sem IP: aceita, mas não cria linhas sem fim", async () => {
    req.ip = null;
    const term = `sem ip ${TAG}`;
    expect(await requestStore(term)).toEqual({ ok: true });
    expect(await requestStore(term)).toEqual({ ok: true });
    const saved = await rows(term);
    expect(saved).toHaveLength(1);
    expect(saved[0].visitor).toBeNull();
  });

  it("banco com erro: avisa, não lança", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(db.storeRequest, "upsert").mockRejectedValueOnce(new Error("fora do ar"));
    expect(await requestStore(`erro ${TAG}`)).toMatchObject({ ok: false, message: expect.any(String) });
  });
});

describe("cidade no registro da busca", () => {
  it("logSearch guarda a cidade; a mesma busca em outra cidade também entra", async () => {
    const q = `chaveiro ${TAG}`;
    await logSearch(q, 0, { ip: req.ip!, citySlug: "piacatu" });
    await logSearch(q, 0, { ip: req.ip!, citySlug: "piacatu" });
    await logSearch(q, 0, { ip: req.ip!, citySlug: "parapua" });
    const saved = await db.searchLog.findMany({ where: { normalized: q }, orderBy: { createdAt: "asc" } });
    expect(saved.map((s) => s.citySlug)).toEqual(["piacatu", "parapua"]);
    expect(saved[0].visitor).toBe(visitorHash(req.ip!));
  });
});

describe("getStoreDemand", () => {
  // data própria no futuro: nada do banco local entra na conta
  const now = new Date("2033-03-20T12:00:00Z");
  const at = new Date("2033-03-15T12:00:00Z");
  const old = new Date("2033-01-01T12:00:00Z");

  it("une buscas sem resultado e pedidos por pessoa, por cidade e só no período", async () => {
    const q = `pizza ${TAG}`;
    const s = (visitor: string | null, p: object = {}) => ({ query: q, normalized: q, resultsCount: 0, visitor, citySlug: "piacatu", createdAt: at, ...p });
    await db.searchLog.createMany({
      data: [
        s("a"), s("a"), s("b"),
        s("c", { resultsCount: 3 }), // achou: não conta
        s("d", { createdAt: old }), // fora do período
        s(null), s(null), // sem código: uma pessoa cada
        s("a", { citySlug: null }), // antiga, sem cidade
        s("z", { query: "asdfgh", normalized: `asdfgh ${TAG}` }),
      ],
    });
    await db.storeRequest.createMany({
      data: [
        { term: `pizzaria ${TAG}`, label: `Pizzaria ${TAG}`, citySlug: "piacatu", visitor: "a", createdAt: at },
        { term: `pizzaria ${TAG}`, label: `Pizzaria ${TAG}`, citySlug: "piacatu", visitor: "e", createdAt: at },
      ],
    });
    const { items, capped } = await getStoreDemand(30, now);
    const mine = items.filter((i) => i.key.includes(TAG));
    expect(capped).toBe(false);
    // a, b, e + duas sem código
    expect(mine.map((i) => [i.citySlug, i.people, i.asked])).toEqual([["piacatu", 5, 2], [null, 1, 0]]);
  });

  it("esconder um termo de “Em alta” não tira a loja pedida da lista", async () => {
    await db.hiddenSearchTerm.create({ data: { normalized: `pizza ${TAG}` } });
    expect((await getStoreDemand(30, now)).items.filter((i) => i.key.includes(TAG))).toHaveLength(2);
  });

  describe("muita busca inventada", () => {
    const flood = new Date("2036-03-15T12:00:00Z");
    const later = new Date("2036-03-20T12:00:00Z");
    const letters = (n: number) => [...String(n)].map((d) => "bcdfglmnpr"[Number(d)] + "aeiou"[Number(d) % 5]).join("");
    const log = (term: string, visitor: string, createdAt: Date) => ({ query: `${term} ${TAG}`, normalized: `${term} ${TAG}`, resultsCount: 0, visitor, citySlug: "piacatu", createdAt });
    const wantedBefore = () => Array.from({ length: 12 }, (_, i) => log("sushi", `p${i}`, new Date("2036-03-01T12:00:00Z")));
    afterEach(() => db.searchLog.deleteMany({ where: { createdAt: { gte: new Date("2036-01-01T00:00:00Z") } } }));

    it("um visitante só não enche a lista", async () => {
      await db.searchLog.createMany({ data: [...wantedBefore(), ...Array.from({ length: 1500 }, (_, i) => log(`termo${letters(i)}`, "robo", flood))] });
      const { items, capped } = await getStoreDemand(30, later);
      expect(items[0]).toMatchObject({ people: 12 });
      expect(items.length).toBeLessThanOrEqual(101);
      expect(capped).toBe(false);
    });

    it("no corte, ficam os de mais gente e, no empate, os pedidos; não os mais recentes", async () => {
      await db.searchLog.createMany({ data: [...wantedBefore(), ...Array.from({ length: 1500 }, (_, i) => log(`termo${letters(i)}`, `robo${i}`, flood))] });
      await db.storeRequest.create({ data: { term: `chaveiro ${TAG} raro`, label: "Chaveiro", citySlug: "parapua", visitor: "p1", createdAt: new Date("2036-03-01T12:00:00Z") } });
      const { items, capped } = await getStoreDemand(30, later);
      expect(capped).toBe(true);
      expect(items[0]).toMatchObject({ people: 12 });
      expect(items.find((i) => i.citySlug === "parapua")).toMatchObject({ people: 1, asked: 1 });
    });
  });
});
