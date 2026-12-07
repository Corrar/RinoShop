import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";
import { getStoreLimits } from "@/lib/billing";

/* Consultas extras da página da loja (complementam getStorePage de ./public) */

/** Cardápio completo, incluindo itens indisponíveis (exibidos em cinza) */
export const getStoreMenu = cache(async (storeId: string) => {
  const limits = await getStoreLimits(storeId);
  return db.product.findMany({
    // plano rebaixado: o cardápio público mostra só o que o plano atual permite
    ...(limits.maxProducts != null ? { take: limits.maxProducts } : {}),
    where: { storeId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      name: true,
      description: true,
      price: true,
      promoPrice: true,
      imageUrl: true,
      section: true,
      tags: true,
      available: true,
      featured: true,
    },
  });
});

export type StoreMenuRow = Awaited<ReturnType<typeof getStoreMenu>>[number];

/** Distribuição das notas (todas as avaliações, não só as carregadas na página) */
export const getRatingDistribution = cache(async (storeId: string) => {
  const rows = await db.review.groupBy({ by: ["rating"], where: { storeId }, _count: { _all: true } });
  const dist: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of rows) if (r.rating >= 1 && r.rating <= 5) dist[r.rating as 1 | 2 | 3 | 4 | 5] = r._count._all;
  return dist;
});
