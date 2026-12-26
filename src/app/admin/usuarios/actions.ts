"use server";

import { revokeAllSessions } from "@/lib/revoke";
import { revalidatePath } from "@/lib/public-cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { OPEN_ORDER_STATUS, ROLES } from "@/lib/constants";
import { revokeAuthLinks } from "@/lib/tokens";
import type { ActionState } from "@/components/admin/action-state";
import { plural } from "@/components/admin/texts";
import { fail, formObject, idSchema, invalid, ok } from "../_lib/action-utils";
import { eraseAccount, isErasedEmail } from "@/lib/account-deletion";
import { afterErase } from "@/lib/account-deletion-after";

const roleSchema = z.object({ id: z.string().min(1), role: z.enum(ROLES) });

export async function setUserRole(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireAdmin();
  const p = roleSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  if (p.data.id === me.id) return fail("Você não pode mudar o seu próprio papel.");
  const user = await db.user.findUnique({ where: { id: p.data.id }, select: { id: true, role: true } });
  if (!user) return fail("Usuário não encontrado.");
  if (user.role === p.data.role) return ok("Nada mudou.");
  // consumidor não entra no painel: a loja seguiria no ar recebendo pedidos que ninguém vê
  if (p.data.role === "CUSTOMER") {
    const store = await db.store.findFirst({
      where: { ownerId: user.id, deletedAt: null, status: { not: "DELETED" } },
      select: { name: true },
    });
    if (store) return fail(`Esta conta é dona da loja ${store.name}. Para tirar o acesso ao painel, exclua a loja antes. Se for só por um tempo, deixe o papel como está.`);
  }
  // rebaixar um admin derruba as sessões abertas dele
  await db.user.update({
    where: { id: user.id },
    data: { role: p.data.role, ...(user.role === "ADMIN" ? { sessionVersion: { increment: 1 } } : {}) },
  });
  // link de convite ou de troca de senha mandado antes não vale para o papel novo
  await revokeAuthLinks(user.id);
  revalidatePath("/admin/usuarios");
  return ok("Papel atualizado.");
}

const activeSchema = z.object({ id: z.string().min(1), active: z.enum(["true", "false"]) });

export async function setUserActive(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireAdmin();
  const p = activeSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  if (p.data.id === me.id) return fail("Você não pode desativar a sua própria conta.");
  const user = await db.user.findUnique({ where: { id: p.data.id }, select: { id: true, email: true } });
  if (!user || isErasedEmail(user.email)) return fail("Usuário não encontrado.");
  if (p.data.active === "true") {
    await db.user.update({ where: { id: user.id }, data: { active: true } });
    revalidatePath("/admin/usuarios");
    return ok("Conta reativada.");
  }
  // a loja de dono desativado sai do app na hora, e ele não entra mais no painel: pedido em aberto
  // ficaria sem ninguém para aceitar, entregar ou cancelar
  const stores = await db.store.findMany({
    where: { ownerId: user.id, deletedAt: null, status: { not: "DELETED" } },
    select: { name: true, status: true, _count: { select: { orders: { where: { channel: "APP", status: { in: OPEN_ORDER_STATUS } } } } } },
  });
  const busy = stores.find((s) => s._count.orders > 0);
  if (busy) {
    const open = `${busy.name} tem ${plural(busy._count.orders, "pedido", "pedidos")} em aberto.`;
    return fail(
      busy.status === "ACTIVE"
        ? `${open} Suspenda a loja primeiro: ela sai do app e o dono ainda termina os pedidos.`
        : `${open} Espere o dono terminar e tente de novo.`,
    );
  }
  // usuário inativo perde a sessão: getCurrentUser() ignora contas inativas
  await revokeAllSessions(user.id, { active: false });
  revalidatePath("/admin/usuarios");
  const left = stores.filter((s) => s.status === "ACTIVE").map((s) => s.name);
  return ok(left.length ? `Conta desativada. ${left.join(" e ")} ${left.length === 1 ? "saiu" : "saíram"} do app.` : "Conta desativada.");
}

/**
 * Pedido de exclusão que chegou ao suporte (e-mail, página /excluir-conta): o admin apaga a
 * conta pela pessoa. Mesma regra da exclusão pelo app; a loja do lojista é fechada junto e,
 * se tiver pedido em andamento, ele é cancelado e o cliente avisado.
 */
export async function eraseUserAccount(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const me = await requireAdmin();
  const p = idSchema.safeParse(formObject(fd));
  if (!p.success) return invalid(p.error);
  if (p.data.id === me.id) return fail("Você não pode excluir a sua própria conta.");
  const user = await db.user.findUnique({ where: { id: p.data.id }, select: { id: true, email: true, role: true } });
  if (!user || isErasedEmail(user.email)) return fail("Usuário não encontrado.");
  if (user.role === "ADMIN") return fail("Conta de administrador não pode ser excluída. Mude o papel dela antes.");
  const res = await eraseAccount(user.id, { cancelStoreOrders: true });
  if (!res.ok) return fail(res.message);
  afterErase(res);
  console.log(
    JSON.stringify({ event: "account_deleted", by: "admin", role: user.role, mode: res.mode, orders: res.anonymizedOrders.length, stores: res.closedStores.length }),
  );
  revalidatePath("/admin/usuarios");
  if (res.closedStores.length) {
    revalidatePath("/", "layout");
    revalidatePath("/admin/lojas");
  }
  return ok(res.mode === "deleted" ? "Conta excluída." : "Conta excluída e loja fechada. Os pedidos da loja ficaram no caixa.");
}
