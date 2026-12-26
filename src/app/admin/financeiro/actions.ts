"use server";

import { revalidatePath } from "@/lib/public-cache";
import { dayStart } from "@/lib/dates";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from "@/lib/constants";
import { multilineText, requiredMoney } from "@/components/painel/schemas";
import { isPostingDay } from "@/lib/finance";
import { refundTransactionEffects, settleTransaction, SettleError } from "@/lib/payments";
import type { ActionState } from "@/components/admin/action-state";
import { checkbox, fail, formObject, idSchema, invalid, ok } from "../_lib/action-utils";

function revalidateFinance() {
  revalidatePath("/admin");
  revalidatePath("/admin/financeiro");
}

// ---------------------------------------------------------------------------
// Receitas (transações)
// ---------------------------------------------------------------------------

/** Confirma o recebimento (PIX manual) e libera o efeito: plano ativo ou destaque em análise. */
export async function markTransactionPaid(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  let result;
  try {
    result = await settleTransaction(p.data.id, { allowFailed: true });
  } catch (e) {
    if (e instanceof SettleError) return fail(e.message);
    throw e;
  }
  revalidateFinance();
  revalidatePath("/admin/destaques");
  revalidatePath("/painel", "layout");
  if (result.status === "ALREADY_PAID") return ok("Esta transação já estava paga.");
  return ok(["Pagamento confirmado e liberado.", ...result.notes].join(" "));
}

/** Estorno: tira o valor da receita e desfaz o efeito (destaque sai do ar, dias do plano são removidos). */
export async function refundTransaction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  try {
    await refundTransactionEffects(p.data.id);
  } catch (e) {
    if (e instanceof SettleError) return fail(e.message);
    throw e;
  }
  revalidateFinance();
  revalidatePath("/admin/destaques");
  revalidatePath("/painel", "layout");
  return ok("Estorno registrado — o valor saiu da receita e o benefício foi desfeito.");
}

export async function cancelTransaction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  const tx = await db.transaction.findUnique({ where: { id: p.data.id } });
  if (!tx) return fail("Transação não encontrada.");
  const done = await db.$transaction(async (t) => {
    const r = await t.transaction.updateMany({
      where: { id: tx.id, status: { in: ["PENDING", "FAILED"] } },
      data: { status: "CANCELLED" },
    });
    if (r.count && tx.promotionId)
      await t.promotion.updateMany({ where: { id: tx.promotionId, status: "PENDING_PAYMENT" }, data: { status: "CANCELLED" } });
    return r.count > 0;
  });
  if (!done) return fail("Só transações pendentes podem ser canceladas.");
  revalidateFinance();
  revalidatePath("/painel", "layout");
  return ok("Cobrança cancelada.");
}

const postingDay = z.string().refine((d) => isPostingDay(d), "Escolha uma data de 2020 até hoje.");

const revenueSchema = z.object({
  description: z.string().trim().min(3, "Descreva a receita").max(140),
  amount: requiredMoney({ min: 1, label: "um valor" }),
  method: z.enum(PAYMENT_METHODS),
  date: postingDay,
  pending: checkbox,
});

/** Lança uma receita avulsa (tipo OTHER), ex.: patrocínio de evento */
export async function createManualRevenue(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = revenueSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  // meia-noite de Rinópolis, não do servidor (UTC): senão a data aparece um dia antes
  const when = dayStart(p.data.date);
  await db.transaction.create({
    data: {
      type: "OTHER",
      amount: p.data.amount,
      fee: 0,
      method: p.data.method,
      description: p.data.description,
      status: p.data.pending ? "PENDING" : "PAID",
      paidAt: p.data.pending ? null : when,
      createdAt: when,
    },
  });
  revalidateFinance();
  return ok("Receita lançada.");
}

// ---------------------------------------------------------------------------
// Despesas
// ---------------------------------------------------------------------------

const expenseSchema = z.object({
  description: z.string().trim().min(2, "Descreva a despesa").max(140),
  category: z.enum(EXPENSE_CATEGORIES, "Escolha uma categoria"),
  amount: requiredMoney({ min: 1, label: "um valor" }),
  date: postingDay,
  recurring: checkbox,
  notes: multilineText(500).default(""),
});

export async function saveExpense(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const raw = formObject(fd);
  const p = expenseSchema.safeParse(raw);
  if (!p.success) return invalid(p.error);
  const data = { ...p.data, date: dayStart(p.data.date) };
  if (raw.id) {
    const exists = await db.expense.findUnique({ where: { id: raw.id } });
    if (!exists) return fail("Despesa não encontrada.");
    await db.expense.update({ where: { id: raw.id }, data });
    revalidateFinance();
    return ok("Despesa salva.");
  }
  await db.expense.create({ data });
  revalidateFinance();
  return ok("Despesa lançada.");
}

export async function deleteExpense(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  await db.expense.deleteMany({ where: { id: p.data.id } });
  revalidateFinance();
  return ok("Despesa excluída.");
}
