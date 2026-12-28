import "server-only";
import { aiBudgetRules } from "@/lib/ai-budget";
import { ownerStoreStatus } from "@/lib/ai-budget-server";
import { giveBackRateLimit, rateLimit } from "@/lib/rate-limit";
import { MAX_TRIES_PER_HOUR } from "./limits";

/** Conta um pedido desta pessoa, com erro ou sem; false = pedidos demais na última hora */
export const dealTries = async (userId: string) => (await rateLimit(`deal-read-try:${userId}`, MAX_TRIES_PER_HOUR, 60 * 60)).ok;

/** leituras por hora de cada pessoa */
const PER_HOUR = 10;
/** vezes por dia que a leitura sem resposta volta para a loja */
const BACK_PER_DAY = 2;

/** teto de gasto: leituras por dia no total (DEAL_READ_DAILY_LIMIT; padrão 100) */
const dailyLimit = () => {
  const raw = process.env.DEAL_READ_DAILY_LIMIT?.trim();
  const n = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(n) && n >= 0 ? n : 100;
};
const rulesOf = async (userId: string) => aiBudgetRules("deal-read", userId, (await ownerStoreStatus(userId)) ?? "PENDING", { perHour: PER_HOUR, perDay: dailyLimit() });

/** Gasta uma leitura de cada cota. Não coube em alguma: devolve o que contou nas outras */
export async function takeDealRead(userId: string): Promise<boolean> {
  const taken: string[] = [];
  for (const rule of await rulesOf(userId)) {
    taken.push(rule.key);
    if ((await rateLimit(rule.key, rule.max, rule.windowSec)).ok) continue;
    await Promise.all(taken.map((key) => giveBackRateLimit(key)));
    return false;
  }
  return true;
}

/** A IA não respondeu: a loja não perde a leitura. O teto do dia de todos continua contando, porque a chamada pode ter custado */
export async function backDealRead(userId: string): Promise<void> {
  if (!(await rateLimit(`deal-read-back:${userId}`, BACK_PER_DAY, 24 * 60 * 60)).ok) return;
  await Promise.all((await rulesOf(userId)).filter((r) => r.key.includes(userId)).map((r) => giveBackRateLimit(r.key)));
}
