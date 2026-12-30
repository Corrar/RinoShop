import "server-only";
import { db } from "@/lib/db";
import { usualSizes, type Usual } from "./usual";

/** peças mais novas que entram na conta: sobra para 12 de cada seção, sem ler o catálogo inteiro */
const READ = 300;

/** Os tamanhos de costume de cada seção da loja */
export async function loadUsual(storeId: string): Promise<Usual[]> {
  return usualSizes(await db.product.findMany({ where: { storeId }, orderBy: { createdAt: "desc" }, take: READ, select: { section: true, options: true, createdAt: true } }));
}
