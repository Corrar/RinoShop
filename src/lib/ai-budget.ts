/**
 * Cotas das ferramentas de IA do painel (ler foto de cardápio, enquadrar imagem, ler promoção, conferir o cadastro dos itens, sugerir como cadastrar).
 *
 * Qualquer pessoa cria uma loja (fica "em análise"), então lojas em análise têm uma cota
 * própria, pequena, e não gastam a cota do dia das lojas aprovadas. Ainda dá para montar a
 * loja no primeiro dia (o tutorial mostra isso), mas contas descartáveis não esgotam o dia
 * de quem já vende.
 */
export type AiTool = "product-photo" | "image-frame" | "deal-read" | "item-check" | "store-guide";
export type BudgetRule = { key: string; max: number; windowSec: number };

const DAY = 24 * 60 * 60;
/** usos por dia de uma loja em análise */
const PENDING_PER_USER: Record<AiTool, number> = { "product-photo": 5, "image-frame": 15, "deal-read": 5, "item-check": 20, "store-guide": 8 };

export function aiBudgetRules(tool: AiTool, userId: string, storeStatus: string, limits: { perHour: number; perDay: number }): BudgetRule[] {
  const perUser = { key: `${tool}:${userId}`, max: limits.perHour, windowSec: 60 * 60 };
  if (storeStatus === "ACTIVE") return [perUser, { key: `${tool}:day`, max: limits.perDay, windowSec: DAY }];
  return [
    perUser,
    { key: `${tool}:pending:${userId}`, max: PENDING_PER_USER[tool], windowSec: DAY },
    // um quarto da cota do dia, separado
    { key: `${tool}:day:pending`, max: limits.perDay > 0 ? Math.max(1, Math.floor(limits.perDay / 4)) : 0, windowSec: DAY },
  ];
}
