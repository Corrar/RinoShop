import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { openedMark } from "@/lib/opened-mark";
import { BigHeader } from "@/components/painel/surface";
import { PortfolioForm } from "@/components/painel/portfolio-form";
import { portfolioContext, toFormItem } from "../data";

export const metadata: Metadata = { title: "Editar trabalho" };

export default async function EditPortfolioItemPage(props: PageProps<"/painel/trabalhos/[id]">) {
  const { id } = await props.params;
  const { store, products, health, isService, serviceKind } = await portfolioContext();
  const row = await db.portfolioItem.findFirst({ where: { id, storeId: store.id } });
  if (!row) notFound();
  return (
    <div className="grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-6">
      <BigHeader eyebrow={isService ? "Trabalhos realizados" : "Galeria"} title="Editar trabalho" />
      <PortfolioForm item={toFormItem(row)} opened={openedMark("work", row)} products={products} health={health} isService={isService} serviceKind={serviceKind} storeSlug={store.slug} />
    </div>
  );
}
