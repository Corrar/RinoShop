import "server-only";
import { termsAccepted } from "@/lib/legal";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { hashPassword } from "./auth";
import { sealToken, type OAuthProfile } from "./oauth";

export type SocialLoginResult =
  | { ok: true; user: { id: string; role: string; name: string; sessionVersion: number }; created: boolean }
  | { ok: false; reason: "no_email" | "inactive" | "unverified" };

const PROVIDER_KEY = { google: "GOOGLE", apple: "APPLE" } as const;

/**
 * Acha (ou cria) a conta de quem entrou com Google/Apple:
 * 1. conta externa já ligada → entra nela;
 * 2. e-mail confirmado pelo provedor igual ao de uma conta → liga e entra (quem
 *    controla o e-mail já poderia trocar a senha pelo "Esqueci a senha");
 * 3. senão, cria uma conta de cliente sem senha (dá para criar uma depois).
 */
export async function loginWithProfile(profile: OAuthProfile): Promise<SocialLoginResult> {
  const provider = PROVIDER_KEY[profile.provider];
  const sealed = profile.refreshToken ? sealToken(profile.refreshToken) : undefined;
  const select = { id: true, role: true, name: true, sessionVersion: true, active: true } as const;

  const linked = await db.oAuthAccount.findUnique({
    where: { provider_subject: { provider, subject: profile.subject } },
    select: { id: true, user: { select } },
  });
  if (linked) {
    if (!linked.user.active) return { ok: false, reason: "inactive" };
    await db.oAuthAccount.update({
      where: { id: linked.id },
      data: { lastUsedAt: new Date(), ...(sealed ? { refreshToken: sealed } : {}), ...(profile.email ? { email: profile.email } : {}) },
    });
    return { ok: true, user: linked.user, created: false };
  }

  if (!profile.email) return { ok: false, reason: "no_email" };
  if (!profile.emailVerified) return { ok: false, reason: "unverified" };

  const existing = await db.user.findUnique({ where: { email: profile.email }, select });
  if (existing) {
    if (!existing.active) return { ok: false, reason: "inactive" };
    await db.oAuthAccount.create({
      data: { userId: existing.id, provider, subject: profile.subject, email: profile.email, refreshToken: sealed ?? null },
    });
    return { ok: true, user: existing, created: false };
  }

  const fallbackName = profile.email.split("@")[0]?.replace(/[._-]+/g, " ").trim() || "Cliente";
  try {
    const user = await db.user.create({
      data: {
        name: profile.name || fallbackName,
        email: profile.email,
        // senha aleatória que ninguém conhece: entrar com senha só depois de criar uma
        passwordHash: await hashPassword(randomBytes(24).toString("base64url")),
        passwordSet: false,
        role: "CUSTOMER",
        // a tela de entrar com Google/Apple avisa que continuar é concordar com os termos
        ...termsAccepted(),
        oauthAccounts: { create: { provider, subject: profile.subject, email: profile.email, refreshToken: sealed ?? null } },
      },
      select,
    });
    return { ok: true, user, created: true };
  } catch (e) {
    // dois retornos ao mesmo tempo: o outro criou; entra nele
    if ((e as { code?: string }).code === "P2002") {
      const again = await db.oAuthAccount.findUnique({
        where: { provider_subject: { provider, subject: profile.subject } },
        select: { user: { select } },
      });
      if (again?.user.active) return { ok: true, user: again.user, created: false };
    }
    throw e;
  }
}
