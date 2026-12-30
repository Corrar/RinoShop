import { isDiscreetStore } from "./cart-reminder-rules";
import { tradeOf, type KitStore } from "./trade-kits";
import { cleanPack, PACKS } from "./trade-packs";
import { storeKindOf } from "./verticals";

/** O que buscar da loja para saber se ela atende saúde */
export const discreetSelect = {
  name: true,
  trade: true,
  serviceKind: true,
  offersServices: true,
  categoryOther: true,
  category: { select: { slug: true } },
  extraCategory: { select: { slug: true } },
} as const;
type Row = KitStore & { category: { slug: string }; extraCategory?: { slug: string } | null };

/**
 * isDiscreetStore e mais a profissão: a nutricionista cadastrada em Serviços também atende saúde. O ramo só conta em quem
 * presta serviço: a loja que virou pizzaria guarda o ramo antigo, que a tela nem mostra mais. Puro
 */
export function discreetStore({ category, extraCategory, ...s }: Row): boolean {
  const pack = cleanPack(s.trade);
  if (tradeOf({ ...s, categorySlug: category.slug }) !== null || (pack && PACKS[pack].kind === "health")) return true;
  const sells = s.offersServices === false && storeKindOf({ categorySlug: category.slug }) !== "service";
  return isDiscreetStore({ categorySlug: category.slug, extraCategorySlug: extraCategory?.slug ?? null, serviceKind: sells ? null : (s.serviceKind ?? null) });
}
