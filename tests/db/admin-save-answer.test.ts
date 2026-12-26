/** Salvar uma edição no admin devolve a mensagem para a tela, em vez de trocar de página calado. */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { localDayKey } from "@/lib/dates";

vi.mock("@/lib/auth", () => ({ requireAdmin: async () => ({ id: "admin" }) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));

const { saveCategory } = await import("@/app/admin/categorias/actions");
const { savePlan } = await import("@/app/admin/planos/actions");
const { saveExpense } = await import("@/app/admin/financeiro/actions");

const TAG = `admsave-${randomUUID().slice(0, 8)}`;
const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

afterAll(async () => {
  await db.category.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.plan.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.expense.deleteMany({ where: { description: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("salvar uma edição responde com a mensagem", () => {
  it("categoria", async () => {
    const { id } = await db.category.create({ data: { name: "Teste", slug: TAG, icon: "Store", color: "#EA1D2C", keywords: "", active: false, sortOrder: 999 } });
    const r = await saveCategory(null, fd({ id, name: "Teste Dois", slug: TAG, icon: "Store", color: "#EA1D2C", keywords: "" }));
    expect(r).toEqual({ ok: true, message: "Categoria Teste Dois salva." });
    expect((await db.category.findUniqueOrThrow({ where: { id } })).name).toBe("Teste Dois");
  });

  it("plano", async () => {
    const { id } = await db.plan.create({ data: { name: "Teste", slug: TAG, description: "", priceMonthly: 100, features: "[]", active: false } });
    const r = await savePlan(null, fd({ id, name: "Teste Dois", slug: TAG, priceMonthly: "2,00" }));
    expect(r).toEqual({ ok: true, message: "Plano Teste Dois salvo." });
    expect((await db.plan.findUniqueOrThrow({ where: { id } })).priceMonthly).toBe(200);
  });

  it("despesa", async () => {
    const { id } = await db.expense.create({ data: { description: TAG, category: "INFRA", amount: 100, date: new Date() } });
    const r = await saveExpense(null, fd({ id, description: `${TAG} dois`, category: "INFRA", amount: "2,00", date: localDayKey(new Date()) }));
    expect(r).toEqual({ ok: true, message: "Despesa salva." });
    expect((await db.expense.findUniqueOrThrow({ where: { id } })).amount).toBe(200);
  });
});
