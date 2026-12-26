import { couponHeadline } from "./cart";
import { money } from "./format";

/* Regras e textos da indicação, sem banco: valem na tela e no servidor */

export type ReferralRules = { discountType: "PERCENT" | "FIXED"; discountValue: number; minOrder: number | null };

/** dias para o amigo usar o cupom do primeiro pedido */
export const FRIEND_DAYS = 30;
/** dias para quem indicou usar o cupom dele */
export const REWARD_DAYS = 60;
/** prêmios por pessoa, por loja, a cada 30 dias: freia quem cria contas para si */
export const REFERRAL_MONTH_MAX = 5;

/** "10% OFF" → "10%"; "R$ 5 OFF" → "R$ 5" (sem quebrar a linha no meio) */
export const referralValueText = (r: ReferralRules) => couponHeadline(r).replace(/ OFF$/, "").replace(/\s/g, "\u00a0");
export const referralMinText = (r: ReferralRules) => (r.minOrder ? ` (pedido a partir de ${money(r.minOrder)})` : "");

/** O código como foi criado (8 letras maiúsculas e números); null = não é um código. Ditado ou copiado do papel vem em minúscula */
export function referralCodeOf(raw: string): string | null {
  const code = raw.trim().toUpperCase();
  return /^[A-Z0-9]{8}$/.test(code) ? code : null;
}

/** Cartão de quem indica: como funciona, com o limite (acima dele o pedido do amigo não rende cupom) */
export const referralHowText = (storeName: string, r: ReferralRules) =>
  `Seu amigo usa no primeiro pedido em ${storeName}${referralMinText(r)}. O seu cupom chega quando o pedido dele for concluído (até ${REFERRAL_MONTH_MAX} cupons a cada 30 dias).`;

/** `won` = cupons ganhos, e não quantos pediram: acima do limite ou abaixo do mínimo o amigo pediu e não rendeu cupom */
export const referralCountText = (invited: number, won: number) =>
  `${invited === 1 ? "1 amigo aceitou" : `${invited} amigos aceitaram`}${won > 0 ? ` · ${won === 1 ? "1 cupom ganho" : `${won} cupons ganhos`}` : ""}`;

/** Mensagem pronta para o WhatsApp */
export const referralMessage = (storeName: string, r: ReferralRules, link: string) =>
  `Oi! ${storeName} está no Vitraa: você ganha ${referralValueText(r)} de desconto no primeiro pedido${referralMinText(r)}. É só abrir e pegar: ${link}`;
