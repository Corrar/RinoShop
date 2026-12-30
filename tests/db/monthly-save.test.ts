/** Painel › Produtos › salvar um serviço por mês: o que fica gravado, o que ele não pode ter e como ele deixa de ser. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { chargeWire, emptyCharge } from "@/components/painel/charge/form";
import { emptyMonth, monthField, monthWire, type MonthForm } from "@/components/painel/charge/monthly";
import { db } from "@/lib/db";
import { buildMonthly } from "@/lib/monthly";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));
import { saveProduct } from "@/app/painel/produtos/actions";

const TAG = `msave-${randomUUID().slice(0, 8)}`;
let ownerId = "";
let storeId = "";
let id = "";

const month = (o: Partial<MonthForm> = {}): Record<string, string> => {
  const f: MonthForm = { ...emptyMonth(), on: true, prices: { 1: "250,00", 3: "600,00" }, visits: "1", ...o };
  return { charge: JSON.stringify(monthWire(f, "health")), monthly: monthField(f) };
};
const fixed = (price: string) => {
  const blank = emptyCharge("health", "fixed");
  return JSON.stringify(chargeWire({ ...blank, fixed: { ...blank.fixed, price } }, "health"));
};
const EXTRA = [{ id: "g1", name: "Onde", min: 0, max: 1, choices: [{ id: "c1", name: "Online", price: 0 }] }];
const BUILT = buildMonthly({ prices: { 1: 25_000, 3: 60_000 }, visits: 1, rest: [] })!;

function form(fields: Record<string, string>) {
  const fd = new FormData();
  const base = { id, name: "Acompanhamento", description: "", promoPrice: "", imageUrl: "", section: "Consultas", tags: "", options: "[]", available: "on", availableBefore: "on" };
  for (const [k, v] of Object.entries({ ...base, ...month(), ...fields })) fd.set(k, v);
  return fd;
}
async function save(fields: Record<string, string> = {}, drop: string[] = []): Promise<{ ok: boolean; message?: string; errors?: Record<string, string[]> }> {
  const fd = form(fields);
  for (const k of drop) fd.delete(k);
  try {
    return ((await saveProduct(null, fd)) ?? { ok: false, message: "sem resposta" }) as { ok: boolean };
  } catch (e) {
    if ((e as Error).message === "NEXT_REDIRECT") return { ok: true };
    throw e;
  }
}
const now = () => db.product.findUniqueOrThrow({ where: { id } });

beforeAll(async () => {
  const c = await db.category.findUniqueOrThrow({ where: { slug: "saude" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dono Exemplo", email: `${TAG}@teste.vitraa`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: c.id, name: "Nutri do Teste", trade: "nutri", offersServices: true, status: "ACTIVE" } })).id;
});
beforeEach(async () => {
  await db.product.deleteMany({ where: { storeId } });
  id = (await db.product.create({ data: { storeId, name: "Consulta", price: 18_000, section: "Consultas", durationMin: 60, promoPrice: 15_000 } })).id;
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })) as unknown as Record<string, unknown> };
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("cobrar por mês", () => {
  it("grava as durações como lib/monthly monta, sem promoção nem estoque, e fica com o tempo do atendimento", async () => {
    expect(await save({ promoPrice: "200,00", stock: "3", durationMin: "60", options: JSON.stringify(EXTRA) })).toEqual({ ok: true });
    const p = await now();
    expect(p).toMatchObject({ price: BUILT.price, priceType: "FIXED", monthly: { visits: 1 }, course: null, measure: null, promoPrice: null, stock: null, durationMin: 60 });
    expect(p.options).toEqual([...BUILT.options, ...EXTRA]);
  });
  it("item novo também, e sem quantas por mês", async () => {
    id = "";
    expect(await save({ name: "Pacote do mês", ...month({ visits: "" }) })).toEqual({ ok: true });
    expect(await db.product.findFirstOrThrow({ where: { storeId, name: "Pacote do mês" } })).toMatchObject({ monthly: { visits: null }, price: 25_000 });
  });
  it("voltar ao preço fixo tira o por mês; tela sem o campo mantém", async () => {
    await save();
    expect(await save({ name: "Acompanhamento B" }, ["monthly"])).toEqual({ ok: true });
    expect(await now()).toMatchObject({ name: "Acompanhamento B", monthly: { visits: 1 } });
    // a tela sem o campo mandou outro jeito de cobrar: as durações acabaram, então o por mês também
    expect(await save({ charge: fixed("180,00") }, ["monthly"])).toEqual({ ok: true });
    expect(await now()).toMatchObject({ monthly: null, options: [], price: 18_000 });
    await save();
    expect(await save({ charge: fixed("180,00"), monthly: "" })).toEqual({ ok: true });
    expect(await now()).toMatchObject({ monthly: null, options: [], price: 18_000 });
  });
  it("virar curso limpa o por mês", async () => {
    await save();
    const course = JSON.stringify({ format: "FLEX", enrollFee: null, material: null, months: null, trial: false, trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: false, whoBooks: "SCHOOL", lessonMin: 60, lessonsMonth: 8 });
    expect(await save({ charge: fixed("250,00"), monthly: "", course })).toEqual({ ok: true });
    const p = await now();
    expect(p.monthly).toBeNull();
    expect(p.course).not.toBeNull();
  });
  it("sem preço, número fora do limite e campo estragado: diz onde e não grava", async () => {
    expect((await save(month({ prices: {} }))).ok).toBe(false);
    expect((await save(month({ visits: "40" }))).errors).toHaveProperty("monthly:vezes");
    expect((await save({ monthly: "{" })).message).toContain("Recarregue");
    // o campo diz por mês, mas os preços são de outro jeito de cobrar
    expect((await save({ charge: fixed("100,00") })).message).toContain("Recarregue");
    expect((await now()).monthly).toBeNull();
  });
  it("loja que não presta serviço não cria, mas edita o que já é", async () => {
    const category = await db.category.findUniqueOrThrow({ where: { slug: "moda" } });
    const service = me.store;
    me = { store: { ...service, offersServices: false, categoryId: category.id, category } };
    expect((await save()).message).toContain("presta serviço");
    await db.product.update({ where: { id }, data: { price: BUILT.price, options: BUILT.options as unknown as Prisma.InputJsonValue, monthly: BUILT.monthly, promoPrice: null } });
    expect(await save(month({ visits: "2" }))).toEqual({ ok: true });
    expect((await now()).monthly).toEqual({ visits: 2 });
  });
  it("prêmio do cartão e item de combo não viram por mês", async () => {
    const other = me.store;
    me = { store: { ...other, loyaltyEnabled: true, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: id } };
    expect((await save()).message).toMatch(/prêmio.*por mês/);
    me = { store: other };
    await db.product.create({ data: { storeId, name: "Combo", price: 100, section: "Consultas", comboItems: [{ productId: id, qty: 2 }] } });
    expect((await save()).message).toMatch(/combo.*por mês/);
  });
  it("por mês não vira combo", async () => {
    const other = await db.product.create({ data: { storeId, name: "Retorno", price: 5_000, section: "Consultas" } });
    const r = await save({ comboShown: "1", comboOn: "on", comboItems: JSON.stringify([{ productId: other.id, qty: 2 }]) });
    expect(r.ok).toBe(false);
    expect(await now()).toMatchObject({ monthly: null, promoPrice: 15_000 });
  });
});
