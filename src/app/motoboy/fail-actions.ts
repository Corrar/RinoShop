"use server";

import { after } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { FailError, reportFail } from "@/lib/delivery-fail";
import { FAIL_REASONS } from "@/lib/delivery-fail-text";
import { orderIdSchema } from "@/lib/order-id";
import { revalidatePath } from "@/lib/public-cache";
import { notifyFailed } from "@/lib/push";
import { rateLimit, waitText } from "@/lib/rate-limit";

const schema = z.object({ orderId: orderIdSchema, reason: z.enum(FAIL_REASONS, { error: "Escolha o que aconteceu." }), note: z.string().max(400).default("") });

/** "Não consegui entregar". A permissão sai do pedido no banco: só quem está com ele, a caminho */
export async function reportFailAction(raw: unknown): Promise<{ ok: boolean; message: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  const p = schema.safeParse(raw);
  if (!p.success) return { ok: false, message: p.error.issues[0].path[0] === "reason" ? p.error.issues[0].message : "Pedido inválido." };
  const limit = await rateLimit(`delivery-fail:${user.id}`, 40, 10 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  const { orderId, reason, note } = p.data;
  try {
    const { first } = await reportFail(user.id, orderId, reason, note);
    if (first) after(() => notifyFailed(orderId));
    revalidatePath("/painel", "layout");
    revalidatePath("/equipe", "layout");
    return { ok: true, message: "Avisamos a loja. Espere a resposta aqui." };
  } catch (e) {
    if (e instanceof FailError) return { ok: false, message: e.message };
    throw e;
  }
}
