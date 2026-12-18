import "server-only";
import { db } from "@/lib/db";
import { openState } from "@/lib/hours";
import { priceEstimate } from "@/lib/price-type";
import { parseOptionGroups, resolveLines, subtotalOf, type CartProduct, type StoredLine } from "@/lib/cart";
import { productEmoji } from "@/lib/visuals";

/** Linha da sacola como o aparelho manda: só o necessário para preço e foto. */
export type PreviewLine = { productId: string; qty: number; options: string[] };

export type CartPreview = {
  store: { name: string; slug: string; logoUrl: string | null; brandColor: string; open: boolean; openLabel: string };
  /** itens que ainda estão no cardápio, na ordem da sacola */
  items: { productId: string; name: string; qty: number; imageUrl: string | null; emoji: string }[];
  /** centavos, com o preço atual do cardápio (promoção e adicionais inclusos) */
  subtotal: number;
  estimate: "QUOTE" | "FROM" | null;
};

/**
 * A prévia do cartão "Sacola esperando": a mesma conta que a sacola faz, a partir do catálogo atual.
 * Loja fora do ar (suspensa, apagada, inexistente): null, e o cartão some.
 */
export async function getCartPreview(storeId: string, lines: PreviewLine[], now = new Date()): Promise<CartPreview | null> {
  const store = await db.store.findFirst({
    where: { id: storeId, status: "ACTIVE", deletedAt: null },
    select: { name: true, slug: true, logoUrl: true, brandColor: true, openingHours: true, category: { select: { slug: true, icon: true } } },
  });
  if (!store) return null;
  const ids = [...new Set(lines.map((l) => l.productId))];
  const rows = ids.length
    ? await db.product.findMany({
        where: { id: { in: ids }, storeId },
        select: { id: true, name: true, price: true, promoPrice: true, available: true, options: true, priceType: true, requiresPrescription: true, imageUrl: true, section: true, tags: true },
      })
    : [];
  const catalog = new Map<string, CartProduct>(
    rows.map((p) => [
      p.id,
      {
        id: p.id,
        name: p.name,
        price: p.price,
        promoPrice: p.promoPrice,
        available: p.available,
        options: parseOptionGroups(p.options),
        priceType: p.priceType,
        requiresPrescription: p.requiresPrescription,
      },
    ]),
  );
  const stored: StoredLine[] = lines.map((l, i) => ({ key: String(i), productId: l.productId, qty: l.qty, note: "", options: l.options }));
  const resolved = resolveLines(stored, catalog);
  const byId = new Map(rows.map((p) => [p.id, p]));
  const state = openState(store.openingHours, now);
  return {
    store: { name: store.name, slug: store.slug, logoUrl: store.logoUrl, brandColor: store.brandColor, open: state.open, openLabel: state.label },
    items: resolved.map((l) => {
      const p = byId.get(l.productId)!;
      return { productId: l.productId, name: l.name, qty: l.qty, imageUrl: p.imageUrl, emoji: productEmoji(p, store.category) };
    }),
    subtotal: subtotalOf(resolved),
    estimate: priceEstimate(resolved.map((l) => l.priceType)),
  };
}
