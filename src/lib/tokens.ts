import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { siteUrl } from "./site";

/* ==========================================================================
   Links de uso único: INVITE (lojista cadastrado pelo admin cria a senha) e
   RESET (esqueci a senha). Só o hash vai para o banco; o token puro só existe
   no link entregue à pessoa.
   ========================================================================== */

export type AuthTokenType = "INVITE" | "RESET";
const TTL_HOURS: Record<AuthTokenType, number> = { INVITE: 7 * 24, RESET: 2 };

const hash = (raw: string) => createHash("sha256").update(raw).digest("hex");

/** Cria um link novo (invalida os anteriores do mesmo tipo) e devolve a URL completa */
export async function createAuthLink(userId: string, type: AuthTokenType) {
  const raw = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + TTL_HOURS[type] * 3_600_000);
  await db.$transaction([
    db.authToken.updateMany({ where: { userId, type, usedAt: null }, data: { usedAt: new Date() } }),
    db.authToken.create({ data: { userId, type, tokenHash: hash(raw), expiresAt } }),
  ]);
  return { url: `${siteUrl()}/redefinir-senha/${raw}`, expiresAt };
}

/** Token válido (não usado, não vencido, conta ativa) ou null */
export async function findAuthToken(raw: string) {
  if (typeof raw !== "string" || raw.length < 20 || raw.length > 100) return null;
  const t = await db.authToken.findUnique({
    where: { tokenHash: hash(raw) },
    include: { user: { select: { id: true, name: true, email: true, role: true, active: true } } },
  });
  if (!t || t.usedAt || t.expiresAt < new Date() || !t.user.active) return null;
  return t;
}

/**
 * Invalida os links pendentes da conta (convite e troca de senha). Usado quando a conta muda
 * de papel (um link mandado a um lojista não pode virar porta de entrada de um admin) e ao
 * derrubar as sessões.
 */
export async function revokeAuthLinks(userId: string) {
  await db.authToken.updateMany({ where: { userId, usedAt: null }, data: { usedAt: new Date() } });
}

/** Marca como usado (condicional: dois envios simultâneos não usam o mesmo link) */
export async function consumeAuthToken(id: string) {
  const res = await db.authToken.updateMany({ where: { id, usedAt: null }, data: { usedAt: new Date() } });
  return res.count === 1;
}
