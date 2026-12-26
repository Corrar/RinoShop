import "server-only";
import { termsAccepted } from "@/lib/legal";
import { randomBytes } from "node:crypto";
import { db } from "./db";
import { hashPassword } from "./auth";
import { sendEmail } from "./email";
import { sealToken, type AppleEvent, type OAuthProfile, type Provider } from "./oauth";
import { passwordOffEmail } from "./password-off-email";
import { revokeAllSessions } from "./revoke";
import { getSettings } from "./settings";
import { siteUrl } from "./site";

/** passwordTurnedOff: a senha antiga foi desligada agora, e a pessoa precisa ficar sabendo */
export type SocialLoginResult =
  | { ok: true; user: { id: string; role: string; name: string; sessionVersion: number }; created: boolean; passwordTurnedOff?: boolean }
  | { ok: false; reason: "no_email" | "inactive" | "unverified" };

/** Só a partir daqui toda primeira ligação desliga a senha antiga: numa mais velha, a senha pode ser a de antes */
const LINK_PROVES_EMAIL = new Date("2026-12-17T00:00:00Z");
const PROVIDER_KEY = { google: "GOOGLE", apple: "APPLE" } as const;

/**
 * Acha (ou cria) a conta de quem entrou com Google/Apple:
 * 1. conta externa já ligada → entra nela;
 * 2. e-mail confirmado pelo provedor igual ao de uma conta → liga e entra (quem
 *    controla o e-mail já poderia trocar a senha pelo "Esqueci a senha"); a senha
 *    antiga, que nunca provou o e-mail, é desligada (se outro provedor já provou, ela fica);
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

  const existing = await db.user.findUnique({ where: { email: profile.email }, select: { ...select, passwordSet: true, oauthAccounts: { where: { createdAt: { gte: LINK_PROVES_EMAIL } }, select: { id: true }, take: 1 } } });
  if (existing) {
    if (!existing.active) return { ok: false, reason: "inactive" };
    const { passwordSet, oauthAccounts, ...user } = existing;
    // O cadastro com senha não confirma o e-mail: alguém pode ter criado a conta antes
    // com o e-mail da vítima e uma senha só dele. Quem prova ser dono do e-mail (Google ou
    // Apple) assume a conta: a senha antiga é desligada e as outras sessões caem.
    // Para voltar a usar senha, basta o "Esqueci a senha".
    // Já ligada a outro provedor: o e-mail foi provado naquela vez, e a senha de agora veio depois, do dono.
    const turnOff = passwordSet && oauthAccounts.length === 0;
    const linked = await db.$transaction(async (tx) => {
      await tx.oAuthAccount.create({
        data: { userId: user.id, provider, subject: profile.subject, email: profile.email, refreshToken: sealed ?? null },
      });
      if (!turnOff) return user;
      // os avisos no aparelho e os links de senha de quem criou a conta antes também não valem
      // mais (o acompanhamento de pedido fica: quase sempre é a mesma pessoa, que tinha senha)
      await tx.pushSubscription.deleteMany({ where: { userId: user.id } });
      await tx.authToken.updateMany({ where: { userId: user.id, usedAt: null }, data: { usedAt: new Date() } });
      return tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash: await hashPassword(randomBytes(24).toString("base64url")),
          passwordSet: false,
          sessionVersion: { increment: 1 },
        },
        select,
      });
    });
    return { ok: true, user: linked, created: false, passwordTurnedOff: turnOff };
  }

  const fallbackName = isAppleRelay(profile.email)
    ? "Cliente" // e-mail oculto da Apple: o começo é um código, não um nome
    : profile.email.split("@")[0]?.replace(/[._-]+/g, " ").trim() || "Cliente";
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

/** "Ocultar meu e-mail" da Apple: endereço de encaminhamento com um código no lugar do nome */
export const isAppleRelay = (email: string) => email.toLowerCase().endsWith("@privaterelay.appleid.com");

/**
 * Aviso da Apple sobre uma conta ligada pelo "Entrar com a Apple":
 * - consent-revoked (tirou a permissão nos Ajustes) e account-delete (apagou o Apple ID):
 *   a ligação com a Apple sai e as sessões caem, como a Apple pede. A conta do Vitraa
 *   fica (pedidos, histórico); dá para entrar de novo com a Apple ou criar uma senha.
 * - email-disabled / email-enabled: nada a fazer (o envio de e-mail já trata recusa).
 */
export async function appleAccountEvent(event: AppleEvent): Promise<"unlinked" | "ignored"> {
  if (event.type !== "consent-revoked" && event.type !== "account-delete") return "ignored";
  const link = await db.oAuthAccount.findUnique({
    where: { provider_subject: { provider: "APPLE", subject: event.sub } },
    select: { id: true, userId: true },
  });
  if (!link) return "ignored";
  await db.oAuthAccount.delete({ where: { id: link.id } });
  await revokeAllSessions(link.userId);
  return "unlinked";
}

/** Conta por e-mail que a senha antiga foi desligada (o aviso da tela some; este fica) */
export async function sendPasswordOffEmail(to: string, name: string, provider: Provider) {
  const s = await getSettings();
  const mail = passwordOffEmail({ name, provider, platformName: s.platformName, support: s.supportEmail, base: siteUrl() });
  await sendEmail(to, mail.subject, mail.html, mail.text);
}
