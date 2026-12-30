import "server-only";
import { currentIds } from "@/lib/cart";
import { parseComboItems } from "@/lib/combo";
import { db } from "@/lib/db";
import { countsStock, variantAxes, type Variant } from "@/lib/variants";
import { cutPrice, priceLock } from "./cut";
import { dealtPieces } from "./deals";
import { CUTS, type PieceFacts } from "./types";

const DAY = 86_400_000;
const daysAgo = (now: Date, at: Date) => Math.max(0, Math.floor((now.getTime() - at.getTime()) / DAY));
const newer = (a: Date | null | undefined, b: Date | null | undefined): Date | null => (a && b ? (a > b ? a : b) : (a ?? b ?? null));

type Row = Parameters<typeof priceLock>[0] & { price: number; requiresPrescription: boolean };
/** Dá para baixar com um toque: a mesma regra de quem grava (applyCuts), e o desconto cabe no preço */
const isPlain = (p: Row): boolean => !p.requiresPrescription && priceLock(p) === null && CUTS.every((pct) => cutPrice(p.price, pct) < p.price);

/** quem chama já sabe que a loja é de roupa */
const CLOTHES = { categorySlug: "moda" };

/**
 * O que o banco sabe de cada peça da loja, numa rodada só de consultas, sem nenhuma por peça. As vendas são as do balcão
 * ("Vendi") e as dos pedidos não cancelados; as linhas uma a uma só dos últimos 30 dias, e a data da última vem somada pelo banco.
 */
