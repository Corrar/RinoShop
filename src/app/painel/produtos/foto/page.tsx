import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui/misc";
import { ProductPhoto } from "@/components/painel/product-photo";
import { importPhotoProducts } from "../actions";

export const metadata: Metadata = { title: "Cadastrar por foto" };

export default async function CadastrarPorFotoPage() {
  const { store } = await requireMerchant();
  const [limits, products] = await Promise.all([
    getStoreLimits(store.id),
    db.product.findMany({ where: { storeId: store.id }, select: { name: true } }),
  ]);
  return (
    <div className="grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-5">
      <Link href="/painel/produtos" className="inline-flex items-center gap-1 text-[13.5px] font-medium text-fg-2 hover:text-ink">
        <ChevronLeft className="size-4" /> Produtos
      </Link>
      <PageHeader
        eyebrow="Produtos"
        title="Cadastrar por foto"
        description="Fotografe seu cardápio, tabela de preços ou prateleira. A gente monta a lista e você confere antes de salvar."
      />
      <ProductPhoto action={importPhotoProducts} existingNames={products.map((p) => p.name)} maxProducts={limits.maxProducts} />
    </div>
  );
}
