import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui/misc";
import { ProductImport } from "@/components/painel/product-import";
import { importProducts } from "../actions";

export const metadata: Metadata = { title: "Importar produtos" };

export default async function ImportarProdutosPage() {
  const { store } = await requireMerchant();
  const [limits, products] = await Promise.all([
    getStoreLimits(store.id),
    db.product.findMany({ where: { storeId: store.id }, select: { name: true } }),
  ]);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <Link href="/painel/produtos" className="inline-flex items-center gap-1 text-[13.5px] font-medium text-fg-2 hover:text-ink">
        <ChevronLeft className="size-4" /> Produtos
      </Link>
      <PageHeader
        eyebrow="Produtos"
        emoji="📋"
        title="Importar planilha"
        description="Copie as colunas do Excel ou do Google Planilhas e cole aqui. Os produtos entram de uma vez; as fotos você coloca depois."
      />
      <ProductImport
        action={importProducts}
        existingNames={products.map((p) => p.name)}
        maxProducts={limits.maxProducts}
      />
    </div>
  );
}
