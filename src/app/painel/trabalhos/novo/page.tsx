import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { PORTFOLIO_MAX_ITEMS } from "@/lib/portfolio";
import { BigHeader } from "@/components/painel/surface";
import { NewPortfolioForm } from "@/components/painel/portfolio-form";
import { portfolioContext } from "../data";

export const metadata: Metadata = { title: "Novo trabalho" };

export default async function NewPortfolioItemPage() {
  const { store, products, health, isService, serviceKind } = await portfolioContext();
  if ((await db.portfolioItem.count({ where: { storeId: store.id } })) >= PORTFOLIO_MAX_ITEMS) redirect("/painel/trabalhos");
  return (
    <div className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-6">
      <BigHeader eyebrow={isService ? "Trabalhos realizados" : "Galeria"} title="Novo trabalho" description="Título e fotos bastam; o resto é opcional." />
      <NewPortfolioForm products={products} health={health} isService={isService} serviceKind={serviceKind} storeSlug={store.slug} />
    </div>
  );
}
