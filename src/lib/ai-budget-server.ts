import "server-only";
import { db } from "./db";
import { rateLimit } from "./rate-limit";
import { storeKindOf, type StoreKind } from "./verticals";
import { aiBudgetRules, type AiTool } from "./ai-budget";

/** Situação da primeira loja da pessoa (null = sem loja). */
export async function ownerStoreStatus(userId: string): Promise<string | null> {
  const store = await db.store.findFirst({
    where: { ownerId: userId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: { status: true },
  });
  return store?.status ?? null;
}

/** Ramo da primeira loja da pessoa (sem loja: comida, como na tela). */
export async function ownerStoreKind(userId: string): Promise<StoreKind> {
  const store = await db.store.findFirst({
    where: { ownerId: userId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: { offersServices: true, category: { select: { slug: true } } },
  });
  return store ? storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) : "food";
}

/** Loja recusada, suspensa ou excluída não usa as ferramentas de IA. */
export const storeCanUseAi = (status: string | null) => status !== null && status !== "REJECTED" && status !== "SUSPENDED" && status !== "DELETED";

/**
 * Gasta `units` unidades de cada cota que vale para a pessoa (ex.: uma por foto lida);
 * false se alguma acabou.
 */
export async function takeAiBudget(tool: AiTool, userId: string, limits: { perHour: number; perDay: number }, units = 1): Promise<boolean> {
  const status = (await ownerStoreStatus(userId)) ?? "PENDING";
  for (const rule of aiBudgetRules(tool, userId, status, limits)) {
    if (!(await rateLimit(rule.key, rule.max, rule.windowSec, units)).ok) return false;
  }
  return true;
}
