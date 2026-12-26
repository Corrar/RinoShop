/** Admin → Financeiro: lançamento com data que ainda não chegou não entra (sumiria de todas as listas até o dia). */
import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { localDayKey } from "@/lib/dates";

vi.mock("@/lib/auth", () => ({ requireAdmin: async () => ({ id: "admin" }) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));

const { createManualRevenue, saveExpense } = await import("@/app/admin/financeiro/actions");
const { listExpenses } = await import("@/lib/queries/admin");

const TAG = `admfin-${randomUUID().slice(0, 8)}`;
const today = localDayKey(new Date());
const tomorrow = localDayKey(new Date(Date.now() + 86_400_000));

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const expense = (date: string) => saveExpense(null, fd({ description: TAG, category: "INFRA", amount: "50,00", date }));
const revenue = (date: string) => createManualRevenue(null, fd({ description: TAG, amount: "50,00", method: "PIX", date }));

afterAll(async () => {
  await db.expense.deleteMany({ where: { description: TAG } });
  await db.transaction.deleteMany({ where: { description: TAG } });
  await db.$disconnect();
});

describe("data do lançamento", () => {
  it("despesa: amanhã é recusado e nada é gravado; hoje entra e aparece na lista", async () => {
    const r = await expense(tomorrow);
    expect(r).toMatchObject({ ok: false, errors: { date: [expect.stringContaining("até hoje")] } });
    expect(await db.expense.count({ where: { description: TAG } })).toBe(0);

    expect((await expense(today))?.ok).toBe(true);
    expect((await listExpenses({ periodo: "mes" })).rows.filter((e) => e.description === TAG)).toHaveLength(1);
  });

  it("receita: amanhã é recusado, hoje entra", async () => {
    expect((await revenue(tomorrow))?.ok).toBe(false);
    expect(await db.transaction.count({ where: { description: TAG } })).toBe(0);
    expect((await revenue(today))?.ok).toBe(true);
  });
});
