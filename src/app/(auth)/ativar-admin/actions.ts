"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, getCurrentUser } from "@/lib/auth";
import { clientIp, rateLimit, waitText } from "@/lib/rate-limit";
import type { AuthState } from "../actions";

/**
 * Cria o PRIMEIRO administrador. Só funciona enquanto não existe admin ativo e só com o
 * código secreto ADMIN_SETUP_TOKEN, que fica nas variáveis do servidor (Vercel/Render). Assim,
 * cadastrar um e-mail antes do dono não dá acesso a nada. Depois do primeiro admin, novos
 * admins são nomeados em Admin → Usuários.
 */
const SETUP_TOKEN_MIN = 24;

export async function setupTokenConfigured() {
  return (process.env.ADMIN_SETUP_TOKEN?.trim().length ?? 0) >= SETUP_TOKEN_MIN;
}

const digest = (v: string) => createHash("sha256").update(v).digest();

export async function claimFirstAdmin(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const user = await getCurrentUser();
  if (!user) redirect("/entrar?next=/ativar-admin");

  const [byUser, byIp] = await Promise.all([
    rateLimit(`admin-setup:user:${user.id}`, 5, 15 * 60),
    rateLimit(`admin-setup:ip:${await clientIp()}`, 10, 15 * 60),
  ]);
  if (!byUser.ok || !byIp.ok)
    return { ok: false, message: `Muitas tentativas. Tente de novo ${waitText(Math.max(byUser.retryAfterSec, byIp.retryAfterSec))}.` };

  const expected = process.env.ADMIN_SETUP_TOKEN?.trim() ?? "";
  if (expected.length < SETUP_TOKEN_MIN)
    return { ok: false, message: "A ativação de admin não está configurada neste servidor (ADMIN_SETUP_TOKEN)." };

  const given = String(formData.get("token") ?? "").trim().slice(0, 200);
  if (!given || !timingSafeEqual(digest(given), digest(expected)))
    return { ok: false, message: "Código incorreto.", errors: { token: ["Confira o código nas variáveis do servidor."] } };

  // só o primeiro: a checagem e a promoção ficam na mesma transação
  const promoted = await db.$transaction(async (tx) => {
    const admins = await tx.user.count({ where: { role: "ADMIN", active: true } });
    if (admins > 0) return null;
    return tx.user.update({
      where: { id: user.id },
      data: { role: "ADMIN", sessionVersion: { increment: 1 } },
      select: { id: true, role: true, name: true, sessionVersion: true },
    });
  });
  if (!promoted) return { ok: false, message: "Este sistema já tem um administrador. Peça para ele te nomear em Admin → Usuários." };

  await createSession(promoted);
  redirect("/admin");
}
