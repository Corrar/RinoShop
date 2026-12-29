"use server";

import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { OfferError, acceptDelivery, arriveAtStore, refuseDelivery } from "@/lib/courier/offer";
import { orderIdSchema } from "@/lib/order-id";
import { revalidatePath } from "@/lib/public-cache";
import { notifyAtStore, notifyRefused } from "@/lib/push";
import { rateLimit, waitText } from "@/lib/rate-limit";

/* Pedido novo: aceitar ou "não posso". A permissão sai do pedido no banco: só quem está com ele agora. */

type Result = { ok: boolean; message: string };

async function run(raw: unknown, work: (userId: string, orderId: string) => Promise<string>): Promise<Result> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  const p = orderIdSchema.safeParse(raw);
  if (!p.success) return { ok: false, message: "Pedido inválido." };
  const limit = await rateLimit(`courier-offer:${user.id}`, 60, 10 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  try {
    const message = await work(user.id, p.data);
    revalidatePath("/painel", "layout");
    revalidatePath("/equipe", "layout");
    return { ok: true, message };
  } catch (e) {
    if (e instanceof OfferError) return { ok: false, message: e.message };
    throw e;
  }
}

export async function acceptDeliveryAction(orderId: unknown): Promise<Result> {
  return run(orderId, async (userId, id) => {
    await acceptDelivery(userId, id);
    return "Pedido aceito.";
  });
}

export async function refuseDeliveryAction(orderId: unknown): Promise<Result> {
  return run(orderId, async (userId, id) => {
    const { first } = await refuseDelivery(userId, id);
    if (first) after(() => notifyRefused(id));
    return "Avisamos a loja. Ela escolhe outra pessoa.";
  });
}

/** "Cheguei na loja": a loja recebe o aviso */
export async function arrivedAtStoreAction(orderId: unknown): Promise<Result> {
  return run(orderId, async (userId, id) => {
    const { first } = await arriveAtStore(userId, id);
    if (first) after(() => notifyAtStore(id));
    return "Avisamos a loja que você chegou.";
  });
}
