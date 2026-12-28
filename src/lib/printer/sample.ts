import "server-only";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

/** Dois produtos da loja para a prévia da impressora ficar com a cara dela. O exemplo cobra por item: por kg, por mês ou sob orçamento não serve */
export const sampleProducts = (storeId: string) =>
  db.product.findMany({
    where: { storeId, price: { gt: 0 }, measure: { equals: Prisma.AnyNull }, priceType: { not: "QUOTE" }, course: { equals: Prisma.DbNull } },
    orderBy: [{ available: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
    take: 2,
    select: { name: true, price: true, section: true },
  });
