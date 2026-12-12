"use server";

import { revalidatePath } from "@/lib/public-cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession, getCurrentUser, PASSWORD_MAX, PASSWORD_MIN, setPasswordAndRotateSession, verifyPassword } from "@/lib/auth";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { onlyDigits } from "@/lib/utils";

export type ProfileState = { ok: boolean; message?: string; errors?: Record<string, string[]> } | null;

const accountSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome").max(80, "Nome muito longo"),
  phone: z
    .string()
    .trim()
    .transform((v) => onlyDigits(v))
    .refine((v) => v === "" || (v.length >= 10 && v.length <= 13), "Telefone inválido (use DDD + número)"),
});

/** Atualiza nome e WhatsApp do usuário logado (o e-mail não muda por aqui) */
export async function updateAccount(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  const parsed = accountSchema.safeParse({ name: formData.get("name"), phone: formData.get("phone") ?? "" });
  if (!parsed.success) {
    return { ok: false, message: "Confira os campos destacados.", errors: z.flattenError(parsed.error).fieldErrors };
  }
  const updated = await db.user.update({
    where: { id: user.id },
    data: { name: parsed.data.name, phone: parsed.data.phone || null },
    select: { id: true, name: true, role: true },
  });
  // o nome também vai no token da sessão (cabeçalho, saudação)
  if (updated.name !== user.name) await createSession(updated);
  revalidatePath("/", "layout");
  return { ok: true, message: "Dados atualizados." };
}

const passwordSchema = z
  .object({
    current: z.string().min(1, "Informe sua senha atual"),
    next: z
      .string()
      .min(PASSWORD_MIN, `A nova senha precisa ter pelo menos ${PASSWORD_MIN} caracteres`)
      .max(PASSWORD_MAX, `Use no máximo ${PASSWORD_MAX} caracteres`),
    confirm: z.string(),
  })
  .refine((d) => d.next === d.confirm, { path: ["confirm"], message: "As senhas não conferem" });

/** Troca a senha do usuário logado (exige a senha atual) */
export async function changePassword(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  const parsed = passwordSchema.safeParse({
    current: formData.get("current"),
    next: formData.get("next"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) {
    return { ok: false, message: "Confira os campos destacados.", errors: z.flattenError(parsed.error).fieldErrors };
  }
  const limit = await rateLimit(`password:${user.id}`, 6, 15 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  const row = await db.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
  if (!row || !(await verifyPassword(parsed.data.current, row.passwordHash))) {
    return { ok: false, message: "Senha atual incorreta.", errors: { current: ["Senha atual incorreta"] } };
  }
  await setPasswordAndRotateSession(user.id, parsed.data.next);
  return { ok: true, message: "Senha alterada. Outros aparelhos conectados foram desconectados." };
}
