import "server-only";
import { Prisma } from "@prisma/client";
import { pricedOptions } from "@/lib/build";
import { parseOptionGroups } from "@/lib/cart";
import { db } from "@/lib/db";
import { dearestPrice, shownPrice } from "@/lib/price-type";
import type { DealItem } from "@/components/painel/deal-utils";

/** Itens que podem entrar numa promoção do dia: sob orçamento não tem preço, curso é mensalidade e remédio com receita não se anuncia */
export const dealItemWhere = (storeId: string) =>
  ({ storeId, priceType: { not: "QUOTE" }, course: { equals: Prisma.DbNull }, requiresPrescription: false }) satisfies Prisma.ProductWhereInput;

/** Os itens da loja como o painel de promoções usa, na ordem do cardápio */
export async function getDealItems(storeId: string): Promise<(DealItem & { imageUrl: string | null })[]> {
  const rows = await db.product.findMany({
    where: dealItemWhere(storeId),
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, name: true, section: true, imageUrl: true, price: true, promoPrice: true, priceType: true, options: true, measure: true, monthly: true, build: true, comboItems: true },
  });
  return rows.map((p) => {
    const sized = { ...p, options: pricedOptions(p, parseOptionGroups(p.options)) };
    const s = shownPrice(sized);
    const price = s.promoPrice != null && s.promoPrice < s.price ? s.promoPrice : s.price;
    const top = p.measure ? 0 : dearestPrice(sized);
    return { id: p.id, name: p.name, section: p.section.trim(), imageUrl: p.imageUrl, price, ...(top > price ? { top } : {}), loose: Boolean(p.measure), ...(p.monthly ? { monthly: true } : {}) };
  });
}
