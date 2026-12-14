"use server";

import { revalidatePath } from "@/lib/public-cache";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import type { ActionState } from "@/components/admin/action-state";
import { fail, formObject, ok } from "../_lib/action-utils";

/**
 * Marca como resolvido (apaga o registro; se voltar a acontecer, reaparece).
 * Aceita um `id` ou vários em `ids` (separados por vírgula), para resolver uma causa inteira.
 */
export async function resolveError(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const { id, ids } = formObject(fd);
  const list = [...new Set([id, ...(ids ?? "").split(",")].map((s) => (s ?? "").trim()).filter(Boolean))].slice(0, 200);
  if (!list.length) return fail("Erro inválido.");
  const { count } = await db.errorLog.deleteMany({ where: { id: { in: list } } });
  revalidatePath("/admin/erros");
  return ok(count > 1 ? `${count} erros marcados como resolvidos.` : "Marcado como resolvido.");
}

export async function clearErrors(_: ActionState, __: FormData): Promise<ActionState> {
  void _;
  void __;
  await requireAdmin();
  const { count } = await db.errorLog.deleteMany({});
  revalidatePath("/admin/erros");
  return ok(`${count} registro(s) apagado(s).`);
}
