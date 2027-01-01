"use server";

import { after } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { clearTrouble, notifyTrouble, setTrouble } from "@/lib/courier/trouble";
import { isTroubleKey, TROUBLE_NOTE_MAX } from "@/lib/courier/trouble-text";
import { revalidatePath } from "@/lib/public-cache";
import { rateLimit, waitText } from "@/lib/rate-limit";

/** Problema da própria pessoa; null = já resolveu */
export async function troubleAction(kind: unknown, note: unknown): Promise<{ ok: boolean; message: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  if (kind !== null && !isTroubleKey(kind)) return { ok: false, message: "Escolha o que aconteceu." };
  const said = typeof note === "string" ? note.replace(/[\s\0]+/g, " ").trim().slice(0, TROUBLE_NOTE_MAX) : "";
  if (kind === "OTHER" && said.length < 3) return { ok: false, message: "Conte o que aconteceu." };
  const limit = await rateLimit(`rider-trouble:${user.id}`, 20, 10 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  if (kind === null) await clearTrouble(user.id);
  else {
    const stores = await setTrouble(user.id, kind, said);
    if (!stores) return { ok: false, message: "Não há pedido com você agora." };
    if (stores.length) after(() => notifyTrouble(user.id, stores));
  }
  revalidatePath("/painel", "layout");
  revalidatePath("/equipe", "layout");
  revalidatePath("/motoboy", "layout");
  return { ok: true, message: kind === null ? "Pronto. O aviso saiu da tela da loja." : "Avisamos a loja. Fale com ela para combinar." };
}
