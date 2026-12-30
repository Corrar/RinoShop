/** Conferente com a profissão da loja, no banco: arruma tempo, retorno e promoção; desfaz; e só olha a própria loja. */
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { buildMonthly } from "@/lib/monthly";

vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));

import { applyFix, evaluateSaved, itemProblemCounts, loadItemChecks, markKeep, undoFix } from "@/lib/item-check/server";

const users: string[] = [];
type Shop = Awaited<ReturnType<typeof shop>>;
let nutri: Shop;
let other: Shop;

async function shop(name: string, trade: string | null) {
  const category = await db.category.findFirstOrThrow({ where: { slug: "saude" }, select: { id: true } });
  const owner = await db.user.create({ data: { name, email: `prof-${randomUUID()}@teste.local`, passwordHash: "x", role: "MERCHANT" } });
  users.push(owner.id);
  return db.store.create({ data: { slug: `prof-${randomUUID().slice(0, 8)}`, ownerId: owner.id, categoryId: category.id, name, trade, serviceKind: "health", offersServices: true, status: "ACTIVE" }, include: { category: true } });
}
const make = (s: Shop, data: Partial<Prisma.ProductUncheckedCreateInput>) => db.product.create({ data: { storeId: s.id, name: "Item", price: 18_000, section: "Consultas", durationMin: 60, ...data } });
const read = (id: string) => db.product.findUniqueOrThrow({ where: { id } });
const viewOf = async (s: Shop, id: string) => (await loadItemChecks(s)).items.find((i) => i.id === id);

beforeAll(async () => {
  nutri = await shop("Clínica Prof Teste", "nutri");
  other = await shop("Clínica Vizinha Teste", "nutri");
});
beforeEach(async () => {
  await db.product.deleteMany({ where: { storeId: { in: [nutri.id, other.id] } } });
});
afterAll(async () => {
  await db.store.deleteMany({ where: { ownerId: { in: users } } });
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.$disconnect();
});

describe("tempo que falta", () => {
  it("arruma com um toque e desfazer volta como era", async () => {
    const p = await make(nutri, { name: "Consulta nutricional", durationMin: null });
    const v = (await viewOf(nutri, p.id))!;
    expect(v.verdict.fix).toEqual({ mode: "fixed", durationMin: 60 });
    expect([v.before.time, v.after.time]).toEqual(["", "1h"]);
    expect((await itemProblemCounts([nutri.id])).get(nutri.id)).toBe(1);
    expect(await applyFix(nutri, p.id, v.digest, {})).toEqual({ ok: true });
    expect(await read(p.id)).toMatchObject({ durationMin: 60, price: 18_000 });
    expect(await viewOf(nutri, p.id)).toBeUndefined();
    expect(await undoFix(nutri, p.id)).toEqual({ ok: true });
    expect((await read(p.id)).durationMin).toBeNull();
  });
  it("“Está certo assim” vale até o item mudar, e a outra loja não mexe", async () => {
    const p = await make(nutri, { name: "Consulta nutricional", durationMin: null });
    const v = (await viewOf(nutri, p.id))!;
    expect((await applyFix(other, p.id, v.digest, {})).ok).toBe(false);
    expect(await markKeep(nutri, p.id, v.digest)).toBe(true);
    expect(await viewOf(nutri, p.id)).toBeUndefined();
  });
  it("desfazer guardado antes do tempo existir continua valendo e não mexe nele", async () => {
    const p = await make(nutri, { name: "Consulta", price: 100, durationMin: 45 });
    const f = (q: typeof p, price: number) => ({ price, priceType: q.priceType, promoPrice: null, measure: null, options: q.options, questions: q.questions, serves: null, leadTimeDays: null, stock: null, build: null });
    await db.itemCheck.create({ data: { productId: p.id, digest: "x", undo: { before: f(p, 0), after: f(p, 100), check: null } as Prisma.InputJsonValue } });
    expect(await undoFix(nutri, p.id)).toEqual({ ok: true });
    expect(await read(p.id)).toMatchObject({ price: 0, durationMin: 45 });
  });
});

describe("retorno e consulta", () => {
  it("compara só com a consulta da própria loja", async () => {
    await make(other, { name: "Consulta", price: 5_000 });
    const back = await make(nutri, { name: "Retorno", price: 20_000, durationMin: 30 });
    expect(await viewOf(nutri, back.id)).toBeUndefined();
    await make(nutri, { name: "Consulta nutricional" });
    const v = (await viewOf(nutri, back.id))!;
    expect(v.verdict.asks.map((a) => a.key)).toEqual(["price"]);
    expect(await applyFix(nutri, back.id, v.digest, {})).toMatchObject({ ok: false });
    expect(await applyFix(nutri, back.id, v.digest, { price: "90,00" })).toEqual({ ok: true });
    expect((await read(back.id)).price).toBe(9_000);
  });
});

describe("o que não é erro", () => {
  it("produto da veterinária e orçamento com preço de verdade não aparecem; a consulta com preço, sim", async () => {
    const vet = await shop("Clínica Veterinária Prof Teste", null);
    const [food, visit] = [await make(vet, { name: "Ração 10kg", price: 12_000, durationMin: null, promoPrice: 9_000 }), await make(vet, { name: "Consulta", durationMin: 30 })];
    expect(await viewOf(vet, food.id)).toBeUndefined();
    expect((await viewOf(vet, visit.id))!.verdict.fix).toEqual({ mode: "quote" });
    const move = await shop("Fretes Prof Teste", null);
    const small = await make(move, { name: "Mudança pequena", price: 30_000, durationMin: null });
    expect(await viewOf(move, small.id)).toBeUndefined();
    expect((await itemProblemCounts([vet.id, move.id])).get(vet.id)).toBe(1);
  });
  it("aula de pilates por semana não pede tempo", async () => {
    const fisio = await shop("Espaço Prof Teste", "fisio");
    const p = await make(fisio, { name: "Aulas de pilates 2x por semana", durationMin: null });
    expect(await viewOf(fisio, p.id)).toBeUndefined();
  });
  it("serviço por mês não aparece nem é convertido: o jeito dele já é o certo", async () => {
    const { price, options, monthly } = buildMonthly({ prices: { 1: 25_000, 3: 60_000 }, visits: 1, rest: [] })!;
    const p = await make(nutri, { name: "Acompanhamento", price, options: options as object[], monthly: monthly as object, durationMin: null });
    expect(await viewOf(nutri, p.id)).toBeUndefined();
    expect((await itemProblemCounts([nutri.id])).get(nutri.id) ?? 0).toBe(0);
  });
});

describe("promoção que o conselho não deixa", () => {
  it("tira só a promoção, e o “está certo” de antes não vale para ela", async () => {
    const p = await make(nutri, { name: "Consulta nutricional" });
    expect(await markKeep(nutri, p.id)).toBe(true);
    await db.product.update({ where: { id: p.id }, data: { promoPrice: 15_000 } });
    const v = (await viewOf(nutri, p.id))!;
    expect(v.loses).toBe("Sai deste item: a promoção.");
    expect(await applyFix(nutri, p.id, v.digest, {})).toEqual({ ok: true });
    expect(await read(p.id)).toMatchObject({ promoPrice: null, price: 18_000 });
  });
  it("loja sem profissão: nada muda", async () => {
    const plain = await shop("Espaço Bem Teste", "none");
    const p = await make(plain, { name: "Consulta", durationMin: null, promoPrice: 15_000 });
    expect(await viewOf(plain, p.id)).toBeUndefined();
    await evaluateSaved(plain.id, p.id);
  });
});
