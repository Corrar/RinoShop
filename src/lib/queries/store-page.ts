import "server-only";
import { Prisma } from "@prisma/client";
import { cache } from "react";
import { db } from "@/lib/db";
import { getStoreLimits } from "@/lib/billing";
import { getStoreInstagram } from "@/lib/instagram/posts";
import { withVariants } from "@/lib/variant-order";

/* Consultas extras da página da loja (complementam getStorePage de ./public) */

/** Cardápio completo, incluindo itens indisponíveis (exibidos em cinza) */
export const getStoreMenu = cache(async (storeId: string) => {
  const limits = await getStoreLimits(storeId);
  const rows = await db.product.findMany({
    // plano rebaixado: o cardápio público mostra só o que o plano atual permite
    ...(limits.maxProducts != null ? { take: limits.maxProducts } : {}),
    where: { storeId },
    // a mesma ordem de productsOutsidePlan (lib/billing.ts), com o id no desempate
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      name: true,
      description: true,
      price: true,
      promoPrice: true,
      imageUrl: true,
      photos: true,
      section: true,
      tags: true,
      available: true,
      featured: true,
      stock: true,
      leadTimeDays: true,
      durationMin: true,
      questions: true,
      priceType: true,
      options: true,
      measure: true,
      serves: true,
      requiresPrescription: true,
      comboItems: true,
      build: true,
      saleHours: true,
      course: true,
      monthly: true,
      createdAt: true,
      sortOrder: true,
    },
  });
  // roupa: unidades de cada tamanho e cor ([] = a peça não controla por tamanho)
  return withVariants(rows);
});

/** Quantas vezes cada produto foi enviado em pedidos pelo WhatsApp nos últimos 30 dias */
export const getProductOrderCounts = cache(async (storeId: string) => {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [rows, courses] = await Promise.all([
    db.storeEvent.groupBy({
      by: ["refId"],
      where: { storeId, type: "PRODUCT_ORDER", createdAt: { gte: since }, refId: { not: null } },
      _count: { _all: true },
    }),
    // o que virou curso não se pede mais
    db.product.findMany({ where: { storeId, NOT: { course: { equals: Prisma.DbNull } } }, select: { id: true } }),
  ]);
  const out = new Set(courses.map((c) => c.id));
  return new Map(rows.filter((r) => !out.has(r.refId!)).map((r) => [r.refId as string, r._count._all]));
});

export type StoreMenuRow = Awaited<ReturnType<typeof getStoreMenu>>[number];

/** Distribuição das notas (todas as avaliações, não só as carregadas na página) */
export const getRatingDistribution = cache(async (storeId: string) => {
  const rows = await db.review.groupBy({ by: ["rating"], where: { storeId, hiddenAt: null }, _count: { _all: true } });
  const dist: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of rows) if (r.rating >= 1 && r.rating <= 5) dist[r.rating as 1 | 2 | 3 | 4 | 5] = r._count._all;
  return dist;
});

/** Trabalhos da loja na ordem do painel; a página filtra com `visiblePortfolio` */
export const getStorePortfolio = cache(async (storeId: string) =>
  db.portfolioItem.findMany({
    where: { storeId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    take: 30,
    select: { id: true, kind: true, title: true, details: true, description: true, images: true, productId: true },
  }),
);

/** Posts do Instagram da página (conta conectada ou links colados) */
export const getStoreInstagramSection = cache(async (storeId: string) => getStoreInstagram(storeId));

