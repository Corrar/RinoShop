import "server-only";
import { db } from "@/lib/db";

/** Dois produtos da loja para a prévia da impressora ficar com a cara dela */
export const sampleProducts = (storeId: string) =>
  db.product.findMany({
    where: { storeId, price: { gt: 0 } },
    orderBy: [{ available: "desc" }, { sortOrder: "asc" }, { createdAt: "asc" }],
    take: 2,
    select: { name: true, price: true },
  });
