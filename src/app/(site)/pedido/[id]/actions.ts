"use server";

import { revalidatePath } from "@/lib/public-cache";
import { getCurrentUser } from "@/lib/auth";
import { OrderError, cancelOrderByCustomer } from "@/lib/orders";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export async function cancelMyOrder(orderId: string, token: string | null): Promise<{ ok: boolean; message: string }> {
  if (typeof orderId !== "string" || orderId.length > 40) return { ok: false, message: "Pedido inválido." };
  if (token != null && (typeof token !== "string" || token.length > 64)) return { ok: false, message: "Pedido inválido." };
  const user = await getCurrentUser();
  const limit = await rateLimit(`order-cancel:${user?.id ?? await clientIp()}`, 20, 60 * 60);
  if (!limit.ok) return { ok: false, message: "Muitas tentativas. Tente daqui a pouco." };
  try {
    await cancelOrderByCustomer(orderId, token, user?.id ?? null);
  } catch (e) {
    if (e instanceof OrderError) return { ok: false, message: e.message };
    throw e;
  }
  revalidatePath("/pedidos");
  revalidatePath(`/pedido/${orderId}`);
  return { ok: true, message: "Pedido cancelado. A loja foi avisada no painel." };
}
