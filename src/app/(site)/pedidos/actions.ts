"use server";

import { revalidatePath } from "@/lib/public-cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { OPEN_ORDER_STATUS } from "@/lib/constants";

type Result = { ok: boolean; message?: string };

/*
 * "Remover do histórico" nunca apaga o pedido da loja: pedidos feitos pelo app
 * (channel APP) só deixam de ficar ligados à conta. Pedidos em andamento ficam.
 */

/** Tira um pedido do histórico (só os do próprio usuário) */
export async function deleteOrder(orderId: string): Promise<Result> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Entre na sua conta para mexer no histórico." };
  if (typeof orderId !== "string" || orderId.length > 40) return { ok: false, message: "Pedido inválido." };
  const order = await db.order.findFirst({ where: { id: orderId, userId: user.id, hiddenAt: null }, select: { id: true, channel: true, status: true } });
  if (!order) return { ok: false, message: "Esse pedido já não estava no histórico." };
  if (order.channel === "APP") {
    if ((OPEN_ORDER_STATUS as string[]).includes(order.status))
      return { ok: false, message: "Este pedido ainda está em andamento." };
    await db.order.update({ where: { id: order.id }, data: { hiddenAt: new Date() } });
  } else {
    await db.order.delete({ where: { id: order.id } });
  }
  revalidatePath("/pedidos");
  return { ok: true, message: "Pedido removido do histórico." };
}

/** Limpa o histórico de pedidos do usuário (os em andamento continuam) */
export async function clearOrders(): Promise<Result> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Entre na sua conta para mexer no histórico." };
  const [legacy, app] = await db.$transaction([
    db.order.deleteMany({ where: { userId: user.id, channel: { not: "APP" } } }),
    db.order.updateMany({
      where: { userId: user.id, channel: "APP", status: { notIn: OPEN_ORDER_STATUS }, hiddenAt: null },
      data: { hiddenAt: new Date() },
    }),
  ]);
  revalidatePath("/pedidos");
  return { ok: true, message: legacy.count + app.count ? "Histórico apagado." : "O histórico já estava vazio." };
}
