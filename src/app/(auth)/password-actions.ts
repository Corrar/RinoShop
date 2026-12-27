"use server";

import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { helloName } from "@/lib/first-name";
import { WEAK_PASSWORD_MESSAGE, weakPassword } from "@/lib/password-strength";
import { PASSWORD_MAX, PASSWORD_MIN, setPasswordAndRotateSession } from "@/lib/auth";
import { buttonEmail, emailEnabled, sendEmail } from "@/lib/email";
import { clientIp, rateLimit, waitText } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { consumeAuthToken, createAuthLink, findAuthToken } from "@/lib/tokens";
import { destination } from "./safe-next";
import type { AuthState } from "./actions";

const emailSchema = z.string().trim().toLowerCase().max(254).email("Informe um e-mail válido");

/** "Esqueci minha senha": manda o link por e-mail (resposta igual exista ou não a conta) */
export async function requestPasswordReset(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const raw = typeof fd.get("email") === "string" ? String(fd.get("email")).slice(0, 254) : "";
  const parsed = emailSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, errors: { email: ["Informe um e-mail válido"] }, values: { email: raw } };
  const email = parsed.data;
  const [byIp, byEmail] = await Promise.all([
    rateLimit(`reset:ip:${await clientIp()}`, 10, 60 * 60),
    rateLimit(`reset:email:${email}`, 3, 60 * 60),
  ]);
  if (!byIp.ok || !byEmail.ok)
    return { ok: false, message: `Muitos pedidos seguidos. Tente de novo ${waitText(Math.max(byIp.retryAfterSec, byEmail.retryAfterSec))}.`, values: { email } };

  if (!emailEnabled()) {
    const s = await getSettings();
    return {
      ok: false,
      message: s.supportPhone
        ? `Para trocar a senha, chame o suporte no WhatsApp ${s.supportPhone.replace(/^(\d{2})(\d{4,5})(\d{4})$/, "($1) $2-$3")}. Enviamos um link seguro por lá.`
        : "Para trocar a senha, fale com o suporte do app: eles enviam um link seguro para você.",
      values: { email },
    };
  }
  // link e e-mail saem depois da resposta: o tempo de resposta é o mesmo com ou sem conta
  // (senão, dava para descobrir quais e-mails têm conta medindo a demora)
  after(() => sendResetLink(email).catch((e) => console.error("[senha] link não enviado", e)));
  return {
    ok: true,
    message: "Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha. Confira a caixa de entrada e o spam.",
    values: { email },
  };
}

const resetSchema = z
  .object({
    token: z.string().min(20).max(100),
    password: z.string().min(PASSWORD_MIN, `Use pelo menos ${PASSWORD_MIN} caracteres`).max(PASSWORD_MAX, `Use no máximo ${PASSWORD_MAX} caracteres`)
      .refine((v) => !weakPassword(v), { message: WEAK_PASSWORD_MESSAGE }),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "As senhas não são iguais" });

/** Link de convite ou de troca de senha: define a senha e já entra na conta */
export async function resetPassword(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const parsed = resetSchema.safeParse({ token: fd.get("token"), password: fd.get("password"), confirm: fd.get("confirm") });
  if (!parsed.success) return { ok: false, message: "Confira os campos destacados.", errors: z.flattenError(parsed.error).fieldErrors };
  const limit = await rateLimit(`reset:use:${await clientIp()}`, 20, 60 * 60);
  if (!limit.ok) return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(limit.retryAfterSec)}.` };

  const token = await findAuthToken(parsed.data.token);
  if (!token || !(await consumeAuthToken(token.id)))
    return { ok: false, message: "Este link expirou ou já foi usado. Peça um novo." };
  await setPasswordAndRotateSession(token.userId, parsed.data.password);
  redirect(destination(token.user.role, token.type === "INVITE" && token.user.role === "MERCHANT" ? "/painel?bem-vindo=1" : null));
}

async function sendResetLink(email: string) {
  const user = await db.user.findUnique({ where: { email }, select: { id: true, name: true, active: true } });
  if (!user?.active) return;
  const { url } = await createAuthLink(user.id, "RESET");
  const s = await getSettings();
  const mail = buttonEmail({
    title: "Trocar sua senha",
    intro: `${helloName(user.name)} Recebemos um pedido para trocar a senha da sua conta no ${s.platformName}.`,
    button: "Criar nova senha",
    url,
    outro: "O link vale por 2 horas e só pode ser usado uma vez. Se não foi você, ignore este e-mail: sua senha continua a mesma.",
    eyebrow: "Sua conta",
    preheader: "Use o link para criar uma nova senha. Ele vale por 2 horas.",
    support: s.supportEmail,
  });
  await sendEmail(email, `Trocar sua senha · ${s.platformName}`, mail.html, mail.text);
}
