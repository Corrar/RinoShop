"use server";

import { z } from "zod";
import { pushSubscriptionSchema } from "@/lib/push-endpoint";
import { saveCartReminder } from "@/lib/cart-reminder";
import { getCartPreview, type CartPreview } from "@/lib/cart-preview";
import { MAX_OPTION_CHOICES, MAX_OPTION_GROUPS } from "@/lib/cart";
import { AMOUNT_MAX, MEASURE_UNITS } from "@/lib/measure";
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

const previewSchema = z.object({
  storeId: z.string().min(1).max(40),
  lines: z
    .array(
      z.object({
        productId: z.string().min(1).max(40),
        qty: z.number().int().min(1).max(999),
        /** por kg ou medida, em milésimos */
        amount: z.number().int().min(1).max(AMOUNT_MAX).optional(),
        unit: z.enum(MEASURE_UNITS).optional(),
        // o mesmo teto que a sacola aceita por linha
        options: z.array(z.string().max(80)).max(MAX_OPTION_GROUPS * MAX_OPTION_CHOICES),
      }),
    )
    .min(1)
    .max(80),
});

/**
 * O cartão "Sacola esperando" do início pede a foto, o nome e o preço atual dos itens.
 * Só o que já é público no cardápio da loja; nada é gravado.
 */
export async function cartPreview(raw: unknown): Promise<{ ok: true; preview: CartPreview | null } | { ok: false }> {
  const p = previewSchema.safeParse(raw);
  if (!p.success) return { ok: false };
  const limit = await rateLimit(`cart-preview:${await clientIp()}`, 60, 600);
  if (!limit.ok) return { ok: false };
  // preview null = a loja saiu do ar; { ok: false } = não deu para ver agora (o cartão fica no modo simples)
  return { ok: true, preview: await getCartPreview(p.data.storeId, p.data.lines) };
}
