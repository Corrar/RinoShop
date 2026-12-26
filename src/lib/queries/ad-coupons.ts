import "server-only";
import { couponIsIdle, freeDeliveryIdle } from "@/components/painel/coupon-utils";
import { lastDay, type AdCoupon } from "@/lib/ad-slots";
import { localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { SLOT_STATUSES } from "@/lib/queries/merchant";
import { activeCouponWhere } from "@/lib/queries/public";
import { storeZone } from "@/lib/store-zone";

/**
 * Cupons que dá para ligar a um anúncio: os que o cliente consegue usar. O agendado também entra,
 * porque o anúncio pode começar com ele: quem confere os dias é adCouponIssue.
 */
export async function adCoupons(store: { id: string; state: string } & Parameters<typeof freeDeliveryIdle>[0]): Promise<AdCoupon[]> {
  const tz = storeZone(store.state);
  const idle = freeDeliveryIdle(store);
  const rows = await db.coupon.findMany({
    where: { storeId: store.id, ...activeCouponWhere(), startsAt: undefined },
    orderBy: { createdAt: "desc" },
    select: { id: true, code: true, title: true, discountType: true, startsAt: true, endsAt: true },
  });
  return rows
    .filter((c) => !couponIsIdle(c.discountType, idle))
    .map((c) => ({ id: c.id, code: c.code, title: c.title, from: localDayKey(c.startsAt, tz), until: c.endsAt && localDayKey(c.endsAt, tz) }));
}

/** Anúncios pagos que mostram o cupom (no ar, agendados ou em análise) e os dias que ainda faltam em cada um */
export async function adsWithCoupon(couponId: string) {
  const now = new Date();
  const rows = await db.promotion.findMany({
    where: { couponId, status: { in: SLOT_STATUSES }, endsAt: { gt: now } },
    orderBy: { startsAt: "asc" },
    select: { title: true, startsAt: true, endsAt: true },
  });
  return rows.map((p) => ({ title: p.title, first: localDayKey(p.startsAt > now ? p.startsAt : now), last: localDayKey(lastDay(p.endsAt)) }));
}
