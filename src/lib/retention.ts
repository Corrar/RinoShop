import "server-only";
import { db } from "./db";

/**
 * Faxina diária (cron de /api/cron/verificacao), para guardar só o necessário (LGPD):
 * - buscas: depois de SEARCH_ACCOUNT_DAYS perdem o vínculo com a conta (ficam só para as
 *   estatísticas); depois de SEARCH_KEEP_DAYS são apagadas;
 * - limite de tentativas: janelas vencidas saem.
 */
export const SEARCH_ACCOUNT_DAYS = 90;
export const SEARCH_KEEP_DAYS = 365;
const DAY_MS = 86_400_000;

export async function purgeOldData(now = new Date()) {
  const t = now.getTime();
  const [unlinked, deleted, windows] = await Promise.all([
    db.searchLog.updateMany({
      where: { userId: { not: null }, createdAt: { lt: new Date(t - SEARCH_ACCOUNT_DAYS * DAY_MS) } },
      data: { userId: null },
    }),
    db.searchLog.deleteMany({ where: { createdAt: { lt: new Date(t - SEARCH_KEEP_DAYS * DAY_MS) } } }),
    db.rateLimit.deleteMany({ where: { resetAt: { lt: now } } }),
  ]);
  return { searchesUnlinked: unlinked.count, searchesDeleted: deleted.count, rateWindows: windows.count };
}
