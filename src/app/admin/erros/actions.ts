"use server";

import { revalidatePath } from "@/lib/public-cache";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import type { ActionState } from "@/components/admin/action-state";
import { fail, formObject, ok } from "../_lib/action-utils";

/** Marca como resolvido (apaga o grupo; se voltar a acontecer, reaparece) */
export async function resolveError(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const { id } = formObject(fd);
  if (!id) return fail("Erro inválido.");
  await db.errorLog.deleteMany({ where: { id } });
  revalidatePath("/admin/erros");
  return ok("Marcado como resolvido.");
}

export async function clearErrors(_: ActionState, __: FormData): Promise<ActionState> {
  void _;
  void __;
  await requireAdmin();
  const { count } = await db.errorLog.deleteMany({});
  revalidatePath("/admin/erros");
  return ok(`${count} registro(s) apagado(s).`);
}
