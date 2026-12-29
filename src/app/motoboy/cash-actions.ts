"use server";

import { after } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { CASH_MAX_CENTS } from "@/lib/courier/cash-text";
import { myEmergencyContact } from "@/lib/courier/deal";
import { CashError, handCash, undoCash } from "@/lib/courier/rides";
import { revalidatePath } from "@/lib/public-cache";
import { notifyCashSaid } from "@/lib/push";
import { rateLimit, waitText } from "@/lib/rate-limit";

/* Dinheiro das entregas, do lado de quem entrega. De quem é cada linha o serviço confere no banco */

type Answer = { ok: boolean; message: string };
const OUT: Answer = { ok: false, message: "Sua sessão expirou. Entre de novo." };
const id = z.string().regex(/^[\w-]{8,40}$/);

async function run(work: (userId: string) => Promise<string>): Promise<Answer> {
  const user = await getCurrentUser();
  if (!user) return OUT;
  const limit = await rateLimit(`cash:${user.id}`, 40, 10 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  try {
    const message = await work(user.id);
    revalidatePath("/painel", "layout");
    revalidatePath("/equipe", "layout");
    revalidatePath("/motoboy", "layout");
    return { ok: true, message };
  } catch (e) {
    if (e instanceof CashError) return { ok: false, message: e.message };
    throw e;
  }
}

/** `cents`: o valor que estava na tela */
export async function handCashAction(raw: unknown): Promise<Answer> {
  const p = z.object({ staffId: id, cents: z.number().int().min(1).max(CASH_MAX_CENTS) }).safeParse(raw);
  if (!p.success) return { ok: false, message: "Confira o valor." };
  return run(async (userId) => {
    const drop = await handCash(userId, p.data.staffId, p.data.cents);
    after(() => notifyCashSaid(drop.id));
    return "Marcado. Falta a loja conferir.";
  });
}

export async function undoCashAction(dropId: unknown): Promise<Answer> {
  const p = id.safeParse(dropId);
  if (!p.success) return { ok: false, message: "Acerto inválido." };
  return run(async (userId) => (await undoCash(userId, p.data), "Desfeito. O dinheiro voltou para a sua conta com a loja."));
}

/** O contato de emergência da própria pessoa, só quando ela abre a janela de emergência. null = não informou */
export async function emergencyContactAction(): Promise<{ name: string; phone: string } | null> {
  const user = await getCurrentUser();
  return user && myEmergencyContact(user.id);
}
