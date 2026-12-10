"use client";

import { copyText } from "@/components/site/copy-code-button";
import { track } from "@/components/site/track";

export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

/**
 * Compartilha um link pela folha nativa do celular (WhatsApp, Instagram…) ou,
 * sem ela (desktop), copia o endereço. Conta o compartilhamento para a loja.
 */
export async function shareLink({
  storeId,
  productId,
  title,
  text,
  path,
}: {
  storeId: string;
  productId?: string;
  title: string;
  text: string;
  /** caminho do site, ex.: /loja/burguer-do-ze?produto=abc */
  path: string;
}): Promise<ShareResult> {
  const url = `${window.location.origin}${path}`;
  let result: ShareResult = "failed";
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      result = "shared";
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return "cancelled";
    }
  }
  if (result === "failed") result = (await copyText(url)) ? "copied" : "failed";
  if (result !== "failed") track({ storeId, type: "SHARE", refId: productId ?? null });
  return result;
}
