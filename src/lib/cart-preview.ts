import "server-only";
import { acceptingNow } from "./order-pause";
import { db } from "@/lib/db";
import { getStoreLimits, visibleStoreWhere } from "@/lib/billing";
import { priceEstimate } from "@/lib/price-type";
import { parseOptionGroups, resolveLines, subtotalOf, type CartProduct, type StoredLine } from "@/lib/cart";
import { isDiscreetStore } from "@/lib/cart-reminder-rules";
import { productEmoji } from "@/lib/visuals";

/** Linha da sacola como o aparelho manda: só o necessário para preço e foto. */
export type PreviewLine = { productId: string; qty: number; options: string[] };

export type CartPreview = {
  store: {
    name: string;
    slug: string;
    logoUrl: string | null;
    brandColor: string;
    /** horário cru: o aparelho calcula "aberto/fechado" na hora em que mostra (não envelhece) */
    openingHours: string | null;
    acceptingOrders: boolean;
  };
  /** farmácia/saúde: sem nomes nem fotos dos itens, a tela do início é vista por outros */
  discreet: boolean;
  /** um por produto (escolhas diferentes somam), na ordem da sacola; vazio quando discreet */
  items: { productId: string; name: string; qty: number; imageUrl: string | null; emoji: string }[];
  /** itens que ainda valem na sacola */
  count: number;
  /** centavos, com o preço atual do cardápio (promoção e adicionais inclusos) */
  subtotal: number;
  estimate: "QUOTE" | "FROM" | null;
};

/**
 * A prévia do cartão "Sacola esperando": a mesma conta que a sacola faz, a partir do cardápio
 * que a página pública mostra. Loja fora do ar para o público: null, e o cartão some.
 */
export async function getCartPreview(storeId: string, lines: PreviewLine[]): Promise<CartPreview | null> {
  const store = await db.store.findFirst({
    where: { AND: [await visibleStoreWhere(), { id: storeId }] },
    select: {
      name: true,
      slug: true,
      logoUrl: true,
      brandColor: true,
      openingHours: true,
      acceptingOrders: true,
      pausedUntil: true,
      serviceKind: true,
      category: { select: { slug: true, icon: true } },
      extraCategory: { select: { slug: true } },
    },
  });
  if (!store) return null;
  const ids = [...new Set(lines.map((l) => l.productId))];
  // plano rebaixado: só o que o cardápio público mostra (a mesma ordem e o mesmo corte)
  const limits = await getStoreLimits(storeId);
  const shown =
    limits.maxProducts != null
      ? new Set(
          (
            await db.product.findMany({
              where: { storeId },
              orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
              take: limits.maxProducts,
              select: { id: true },
            })
          ).map((p) => p.id),
        )
      : null;
  const wanted = shown ? ids.filter((id) => shown.has(id)) : ids;
  const rows = wanted.length
    ? await db.product.findMany({
        where: { id: { in: wanted }, storeId },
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
  const discreet = isDiscreetStore({ categorySlug: store.category.slug, extraCategorySlug: store.extraCategory?.slug ?? null, serviceKind: store.serviceKind });

  // o mesmo produto com escolhas diferentes vira uma entrada só (senão "Pizza e Pizza")
  const byProduct = new Map<string, CartPreview["items"][number]>();
  if (!discreet) {
    const row = new Map(rows.map((p) => [p.id, p]));
    for (const l of resolved) {
      const seen = byProduct.get(l.productId);
      if (seen) seen.qty += l.qty;
      else {
        const p = row.get(l.productId)!;
        byProduct.set(l.productId, { productId: l.productId, name: l.name, qty: l.qty, imageUrl: p.imageUrl, emoji: productEmoji(p, store.category) });
      }
    }
  }
  return {
    store: {
      name: store.name,
      slug: store.slug,
      logoUrl: store.logoUrl,
      brandColor: store.brandColor,
      openingHours: store.openingHours,
      acceptingOrders: acceptingNow(store),
    },
    discreet,
    items: [...byProduct.values()],
    count: resolved.reduce((s, l) => s + l.qty, 0),
    subtotal: subtotalOf(resolved),
    estimate: priceEstimate(resolved.map((l) => l.priceType)),
  };
}