export async function loadFacts(store: { id: string }, now = new Date()): Promise<PieceFacts[]> {
  const [since30, since14] = [30, 14].map((d) => new Date(now.getTime() - d * DAY));
  const [products, grid, moves, lines, lastMoves, lastOrders, firstOrder, dealt] = await Promise.all([
    db.product.findMany({
      where: { storeId: store.id },
      orderBy: [{ createdAt: "desc" }, { sortOrder: "asc" }, { id: "asc" }],
      select: {
        id: true, name: true, section: true, imageUrl: true, available: true, stock: true, price: true, promoPrice: true, createdAt: true,
        priceType: true, options: true, measure: true, course: true, comboItems: true, leadTimeDays: true, requiresPrescription: true,
        _count: { select: { stockAlerts: true } },
      },
    }),
    db.productVariant.findMany({ where: { product: { storeId: store.id } }, select: { productId: true, sizeId: true, colorId: true, qty: true } }),
    db.pieceMove.findMany({ where: { storeId: store.id, kind: "COUNTER", createdAt: { gte: since30 } }, select: { productId: true, sizeId: true, qty: true, createdAt: true } }),
    db.orderItem.findMany({
      where: { productId: { not: null }, order: { storeId: store.id, status: { not: "CANCELLED" }, createdAt: { gte: since30 } } },
      select: { productId: true, qty: true, options: true, order: { select: { createdAt: true } } },
    }),
    db.pieceMove.groupBy({ by: ["productId", "kind"], where: { storeId: store.id }, _max: { createdAt: true }, _min: { createdAt: true } }),
    db.$queryRaw<{ productId: string; at: Date }[]>`
      SELECT i."productId", max(o."createdAt") AS at FROM "Order" o JOIN "OrderItem" i ON i."orderId" = o."id"
      WHERE o."storeId" = ${store.id} AND o."status" <> 'CANCELLED' AND i."productId" IS NOT NULL GROUP BY 1`,
    db.order.findFirst({ where: { storeId: store.id, status: { not: "CANCELLED" } }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    dealtPieces(store.id, now),
  ]);

  const variants = new Map<string, Variant[]>();
  for (const v of grid) {
    const row = { s: v.sizeId, c: v.colorId, q: v.qty };
    const list = variants.get(v.productId);
    if (list) list.push(row);
    else variants.set(v.productId, [row]);
  }
  /** a peça que saiu dentro de um combo também saiu */
  const parts = new Map(products.map((p) => [p.id, parseComboItems(p.comboItems)]));
  const each = (id: string, qty: number, fn: (id: string, qty: number) => void) => {
    fn(id, qty);
    for (const c of parts.get(id) ?? []) fn(c.productId, qty * c.qty);
  };

  type Sale = { qty: number; at: Date; /** ids das escolhas: o tamanho está entre elas */ picked: string[] };
  const sales = new Map<string, Sale[]>();
  const sell = (id: string, sale: Sale) => {
    const list = sales.get(id);
    if (list) list.push(sale);
    else sales.set(id, [sale]);
  };
  const lastSale = new Map<string, Date | null>();
  /** chegou, voltou à venda ou a contagem baixou: não é venda, mas alguém mexeu na peça */
  const lastTouch = new Map<string, Date | null>();
  let firstCounter: Date | null = null;
  for (const m of moves) sell(m.productId, { qty: m.qty, at: m.createdAt, picked: [m.sizeId] });
  for (const l of lines) {
    const picked = (Array.isArray(l.options) ? l.options : []).flatMap((o) => (o && typeof o === "object" && "id" in o && typeof o.id === "string" ? [o.id] : []));
    each(l.productId!, l.qty, (id, qty) => sell(id, { qty, at: l.order.createdAt, picked: id === l.productId ? picked : [] }));
  }
  for (const m of lastMoves) {
    if (m.kind !== "COUNTER") {
      lastTouch.set(m.productId, newer(lastTouch.get(m.productId), m._max.createdAt));
      continue;
    }
    lastSale.set(m.productId, m._max.createdAt);
    if (m._min.createdAt && (!firstCounter || m._min.createdAt < firstCounter)) firstCounter = m._min.createdAt;
  }
  for (const o of lastOrders) each(o.productId, 1, (id) => lastSale.set(id, newer(lastSale.get(id), o.at)));
  // quem vende no balcão: só vale desde que marca lá, porque o que saiu antes não ficou registrado
  const first = firstCounter ?? firstOrder?.createdAt ?? null;
  const firstSale = first ? daysAgo(now, first) : null;

  return products.map((p) => {
    const mine = sales.get(p.id) ?? [];
    const total = (from: Date) => mine.reduce((n, s) => n + (s.at >= from ? s.qty : 0), 0);
    const [sold, restocked] = [lastSale.get(p.id), lastTouch.get(p.id)];
    return {
      id: p.id,
      name: p.name,
      section: p.section,
      imageUrl: p.imageUrl,
      available: p.available,
      stock: p.stock,
      price: p.price,
      promoPrice: p.promoPrice,
      age: daysAgo(now, p.createdAt),
      lastSold: sold ? daysAgo(now, sold) : null,
      sold30: total(since30),
      sold14: total(since14),
      sizes: sizesOf(p.options, variants.get(p.id), mine),
      waiting: p._count.stockAlerts,
      restocked: restocked ? daysAgo(now, restocked) : null,
      plain: isPlain(p),
      countsStock: countsStock(CLOTHES, p),
      dealt: dealt(p),
      firstSale,
    };
  });
}

/** Só para a peça que conta por tamanho: nas outras não dá para saber se um tamanho acabou */
function sizesOf(options: unknown, variants: readonly Variant[] | undefined, sales: readonly { qty: number; picked: string[] }[]): PieceFacts["sizes"] {
  const size = variants?.length ? variantAxes(options).size : null;
  if (!size) return [];
  const sold = new Map<string, number>();
  for (const s of sales) {
    const ids = currentIds([size], s.picked);
    const hit = size.choices.find((c) => ids.includes(c.id));
    if (hit) sold.set(hit.id, (sold.get(hit.id) ?? 0) + s.qty);
  }
  return size.choices
    .map((c) => ({ id: c.id, name: c.name, sold: sold.get(c.id) ?? 0, left: variants!.reduce((n, v) => n + (v.s === c.id ? v.q : 0), 0) }))
    .sort((a, b) => b.sold - a.sold);
}
