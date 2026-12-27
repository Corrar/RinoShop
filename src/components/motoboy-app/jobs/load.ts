import "server-only";
import { addressOf, dayViews, safeTerms } from "@/lib/courier/deal-view";
import { db } from "@/lib/db";
import { routeLink } from "@/lib/maps-route";
import type { RiderDay } from "./days";

const DAY = 86_400_000;

/**
 * Todos os dias dele que ainda pedem alguma coisa, com a loja de cada um: a agenda mostra dia a dia, e um combinado
 * pode ter vários. O que está em aberto é decisão de dayViews; 31 dias para trás cobre o prazo dela.
 */
export async function riderDays(profileId: string, now: Date): Promise<RiderDay[]> {
  const rows = await db.courierDay.findMany({
    where: { profileId, receivedAt: null, endsAt: { gte: new Date(now.getTime() - 31 * DAY) } },
    orderBy: { startsAt: "asc" },
    include: { deal: { select: { id: true, terms: true, storeName: true, store: { select: { slug: true, name: true, address: true, neighborhood: true, city: true, state: true, whatsapp: true, deletedAt: true } } } } },
  });
  const views = new Map((await dayViews(rows, "COURIER", now)).map((d) => [d.id, d]));
  return rows.flatMap((r): RiderDay[] => {
    const day = views.get(r.id);
    const tz = safeTerms(r.deal.terms)?.tz;
    if (!day?.open || !tz) return [];
    const s = r.deal.store?.deletedAt ? null : r.deal.store;
    const street = s?.address.trim();
    return [{
      ...day, dealId: r.deal.id, storeName: s?.name ?? r.deal.storeName, address: s ? addressOf(s) : "", phone: s?.whatsapp ?? null, slug: s?.slug ?? null, tz,
      route: s && street ? routeLink({ address: street, neighborhood: s.neighborhood, city: `${s.city} - ${s.state}` }) : null,
    }];
  });
}
