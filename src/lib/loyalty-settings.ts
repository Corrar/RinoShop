// Validação do formulário do cartão fidelidade no painel (regras, prêmio e visual).
import { z } from "zod";
import { LOYALTY_FIXED, LOYALTY_GOAL, LOYALTY_PERCENT, REWARD_TYPES, type RewardType } from "@/lib/loyalty";
import { CARD_NAME_MAX, CARD_STYLES, STAMP_ICONS, isHexColor, type CardStyle, type StampIcon } from "@/lib/loyalty-look";
import { intField, moneyField } from "@/components/painel/schemas";

export type LoyaltySettings = {
  goal: number;
  rewardType: RewardType;
  /** PERCENT: obrigatório; nos outros tipos fica null (o banco guarda o valor antigo) */
  rewardPercent: number | null;
  maxDiscount: number | null;
  /** FIXED: centavos (100 a 50.000) */
  rewardAmount: number | null;
  /** PRODUCT: id do produto (a action confere se ele pode ser prêmio) */
  rewardProductId: string | null;
  minOrder: number | null;
  cardStyle: CardStyle | null;
  /** #RRGGBB em maiúsculas; null = cor da marca */
  cardColor: string | null;
  stampIcon: StampIcon | null;
  cardName: string | null;
};

/** Campo de escolha: vazio ou ausente = null; fora da lista = erro */
const choice = <T extends string>(options: readonly T[], message: string) =>
  z
    .string()
    .optional()
    .transform((v, ctx): T | null => {
      const t = (v ?? "").trim();
      if (!t) return null;
      if (!(options as readonly string[]).includes(t)) {
        ctx.addIssue({ code: "custom", message });
        return z.NEVER;
      }
      return t as T;
    });

const FIXED_MESSAGE = `Diga o valor do desconto, de R$ ${LOYALTY_FIXED.min / 100} a R$ ${LOYALTY_FIXED.max / 100}.`;

export const loyaltySettingsSchema = z
  .object({
    // faixa conferida abaixo, com a mensagem do cartão
    goal: intField({ max: Number.MAX_SAFE_INTEGER, label: "o número de compras" }),
    rewardType: choice(REWARD_TYPES, "Escolha o tipo de prêmio."),
    rewardPercent: intField({ max: Number.MAX_SAFE_INTEGER, label: "a porcentagem" }),
    maxDiscount: moneyField({ label: "o teto do desconto" }),
    rewardAmount: moneyField({ label: "o valor do desconto" }),
    rewardProductId: z
      .string()
      .optional()
      .transform((v) => (v ?? "").trim() || null),
    minOrder: moneyField({ label: "o pedido mínimo" }),
    cardStyle: choice(CARD_STYLES, "Escolha um dos visuais do cartão."),
    cardColor: z
      .string()
      .optional()
      .transform((v, ctx) => {
        const t = (v ?? "").trim();
        if (!t) return null;
        if (!isHexColor(t)) {
          ctx.addIssue({ code: "custom", message: "Escolha uma cor válida." });
          return z.NEVER;
        }
        return t.toUpperCase();
      }),
    stampIcon: choice(STAMP_ICONS, "Escolha um dos ícones do selo."),
    cardName: z
      .string()
      .optional()
      .transform((v) => (v ?? "").replace(/\s+/g, " ").trim())
      .refine((v) => v.length <= CARD_NAME_MAX, `Use no máximo ${CARD_NAME_MAX} caracteres.`)
      .transform((v) => v || null),
  })
  .transform((v, ctx): LoyaltySettings => {
    let bad = false;
    const fail = (path: string, message: string) => {
      ctx.addIssue({ code: "custom", path: [path], message });
      bad = true;
    };
    if (v.goal == null || v.goal < LOYALTY_GOAL.min || v.goal > LOYALTY_GOAL.max)
      fail("goal", `Escolha de ${LOYALTY_GOAL.min} a ${LOYALTY_GOAL.max} compras.`);
    const rewardType = v.rewardType ?? "PERCENT";
    if (rewardType === "PERCENT" && (v.rewardPercent == null || v.rewardPercent < LOYALTY_PERCENT.min || v.rewardPercent > LOYALTY_PERCENT.max))
      fail("rewardPercent", `Escolha de ${LOYALTY_PERCENT.min}% a ${LOYALTY_PERCENT.max}%.`);
    if (rewardType === "FIXED" && (v.rewardAmount == null || v.rewardAmount < LOYALTY_FIXED.min || v.rewardAmount > LOYALTY_FIXED.max))
      fail("rewardAmount", FIXED_MESSAGE);
    if (rewardType === "PRODUCT" && !v.rewardProductId) fail("rewardProductId", "Escolha o produto do prêmio.");
    if (bad) return z.NEVER;
    const percentOk =
      v.rewardPercent != null && v.rewardPercent >= LOYALTY_PERCENT.min && v.rewardPercent <= LOYALTY_PERCENT.max;
    return {
      ...v,
      goal: v.goal as number,
      rewardType,
      rewardPercent: percentOk ? v.rewardPercent : null,
      rewardAmount: rewardType === "FIXED" ? v.rewardAmount : null,
      rewardProductId: rewardType === "PRODUCT" ? v.rewardProductId : null,
    };
  });
