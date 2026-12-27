"use server";

import { revalidatePath } from "@/lib/public-cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { redirect } from "next/navigation";
import { eraseAccount } from "@/lib/account-deletion";
import { afterErase } from "@/lib/account-deletion-after";
import { WEAK_PASSWORD_MESSAGE, weakPassword } from "@/lib/password-strength";
import { createSession, destroySession, getCurrentUser, PASSWORD_MAX, PASSWORD_MIN, setPasswordAndRotateSession, verifyPassword } from "@/lib/auth";
import { phoneChangeRefusal } from "@/lib/account-phone";
import { rateLimit, waitText } from "@/lib/rate-limit";
import { phoneDigits } from "@/lib/utils";

export type ProfileState = { ok: boolean; message?: string; errors?: Record<string, string[]> } | null;

const accountSchema = z.object({
  name: z.string().trim().min(1, "Informe seu nome").min(2, "Nome muito curto").max(80, "Nome muito longo"),
  phone: z
    .string()
    .trim()
    .transform((v) => phoneDigits(v))
    .refine((v) => v === "" || (v.length >= 10 && v.length <= 11), "Telefone inválido (use DDD + número)"),
});

/** Atualiza nome e WhatsApp do usuário logado (o e-mail não muda por aqui) */
export async function updateAccount(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  const parsed = accountSchema.safeParse({ name: formData.get("name"), phone: formData.get("phone") ?? "" });
  if (!parsed.success) {
    return { ok: false, message: "Confira os campos destacados.", errors: z.flattenError(parsed.error).fieldErrors };
  }
  const refused = await phoneChangeRefusal(user, parsed.data.phone);
  if (refused) return { ok: false, message: refused, errors: { phone: [refused] } };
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
      .max(PASSWORD_MAX, `Use no máximo ${PASSWORD_MAX} caracteres`)
      .refine((v) => !weakPassword(v), { message: WEAK_PASSWORD_MESSAGE }),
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
  const row = await db.user.findUnique({ where: { id: user.id }, select: { passwordHash: true, passwordSet: true } });
  if (row && !row.passwordSet) return { ok: false, message: "Sua conta entra com Google ou Apple. Para criar uma senha, use o link que enviamos por e-mail." };
  if (!row || !(await verifyPassword(parsed.data.current, row.passwordHash))) {
    return { ok: false, message: "Senha atual incorreta.", errors: { current: ["Senha atual incorreta"] } };
  }
  await setPasswordAndRotateSession(user.id, parsed.data.next);
  return { ok: true, message: "Senha alterada. Outros aparelhos conectados foram desconectados." };
}

/**
 * LGPD e Play Store: a pessoa apaga a própria conta (cliente ou lojista). O que sai e o que
 * fica está em eraseAccount. Lojista: a loja é fechada junto. Admin não se apaga por aqui.
 */
export async function deleteAccount(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  if (user.role === "ADMIN") {
    return { ok: false, message: "Conta de administrador não pode ser excluída por aqui. Peça a outro admin para desativá-la." };
  }
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "").trim().toUpperCase();
  if (confirm !== "EXCLUIR") {
    return { ok: false, message: "Confira os campos destacados.", errors: { confirm: ["Digite EXCLUIR para confirmar"] } };
  }

  const limit = await rateLimit(`delete-account:${user.id}`, 5, 15 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };
  const row = await db.user.findUnique({ where: { id: user.id }, select: { passwordHash: true, passwordSet: true } });
  if (!row) return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  // conta só com Google/Apple não tem senha: a sessão e o "EXCLUIR" bastam
  if (row.passwordSet && !password) return { ok: false, message: "Confira os campos destacados.", errors: { password: ["Informe sua senha"] } };
  if (row.passwordSet && !(await verifyPassword(password, row.passwordHash))) {
    return { ok: false, message: "Senha incorreta.", errors: { password: ["Senha incorreta"] } };
  }

  const endpoint = String(formData.get("endpoint") ?? "");
  const res = await eraseAccount(user.id, { endpoint: endpoint && endpoint.length <= 1000 ? endpoint : undefined });
  if (!res.ok) return { ok: false, message: res.message };
  afterErase(res);
  await destroySession();
  console.log(
    JSON.stringify({ event: "account_deleted", role: user.role, mode: res.mode, orders: res.anonymizedOrders.length, stores: res.closedStores.length, reviews: res.reviews }),
  );
  revalidatePath("/", "layout");
  redirect("/?conta=excluida");
}
