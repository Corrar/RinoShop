"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession, getCurrentUser, hashPassword, verifyPassword } from "@/lib/auth";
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
    next: z.string().min(6, "A nova senha precisa ter pelo menos 6 caracteres").max(100),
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
  const row = await db.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
  if (!row || !(await verifyPassword(parsed.data.current, row.passwordHash))) {
    return { ok: false, message: "Senha atual incorreta.", errors: { current: ["Senha atual incorreta"] } };
  }
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(parsed.data.next) } });
  return { ok: true, message: "Senha alterada." };
}
