/** Painel › Produtos › salvar um curso: o que ele leva, o que ele não pode ter e quando pode deixar de ser curso. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { chargeWire, emptyCharge } from "@/components/painel/charge/form";
import { db } from "@/lib/db";

let me: { store: Record<string, unknown> } = { store: {} };
vi.mock("@/lib/auth", () => ({ requireMerchant: async () => me }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/stock-alert", () => ({ alertBackInStockLater: () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { to });
  },
}));
import { deleteProduct, saveProduct } from "@/app/painel/produtos/actions";

const TAG = `csave-${randomUUID().slice(0, 8)}`;
let ownerId = "";
let storeId = "";
let id = "";
const TURMAS = { format: "CLASS", enrollFee: 5000, material: 18000, months: 12, trial: true, trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: true, whoBooks: "SCHOOL", lessonMin: 60, lessonsMonth: null };
const FLEX = { format: "FLEX", enrollFee: null, material: null, months: null, trial: false, trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: false, whoBooks: "SCHOOL", lessonMin: 60, lessonsMonth: 8 };

const wire = (price: string) => {
  const blank = emptyCharge("other", "fixed");
  return JSON.stringify(chargeWire({ ...blank, fixed: { ...blank.fixed, price } }, "other"));
};
function form(fields: Record<string, string>) {
  const fd = new FormData();
  const base = { id, name: "Inglês", description: "", charge: wire("250,00"), promoPrice: "", imageUrl: "", section: "Cursos", tags: "", options: "[]", available: "on", availableBefore: "on" };
  for (const [k, v] of Object.entries({ ...base, ...fields })) fd.set(k, v);
  return fd;
}
async function done(run: Promise<unknown>): Promise<{ ok: boolean; message?: string; errors?: Record<string, string[]> }> {
  try {
    return ((await run) ?? { ok: false, message: "sem resposta" }) as { ok: boolean; message: string };
  } catch (e) {
    if ((e as Error).message === "NEXT_REDIRECT") return { ok: true };
    throw e;
  }
}
const save = (fields: Record<string, string>) => done(saveProduct(null, form(fields)));
const now = () => db.product.findUniqueOrThrow({ where: { id } });
const enroll = (status: string) =>
  db.enrollment.create({ data: { storeId, productId: id, kind: "ENROLL", status, tokenHash: randomUUID(), idemKey: `k-${randomUUID()}`, courseName: "Inglês", studentName: "Aluno Exemplo", customerPhone: "18990000000" } });

beforeAll(async () => {
  const c = await db.category.findUniqueOrThrow({ where: { slug: "servicos" }, select: { id: true } });
  ownerId = (await db.user.create({ data: { name: "Dono Exemplo", email: `${TAG}@teste.vitraa`, passwordHash: "x", role: "MERCHANT" } })).id;
  storeId = (await db.store.create({ data: { slug: TAG, ownerId, categoryId: c.id, name: "Escola Exemplo", offersServices: true, status: "ACTIVE" } })).id;
});
beforeEach(async () => {
  await db.enrollment.deleteMany({ where: { storeId } });
  await db.product.deleteMany({ where: { storeId } });
  id = (await db.product.create({ data: { storeId, name: "Inglês", price: 9000, section: "Cursos", stock: 3, durationMin: 60, leadTimeDays: 2, promoPrice: 8000, options: [{ id: "g1", name: "Cor", min: 0, max: 1, choices: [{ id: "c1", name: "Azul", price: 100 }] }] } })).id;
  me = { store: (await db.store.findUniqueOrThrow({ where: { id: storeId }, include: { category: true } })) as unknown as Record<string, unknown> };
});
afterAll(async () => {
  await db.store.deleteMany({ where: { id: storeId } });
  await db.user.deleteMany({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("virar curso", () => {
  it("guarda o curso com o valor por mês e limpa o que curso não tem", async () => {
    const options = JSON.stringify([{ id: "g1", name: "Cor", min: 0, max: 1, choices: [{ id: "c1", name: "Azul", price: 100 }] }]);
    expect(await save({ course: JSON.stringify(TURMAS), options, promoPrice: "200,00", durationMin: "60", leadTimeDays: "2" })).toEqual({ ok: true });
    expect(await now()).toMatchObject({ price: 25000, priceType: "FIXED", course: TURMAS, options: [], promoPrice: null, stock: null, leadTimeDays: null, durationMin: null, measure: null, serves: null, available: true });
  });
  it("curso novo também", async () => {
    id = "";
    expect(await save({ name: "Conversação", course: JSON.stringify(FLEX) })).toEqual({ ok: true });
    expect((await db.product.findFirstOrThrow({ where: { storeId, name: "Conversação" } })).course).toEqual(FLEX);
  });
  it("sem o campo na tela não mexe no curso gravado", async () => {
    await db.product.update({ where: { id }, data: { course: TURMAS, options: [], stock: null, promoPrice: null, leadTimeDays: null, durationMin: null } });
    expect(await save({ name: "Inglês A1", stock: "5", promoPrice: "100,00" })).toEqual({ ok: true });
    expect(await now()).toMatchObject({ name: "Inglês A1", course: TURMAS, stock: null, promoPrice: null });
  });
  it("campo estragado, valor alto demais e mensalidade zero não passam", async () => {
    expect((await save({ course: "{" })).message).toContain("Recarregue");
    expect((await save({ course: '{"format":"OUTRO"}' })).message).toContain("Recarregue");
    expect((await save({ course: JSON.stringify({ ...TURMAS, enrollFee: 999_999_999 }) })).errors).toHaveProperty("course:matricula");
    expect((await save({ course: JSON.stringify({ ...FLEX, lessonsMonth: null }) })).errors).toHaveProperty("course:aulas");
    expect((await save({ course: JSON.stringify(TURMAS), charge: wire("0") })).ok).toBe(false);
    expect((await now()).course).toBeNull();
  });
  it("loja que não presta serviço não cadastra curso", async () => {
    const category = await db.category.findUniqueOrThrow({ where: { slug: "moda" } });
    me = { store: { ...me.store, offersServices: false, categoryId: category.id, category } };
    expect((await save({ course: JSON.stringify(TURMAS) })).ok).toBe(false);
    expect((await now()).course).toBeNull();
  });
  it("prêmio do cartão e item de combo não viram curso", async () => {
    const other = me.store;
    me = { store: { ...other, loyaltyEnabled: true, loyaltyRewardType: "PRODUCT", loyaltyRewardProductId: id } };
    expect((await save({ course: JSON.stringify(TURMAS) })).message).toContain("prêmio");
    me = { store: other };
    await db.product.create({ data: { storeId, name: "Combo", price: 100, section: "Cursos", comboItems: [{ productId: id, qty: 2 }] } });
    expect((await save({ course: JSON.stringify(TURMAS) })).message).toContain("combo");
  });
});

describe("trocar turmas por horário livre", () => {
  it("com aluno ou fila, não troca: as turmas sumiriam do painel", async () => {
    expect((await save({ course: JSON.stringify(TURMAS) })).ok).toBe(true);
    const e = await enroll("WAITLIST");
    const r = await save({ course: JSON.stringify(FLEX) });
    expect(r.ok).toBe(false);
    expect(r.message).toContain("horário livre");
    expect((await now()).course).toMatchObject({ format: "CLASS" });
    // só o valor muda: continua salvando
    expect((await save({ course: JSON.stringify({ ...TURMAS, material: 19000 }) })).ok).toBe(true);
    await db.enrollment.update({ where: { id: e.id }, data: { status: "CANCELED" } });
    expect((await save({ course: JSON.stringify(FLEX) })).ok).toBe(true);
    expect((await now()).course).toMatchObject({ format: "FLEX" });
  });
});

describe("deixar de ser curso", () => {
  beforeEach(async () => {
    await db.product.update({ where: { id }, data: { course: TURMAS, options: [], stock: null, promoPrice: null, leadTimeDays: null, durationMin: null } });
  });
  it.each(["NEW", "WAITLIST", "CONFIRMED"])("com matrícula em andamento (%s) não deixa mudar nem apagar", async (status) => {
    await enroll(status);
    const r = await save({ course: "", charge: wire("90,00") });
    expect(r.ok).toBe(false);
    expect(r.message).toContain("matrícula");
    expect((await done(deleteProduct(id) as Promise<unknown>)).message).toContain("matrícula");
    expect(await now()).toMatchObject({ course: TURMAS });
  });
  it("só com encerradas, muda e apaga", async () => {
    await enroll("DECLINED");
    expect(await save({ course: "", charge: wire("90,00") })).toEqual({ ok: true });
    expect(await now()).toMatchObject({ course: null, price: 9000 });
    await db.product.update({ where: { id }, data: { course: TURMAS } });
    expect(await done(deleteProduct(id) as Promise<unknown>)).toEqual({ ok: true });
  });
});
