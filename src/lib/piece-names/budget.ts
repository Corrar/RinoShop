import "server-only";
import { ownerStoreStatus } from "@/lib/ai-budget-server";
import { giveBackRateLimit, rateLimit } from "@/lib/rate-limit";

/** fotos por hora de cada pessoa: o mesmo teto do envio */
const PER_HOUR = 240;
/** loja em análise só envia 8 fotos: com folga para refazer */
const PENDING_PER_DAY = 20;
const DAY = 24 * 60 * 60;
/** vezes por dia que o pedido sem resposta volta para a loja */
const BACK_PER_DAY = 5;

/** teto de gasto: fotos por dia no total (PIECE_NAMES_DAILY_LIMIT; padrão 1500; 0 desliga) */
const dailyLimit = () => {
  const raw = process.env.PIECE_NAMES_DAILY_LIMIT?.trim();
  const n = raw ? Number(raw) : Number.NaN;
  return Number.isFinite(n) && n >= 0 ? n : 1500;
};

/** Loja em análise tem cota própria: conta descartável não gasta o dia de quem já vende */
async function rulesOf(userId: string) {
  const day = dailyLimit();
  if ((await ownerStoreStatus(userId)) === "ACTIVE") return [{ key: `piece-names:${userId}`, max: PER_HOUR, windowSec: 60 * 60 }, { key: "piece-names:day", max: day, windowSec: DAY }];
  return [{ key: `piece-names:pending:${userId}`, max: PENDING_PER_DAY, windowSec: DAY }, { key: "piece-names:day:pending", max: Math.floor(day / 4), windowSec: DAY }];
}

/** Não coube em alguma cota: devolve o que contou nas outras */
export async function takeNames(userId: string, photos: number): Promise<boolean> {
  const taken: string[] = [];
  for (const r of await rulesOf(userId)) {
    if (r.max <= 0) return false;
    taken.push(r.key);
    if ((await rateLimit(r.key, r.max, r.windowSec, photos)).ok) continue;
    await Promise.all(taken.map((key) => giveBackRateLimit(key, photos)));
    return false;
  }
  return true;
}

/** O teto do dia de todos continua contando, porque a chamada pode ter custado */
export async function backNames(userId: string, photos: number): Promise<void> {
  if (!(await rateLimit(`piece-names-back:${userId}`, BACK_PER_DAY, DAY)).ok) return;
  await Promise.all((await rulesOf(userId)).filter((r) => r.key.includes(userId)).map((r) => giveBackRateLimit(r.key, photos)));
}
