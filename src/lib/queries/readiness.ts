import "server-only";
import { db } from "@/lib/db";
import { activationMessage, checklistItems, isStalled, itemsMessage, needsProducts, type ReadinessCounts } from "@/lib/store-readiness";
import { CONTACT_REFS } from "@/lib/constants";
import { itemProblemCounts } from "@/lib/item-check/server";
import { clientsReady } from "@/lib/clients/secret";
import { panelKit, panelStoreSelect } from "@/lib/painel-kit";
import { siteUrl } from "@/lib/site";
import { packOf } from "@/lib/trade-packs";
import { whatsappLink } from "@/lib/utils";
import { validCouponWhere } from "@/lib/queries/public";

/**
 * Contagens do checklist "Sua loja pronta para vender" para várias lojas de uma vez
 * (o painel pede uma; o admin, todas as ativas). Sem N+1: um groupBy por dado.
 */
export async function readinessCounts(storeIds: string[], now = new Date()): Promise<Map<string, ReadinessCounts>> {
  const where = { storeId: { in: storeIds } };
  const byStore = { by: ["storeId"] as ["storeId"], _count: { _all: true } as const };
  const [registered, products, photos, coupons, kit, qr, vehicles, clients, works] = await Promise.all([
    db.product.groupBy({ ...byStore, where }),
    db.product.groupBy({ ...byStore, where: { ...where, available: true } }),
    db.product.groupBy({ ...byStore, where: { ...where, available: true, imageUrl: { not: null } } }),
    // só cupom que vale hoje (ativo, no prazo e com unidades)
    db.coupon.groupBy({ ...byStore, where: { ...where, ...validCouponWhere(now) } }),
    // divulgou: baixou ou compartilhou o kit, ou alguém já chegou pelo QR code
    // (índice storeId+type+source: não varre as visitas comuns)
    db.storeEvent.groupBy({ ...byStore, where: { ...where, type: "KIT_SHARE" } }),
    db.storeEvent.groupBy({ ...byStore, where: { ...where, type: "VIEW", source: "QR" } }),
    db.vehicle.groupBy({ ...byStore, where: { ...where, status: { not: "SOLD" } } }),
    // só quantos: nada da ficha sai daqui
    db.storeClient.groupBy({ ...byStore, where: { ...where, light: false } }),
    db.portfolioItem.groupBy({ ...byStore, where }),
  ]);
  const index = (rows: { storeId: string; _count: { _all: number } }[]) => new Map(rows.map((r) => [r.storeId, r._count._all]));
  const [all, p, ph, c, k, q, v, cl, w] = [registered, products, photos, coupons, kit, qr, vehicles, clients, works].map(index);
  return new Map(
    storeIds.map((id) => [
      id,
      { registered: all.get(id) ?? 0, products: p.get(id) ?? 0, withPhoto: ph.get(id) ?? 0, coupons: c.get(id) ?? 0, vehicles: v.get(id) ?? 0, clients: cl.get(id) ?? 0, works: w.get(id) ?? 0, shared: (k.get(id) ?? 0) + (q.get(id) ?? 0) > 0 },
    ]),
  );
}

/**
 * Marca "Divulgue sua loja": basta um registro por loja (o checklist só pergunta se
 * já divulgou), então cliques repetidos não enchem a tabela.
 */
export async function recordKitShare(storeId: string, how: string): Promise<void> {
  try {
    const already = await db.storeEvent.findFirst({ where: { storeId, type: "KIT_SHARE" }, select: { id: true } });
    if (!already) await db.storeEvent.create({ data: { storeId, type: "KIT_SHARE", source: "DIRECT", refId: how.slice(0, 40) } });
  } catch (e) {
    // métrica nunca derruba o download do kit nem o compartilhamento
    console.error("recordKitShare", e);
  }
}

export type ActivationRow = Awaited<ReturnType<typeof activationRows>>[number];

/** Lojas ativas com o que falta, pedidos e o link para chamar o lojista. Menos completas primeiro. */
export async function activationRows(now = new Date()) {
  const stores = await db.store.findMany({
    // loja de teste não precisa de ativação
    where: { status: "ACTIVE", deletedAt: null, isTest: false },
    orderBy: { createdAt: "asc" },
    select: {
      ...panelStoreSelect,
      id: true,
      slug: true,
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
  const byContact = stores.filter((s) => s.sellsVehicles || s.catalogOnRequest).map((s) => s.id);
  const [counts, orders, quotes, contacts, problems] = await Promise.all([
    readinessCounts(ids, now),
    db.order.groupBy({ by: ["storeId"], where: { storeId: { in: ids }, status: { not: "CANCELLED" } }, _count: { _all: true }, _max: { createdAt: true } }),
    db.quote.groupBy({ by: ["storeId"], where: { storeId: { in: ids } }, _max: { createdAt: true } }),
    // garagem e produtos sob consulta quase não recebem pedido: quem mostra que a loja está viva são os contatos
    byContact.length
      ? db.storeEvent.groupBy({ by: ["storeId"], where: { storeId: { in: byContact }, type: { in: ["WHATSAPP_CLICK", "PHONE_CLICK"] }, ...CONTACT_REFS }, _max: { createdAt: true } })
      : [],
    itemProblemCounts(ids),
  ]);
  const lastOf = (list: { storeId: string; _max: { createdAt: Date | null } }[]) => new Map(list.map((r) => [r.storeId, r._max.createdAt]));
  const [quoteOf, contactOf] = [lastOf(quotes), lastOf(contacts)];
  const orderOf = new Map(orders.map((r) => [r.storeId, r]));
  const clientsOn = clientsReady();
  const rows = stores.map((s) => {
    const count = counts.get(s.id) ?? { products: 0, withPhoto: 0, coupons: 0, shared: false };
    const kit = panelKit(s, clientsOn);
    const checklist = checklistItems(s, count, kit, packOf({ ...s, categorySlug: s.category.slug }));
    const o = orderOf.get(s.id);
    const lastOrderAt = o?._max.createdAt ?? null;
    const itemProblems = problems.get(s.id) ?? 0;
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
      stalled: [lastOrderAt, quoteOf.get(s.id), contactOf.get(s.id)].every((at) => isStalled(at ?? null, now)),
      // conta também os esgotados: aqui é a loja sem nada cadastrado
      noProducts: needsProducts(s) && !count.registered,
      whatsappHref: whatsappLink(s.whatsapp, activationMessage(s.name, checklist.items, s.sellsVehicles)),
      /** itens que parecem cadastrados do jeito errado, na mesma conta que a loja vê em Produtos */
      itemProblems,
      itemsHref: itemProblems > 0 ? whatsappLink(s.whatsapp, itemsMessage(s.name, itemProblems, siteUrl(), kit.items)) : null,
    };
  });
  // menos completas primeiro (fração, para lojas com e sem "produtos sob consulta"); empate: a mais antiga
  return rows.sort((a, b) => a.checklist.done / a.checklist.total - b.checklist.done / b.checklist.total);
}
