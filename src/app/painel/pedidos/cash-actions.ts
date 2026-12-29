"use server";

import { after } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/lib/auth";
import { CASH_MAX_CENTS } from "@/lib/courier/cash-text";
import { CashError, answerCash, collectCash } from "@/lib/courier/rides";
import { db } from "@/lib/db";
import { revalidatePath } from "@/lib/public-cache";
import { notifyCashAnswer } from "@/lib/push";
import { worksAtDesk } from "@/lib/staff";

/* Dinheiro das entregas, do lado da loja: dono ou atendente, conferido no banco pela loja da linha */

type Answer = { ok: boolean; message: string };
const NO_ACCESS: Answer = { ok: false, message: "Você não tem acesso a esta loja. Entre de novo na sua conta." };
const id = z.string().regex(/^[\w-]{8,40}$/);

async function run(storeId: string | undefined, work: (userId: string, storeId: string) => Promise<string>): Promise<Answer> {
  const user = await getCurrentUser();
  if (!user || !storeId || !(await worksAtDesk(user.id, storeId))) return NO_ACCESS;
  try {
    const message = await work(user.id, storeId);
    revalidatePath("/painel", "layout");
    revalidatePath("/equipe", "layout");
    revalidatePath("/motoboy", "layout");
    return { ok: true, message };
  } catch (e) {
    if (e instanceof CashError) return { ok: false, message: e.message };
    throw e;
  }
}

/** `counted` null = está certo; em centavos = contou outro valor */
export async function answerCashAction(raw: unknown): Promise<Answer> {
  const p = z.object({ dropId: id, counted: z.number().int().min(0).max(CASH_MAX_CENTS).nullable() }).safeParse(raw);
  if (!p.success) return { ok: false, message: "Confira o valor contado." };
  const { dropId, counted } = p.data;
  const d = await db.cashDrop.findUnique({ where: { id: dropId }, select: { cents: true, staff: { select: { storeId: true } } } });
  return run(d?.staff.storeId, async (userId, storeId) => {
    const { changed } = await answerCash(storeId, dropId, userId, counted);
    if (changed) after(() => notifyCashAnswer(dropId));
    return counted === null || counted === d?.cents ? "Dinheiro conferido." : "Anotado. Quem entrega vai ver o valor que você contou.";
  });
}

/** Recebeu na mão, sem a pessoa marcar antes. `cents`: o valor que estava na tela */
export async function collectCashAction(raw: unknown): Promise<Answer> {
  const p = z.object({ staffId: id, cents: z.number().int().min(1).max(CASH_MAX_CENTS) }).safeParse(raw);
  if (!p.success) return { ok: false, message: "Confira o valor." };
  const s = await db.storeStaff.findUnique({ where: { id: p.data.staffId }, select: { storeId: true } });
  return run(s?.storeId, async (userId, storeId) => {
    const drop = await collectCash(storeId, p.data.staffId, userId, p.data.cents);
    after(() => notifyCashAnswer(drop.id));
    return "Dinheiro recebido.";
  });
}
