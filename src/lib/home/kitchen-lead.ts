import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { productEmoji } from "@/lib/visuals";
import { NO_LEAD, type HomeCtx, type Lead } from "./types";

export type KitchenRow = { id: string; name: string; imageUrl: string | null; emoji: string; available: boolean; /** contou e zerou: volta pela ficha, com a quantidade */ empty: boolean; /** clientes no "Avise-me quando voltar" */ waiting: number; /** em 30 dias */ sold: number };
/** O que tem hoje, com a chave de esgotado (grupo kitchen) */
export type KitchenLeadData = { rows: KitchenRow[]; /** itens no cardápio */ total: number };

const ROWS = 5;
/** com prato saindo, os esgotados deixam lugar para ele: é nele que a chave mais serve */
const OUT_ROWS = 3;
const DAYS_30 = 30 * 86_400_000;
const select = { id: true, name: true, section: true, tags: true, imageUrl: true, available: true, stock: true, _count: { select: { stockAlerts: true } } } satisfies Prisma.ProductSelect;

/** Esgotados primeiro, depois os mais pedidos; faltando, os primeiros do cardápio. Sem números: a cozinha mostra a fila de pedidos */
export async function loadKitchenLead({ store, now }: HomeCtx): Promise<Lead<KitchenLeadData>> {
  const mine = { storeId: store.id };
  const since = new Date(now.getTime() - DAYS_30);
  const [total, soldOut, out, sales] = await Promise.all([
    db.product.count({ where: mine }),
    // a mesma conta de "Para resolver"
    db.product.findMany({ where: { ...mine, available: false, OR: [{ stock: { lte: 0 } }, { stockAlerts: { some: {} } }] }, select: { id: true } }),
    // fora do ar há muito tempo e sem ninguém esperando é prato de outra época, não o de hoje
    db.product.findMany({
      where: { ...mine, available: false, OR: [{ stockAlerts: { some: {} } }, { updatedAt: { gte: since } }] },
      orderBy: [{ stockAlerts: { _count: "desc" } }, { updatedAt: "desc" }],
      take: ROWS,
      select,
    }),
    db.orderItem.groupBy({
      by: ["productId"],
      where: { product: { ...mine, available: true }, order: { ...mine, channel: "APP", status: { not: "CANCELLED" }, createdAt: { gte: since } } },
      _sum: { qty: true },
      orderBy: [{ _sum: { qty: "desc" } }, { productId: "asc" }],
      take: ROWS,
    }),
  ]);
  if (!total) return NO_LEAD;
  const sold = new Map(sales.flatMap((s) => (s.productId ? [[s.productId, s._sum.qty ?? 0] as const] : [])));
  const best = await db.product.findMany({ where: { ...mine, id: { in: [...sold.keys()] } }, select });
  const more = sold.size + out.length < ROWS ? await db.product.findMany({ where: { ...mine, available: true, id: { notIn: [...sold.keys()] } }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], take: ROWS, select }) : [];
  const ready = [...best.sort((a, b) => sold.get(b.id)! - sold.get(a.id)!), ...more];
  const gone = out.slice(0, Math.max(OUT_ROWS, ROWS - ready.length));
  const rows = [...gone, ...ready].slice(0, ROWS).map(
    (p): KitchenRow => ({ id: p.id, name: p.name, imageUrl: p.imageUrl, emoji: productEmoji(p, store.category, store.serviceKind), available: p.available, empty: !p.available && p.stock !== null && p.stock <= 0, waiting: p._count.stockAlerts, sold: sold.get(p.id) ?? 0 }),
  );
  // "esgotados" só sai de "Para resolver" se todos eles estão aqui
  return { data: { rows, total }, cells: {}, covers: soldOut.every((s) => rows.some((r) => r.id === s.id)) ? ["esgotados"] : [] };
}
