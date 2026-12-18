"use server";

import { z } from "zod";
import { pushSubscriptionSchema } from "@/lib/push-endpoint";
import { saveCartReminder } from "@/lib/cart-reminder";
import { clientIp, rateLimit } from "@/lib/rate-limit";

const schema = z
  .object({
    sub: pushSubscriptionSchema,
    storeId: z.string().min(1).max(40).nullable(),
    items: z.number().int().min(0).max(999),
  })
  .refine((v) => v.items === 0 || v.storeId !== null);

/**
 * O aparelho conta como está a sacola (só a loja e quantos itens) para o lembrete do dia
 * seguinte. Só chega aqui de aparelho que já permitiu aviso; nada de produto nem de quem é.
 */
export async function syncCartReminder(raw: unknown): Promise<{ ok: boolean }> {
  const p = schema.safeParse(raw);
  if (!p.success) return { ok: false };
  const limit = await rateLimit(`cart-reminder:${await clientIp()}`, 30, 600);
  if (!limit.ok) return { ok: false };
  const { sub, storeId, items } = p.data;
  const ok = await saveCartReminder({ endpoint: sub.endpoint, ...sub.keys }, storeId, items);
  return { ok };
}
