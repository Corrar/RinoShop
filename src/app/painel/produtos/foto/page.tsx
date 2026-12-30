import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/ui/misc";
import { ProductPhoto } from "@/components/painel/product-photo";
import { importPhotoProducts } from "../actions";
import { readAddonGroup } from "@/lib/addons";
import { canBeChoice } from "@/lib/addon-suspects";
import { keepsOwnPrice, listPrice } from "@/lib/list-price";
import { priceText } from "@/lib/price-type";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { redirect } from "next/navigation";
import { itemsTitle, photoListWord, storeKindOf } from "@/lib/verticals";

export const metadata: Metadata = { title: "Cadastrar por foto" };

export default async function CadastrarPorFotoPage() {
  const { store } = await requireMerchant();
  // leitura desligada: a tela só mostraria o erro depois da foto escolhida
  if (!productPhotoEnabled()) redirect("/painel/produtos");
  const [limits, products, addons] = await Promise.all([
    getStoreLimits(store.id),
    db.product.findMany({
      where: { storeId: store.id },
      orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      select: { id: true, name: true, section: true, price: true, promoPrice: true, priceType: true, options: true, measure: true, build: true, comboItems: true, course: true },
    }),
    db.addonGroup.findMany({ where: { storeId: store.id }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }] }),
  ]);
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <Link href="/painel/produtos" className="-my-3 inline-flex min-h-11 items-center gap-1 justify-self-start pr-3 text-[13.5px] font-medium text-fg-2 hover:text-ink">
        <ChevronLeft className="size-4" /> {itemsTitle(kind)}
      </Link>
      <PageHeader
        title={`Ler ${photoListWord(kind)}`}
        description={`Envie a foto ou o PDF ${kind === "food" ? "do cardápio" : "da sua tabela de preços"}. A gente preenche os itens, os preços e os adicionais, e nada entra na loja sem você ver.`}
      />
      <ProductPhoto action={importPhotoProducts} addons={addons.flatMap((g) => readAddonGroup(g) ?? []).map(({ name, choices }) => ({ name, choices: choices.map((c) => ({ name: c.name, price: c.price })) }))} existing={products.map((p) => ({ id: p.id, name: p.name, section: p.section, price: p.price, promoPrice: p.promoPrice, priceType: p.priceType, shown: priceText(listPrice(p)), keeps: keepsOwnPrice(p), choice: canBeChoice(p) }))} maxProducts={limits.maxProducts} storeSlug={store.slug} kind={kind} />
    </div>
  );
}
