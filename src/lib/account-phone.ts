import "server-only";
import { db } from "./db";
import { rateLimit, waitText } from "./rate-limit";
import { phoneDigits } from "./utils";

/** Trocas de WhatsApp da conta em um dia */
export const PHONE_CHANGES = 5;
export const phoneChangeKey = (userId: string) => `account-phone:${userId}`;

/** Loja suspensa: o contato, dela e do dono, fica como está até uma pessoa resolver */
export const SUSPENDED_CONTACT = "Com a loja suspensa, o WhatsApp, o telefone e o e-mail não mudam. Fale com o suporte.";

/**
 * Limite de trocas do WhatsApp da conta por dia, contra abuso. Salvar sem mudar o número, ou tirar o número, não conta.
 * Dono de loja suspensa não troca nem tira. null = pode salvar.
 */
export async function phoneChangeRefusal(user: { id: string; phone: string | null }, next: string | null): Promise<string | null> {
  const phone = phoneDigits(next);
  if (phone === phoneDigits(user.phone)) return null;
  if (await db.store.count({ where: { ownerId: user.id, status: "SUSPENDED", deletedAt: null } })) return SUSPENDED_CONTACT;
  if (!phone) return null;
  const limit = await rateLimit(phoneChangeKey(user.id), PHONE_CHANGES, 24 * 60 * 60);
  return limit.ok ? null : `Você trocou o WhatsApp muitas vezes hoje. Tente de novo ${waitText(limit.retryAfterSec)}.`;
}
