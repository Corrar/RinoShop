"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSession, destroySession, hashPassword, requireMerchant, verifyPassword } from "@/lib/auth";
import { db } from "@/lib/db";
import { formToObject, invalid, type ActionState } from "@/components/painel/action-state";
import { optionalPhone } from "@/components/painel/schemas";

const profileSchema = z.object({
  name: z.string().trim().min(2, "Informe seu nome.").max(80),
  phone: optionalPhone,
});

export async function updateProfile(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { user } = await requireMerchant();
  const parsed = profileSchema.safeParse(formToObject(fd));
  if (!parsed.success) return invalid(parsed.error);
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
    password: z.string().min(8, "A nova senha precisa ter pelo menos 8 caracteres.").max(100),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "As senhas não conferem." });

export async function changePassword(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { user } = await requireMerchant();
  const parsed = passwordSchema.safeParse(formToObject(fd));
  if (!parsed.success) return invalid(parsed.error);
  const row = await db.user.findUnique({ where: { id: user.id }, select: { passwordHash: true } });
  if (!row || !(await verifyPassword(parsed.data.current, row.passwordHash)))
    return { ok: false, message: "Senha atual incorreta.", errors: { current: ["Senha atual incorreta."] } };
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(parsed.data.password) } });
  return { ok: true, message: "Senha alterada com sucesso." };
}

export async function logout() {
  await destroySession();
  redirect("/");
}
