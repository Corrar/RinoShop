"use server";

import { revalidatePath } from "@/lib/public-cache";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { LOYALTY_GOAL, LOYALTY_PERCENT } from "@/lib/loyalty";
import { applyLowerGoal } from "@/lib/loyalty-server";
import { intField, moneyField } from "@/components/painel/schemas";
import { checked, formToObject, invalid, type ActionState } from "@/components/painel/action-state";

const schema = z
  .object({
    goal: intField({ min: LOYALTY_GOAL.min, max: LOYALTY_GOAL.max, label: "o número de compras" }),
    rewardPercent: intField({ min: LOYALTY_PERCENT.min, max: LOYALTY_PERCENT.max, label: "a porcentagem" }),
    maxDiscount: moneyField({ label: "o teto do desconto" }),
    minOrder: moneyField({ label: "o pedido mínimo" }),
  })
  .transform((v, ctx) => {
    if (v.goal == null) {
      ctx.addIssue({ code: "custom", path: ["goal"], message: `Escolha de ${LOYALTY_GOAL.min} a ${LOYALTY_GOAL.max} compras.` });
      return z.NEVER;
    }
    if (v.rewardPercent == null) {
      ctx.addIssue({
        code: "custom",
        path: ["rewardPercent"],
        message: `Escolha de ${LOYALTY_PERCENT.min}% a ${LOYALTY_PERCENT.max}%.`,
      });
      return z.NEVER;
    }
    return { ...v, goal: v.goal, rewardPercent: v.rewardPercent };
  });

export async function saveLoyalty(_: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireMerchant();
  const parsed = schema.safeParse(formToObject(fd));
  if (!parsed.success) return invalid(parsed.error);
  const enabled = checked(fd, "enabled");
  const v = parsed.data;

  await db.$transaction(async (tx) => {
    await tx.store.update({
      where: { id: store.id },
      data: {
        loyaltyEnabled: enabled,
        loyaltyGoal: v.goal,
        loyaltyRewardPercent: v.rewardPercent,
        loyaltyMaxDiscount: v.maxDiscount && v.maxDiscount > 0 ? v.maxDiscount : null,
        loyaltyMinOrder: v.minOrder && v.minOrder > 0 ? v.minOrder : null,
      },
    });
    if (v.goal < store.loyaltyGoal) await applyLowerGoal(tx, store.id, v.goal);
  });

  revalidatePath("/painel/fidelidade");
  revalidatePath(`/loja/${store.slug}`);
  const was = store.loyaltyEnabled;
  return {
    ok: true,
    message: enabled
      ? was
        ? "Cartão fidelidade atualizado. Os selos de quem já compra continuam valendo."
        : "Cartão fidelidade ligado! Ele já aparece na sua página."
      : "Cartão pausado. Os clientes não ganham selos novos, mas os prêmios já ganhos continuam valendo.",
  };
}
