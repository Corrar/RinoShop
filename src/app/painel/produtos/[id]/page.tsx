import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui/misc";
import { ProductForm } from "@/components/painel/product-form";
import { storeKindOf } from "@/lib/verticals";
import { cleanServiceKind, defaultServiceKind } from "@/lib/service-kinds";
import { parseQuestions } from "@/lib/service-questions";
import { parseOptionGroups } from "@/lib/cart";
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
      <PageHeader eyebrow="Produtos" title={product.name} description="Altere o que precisar e salve." />
      <ProductForm
        action={saveProduct}
        deleteAction={deleteProduct.bind(null, product.id)}
        sections={sections.map((s) => s.section)}
        category={store.category}
        services={storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service"}
        serviceKind={cleanServiceKind(store.serviceKind) ?? defaultServiceKind(store.category.slug)}
        product={{ ...product, options: parseOptionGroups(product.options), questions: parseQuestions(product.questions) }}
      />
    </div>
  );
}
