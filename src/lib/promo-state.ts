/** Situação de um destaque, igual no admin e no painel da loja (sem banco: dá para importar de qualquer lugar). */

export type PromoState = "PENDING_PAYMENT" | "PENDING_REVIEW" | "LIVE" | "SCHEDULED" | "EXPIRED" | "REJECTED" | "CANCELLED";

/**
 * Status efetivo de um destaque: ACTIVE com endsAt no passado conta como
 * encerrado (mesmo antes de `expireDuePromotions()` gravar EXPIRED), e ACTIVE
 * com início no futuro conta como agendado.
 */
export function promoState(p: { status: string; startsAt: Date; endsAt: Date }, now: Date = new Date()): PromoState {
  if (p.status === "ACTIVE") {
    if (p.endsAt.getTime() < now.getTime()) return "EXPIRED";
    if (p.startsAt.getTime() > now.getTime()) return "SCHEDULED";
    return "LIVE";
  }
  return p.status as PromoState;
}

export const PROMO_STATE_LABEL: Record<PromoState, string> = {
  PENDING_PAYMENT: "Aguardando pagamento",
  PENDING_REVIEW: "Em análise",
  LIVE: "No ar",
  SCHEDULED: "Agendado",
  EXPIRED: "Encerrado",
  REJECTED: "Recusado",
  CANCELLED: "Cancelado",
};

/** Ainda vai rodar (ou está rodando): dá para renovar a partir do fim. O que acabou só se repete */
export const promoCanRenew = (state: PromoState) => state === "LIVE" || state === "SCHEDULED" || state === "PENDING_REVIEW";
