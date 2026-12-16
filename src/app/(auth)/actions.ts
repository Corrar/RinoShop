"use server";

import { revokeAllSessions } from "@/lib/revoke";
import { SIGNUP_EMAIL_HINT, SIGNUP_EMAIL_UNAVAILABLE } from "@/lib/auth-messages";
import { redirect } from "next/navigation";
import { termsAccepted } from "@/lib/legal";
import { z } from "zod";
import { db } from "@/lib/db";
import { createSession, destroySession, getCurrentUser, hashPassword, PASSWORD_MAX, PASSWORD_MIN, verifyPassword } from "@/lib/auth";
import { onlyDigits } from "@/lib/utils";
import { clientIp, rateLimit, resetRateLimit, waitText } from "@/lib/rate-limit";
import { destination, safeNext } from "./safe-next";

/** values: o que a pessoa digitou (menos a senha), pra o formulário não voltar vazio depois de um erro */
export type AuthState = {
  ok: boolean;
  message?: string;
  errors?: Record<string, string[]>;
  values?: Record<string, string>;
} | null;

const text = (v: FormDataEntryValue | null) => (typeof v === "string" ? v.slice(0, 200) : "");

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().max(254, "E-mail longo demais").email("Informe um e-mail válido"),
  password: z.string().min(1, "Informe sua senha").max(200, "Senha longa demais"),
});

/** hash válido de uma senha aleatória: compara mesmo quando o e-mail não existe (tempo constante) */
const DUMMY_HASH = "$2b$10$CwTycUXWue0Thq9StjUM0uJ8.tGNQqSr8kX7vH8Q1gM9yP3r5lZ5e";

export async function login(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const values = { email: text(formData.get("email")) };
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) {
    return { ok: false, message: "Confira os campos destacados.", errors: z.flattenError(parsed.error).fieldErrors, values };
  }
  const ip = await clientIp();
  // limite apertado por e-mail + IP (quem erra a senha) e folgado só por e-mail (ataque
  // distribuído): errar de propósito de outro lugar não tranca o dono da conta
  const emailKey = `login:email:${parsed.data.email}:${ip}`;
  const globalKey = `login:email:${parsed.data.email}`;
  const [byIp, byEmail, byAccount] = await Promise.all([
    rateLimit(`login:ip:${ip}`, 50, 15 * 60),
    rateLimit(emailKey, 8, 15 * 60),
    rateLimit(globalKey, 60, 15 * 60),
  ]);
  if (!byIp.ok || !byEmail.ok || !byAccount.ok) {
    const wait = Math.max(
      byIp.ok ? 0 : byIp.retryAfterSec,
      byEmail.ok ? 0 : byEmail.retryAfterSec,
      byAccount.ok ? 0 : byAccount.retryAfterSec,
    );
    return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(wait)}.`, values };
  }
  const user = await db.user.findUnique({ where: { email: parsed.data.email } });
  const valid = await verifyPassword(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) return { ok: false, message: "E-mail ou senha incorretos.", values };
  await Promise.all([resetRateLimit(emailKey), resetRateLimit(globalKey)]);
  if (!user.active) return { ok: false, message: "Esta conta está desativada. Fale com o suporte.", values };

  await createSession(user);
  redirect(destination(user.role, safeNext(formData.get("next"))));
}

const signupSchema = z.object({
  name: z.string().trim().min(1, "Informe seu nome").min(2, "Nome muito curto").max(80),
  email: z.string().trim().toLowerCase().max(254, "E-mail longo demais").email("Informe um e-mail válido"),
  phone: z
    .string()
    .trim()
    .transform((v) => onlyDigits(v))
    .refine((v) => v === "" || (v.length >= 10 && v.length <= 13), "Telefone inválido (use DDD + número)"),
  password: z
    .string()
    .min(PASSWORD_MIN, `A senha precisa ter pelo menos ${PASSWORD_MIN} caracteres`)
    .max(PASSWORD_MAX, `Use no máximo ${PASSWORD_MAX} caracteres`),
});

export async function signup(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const values = { name: text(formData.get("name")), email: text(formData.get("email")), phone: text(formData.get("phone")) };
  const parsed = signupSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    phone: formData.get("phone") ?? "",
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { ok: false, message: "Confira os campos destacados.", errors: z.flattenError(parsed.error).fieldErrors, values };
  }
  const { name, email, phone, password } = parsed.data;
  const limit = await rateLimit(`signup:ip:${await clientIp()}`, 10, 60 * 60);
  if (!limit.ok) return { ok: false, message: `Muitos cadastros seguidos. Tente de novo ${waitText(limit.retryAfterSec)}.`, values };
  // mensagem neutra: não confirma para quem digita que este e-mail tem conta no Vitraa
  const exists = await db.user.findUnique({ where: { email }, select: { id: true } });
  if (exists) {
    return { ok: false, message: SIGNUP_EMAIL_UNAVAILABLE, errors: { email: [SIGNUP_EMAIL_HINT] }, values };
  }
  let user;
  try {
    user = await db.user.create({
      data: { name, email, phone: phone || null, passwordHash: await hashPassword(password), role: "CUSTOMER", ...termsAccepted() },
    });
  } catch (e) {
    // dois envios ao mesmo tempo: o segundo bate no índice único do e-mail
    if ((e as { code?: string }).code === "P2002") {
      return { ok: false, message: SIGNUP_EMAIL_UNAVAILABLE, errors: { email: [SIGNUP_EMAIL_HINT] }, values };
    }
    throw e;
  }
  await createSession(user);
  redirect(safeNext(formData.get("next")) ?? "/");
}

export async function logout() {
  await destroySession();
  redirect("/");
}

/** Celular perdido ou emprestado: derruba a sessão em todos os aparelhos (inclusive este) */
export async function logoutEverywhere() {
  const user = await getCurrentUser();
  // também corta os avisos no aparelho perdido
  if (user) await revokeAllSessions(user.id);
  await destroySession();
  redirect("/entrar");
}
