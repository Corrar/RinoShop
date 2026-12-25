import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { siteUrl } from "./site";

/**
 * Link "Não quero mais receber este e-mail" do lembrete semanal: funciona sem entrar na conta,
 * então leva um código assinado que só vale para esta loja e só para ligar e desligar este e-mail.
 */
/** chave derivada do AUTH_SECRET (lida a cada uso: trocar o segredo invalida os links) */
const key = () => createHash("sha256").update(`weekly-email:${process.env.AUTH_SECRET ?? ""}`).digest();

export const weeklyEmailToken = (storeId: string) => createHmac("sha256", key()).update(`weekly-email:${storeId}`).digest("base64url");

export function validWeeklyEmailToken(storeId: unknown, token: unknown): storeId is string {
  if (!process.env.AUTH_SECRET || typeof storeId !== "string" || !storeId || storeId.length > 40 || typeof token !== "string") return false;
  const want = Buffer.from(weeklyEmailToken(storeId));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}

export const weeklyEmailUrl = (storeId: string) =>
  `${siteUrl()}/email/lembrete-semanal?loja=${encodeURIComponent(storeId)}&t=${weeklyEmailToken(storeId)}`;
