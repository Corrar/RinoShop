import { APP_PURCHASE_BLOCKED } from "./app-mode";
import { date } from "./format";

/**
 * Quando a troca de plano é recusada (null = pode trocar).
 * - Voltar para um plano grátis não é compra: vale também no app Android.
 * - Plano pago só para loja já aprovada (como nos destaques): em análise a loja está
 *   fora do ar e os 30 dias pagos correriam à toa.
 */
export function planChangeRefusal({
  inApp,
  billingEnabled,
  storeStatus,
  priceMonthly,
}: {
  inApp: boolean;
  billingEnabled: boolean;
  storeStatus: string;
  priceMonthly: number;
}): string | null {
  if (!billingEnabled) return inApp ? APP_PURCHASE_BLOCKED : "Durante o lançamento o Vitraa é gratuito — não há nada para pagar.";
  if (storeStatus === "SUSPENDED" || storeStatus === "REJECTED") return "Lojas suspensas não podem trocar de plano. Fale com o suporte.";
  if (priceMonthly <= 0) return null;
  if (inApp) return APP_PURCHASE_BLOCKED;
  if (storeStatus !== "ACTIVE") return "Sua loja ainda está em análise. Assim que ela for aprovada, você pode assinar um plano.";
  return null;
}

type TrialSub = { status: string; currentPeriodEnd: Date | null; plan: { priceMonthly: number } };

/**
 * Aviso de fim do teste no painel. Só para teste de plano pago: no plano de preço zero a
 * loja continua no ar depois do teste (mesma regra de visibleStoreWhere em billing.ts).
 */
export function trialNotice(sub: TrialSub, now = new Date()): { kind: "over" } | { kind: "ending"; daysLeft: number } | null {
  if (sub.status !== "TRIAL" || !sub.currentPeriodEnd || sub.plan.priceMonthly <= 0) return null;
  const daysLeft = Math.ceil((sub.currentPeriodEnd.getTime() - now.getTime()) / 86_400_000);
  if (daysLeft <= 0) return { kind: "over" };
  if (daysLeft <= 7) return { kind: "ending", daysLeft };
  return null;
}

/**
 * Voltar para o grátis vale na hora e apaga o que resta do plano: a pergunta diz o que se perde.
 * null = não há nada a perder, troca direto.
 */
export function freePlanConfirm(sub: TrialSub | null, now = new Date()): string | null {
  if (!sub || sub.plan.priceMonthly <= 0) return null;
  const ask = "Mudar para o plano grátis?";
  const end = sub.currentPeriodEnd;
  if (!end) return sub.status === "ACTIVE" ? `${ask} O seu não tem data para vencer, e só o suporte consegue devolver.` : null;
  if (end <= now) return null;
  if (sub.status === "ACTIVE") return `${ask} Seu plano está pago até ${date(end)}, e esses dias se perdem.`;
  return sub.status === "TRIAL" ? `${ask} Seu teste vai até ${date(end)} e acaba na hora.` : null;
}

/**
 * Cupom salvo com o limite de cupons ativos do plano cheio: vai pausado (em vez de recusar),
 * como a página de cupons promete. Cupom vencido não conta no limite.
 */
export function couponActiveOnSave({
  wantActive,
  stillValid,
  live,
  max,
}: {
  wantActive: boolean;
  stillValid: boolean;
  /** cupons ativos e não vencidos, sem contar este */
  live: number;
  max: number | null;
}) {
  const paused = wantActive && stillValid && max != null && live >= max;
  return { active: wantActive && !paused, paused };
}

/** Limite de produtos atingido. No app Android, sem convite para upgrade (regra da Play). */
export function productLimitMessage(max: number | null, inApp: boolean) {
  return inApp
    ? `Seu plano permite até ${max} produtos. Exclua um produto para cadastrar outro.`
    : `Seu plano permite até ${max} produtos. Faça um upgrade em Plano para cadastrar mais.`;
}
