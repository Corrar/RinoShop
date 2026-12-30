import type { Category, Store } from "@prisma/client";
import { SavedToast } from "@/components/painel/limit-meter";
import { isAndroidApp } from "@/lib/app-mode-server";
import { getStoreLimits } from "@/lib/billing";
import { saleRowSelect, saleView } from "@/lib/combo";
import { db } from "@/lib/db";
import { loadItemChecks } from "@/lib/item-check/server";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { loadVariants } from "@/lib/variants-server";
import { productEmoji } from "@/lib/visuals";
import { productSaved } from "@/app/painel/produtos/saved";
import { oneNotice, pieceRow, tabFrom } from "./list";
import { PiecesList } from "./pieces-list";

/** Painel › Peças: a lista da loja de roupa, da mais nova para a mais antiga */
export async function PiecesPage({ store, filtro, busca, salvo }: { store: Store & { category: Category }; filtro: unknown; busca: unknown; salvo: unknown }) {
  const [products, limits, checks, inApp] = await Promise.all([
    db.product.findMany({ where: { storeId: store.id }, // as que entraram juntas ficam na ordem das fotos
      orderBy: [{ createdAt: "desc" }, { sortOrder: "asc" }], select: { ...saleRowSelect, section: true, tags: true, imageUrl: true } }),
    getStoreLimits(store.id),
    // é só um aviso: se a conferência falhar, a lista abre do mesmo jeito
    loadItemChecks(store).catch((e) => {
      console.error("[item-check] aviso em Peças", e);
      return { items: [], pending: 0 };
    }),
    isAndroidApp(),
  ]);
  const variants = await loadVariants(products.map((p) => p.id));
  const byId = new Map(products.map((p) => [p.id, p]));
  const max = limits.maxProducts;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 sm:gap-6">
      <SavedToast message={productSaved(salvo, store.status, "fashion")} />
      <PiecesList
        pieces={products.map((p) => pieceRow(p, variants.get(p.id), store, productEmoji(p, store.category, store.serviceKind)))}
        tab={tabFrom(filtro)}
        search={typeof busca === "string" ? busca.slice(0, 60) : ""}
        toCount={filtro === "semquantidade"}
        notice={oneNotice({
          stuck: products.filter((p) => p.available && saleView(p, byId, "fashion").short.length > 0),
          used: products.length,
          max,
          check: checks.items.length,
          inApp,
        })}
        full={max != null && products.length >= max}
        photo={productPhotoEnabled()}
        storeSlug={store.slug}
        asks={store.catalogOnRequest}
      />
    </div>
  );
}
