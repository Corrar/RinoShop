import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui/misc";
import { ProductImport } from "@/components/painel/product-import";
import { servicePack, storeExamples } from "@/lib/trade-fill";
import { keepsOwnPrice } from "@/lib/list-price";
import { storeServiceKind } from "@/lib/service-kinds";
import { itemsTitle, storeKindOf } from "@/lib/verticals";
import { importProducts } from "../actions";

export const metadata: Metadata = { title: "Importar planilha" };

export default async function ImportarProdutosPage() {
  const { store } = await requireMerchant();
  const [limits, products] = await Promise.all([
    getStoreLimits(store.id),
    db.product.findMany({ where: { storeId: store.id }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }], select: { name: true, price: true, options: true, measure: true, course: true } }),
  ]);
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const serviceKind = storeServiceKind({ ...store, categorySlug: store.category.slug });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <Link href="/painel/produtos" className="inline-flex items-center gap-1 text-[13.5px] font-medium text-fg-2 hover:text-ink">
        <ChevronLeft className="size-4" /> {itemsTitle(kind)}
      </Link>
      <PageHeader
        eyebrow={itemsTitle(kind)}
        title="Importar planilha"
        description={`Copie as colunas do Excel ou do Google Planilhas e cole aqui. ${kind === "fashion" ? "As peças" : "Os produtos"} entram de uma vez; as fotos você coloca depois.`}
      />
      <ProductImport
        action={importProducts}
        existing={products.map((p) => ({ name: p.name, keeps: keepsOwnPrice(p) }))}
        maxProducts={limits.maxProducts}
        storeSlug={store.slug}
        kind={kind}
        examples={storeExamples({ kind, categorySlug: store.category.slug, serviceKind }, servicePack({ ...store, categorySlug: store.category.slug }))}
      />
    </div>
  );
}
