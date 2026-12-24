"use server";

import { requireMerchant } from "@/lib/auth";
import { recordKitShare } from "@/lib/queries/readiness";
import { rateLimit } from "@/lib/rate-limit";
import { revalidatePath } from "@/lib/public-cache";
import { rotateReviewCode } from "@/lib/visit-review";

/** O lojista copiou ou mandou o link da loja, ou imprimiu um cartaz: conta como "Divulgue sua loja" no checklist */
export async function markKitShared(how: "copy" | "whatsapp" | "print") {
  const { store } = await requireMerchant();
  await recordKitShare(store.id, how === "copy" ? "link" : how === "print" ? "impresso" : "whatsapp");
}

/** Troca o código do QR de avaliação: os cartazes já impressos param de valer */
export async function renewReviewCode(): Promise<{ ok: boolean; message: string }> {
  const { store } = await requireMerchant();
  if (!(await rateLimit(`review-code:${store.id}`, 10, 60 * 60)).ok) return { ok: false, message: "Muitas trocas em pouco tempo. Tente daqui a uma hora." };
  await rotateReviewCode(store.id);
  revalidatePath("/painel/divulgar");
  return { ok: true, message: "Código novo criado. Imprima o cartaz de novo e jogue fora o antigo." };
}
