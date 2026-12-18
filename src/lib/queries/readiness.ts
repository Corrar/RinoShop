import "server-only";
import { db } from "@/lib/db";
import { activationMessage, checklistItems, isStalled, type ReadinessCounts } from "@/lib/store-readiness";
import { whatsappLink } from "@/lib/utils";

/**
 * Contagens do checklist "Sua loja pronta para vender" para várias lojas de uma vez
 * (o painel pede uma; o admin, todas as ativas). Sem N+1: um groupBy por dado.
 */
export async function readinessCounts(storeIds: string[]): Promise<Map<string, ReadinessCounts>> {
  const where = { storeId: { in: storeIds } };
  const [products, photos, coupons, shared] = await Promise.all([
    db.product.groupBy({ by: ["storeId"], where: { ...where, available: true }, _count: { _all: true } }),
    db.product.groupBy({ by: ["storeId"], where: { ...where, available: true, imageUrl: { not: null } }, _count: { _all: true } }),
    db.coupon.groupBy({ by: ["storeId"], where, _count: { _all: true } }),
    // divulgou: baixou ou compartilhou o kit, ou alguém já chegou pelo QR code
    db.storeEvent.groupBy({ by: ["storeId"], where: { ...where, OR: [{ type: "KIT_SHARE" }, { type: "VIEW", source: "QR" }] }, _count: { _all: true } }),
  ]);
  const count = (rows: { storeId: string; _count: { _all: number } }[], id: string) => rows.find((r) => r.storeId === id)?._count._all ?? 0;
  return new Map(
    storeIds.map((id) => [
      id,
      { products: count(products, id), withPhoto: count(photos, id), coupons: count(coupons, id), shared: count(shared, id) > 0 },
    ]),
  );
}

export type ActivationRow = Awaited<ReturnType<typeof activationRows>>[number];

/** Lojas ativas com o que falta, pedidos e o link para chamar o lojista. Menos completas primeiro. */
export async function activationRows(now = new Date()) {
  const stores = await db.store.findMany({
    where: { status: "ACTIVE", deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      slug: true,
      name: true,
      city: true,
      whatsapp: true,
      createdAt: true,
      logoUrl: true,
      coverUrl: true,
      description: true,
      openingHours: true,
      catalogOnRequest: true,
    },
  });
  const ids = stores.map((s) => s.id);
  const [counts, orders] = await Promise.all([
    readinessCounts(ids),
    db.order.groupBy({ by: ["storeId"], where: { storeId: { in: ids }, status: { not: "CANCELLED" } }, _count: { _all: true }, _max: { createdAt: true } }),
  ]);
  const rows = stores.map((s) => {
    const checklist = checklistItems(s, counts.get(s.id) ?? { products: 0, withPhoto: 0, coupons: 0, shared: false });
    const o = orders.find((r) => r.storeId === s.id);
    const lastOrderAt = o?._max.createdAt ?? null;
    return {
      id: s.id,
      slug: s.slug,
      name: s.name,
      city: s.city,
      createdAt: s.createdAt,
      daysSince: Math.floor((now.getTime() - s.createdAt.getTime()) / 86_400_000),
      checklist,
      orders: o?._count._all ?? 0,
      lastOrderAt,
      stalled: isStalled(lastOrderAt, now),
      whatsappHref: whatsappLink(s.whatsapp, activationMessage(s.name, checklist.items)),
    };
  });
  // menos completas primeiro (fração, para lojas com e sem "produtos sob consulta"); empate: a mais antiga
  return rows.sort((a, b) => a.checklist.done / a.checklist.total - b.checklist.done / b.checklist.total);
}
