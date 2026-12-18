"use server";

import { requireMerchant } from "@/lib/auth";
import { recordKitShare } from "@/lib/queries/readiness";

/** O lojista copiou ou mandou o link da loja: conta como "Divulgue sua loja" no checklist */
export async function markKitShared(how: "copy" | "whatsapp") {
  const { store } = await requireMerchant();
  await recordKitShare(store.id, how === "copy" ? "link" : "whatsapp");
}
