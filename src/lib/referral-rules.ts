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

/** Mensagem pronta para o WhatsApp */
export const referralMessage = (storeName: string, r: ReferralRules, link: string) =>
  `Oi! Você ganha ${referralValueText(r)} de desconto no primeiro pedido na ${storeName} pelo Vitraa${referralMinText(r)}. É só abrir e pegar: ${link}`;
