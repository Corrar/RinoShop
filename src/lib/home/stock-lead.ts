import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { productEmoji } from "@/lib/visuals";
import { NO_LEAD, type HomeCtx, type Lead } from "./types";

export type StockRow = {
  id: string;
  name: string;
  imageUrl: string | null;
  emoji: string;
  available: boolean;
  /** quantas tem; null = a loja não conta este item */
  stock: number | null;
  /** quantidade por tamanho: repõe na ficha */
  sized: boolean;
  /** clientes no "Avise-me quando voltar" */
  waiting: number;
};
/** O que acabou (grupo shop). `out`: quantos esgotados ao todo */
export type StockLeadData = { rows: StockRow[]; out: number };

const MAX_ROWS = 4;
/** "Restam 3", como nos mais vendidos */
const LOW = 3;
const DAYS_30 = 30 * 86_400_000;
const select = { id: true, name: true, section: true, tags: true, imageUrl: true, available: true, stock: true, _count: { select: { stockAlerts: true, variants: true } } } satisfies Prisma.ProductSelect;

/** Sem números: a página mostra a fila de pedidos. O bloco diz quantos esgotaram, na lista ou no "Ver": covers: ["esgotados"] */
export async function loadStockLead(ctx: HomeCtx): Promise<Lead<StockLeadData>> {
  const storeId = ctx.store.id;
  const since = new Date(ctx.now.getTime() - DAYS_30);
  // o mesmo filtro "Para repor" de Produtos
  const gone: Prisma.ProductWhereInput = { storeId, available: false, OR: [{ stock: { lte: 0 } }, { stockAlerts: { some: {} } }] };
  const [out, total, low] = await Promise.all([
    db.product.findMany({
      // esgotado há muito tempo e sem ninguém esperando não abre o dia: segue em "Para resolver"
      where: { AND: [gone, { OR: [{ stockAlerts: { some: {} } }, { updatedAt: { gte: since } }] }] },
      orderBy: [{ stockAlerts: { _count: "desc" } }, { updatedAt: "desc" }],
      take: MAX_ROWS,
      select,
    }),
    db.product.count({ where: gone }),
    // acabando só interessa no que está saindo: loja de peça única tem sempre uma de cada
    db.product.findMany({
      where: { storeId, available: true, stock: { gte: 1, lte: LOW }, orderItems: { some: { order: { storeId, status: { not: "CANCELLED" }, createdAt: { gte: since } } } } },
      orderBy: [{ stock: "asc" }, { updatedAt: "desc" }],
      take: MAX_ROWS,
      select,
    }),
  ]);
  const rows = [...out, ...low].slice(0, MAX_ROWS).map(
    (p): StockRow => ({ id: p.id, name: p.name, imageUrl: p.imageUrl, emoji: productEmoji(p, ctx.store.category, ctx.store.serviceKind), available: p.available, stock: p.stock, sized: p._count.variants > 0, waiting: p._count.stockAlerts }),
  );
  if (!rows.length) return NO_LEAD;
  return { data: { rows, out: total }, cells: {}, covers: ["esgotados"] };
}
