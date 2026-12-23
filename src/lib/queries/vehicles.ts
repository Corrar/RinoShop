import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { soldCutoff, VEHICLE_MAX_ITEMS } from "@/lib/vehicles";

/** Veículos da página da loja: à venda, reservados e vendidos há pouco (a página filtra com visibleVehicles) */
export const getStoreVehicles = cache(async (storeId: string) =>
  db.vehicle.findMany({
    where: { storeId, OR: [{ status: { not: "SOLD" } }, { soldAt: { gte: soldCutoff(new Date()) } }] },
    orderBy: { createdAt: "desc" },
    take: VEHICLE_MAX_ITEMS,
  }),
);

/** Quantas pessoas tocaram em WhatsApp ou Ligar em cada veículo */
export async function vehicleContacts(storeId: string, ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await db.storeEvent.groupBy({
    by: ["refId"],
    where: { storeId, type: { in: ["WHATSAPP_CLICK", "PHONE_CLICK"] }, refId: { in: ids } },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.refId as string, r._count._all]));
}

/** Garagem sem produto à venda: a página não tem sacola, então as peças de divulgação não falam em pedido */
export async function isGarageOnly(store: { id: string; sellsVehicles: boolean }): Promise<boolean> {
  return store.sellsVehicles && (await db.product.count({ where: { storeId: store.id, available: true } })) === 0;
}
