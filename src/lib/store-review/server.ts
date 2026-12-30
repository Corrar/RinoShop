import "server-only";
import { saleRowSelect, saleView, type SaleRow } from "@/lib/combo";
import { db } from "@/lib/db";
import { loadItemChecks, type CheckStore } from "@/lib/item-check/server";
import { cleanPriceType } from "@/lib/price-type";
import { canUseVariants, variantAxes, withAxes } from "@/lib/variants";
import { storeKindOf } from "@/lib/verticals";
import { choicePoints } from "./choices";
import { onRequestLeft } from "./on-request";
import { reviewStore, type ReviewFacts } from "./rules";
import type { StoreReview } from "./types";

/** tem mais de um tamanho ou cor, marcado ou não como eixo. Tamanho único não é escolha: usa só o estoque da peça */
const hasAxes = (options: unknown) => {
  const { size, color } = variantAxes(withAxes(options));
  return [size, color].some((g) => (g?.choices.length ?? 0) > 1);
};

/** countForSale, no banco */
const FOR_SALE = { available: true, requiresPrescription: false };

/** A loja de requireMerchant */
export type ReviewStore = ReviewFacts["store"] & CheckStore & { category: { slug: string } };

/** Busca os fatos e aplica as regras, em até 5 idas ao banco (medido em store-review-queries.test.ts). Quem chama já conferiu a loja da sessão */
export async function loadStoreReview(store: ReviewStore, now = new Date()): Promise<StoreReview> {
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const [rows, checks, more] = await Promise.all([
    db.product.findMany({ where: { storeId: store.id }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }], select: { ...saleRowSelect, section: true, imageUrl: true, updatedAt: true, ...(kind === "fashion" ? { _count: { select: { variants: true } } } : {}) } }),
    // sem o conferente a revisão sai do mesmo jeito, só não fala do jeito de cobrar
    loadItemChecks(store).then(
      (c) => c.items,
      (e) => {
        console.error("[store-review] conferência dos itens", e);
        return null;
      },
    ),
    // segunda categoria, trabalhos e veículos à venda, juntos
    db.store.findUnique({ where: { id: store.id }, select: { extraCategory: { select: { slug: true } }, _count: { select: { portfolio: true, vehicles: { where: { status: { not: "SOLD" } } } } } } }),
  ]);
  const byId = new Map<string, SaleRow>(rows.map((p) => [p.id, p]));
  const items = rows.map((p) => ({
    name: p.name,
    section: p.section,
    description: p.description,
    image: p.imageUrl,
    available: p.available,
    stuck: p.available && saleView(p, byId, kind).short.length > 0,
    receipt: p.requiresPrescription,
    course: p.course != null,
    quote: cleanPriceType(p.priceType) === "QUOTE",
    updatedAt: p.updatedAt,
    uncounted: kind === "fashion" && p.available && !p._count?.variants && canUseVariants(store, p) && hasAxes(p.options) ? p.id : null,
  }));
  // combo montado uma vez só tem o ponto dele: não conta de novo em "jeito de cobrar"
  const once = (checks ?? []).flatMap((c) => (c.verdict.fix.build ? [{ id: c.id, name: c.name, units: c.verdict.fix.build.units }] : []));
  const problems = checks && checks.length - once.length;
  return reviewStore({ store, items, choices: choicePoints(rows, kind, once), problems, works: more?._count.portfolio ?? 0, vehicles: more?._count.vehicles ?? 0, extraCategory: more?.extraCategory?.slug ?? null, now });
}

/** Início do painel: quantos itens à venda a loja tem com o "sob consulta" ligado sem precisar; 0 = nada a dizer. A mesma conta da revisão */
export async function onRequestReady(store: { id: string; catalogOnRequest: boolean; category: { slug: string } }): Promise<number> {
  if (!store.catalogOnRequest) return 0;
  const row = await db.store.findUnique({ where: { id: store.id }, select: { extraCategory: { select: { slug: true } }, _count: { select: { products: { where: FOR_SALE } } } } });
  const n = row?._count.products ?? 0;
  return onRequestLeft({ catalogOnRequest: true, categories: [store.category.slug, row?.extraCategory?.slug] }, n) ? n : 0;
}
