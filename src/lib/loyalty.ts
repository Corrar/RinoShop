import { localDayKey } from "@/lib/dates";

/* ==========================================================================
   Cartão fidelidade. Regras puras (servidor e tela usam as mesmas):

   - o cliente ganha 1 selo quando a loja conclui um pedido feito pelo app,
     com conta (o cartão é da pessoa, não do telefone: ninguém usa o prêmio
     de outro digitando o número dele);
   - no máximo 1 selo por dia na mesma loja e só pedidos a partir do valor
     mínimo: dividir uma compra em várias não enche o cartão;
   - o dono da loja não junta selo na própria loja;
   - completou a meta, ganha 1 prêmio (desconto % nos itens, com teto opcional),
     usado num próximo pedido. O pedido com prêmio não conta selo e não soma
     com cupom (vale o prêmio). Pedido cancelado devolve o prêmio.
   ========================================================================== */

export const LOYALTY_GOAL = { min: 3, max: 30, default: 10 } as const;
export const LOYALTY_PERCENT = { min: 5, max: 100, default: 40 } as const;
/** prêmios guardados ao mesmo tempo (evita acumular para um pedido gigante) */
export const LOYALTY_MAX_REWARDS = 3;

export type LoyaltyRules = {
  enabled: boolean;
  /** selos para ganhar o prêmio */
  goal: number;
  /** % de desconto nos itens do pedido com prêmio */
  rewardPercent: number;
  /** teto do desconto (centavos); null = sem teto */
  maxDiscount: number | null;
  /** pedido mínimo para contar selo (centavos); null = qualquer valor */
  minOrder: number | null;
};

type StoreLoyaltyFields = {
  loyaltyEnabled: boolean;
  loyaltyGoal: number;
  loyaltyRewardPercent: number;
  loyaltyMaxDiscount: number | null;
  loyaltyMinOrder: number | null;
};

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));

/** Regras da loja (valores fora da faixa voltam para dentro) */
export function loyaltyRules(s: StoreLoyaltyFields): LoyaltyRules {
  return {
    enabled: s.loyaltyEnabled,
    goal: clamp(Number.isFinite(s.loyaltyGoal) ? s.loyaltyGoal : LOYALTY_GOAL.default, LOYALTY_GOAL.min, LOYALTY_GOAL.max),
    rewardPercent: clamp(
      Number.isFinite(s.loyaltyRewardPercent) ? s.loyaltyRewardPercent : LOYALTY_PERCENT.default,
      LOYALTY_PERCENT.min,
      LOYALTY_PERCENT.max,
    ),
    maxDiscount: s.loyaltyMaxDiscount && s.loyaltyMaxDiscount > 0 ? s.loyaltyMaxDiscount : null,
    minOrder: s.loyaltyMinOrder && s.loyaltyMinOrder > 0 ? s.loyaltyMinOrder : null,
  };
}

/** Desconto do prêmio sobre os itens (centavos) */
export function rewardDiscount(rules: Pick<LoyaltyRules, "rewardPercent" | "maxDiscount">, subtotal: number) {
  if (subtotal <= 0) return 0;
  const raw = Math.round((subtotal * rules.rewardPercent) / 100);
  return Math.min(subtotal, raw, rules.maxDiscount ?? Number.POSITIVE_INFINITY);
}

export type StampCheck =
  | { ok: true }
  | { ok: false; reason: "OFF" | "NO_ACCOUNT" | "OWNER" | "REWARD_ORDER" | "MIN_ORDER" | "SAME_DAY" };

/** Este pedido concluído vale selo? */
export function stampCheck(
  rules: LoyaltyRules,
  o: { userId: string | null; ownerId: string; subtotal: number; usedReward: boolean; completedAt: Date },
  lastStampAt: Date | null,
): StampCheck {
  if (!rules.enabled) return { ok: false, reason: "OFF" };
  if (!o.userId) return { ok: false, reason: "NO_ACCOUNT" };
  if (o.userId === o.ownerId) return { ok: false, reason: "OWNER" };
  if (o.usedReward) return { ok: false, reason: "REWARD_ORDER" };
  if (rules.minOrder && o.subtotal < rules.minOrder) return { ok: false, reason: "MIN_ORDER" };
  if (lastStampAt && localDayKey(lastStampAt) === localDayKey(o.completedAt)) return { ok: false, reason: "SAME_DAY" };
  return { ok: true };
}

export type CardState = { stamps: number; rewards: number };

/**
 * Soma 1 selo. Chegou na meta: vira prêmio e o cartão recomeça. Com o limite de
 * prêmios guardados cheio, o selo fica parado na meta até o cliente usar um.
 */
export function addStamp(card: CardState, goal: number): CardState & { earned: boolean } {
  const stamps = card.stamps + 1;
  if (stamps < goal) return { stamps, rewards: card.rewards, earned: false };
  if (card.rewards >= LOYALTY_MAX_REWARDS) return { stamps: goal, rewards: card.rewards, earned: false };
  return { stamps: stamps - goal, rewards: card.rewards + 1, earned: true };
}

/** "Faltam 3 compras para 40% off" */
export function progressText(card: CardState, rules: Pick<LoyaltyRules, "goal" | "rewardPercent">) {
  if (card.rewards > 0)
    return card.rewards === 1
      ? `Você tem 1 prêmio de ${rules.rewardPercent}% off para usar`
      : `Você tem ${card.rewards} prêmios de ${rules.rewardPercent}% off para usar`;
  const left = Math.max(0, rules.goal - card.stamps);
  if (left === 0) return `Prêmio de ${rules.rewardPercent}% off liberado no próximo pedido`;
  return left === 1
    ? `Falta 1 compra para ganhar ${rules.rewardPercent}% off`
    : `Faltam ${left} compras para ganhar ${rules.rewardPercent}% off`;
}

/** Frase curta da regra: "A cada 10 compras, 40% off na próxima" */
export function rulesText(rules: Pick<LoyaltyRules, "goal" | "rewardPercent" | "maxDiscount" | "minOrder">, money: (c: number) => string) {
  const extras = [
    rules.minOrder ? `pedidos a partir de ${money(rules.minOrder)}` : null,
    rules.maxDiscount ? `desconto de até ${money(rules.maxDiscount)}` : null,
  ].filter(Boolean);
  return `A cada ${rules.goal} compras, ${rules.rewardPercent}% off na próxima${extras.length ? ` (${extras.join(", ")})` : ""}.`;
}
