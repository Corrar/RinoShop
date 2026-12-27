"use server";

import { after } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { CHANGE_FOR_MAX, CHANGE_FOR_WRONG } from "@/lib/cart";
import { DoorPaymentError, changeDoorPayment } from "@/lib/door-payment";
import { PAY_WAYS, PAY_WORD } from "@/lib/door-payment-text";
import { orderIdSchema } from "@/lib/order-id";
import { revalidatePath } from "@/lib/public-cache";
import { notifyPaymentChanged } from "@/lib/push";
import { rateLimit, waitText } from "@/lib/rate-limit";

const schema = z.object({
  orderId: orderIdSchema,
  to: z.enum(PAY_WAYS, { error: "Escolha a forma de pagamento." }),
  changeFor: z.number({ error: CHANGE_FOR_WRONG }).int(CHANGE_FOR_WRONG).min(0, CHANGE_FOR_WRONG).max(CHANGE_FOR_MAX, CHANGE_FOR_WRONG).nullish(),
});

/** O cliente vai pagar de outro jeito. A permissão sai do pedido no banco: só quem está com ele, a caminho */
export async function changeDoorPaymentAction(raw: unknown): Promise<{ ok: boolean; message: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  const p = schema.safeParse(raw);
  if (!p.success) {
    const { path, message } = p.error.issues[0];
    return { ok: false, message: path[0] === "to" || path[0] === "changeFor" ? message : "Pedido inválido." };
  }
  const limit = await rateLimit(`door-payment:${user.id}`, 60, 10 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  const { orderId, to, changeFor } = p.data;
  try {
    const { changed } = await changeDoorPayment(user.id, orderId, to, changeFor ?? null);
    if (changed) after(() => notifyPaymentChanged(orderId));
    revalidatePath("/painel", "layout");
    revalidatePath("/equipe", "layout");
    return { ok: true, message: `Pagamento: ${PAY_WORD[to]}.` };
  } catch (e) {
    if (e instanceof DoorPaymentError) return { ok: false, message: e.message };
    throw e;
  }
}
