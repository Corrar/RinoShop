"use server";

import { revokeAllSessions } from "@/lib/revoke";
import { revalidatePath } from "@/lib/public-cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { ROLES } from "@/lib/constants";
import type { ActionState } from "@/components/admin/action-state";
import { fail, formObject, invalid, ok } from "../_lib/action-utils";

const roleSchema = z.object({ id: z.string().min(1), role: z.enum(ROLES) });

export async function setUserRole(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireAdmin();
  const p = roleSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  if (p.data.id === me.id) return fail("Você não pode mudar o seu próprio papel.");
  const user = await db.user.findUnique({ where: { id: p.data.id }, select: { id: true, role: true } });
  if (!user) return fail("Usuário não encontrado.");
  if (user.role === p.data.role) return ok("Nada mudou.");
  // rebaixar um admin derruba as sessões abertas dele
  await db.user.update({
    where: { id: user.id },
    data: { role: p.data.role, ...(user.role === "ADMIN" ? { sessionVersion: { increment: 1 } } : {}) },
  });
  revalidatePath("/admin/usuarios");
  return ok("Papel atualizado.");
}

const activeSchema = z.object({ id: z.string().min(1), active: z.enum(["true", "false"]) });

export async function setUserActive(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireAdmin();
  const p = activeSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  if (p.data.id === me.id) return fail("Você não pode desativar a sua própria conta.");
  const user = await db.user.findUnique({ where: { id: p.data.id }, select: { id: true } });
  if (!user) return fail("Usuário não encontrado.");
  // usuário inativo perde a sessão: getCurrentUser() ignora contas inativas
  if (p.data.active === "false") await revokeAllSessions(user.id, { active: false });
  else await db.user.update({ where: { id: user.id }, data: { active: true } });
  revalidatePath("/admin/usuarios");
  return ok(p.data.active === "true" ? "Conta reativada." : "Conta desativada.");
}
