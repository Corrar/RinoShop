import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui/misc";
import { ProductPhoto } from "@/components/painel/product-photo";
import { importPhotoProducts } from "../actions";
import { keepsOwnPrice, listPrice } from "@/lib/list-price";
import { priceText } from "@/lib/price-type";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { redirect } from "next/navigation";
import { photoListWord, storeKindOf } from "@/lib/verticals";

export const metadata: Metadata = { title: "Cadastrar por foto" };

export default async function CadastrarPorFotoPage() {
  const { store } = await requireMerchant();
  // leitura desligada: a tela só mostraria o erro depois da foto escolhida
  if (!productPhotoEnabled()) redirect("/painel/produtos");
  const [limits, products] = await Promise.all([
    getStoreLimits(store.id),
    db.product.findMany({
      where: { storeId: store.id },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, name: true, section: true, price: true, promoPrice: true, priceType: true, options: true, measure: true },
    }),
  ]);
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <Link href="/painel/produtos" className="inline-flex items-center gap-1 text-[13.5px] font-medium text-fg-2 hover:text-ink">
        <ChevronLeft className="size-4" /> Produtos
      </Link>
      <PageHeader
        eyebrow="Produtos"
        title={`Ler ${photoListWord(kind)}`}
        description={`Fotografe ${kind === "food" ? "seu cardápio, tabela de preços ou prateleira" : "sua tabela de preços ou prateleira"}. A gente monta a lista de produtos e você confere antes de salvar. A foto de cada produto você coloca depois, dentro do produto.`}
      />
      <ProductPhoto action={importPhotoProducts} existing={products.map((p) => ({ id: p.id, name: p.name, section: p.section, price: p.price, priceType: p.priceType, shown: priceText(listPrice(p)), keeps: keepsOwnPrice(p) }))} maxProducts={limits.maxProducts} storeSlug={store.slug} kind={kind} />
    </div>
  );
}
