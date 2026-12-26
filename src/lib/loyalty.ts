import { localDayKey } from "@/lib/dates";
import { DEFAULT_ZONE, type StoreZone } from "@/lib/store-zone";

/* ==========================================================================
   Cartão fidelidade. Regras puras (servidor e tela usam as mesmas):

   - o cliente ganha 1 selo quando a loja conclui um pedido feito pelo app,
     com conta (o cartão é da pessoa, não do telefone: ninguém usa o prêmio
     de outro digitando o número dele);
   - no máximo 1 selo por dia (no relógio da loja) na mesma loja e só pedidos a partir do valor
     mínimo: dividir uma compra em várias não enche o cartão;
   - o dono e a equipe não juntam selo na própria loja (o prêmio já ganho continua valendo);
   - se a loja quiser, avaliar um pedido vale 1 selo (qualquer nota), no máximo
     1 a cada 30 dias por cliente;
   - completou a meta, ganha 1 prêmio, que a loja escolhe: desconto % nos itens
     (com teto opcional), desconto em R$ ou 1 produto do cardápio grátis (vale
     quando o produto está na sacola). Usado num próximo pedido. O pedido com prêmio não conta selo e não soma
     com cupom (vale o prêmio). Pedido cancelado devolve o prêmio.
   ========================================================================== */

export const LOYALTY_GOAL = { min: 3, max: 30, default: 10 } as const;
export const LOYALTY_PERCENT = { min: 5, max: 100, default: 40 } as const;
/** prêmios guardados ao mesmo tempo (evita acumular para um pedido gigante) */
export const LOYALTY_MAX_REWARDS = 3;
/** desconto em R$ (centavos) */
export const LOYALTY_FIXED = { min: 100, max: 50_000 } as const;

export type RewardType = "PERCENT" | "FIXED" | "PRODUCT";
export const REWARD_TYPES: readonly RewardType[] = ["PERCENT", "FIXED", "PRODUCT"];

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
  /** o que o prêmio dá */
  rewardType: RewardType;
  /** FIXED: valor do desconto (centavos) */
  rewardAmount: number | null;
  /** PRODUCT: produto grátis (null = apagado: prêmio indisponível) */
  rewardProductId: string | null;
  /** avaliar um pedido vale 1 selo */
  reviewStamp: boolean;
};

type StoreLoyaltyFields = {
  loyaltyEnabled: boolean;
  loyaltyGoal: number;
  loyaltyRewardPercent: number;
  loyaltyMaxDiscount: number | null;
  loyaltyMinOrder: number | null;
  loyaltyRewardType: string;
  loyaltyRewardAmount: number | null;
  loyaltyRewardProductId: string | null;
  loyaltyReviewStamp: boolean;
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
    ...rewardOf(s),
    reviewStamp: s.loyaltyReviewStamp,
  };
}

function rewardOf(s: StoreLoyaltyFields): Pick<LoyaltyRules, "rewardType" | "rewardAmount" | "rewardProductId"> {
  const amount = s.loyaltyRewardAmount && Number.isFinite(s.loyaltyRewardAmount) && s.loyaltyRewardAmount > 0 ? s.loyaltyRewardAmount : null;
  if (s.loyaltyRewardType === "FIXED" && amount)
    return { rewardType: "FIXED", rewardAmount: clamp(amount, LOYALTY_FIXED.min, LOYALTY_FIXED.max), rewardProductId: null };
  if (s.loyaltyRewardType === "PRODUCT") return { rewardType: "PRODUCT", rewardAmount: null, rewardProductId: s.loyaltyRewardProductId || null };
  return { rewardType: "PERCENT", rewardAmount: null, rewardProductId: null };
}

/** Produto do prêmio como está agora (preço = unitário atual, promocional se menor, sem adicionais) */
export type RewardProduct = { id: string; name: string; price: number; usable: boolean; imageUrl?: string | null };
/** OK = vale neste pedido; NEEDS_PRODUCT = falta o produto na sacola; UNAVAILABLE = produto sumiu ou não pode ser prêmio */
export type RewardStatus = "OK" | "NEEDS_PRODUCT" | "UNAVAILABLE";

