"use server";

import { getCurrentUser } from "@/lib/auth";
import { setBreak } from "@/lib/courier/break";
import { isBreakKey } from "@/lib/courier/break-text";
import { revalidatePath } from "@/lib/public-cache";
import { rateLimit, waitText } from "@/lib/rate-limit";

/** Pausa da própria pessoa; null = voltou */
export async function breakAction(key: unknown): Promise<{ ok: boolean; message: string }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  if (key !== null && !isBreakKey(key)) return { ok: false, message: "Escolha quanto tempo." };
  const limit = await rateLimit(`rider-break:${user.id}`, 30, 10 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  if (!(await setBreak(user.id, key))) return { ok: false, message: "Você não está na equipe de nenhuma loja agora." };
  revalidatePath("/painel", "layout");
  revalidatePath("/equipe", "layout");
  revalidatePath("/motoboy", "layout");
  return { ok: true, message: key ? "Pausa marcada. A loja vê que você parou." : "Você voltou da pausa." };
}
