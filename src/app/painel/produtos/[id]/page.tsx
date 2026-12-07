import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui/misc";
import { productEmoji } from "@/lib/visuals";
import { ProductForm } from "@/components/painel/product-form";
import { deleteProduct, saveProduct } from "../actions";

export const metadata: Metadata = { title: "Editar produto" };

export default async function EditarProdutoPage({ params }: PageProps<"/painel/produtos/[id]">) {
  const { id } = await params;
  const { store } = await requireMerchant();
  const product = await db.product.findFirst({ where: { id, storeId: store.id } });
  if (!product) notFound();
  const sections = await db.product.findMany({
    where: { storeId: store.id },
    distinct: ["section"],
    select: { section: true },
  });

  return (
    <div className="grid gap-6">
      <PageHeader eyebrow="Produtos" emoji={productEmoji(product, store.category)} title={product.name} description="Altere o que precisar e salve." />
      <ProductForm
        action={saveProduct}
        deleteAction={deleteProduct.bind(null, product.id)}
        sections={sections.map((s) => s.section)}
        category={store.category}
        product={product}
      />
    </div>
  );
}
