import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { db } from "./db";
import type { Role } from "./constants";
import { SESSION_COOKIE, SESSION_DAYS, signSession, verifySession } from "./session";

/**
 * E-mails que viram ADMIN automaticamente ao se cadastrar ou entrar
 * (variável ADMIN_EMAILS, separados por vírgula). Evita senha de admin fixa em produção.
 */
export function isBootstrapAdmin(email: string) {
  const list = (process.env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

export const hashPassword = (plain: string) => bcrypt.hash(plain, 10);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

export async function createSession(user: { id: string; role: string; name: string }) {
  const token = await signSession({ uid: user.id, role: user.role as Role, name: user.name });
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function destroySession() {
  (await cookies()).delete(SESSION_COOKIE);
}

export const getSession = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return verifySession(token);
});

/** Usuário logado (do banco) ou null */
export const getCurrentUser = cache(async () => {
  const session = await getSession();
  if (!session) return null;
  const user = await db.user.findUnique({
    where: { id: session.uid },
    select: { id: true, name: true, email: true, phone: true, role: true, active: true, createdAt: true },
  });
  if (!user || !user.active) return null;
  return user;
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

/** Exige login (e opcionalmente um papel). Redireciona se não atender. */
export async function requireUser(roles?: Role[], next?: string) {
  const user = await getCurrentUser();
  if (!user) redirect(`/entrar${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  if (roles && !roles.includes(user.role as Role)) redirect("/");
  return user;
}

export const requireAdmin = () => requireUser(["ADMIN"], "/admin");

/** Empresário logado + a loja dele (a primeira; o modelo permite várias). */
export async function requireMerchant() {
  const user = await requireUser(["MERCHANT", "ADMIN"], "/painel");
  const store = await db.store.findFirst({
    where: { ownerId: user.id },
    orderBy: { createdAt: "asc" },
    include: { category: true, subscription: { include: { plan: true } } },
  });
  if (!store) redirect("/cadastro/empresa");
  return { user, store };
}
