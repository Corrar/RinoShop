"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";

type Result = { ok: boolean; message?: string };

/** Tira um pedido do histórico (só os do próprio usuário) */
export async function deleteOrder(orderId: string): Promise<Result> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Entre na sua conta para mexer no histórico." };
  if (typeof orderId !== "string" || orderId.length > 40) return { ok: false, message: "Pedido inválido." };
  const res = await db.order.deleteMany({ where: { id: orderId, userId: user.id } });
  revalidatePath("/pedidos");
  return res.count ? { ok: true, message: "Pedido removido do histórico." } : { ok: false, message: "Esse pedido já não estava no histórico." };
}

/** Apaga todo o histórico de pedidos do usuário */
export async function clearOrders(): Promise<Result> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Entre na sua conta para mexer no histórico." };
  const res = await db.order.deleteMany({ where: { userId: user.id } });
  revalidatePath("/pedidos");
  return { ok: true, message: res.count ? "Histórico apagado." : "O histórico já estava vazio." };
}
