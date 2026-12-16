import type { Metadata } from "next";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { ButtonLink } from "@/components/ui/button";
import { Crown } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { ProductForm } from "@/components/painel/product-form";
import { storeKindOf } from "@/lib/verticals";
import { cleanServiceKind, defaultServiceKind } from "@/lib/service-kinds";
import { saveProduct } from "../actions";

export const metadata: Metadata = { title: "Novo produto" };

export default async function NovoProdutoPage() {
  const { store } = await requireMerchant();
  const [limits, count, sections] = await Promise.all([
    getStoreLimits(store.id),
    db.product.count({ where: { storeId: store.id } }),
    db.product.findMany({ where: { storeId: store.id }, distinct: ["section"], select: { section: true } }),
  ]);
  const reached = limits.maxProducts != null && count >= limits.maxProducts;
  const maxOrder = await db.product.aggregate({ where: { storeId: store.id }, _max: { sortOrder: true } });
  // loja que trabalha sob encomenda: o produto novo já vem com o prazo do último cadastrado
  const last = await db.product.findFirst({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, select: { leadTimeDays: true } });

  return (
    <div className="grid gap-6">
      <PageHeader eyebrow="Produtos" title="Novo produto" description="Preencha o básico — dá para editar depois." />
      {reached ? (
        <EmptyState
          icon={<Crown />}
          title={`Seu plano permite até ${limits.maxProducts} produtos`}
          description="Para cadastrar mais, escolha um plano maior. Você também pode excluir produtos que não vende mais."
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <ButtonLink href="/painel/plano" variant="coral">
                Ver planos
              </ButtonLink>
              <ButtonLink href="/painel/produtos" variant="secondary">
                Voltar
              </ButtonLink>
            </div>
          }
        />
      ) : (
        <ProductForm
          action={saveProduct}
          sections={sections.map((s) => s.section)}
          category={store.category}
          services={storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service"}
          serviceKind={cleanServiceKind(store.serviceKind) ?? defaultServiceKind(store.category.slug)}
          product={{
            name: "",
            description: "",
            price: null,
            promoPrice: null,
            imageUrl: null,
            section: sections[0]?.section ?? "Destaques",
            tags: "",
            available: true,
            stock: null,
            leadTimeDays: last?.leadTimeDays ?? null,
            featured: false,
            requiresPrescription: false,
            sortOrder: (maxOrder._max.sortOrder ?? -1) + 1,
            options: [],
          }}
        />
      )}
    </div>
  );
}
