import "server-only";
import { cache } from "react";
import { revokePush } from "./revoke";
import { forgetPushDevice } from "./push-device";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import bcrypt from "bcryptjs";
import { db } from "./db";
import type { Role } from "./constants";
import { SESSION_COOKIE, sessionCookieOptions, shouldRenew, signSession, verifySession } from "./session";

/** Senhas novas: 8 a 72 caracteres (o bcrypt ignora o que passa de 72 bytes). */
export { PASSWORD_MAX, PASSWORD_MIN } from "./password-strength";

export const hashPassword = (plain: string) => bcrypt.hash(plain, 10);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

export async function createSession(user: { id: string; role: string; name: string; sessionVersion?: number }) {
  const sv =
    user.sessionVersion ??
    (await db.user.findUnique({ where: { id: user.id }, select: { sessionVersion: true } }))?.sessionVersion ??
    0;
  const token = await signSession({ uid: user.id, role: user.role as Role, name: user.name, sv });
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions());
}

/**
 * Painel aberto por semanas sem trocar de página: a consulta dos pedidos renova a sessão que passou da
 * metade da validade (nas páginas, quem renova é o proxy). Sem isso o balcão parava de receber pedidos.
 */
export async function renewSession(user: { id: string; role: string; name: string; sessionVersion: number }) {
  if (shouldRenew((await getSession())?.iat)) await createSession(user);
}

export async function destroySession() {
  // os avisos (push) deste aparelho param junto com a sessão
  await forgetPushDevice();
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
    select: { id: true, name: true, email: true, phone: true, role: true, active: true, createdAt: true, sessionVersion: true, passwordSet: true, emailConfirmedAt: true },
  });
  if (!user || !user.active) return null;
  // sessão emitida antes de troca de senha / desativação / rebaixamento não vale mais
  if ((session.sv ?? 0) !== user.sessionVersion) return null;
  return user;
});

/**
 * Troca a senha, derruba as sessões em outros aparelhos e renova a sessão deste. Os links
 * pendentes (convite e troca de senha) também caem: um convite antigo, que vale 7 dias e pode
 * ter sido repassado, trocaria a senha de novo e tomaria a conta.
 */
export async function setPasswordAndRotateSession(userId: string, plain: string) {
  const passwordHash = await hashPassword(plain);
  const [updated] = await db.$transaction([
    db.user.update({
      where: { id: userId },
      data: { passwordHash, passwordSet: true, sessionVersion: { increment: 1 } },
      select: { id: true, role: true, name: true, sessionVersion: true },
    }),
    db.authToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } }),
  ]);
  // avisos (push) dos outros aparelhos também param; este se inscreve de novo ao abrir o painel
  await revokePush(userId);
  await createSession(updated);
}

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
    where: { ownerId: user.id, deletedAt: null },
    orderBy: { createdAt: "asc" },
    include: { category: true, subscription: { include: { plan: true } } },
  });
  if (!store) redirect("/cadastro/empresa");
  return { user, store };
}
