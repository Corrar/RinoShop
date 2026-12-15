import type { Metadata } from "next";
import { LaunchFlow } from "@/components/admin/launch-flow";
import { sp } from "@/components/admin/bits";
import { db } from "@/lib/db";
import { toDateInput } from "@/lib/format";
import { saveExpense } from "../actions";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Lançar despesa" };

/** Despesa manual por etapas; com ?edit=<id> abre a despesa já na revisão */
export default async function NewExpensePage({ searchParams }: PageProps<"/admin/financeiro/despesa">) {
  // o layout não roda em navegação de cliente (RSC só do segmento): cada página checa o papel
  await requireAdmin();
  const params = await searchParams;
  const editId = sp(params.edit);
  const [editing, recent] = await Promise.all([
    editId ? db.expense.findUnique({ where: { id: editId } }) : null,
    db.expense.findMany({ orderBy: { date: "desc" }, take: 150, select: { description: true, category: true } }),
  ]);
  // descrições já usadas, por categoria, para sugerir (as mais recentes primeiro)
  const byCategory: Record<string, string[]> = {};
  for (const r of recent) {
    const list = (byCategory[r.category] ??= []);
    if (list.length < 3 && !list.includes(r.description)) list.push(r.description);
  }

  return (
    <LaunchFlow
      kind="despesa"
      action={saveExpense}
      backHref="/admin/financeiro?tab=despesas"
      recent={byCategory}
      initial={
        editing
          ? {
              id: editing.id,
              description: editing.description,
              category: editing.category,
              amount: editing.amount,
              date: toDateInput(editing.date),
              recurring: editing.recurring,
              notes: editing.notes ?? "",
            }
          : null
      }
    />
  );
}