/** Quanto o prêmio desconta neste pedido (centavos) */
export function rewardFor(
  rules: LoyaltyRules,
  cart: { subtotal: number; productIds: readonly string[] },
  product: RewardProduct | null,
): { discount: number; status: RewardStatus } {
  if (rules.rewardType === "PRODUCT") {
    if (!product || !product.usable || product.id !== rules.rewardProductId) return { discount: 0, status: "UNAVAILABLE" };
    if (!cart.productIds.includes(product.id)) return { discount: 0, status: "NEEDS_PRODUCT" };
    return { discount: Math.max(0, Math.min(product.price, cart.subtotal)), status: "OK" };
  }
  if (cart.subtotal <= 0) return { discount: 0, status: "OK" };
  if (rules.rewardType === "FIXED") return { discount: Math.min(rules.rewardAmount ?? 0, cart.subtotal), status: "OK" };
  return { discount: rewardDiscount(rules, cart.subtotal), status: "OK" };
}

/** "40% off", "R$ 20,00 de desconto", "1 Bolo de pote de ninho" */
export function rewardLabel(rules: LoyaltyRules, product: RewardProduct | null, money: (c: number) => string) {
  if (rules.rewardType === "PRODUCT")
    return product && product.id === rules.rewardProductId ? `1 ${product.name}` : "prêmio indisponível no momento";
  if (rules.rewardType === "FIXED") return `${money(rules.rewardAmount ?? 0)} de desconto`;
  return `${rules.rewardPercent}% off`;
}

/** Desconto do prêmio sobre os itens (centavos) */
export function rewardDiscount(rules: Pick<LoyaltyRules, "rewardPercent" | "maxDiscount">, subtotal: number) {
  if (subtotal <= 0) return 0;
  const raw = Math.round((subtotal * rules.rewardPercent) / 100);
  return Math.min(subtotal, raw, rules.maxDiscount ?? Number.POSITIVE_INFINITY);
}

export type StampCheck =
  | { ok: true }
  | { ok: false; reason: "OFF" | "NO_ACCOUNT" | "OWNER" | "STAFF" | "REWARD_ORDER" | "MIN_ORDER" | "SAME_DAY" };

/** Este pedido concluído vale selo? */
export function stampCheck(
  rules: LoyaltyRules,
  o: { userId: string | null; ownerId: string; staff: boolean; subtotal: number; usedReward: boolean; completedAt: Date },
  lastStampAt: Date | null,
  tz: StoreZone = DEFAULT_ZONE,
): StampCheck {
  if (!rules.enabled) return { ok: false, reason: "OFF" };
  if (!o.userId) return { ok: false, reason: "NO_ACCOUNT" };
  if (o.userId === o.ownerId) return { ok: false, reason: "OWNER" };
  if (o.staff) return { ok: false, reason: "STAFF" };
  if (o.usedReward) return { ok: false, reason: "REWARD_ORDER" };
  if (rules.minOrder && o.subtotal < rules.minOrder) return { ok: false, reason: "MIN_ORDER" };
  if (lastStampAt && localDayKey(lastStampAt, tz) === localDayKey(o.completedAt, tz)) return { ok: false, reason: "SAME_DAY" };
  return { ok: true };
}

/** um selo por avaliação a cada tantos dias: anima a avaliar sem encher o cartão sozinho */
export const REVIEW_STAMP_DAYS = 30;

