"use server";

import { revalidatePath } from "@/lib/public-cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { WEAK_PASSWORD_MESSAGE, weakPassword } from "@/lib/password-strength";
import { createSession, PASSWORD_MAX, PASSWORD_MIN, requireMerchant, setPasswordAndRotateSession, verifyPassword } from "@/lib/auth";
import { phoneChangeRefusal } from "@/lib/account-phone";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { signOut } from "@/lib/sign-out";
import { db } from "@/lib/db";
import { formToObject, invalid, type ActionState } from "@/components/painel/action-state";
import { optionalPhone } from "@/components/painel/schemas";

const profileSchema = z.object({
  name: z.string().trim().min(1, "Informe seu nome.").min(2, "Nome muito curto.").max(80),
  phone: optionalPhone,
});

export async function updateProfile(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { user } = await requireMerchant();
  const parsed = profileSchema.safeParse(formToObject(fd));
  if (!parsed.success) return invalid(parsed.error);
  const refused = await phoneChangeRefusal(user, parsed.data.phone);
  if (refused) return { ok: false, message: refused, errors: { phone: [refused] } };
  const updated = await db.user.update({
    where: { id: user.id },
    data: { name: parsed.data.name, phone: parsed.data.phone },
  });
  // o nome também vai no token da sessão
  await createSession(updated);
  revalidatePath("/painel", "layout");
  return { ok: true, message: "Dados atualizados." };
}

const passwordSchema = z
  .object({
    current: z.string().min(1, "Informe sua senha atual."),
    password: z
      .string()
      .min(PASSWORD_MIN, `A nova senha precisa ter pelo menos ${PASSWORD_MIN} caracteres.`)
      .max(PASSWORD_MAX, `Use no máximo ${PASSWORD_MAX} caracteres.`)
      .refine((v) => !weakPassword(v), { message: WEAK_PASSWORD_MESSAGE }),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "As senhas não conferem." });

export async function changePassword(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { user } = await requireMerchant();
  const parsed = passwordSchema.safeParse(formToObject(fd));
  if (!parsed.success) return invalid(parsed.error);
  const limit = await rateLimit(`password:${user.id}`, 6, 15 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  const row = await db.user.findUnique({ where: { id: user.id }, select: { passwordHash: true, passwordSet: true } });
  if (row && !row.passwordSet)
    return { ok: false, message: "Sua conta entra com Google ou Apple. Para criar uma senha, use \"Esqueci a senha\" na tela de entrar." };
  if (!row || !(await verifyPassword(parsed.data.current, row.passwordHash)))
    return { ok: false, message: "Senha atual incorreta.", errors: { current: ["Senha atual incorreta."] } };
  await setPasswordAndRotateSession(user.id, parsed.data.password);
  return { ok: true, message: "Senha alterada. Outros aparelhos conectados foram desconectados." };
}

export async function logout() {
  await signOut();
  redirect("/");
}
