import "server-only";
import { db } from "@/lib/db";

/** O que a promoção trouxe: pedidos (sem os cancelados), o total deles e o desconto que a loja deu. Centavos */
export type DealResult = { orders: number; sold: number; given: number };

/** Resultado de cada promoção da loja, por id; quem não teve pedido fica de fora. O desconto da entrega grátis já vem em Order.discount */
export async function getDealResults(storeId: string): Promise<Map<string, DealResult>> {
  const rows = await db.order.groupBy({
    by: ["dealId"],
    where: { storeId, dealId: { not: null }, status: { not: "CANCELLED" } },
    _count: { _all: true },
    _sum: { total: true, discount: true },
  });
  return new Map(rows.map((r) => [r.dealId!, { orders: r._count._all, sold: r._sum.total ?? 0, given: r._sum.discount ?? 0 }]));
}
