"use server";

import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { money } from "@/lib/format";
import { revalidatePath } from "@/lib/public-cache";
import { checked, formToObject, invalid, type ActionState } from "@/components/painel/action-state";
import { intField, moneyField } from "@/components/painel/schemas";

const schema = z
  .object({
    type: z.enum(["PERCENT", "FIXED"], { error: "Escolha o tipo de desconto." }),
    percent: intField({ min: 1, max: 100, label: "a porcentagem" }),
    amount: moneyField({ label: "o desconto", min: 1 }),
    minOrder: moneyField({ label: "o pedido mínimo" }),
  })
  .superRefine((v, ctx) => {
    if (v.type === "PERCENT" && !v.percent) ctx.addIssue({ code: "custom", path: ["percent"], message: "Informe a porcentagem (ex.: 10)." });
    if (v.type === "FIXED" && !v.amount) ctx.addIssue({ code: "custom", path: ["amount"], message: "Informe o desconto (ex.: 5,00)." });
    // desconto em reais sem mínimo deixaria o pedido sair de graça
    if (v.type === "FIXED" && v.amount && (v.minOrder ?? 0) <= v.amount)
      ctx.addIssue({ code: "custom", path: ["minOrder"], message: `Com desconto em reais, use um pedido mínimo maior que ${money(v.amount)}.` });
  });

export async function saveReferralSettings(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireMerchant();
  const p = schema.safeParse(formToObject(fd));
  if (!p.success) return invalid(p.error);
  const v = p.data;
  const enabled = checked(fd, "enabled");
  await db.store.update({
    where: { id: store.id },
    data: {
      referralEnabled: enabled,
      referralType: v.type,
      referralValue: v.type === "PERCENT" ? v.percent! : v.amount!,
      referralMinOrder: v.minOrder || null,
    },
  });
  revalidatePath("/painel/cupons");
  revalidatePath(`/loja/${store.slug}`);
  return { ok: true, message: enabled ? "Salvo. Seus clientes já podem indicar amigos." : "Salvo. A indicação está desligada." };
}
