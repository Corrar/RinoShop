"use server";

import { requireMerchant } from "@/lib/auth";
import { trackEvent } from "@/lib/analytics";

/** O lojista copiou ou mandou o link da loja: conta como "Divulgue sua loja" no checklist */
export async function markKitShared(how: "copy" | "whatsapp") {
  const { store } = await requireMerchant();
  await trackEvent(store.id, "KIT_SHARE", "DIRECT", how === "copy" ? "link" : "whatsapp");
}