/** Avaliar este pedido vale selo? A nota não entra na conta: qualquer uma vale. */
export function reviewStampOk(
  rules: LoyaltyRules,
  o: { userId: string; ownerId: string; staff: boolean; subtotal: number; usedReward: boolean },
  lastReviewStampAt: Date | null,
  now: Date,
): boolean {
  if (!rules.reviewStamp) return false;
  if (!stampCheck(rules, { ...o, completedAt: now }, null).ok) return false;
  return !lastReviewStampAt || now.getTime() - lastReviewStampAt.getTime() >= REVIEW_STAMP_DAYS * 86_400_000;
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

/** Aviso no atalho "Meus selos": prêmio esperando ou, dos cartões, o mais perto de completar ("7 de 10") */
export function stampsBadge(cards: readonly { stamps: number; rewards: number; rules: Pick<LoyaltyRules, "goal"> }[]): string | null {
  const prizes = cards.reduce((n, c) => n + c.rewards, 0);
  if (prizes > 0) return prizes === 1 ? "1 prêmio" : `${prizes} prêmios`;
  const best = [...cards].sort((a, b) => b.stamps / b.rules.goal - a.stamps / a.rules.goal)[0];
  return best && best.stamps > 0 ? `${Math.min(best.stamps, best.rules.goal)} de ${best.rules.goal}` : null;
}

/** "Faltam 3 compras para ganhar 40% off" (`label` vem de rewardLabel) */
export function progressText(card: CardState, rules: Pick<LoyaltyRules, "goal">, label: string) {
  if (card.rewards > 0)
    return card.rewards === 1 ? `Você tem 1 prêmio para usar: ${label}` : `Você tem ${card.rewards} prêmios para usar: ${label}`;
  const left = Math.max(0, rules.goal - card.stamps);
  if (left === 0) return `Prêmio liberado no próximo pedido: ${label}`;
  return left === 1 ? `Falta 1 compra para ganhar ${label}` : `Faltam ${left} compras para ganhar ${label}`;
}

/** Frase curta da regra: "A cada 10 compras, ganhe 40% off." */
export function rulesText(
  rules: Pick<LoyaltyRules, "goal" | "rewardType" | "maxDiscount" | "minOrder">,
  label: string,
  money: (c: number) => string,
) {
  const extras = [
    rules.minOrder ? `pedidos a partir de ${money(rules.minOrder)}` : null,
    rules.rewardType === "PERCENT" && rules.maxDiscount ? `desconto de até ${money(rules.maxDiscount)}` : null,
  ].filter(Boolean);
  return `A cada ${rules.goal} compras, ganhe ${label}${extras.length ? ` (${extras.join(", ")})` : ""}.`;
}

/** Sugestão pronta para ligar o cartão em 1 toque (o lojista ajusta depois, se quiser) */
export type LoyaltyStarter =
  | { goal: number; rewardType: "PRODUCT"; rewardProductId: string; name: string; price: number }
  | { goal: number; rewardType: "PERCENT"; rewardPercent: number; maxDiscount: number };

/** o prêmio sugerido custa no máximo isto do que o cliente gastou até usá-lo */
const STARTER_MAX_COST = 0.05;
/** abaixo disso (centavos) o prêmio não anima ninguém a voltar */
const STARTER_MIN_PRICE = 300;

/**
 * Um produto da loja que caiba na margem (o mais caro dentro do limite, porque anima mais) e
 * um desconto com teto. Sem pedidos ainda, a conta usa o preço do meio do cardápio.
 */
export function loyaltyStarters({ avgTicket, products }: { avgTicket: number | null; products: readonly RewardProduct[] }): LoyaltyStarter[] {
  const goal = LOYALTY_GOAL.default;
  const usable = products.filter((p) => p.usable && p.price > 0).sort((a, b) => a.price - b.price);
  const ticket = avgTicket && avgTicket > 0 ? avgTicket : (usable[Math.floor((usable.length - 1) / 2)]?.price ?? null);
  const out: LoyaltyStarter[] = [];
  const prize = ticket ? usable.filter((p) => p.price >= STARTER_MIN_PRICE && p.price <= ticket * (goal + 1) * STARTER_MAX_COST).at(-1) : undefined;
  if (prize) out.push({ goal, rewardType: "PRODUCT", rewardProductId: prize.id, name: prize.name, price: prize.price });
  out.push({ goal, rewardType: "PERCENT", rewardPercent: 20, maxDiscount: ticket ? Math.max(500, Math.round(ticket / 200) * 100) : 2000 });
  return out;
}
