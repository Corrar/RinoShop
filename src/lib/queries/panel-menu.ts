import "server-only";
import { db } from "@/lib/db";
import { retryTransient } from "@/lib/db-retry";
import type { MenuUse } from "@/lib/painel-menu";
import { slotDay } from "@/lib/preferred-slot";
import type { StoreZone } from "@/lib/store-zone";

type Row = Record<"coupons" | "deals" | "ads" | "pendingAds" | "unanswered", number> & { works: boolean; couriers: boolean };

/**
 * O que o menu do painel precisa saber da loja, em uma ida só ao banco: o layout roda em toda página.
 * Cupom de uma pessoa (prêmio da fidelidade, indicação) não é cupom que a loja divulga, e não conta.
 */
export async function menuUse(store: { id: string; loyaltyEnabled: boolean; referralEnabled: boolean }, tz: StoreZone, now = new Date()): Promise<MenuUse> {
  const id = store.id;
  // a consulta escrita à mão não passa pela nova tentativa de lib/db.ts
  const [row] = await retryTransient(() => db.$queryRaw<Row[]>`
    SELECT
      (SELECT count(*)::int FROM "Coupon" WHERE "storeId" = ${id} AND "userId" IS NULL AND "active" AND ("endsAt" IS NULL OR "endsAt" >= ${now})) AS "coupons",
      (SELECT count(*)::int FROM "StoreDeal" WHERE "storeId" = ${id} AND "active" AND ("endDay" IS NULL OR "endDay" >= ${slotDay(now, 0, tz)})) AS "deals",
      (SELECT count(*)::int FROM "Promotion" WHERE "storeId" = ${id} AND ("status" = 'PENDING_REVIEW' OR ("status" = 'ACTIVE' AND "endsAt" >= ${now}))) AS "ads",
      (SELECT count(*)::int FROM "Promotion" WHERE "storeId" = ${id} AND "status" = 'PENDING_PAYMENT') AS "pendingAds",
      (SELECT count(*)::int FROM "Review" WHERE "storeId" = ${id} AND "reply" IS NULL AND "comment" <> '' AND "hiddenAt" IS NULL) AS "unanswered",
      EXISTS (SELECT 1 FROM "PortfolioItem" WHERE "storeId" = ${id}) AS "works",
      EXISTS (SELECT 1 FROM "CourierDeal" WHERE "storeId" = ${id} AND "acceptedAt" IS NOT NULL) AS "couriers"`);
  return { ...row, loyalty: store.loyaltyEnabled, referral: store.referralEnabled };
}
