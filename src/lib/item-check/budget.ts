import "server-only";
import { aiBudgetRules } from "@/lib/ai-budget";
import { giveBackRateLimit, rateLimit } from "@/lib/rate-limit";

/** IA do conferente ligada: com a chave da Anthropic; ITEM_CHECK_AI=0 desliga só ela (as regras continuam) */
export const itemCheckAiEnabled = (env: Record<string, string | undefined> = process.env): boolean => Boolean(env.ANTHROPIC_API_KEY?.trim()) && env.ITEM_CHECK_AI !== "0";

/** chamadas por hora de cada pessoa: um item ao salvar ou até 20 na conferência do cardápio */
const PER_HOUR = 40;
/** chamadas por dia de cada pessoa: uma loja sozinha não gasta o dia de todas */
const PER_DAY_EACH = 80;
/** vezes por dia que a chamada sem resposta volta para a loja */
const BACK_PER_DAY = 5;
const dailyLimit = () => {
  const text = process.env.ITEM_CHECK_DAILY_LIMIT?.trim();
  const n = Number(text);
  return text && Number.isFinite(n) && n >= 0 ? n : 300;
};
export const itemCheckRules = (userId: string, status: string) => [
  { key: `item-check-dia:${userId}`, max: PER_DAY_EACH, windowSec: 24 * 60 * 60 },
  ...aiBudgetRules("item-check", userId, status, { perHour: PER_HOUR, perDay: dailyLimit() }),
];

/** Gasta uma chamada de cada cota. Não coube em alguma: devolve o que contou */
export async function takeItemCheck(userId: string, status: string): Promise<boolean> {
  const taken: string[] = [];
  for (const rule of itemCheckRules(userId, status)) {
    taken.push(rule.key);
    if ((await rateLimit(rule.key, rule.max, rule.windowSec)).ok) continue;
    await Promise.all(taken.map((key) => giveBackRateLimit(key)));
    return false;
  }
  return true;
}

/** A IA não respondeu: a loja não perde a vez. O teto do dia de todos continua contando, porque a chamada pode ter custado */
export async function backItemCheck(userId: string, status: string): Promise<void> {
  if (!(await rateLimit(`item-check-back:${userId}`, BACK_PER_DAY, 24 * 60 * 60)).ok) return;
  await Promise.all(itemCheckRules(userId, status).filter((r) => r.key.includes(userId)).map((r) => giveBackRateLimit(r.key)));
}
