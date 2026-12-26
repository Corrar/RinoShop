"use server";

import { revalidatePath } from "@/lib/public-cache";
import { z } from "zod";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { invalid, type ActionState } from "@/components/painel/action-state";
import { multilineText } from "@/components/painel/schemas";

const schema = z.object({
  reply: multilineText(600),
});

/** Responde (ou apaga a resposta, se vazio) uma avaliação da própria loja */
export async function replyReview(reviewId: string, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const { store } = await requireMerchant();
  const parsed = schema.safeParse({ reply: fd.get("reply") ?? "" });
  if (!parsed.success) return invalid(parsed.error);
  const review = await db.review.findFirst({ where: { id: reviewId, storeId: store.id } });
  if (!review) return { ok: false, message: "Avaliação não encontrada." };
  await db.review.update({ where: { id: review.id }, data: { reply: parsed.data.reply || null } });
  revalidatePath("/painel/avaliacoes");
  revalidatePath("/painel", "layout");
  revalidatePath(`/loja/${store.slug}`);
  return { ok: true, message: parsed.data.reply ? "Resposta publicada." : "Resposta removida." };
}
