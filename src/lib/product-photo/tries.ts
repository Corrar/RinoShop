import "server-only";
import { aiBudgetRules } from "@/lib/ai-budget";
import { ownerStoreStatus } from "@/lib/ai-budget-server";
import { giveBackRateLimit, rateLimit } from "@/lib/rate-limit";
import { MAX_TRIES_PER_HOUR } from "./limits";

/** Conta um pedido de leitura ou de conferência desta pessoa; false = pedidos demais na última hora */
export const photoTries = async (userId: string) => (await rateLimit(`product-photo-try:${userId}`, MAX_TRIES_PER_HOUR, 60 * 60)).ok;

/** leituras por hora de cada pessoa */
const PER_HOUR = 10;
/** vezes por dia que a leitura sem resposta volta para a loja: sem teto, um arquivo feito para falhar leria de graça */
const BACK_PER_DAY = 2;

/** teto de gasto: leituras por dia no total (PRODUCT_PHOTO_DAILY_LIMIT; padrão 100) */
const dailyLimit = () => {
  const n = Number(process.env.PRODUCT_PHOTO_DAILY_LIMIT);
  return Number.isFinite(n) && n >= 0 ? n : 100;
};
const rulesOf = async (userId: string) => aiBudgetRules("product-photo", userId, (await ownerStoreStatus(userId)) ?? "PENDING", { perHour: PER_HOUR, perDay: dailyLimit() });

/** Gasta `units` leituras de cada cota. Não coube em alguma: devolve o que contou, para um envio menor ainda caber no que sobrou */
export async function takePhotoReads(userId: string, units: number): Promise<boolean> {
  const taken: string[] = [];
  for (const rule of await rulesOf(userId)) {
    taken.push(rule.key);
    if ((await rateLimit(rule.key, rule.max, rule.windowSec, units)).ok) continue;
    await Promise.all(taken.map((key) => giveBackRateLimit(key, units)));
    return false;
  }
  return true;
}

/** A IA não respondeu: a loja não perde as leituras. O teto do dia de todos continua contando, porque a chamada pode ter custado */
export async function backPhotoReads(userId: string, units: number): Promise<void> {
  if (!(await rateLimit(`product-photo-back:${userId}`, BACK_PER_DAY, 24 * 60 * 60)).ok) return;
  const own = (await rulesOf(userId)).filter((r) => r.key.includes(userId));
  await Promise.all(own.map((r) => giveBackRateLimit(r.key, units)));
}
