import "server-only";
import { aiBudgetRules } from "@/lib/ai-budget";
import { giveBackRateLimit, rateLimit } from "@/lib/rate-limit";
import { MAX_GUIDE_TRIES } from "./limits";

/** Conta um pedido desta pessoa, com erro ou sem; false = pedidos demais na última hora */
export const guideTries = async (userId: string) => (await rateLimit(`store-guide-try:${userId}`, MAX_GUIDE_TRIES, 60 * 60)).ok;

/** chamadas por hora de cada pessoa: a história, as perguntas e algumas mudanças */
const PER_HOUR = 10;
/** chamadas por dia de cada pessoa: uma loja sozinha não gasta o dia de todas */
const PER_DAY_EACH = 20;
/** vezes por dia que a chamada sem resposta volta para a loja */
const BACK_PER_DAY = 3;
/** teto de gasto: chamadas por dia no total (GUIDE_DAILY_LIMIT; padrão 100) */
const dailyLimit = () => {
  const text = process.env.GUIDE_DAILY_LIMIT?.trim();
  const n = Number(text);
  return text && Number.isFinite(n) && n >= 0 ? n : 100;
};
export const guideRules = (userId: string, status: string) => [
  { key: `store-guide-dia:${userId}`, max: PER_DAY_EACH, windowSec: 24 * 60 * 60 },
  ...aiBudgetRules("store-guide", userId, status, { perHour: PER_HOUR, perDay: dailyLimit() }),
];

/** Gasta uma chamada de cada cota. Não coube em alguma: devolve o que contou */
export async function takeGuide(userId: string, status: string): Promise<boolean> {
  const taken: string[] = [];
  for (const rule of guideRules(userId, status)) {
    taken.push(rule.key);
    if ((await rateLimit(rule.key, rule.max, rule.windowSec)).ok) continue;
    await Promise.all(taken.map((key) => giveBackRateLimit(key)));
    return false;
  }
  return true;
}

/** A IA não respondeu: a loja não perde a vez. O teto do dia de todos continua contando, porque a chamada pode ter custado */
export async function backGuide(userId: string, status: string): Promise<void> {
  if (!(await rateLimit(`store-guide-back:${userId}`, BACK_PER_DAY, 24 * 60 * 60)).ok) return;
  await Promise.all(guideRules(userId, status).filter((r) => r.key.includes(userId)).map((r) => giveBackRateLimit(r.key)));
}
