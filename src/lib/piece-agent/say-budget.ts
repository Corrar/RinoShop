import "server-only";
import { ownerStoreStatus } from "@/lib/ai-budget-server";
import { giveBackRateLimit, rateLimit } from "@/lib/rate-limit";

const HOUR = 60 * 60;
const DAY = 24 * HOUR;
/** frases difíceis de cada pessoa: o comum se resolve no aparelho, de graça */
const PER_HOUR = 40;
const PER_DAY = 80;
/** loja em análise tem poucas peças */
const PENDING_PER_DAY = 10;
/** vezes por dia que o pedido sem resposta volta para a loja */
const BACK_PER_DAY = 10;

/** teto de gasto: frases por dia no total (PIECE_SAY_DAILY_LIMIT; padrão 400; 0 desliga) */
const dailyLimit = () => {
  const raw = process.env.PIECE_SAY_DAILY_LIMIT?.trim();
  const n = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(n) && n >= 0 ? n : 400;
};

/** Loja em análise tem cota própria: conta descartável não gasta o dia de quem já vende */
async function rulesOf(userId: string) {
  const day = dailyLimit();
  if ((await ownerStoreStatus(userId)) === "ACTIVE")
    return [
      { key: `piece-say:${userId}`, max: PER_HOUR, windowSec: HOUR },
      { key: `piece-say:day:${userId}`, max: PER_DAY, windowSec: DAY },
      { key: "piece-say:day", max: day, windowSec: DAY },
    ];
  return [{ key: `piece-say:pending:${userId}`, max: PENDING_PER_DAY, windowSec: DAY }, { key: "piece-say:day:pending", max: Math.floor(day / 4), windowSec: DAY }];
}

/** Não coube em alguma cota: devolve o que contou nas outras */
export async function takeSay(userId: string): Promise<boolean> {
  const taken: string[] = [];
  for (const r of await rulesOf(userId)) {
    if (r.max > 0) {
      taken.push(r.key);
      if ((await rateLimit(r.key, r.max, r.windowSec)).ok) continue;
    }
    await Promise.all(taken.map((key) => giveBackRateLimit(key)));
    return false;
  }
  return true;
}

/** O teto do dia de todos continua contando, porque a chamada pode ter custado */
export async function backSay(userId: string): Promise<void> {
  if (!(await rateLimit(`piece-say-back:${userId}`, BACK_PER_DAY, DAY)).ok) return;
  await Promise.all((await rulesOf(userId)).filter((r) => r.key.includes(userId)).map((r) => giveBackRateLimit(r.key)));
}
