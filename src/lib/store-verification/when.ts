import { cleanMultiline } from "../multiline";

/**
 * Quando a verificação automática roda (sem banco: decidido aqui e testado à parte).
 * - Cadastro: com o agente ligado, espera o passo 3 (logo e frase) para o parecer já ver a
 *   loja montada. O passo 3 leva ao painel, que dispara a verificação; quem para no meio do
 *   cadastro é retomado pelo cron diário. Sem o agente, o admin é avisado já no cadastro.
 * - Loja no ar: mexeu no que o cliente vê primeiro (logo, capa, nome, frase, descrição)?
 *   Reconfere, com cota própria; se aparecer problema, o admin é chamado (a loja segue no ar).
 */

/** Passo 3 do cadastro (logo, cor e frase): só enquanto a loja está em análise. Loja no ar
 * edita pelo painel, onde a mudança de logo e frase é reconferida. */
export function lookStepOpen(status: string): boolean {
  return status === "PENDING";
}

export type SignupVerification = "after-look" | "now" | "announce";

export function signupVerification(status: string, agentOn: boolean): SignupVerification {
  if (status !== "PENDING") return "announce";
  return agentOn ? "after-look" : "now";
}

/** quebra de linha guardada do jeito antigo (\r\n) não é mudança de texto */
const same = (k: string, a: string | null, b: string | null) =>
  k === "description" ? cleanMultiline(a ?? "") === cleanMultiline(b ?? "") : (a ?? "") === (b ?? "");

type Look = { name: string | null; tagline: string | null; description: string | null; logoUrl: string | null; coverUrl: string | null };
const LIVE_FIELDS = ["name", "tagline", "description", "logoUrl", "coverUrl"] as const;

export function liveRecheckNeeded(before: Look, after: Look): boolean {
  return LIVE_FIELDS.some((k) => !same(k, before[k], after[k]));
}

/**
 * O que a verificação confere na loja em análise. Mudou um destes, o parecer anterior não vale:
 * a edição pede outra conferência e a que estava rodando não aprova nem recusa (ver run.ts).
 */
export const KEY_FIELDS = [
  "name", "tagline", "description", "logoUrl", "coverUrl", "whatsapp", "phone", "instagram", "facebook", "website", "address", "neighborhood", "categoryId",
] as const;
export type KeyFields = Record<(typeof KEY_FIELDS)[number], string | null>;

export function keyFieldsChanged(before: KeyFields, after: KeyFields): boolean {
  return KEY_FIELDS.some((k) => !same(k, before[k], after[k]));
}
