import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LinkWorks } from "@/components/painel/link/works";
import { BigHeader } from "@/components/painel/surface";
import { db } from "@/lib/db";
import { PORTFOLIO_MAX_ITEMS } from "@/lib/portfolio";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { portfolioContext } from "../data";

export const metadata: Metadata = { title: "Trazer pelo link" };

export default async function LinkWorksPage() {
  const { store, health, isService } = await portfolioContext();
  const room = PORTFOLIO_MAX_ITEMS - (await db.portfolioItem.count({ where: { storeId: store.id } }));
  if (!productPhotoEnabled() || room <= 0) redirect("/painel/trabalhos");
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <BigHeader eyebrow={isService ? "Trabalhos realizados" : "Galeria"} title="Trazer pelo link" description="As fotos do seu site viram trabalhos na sua página." />
      <LinkWorks room={room} health={health} />
    </div>
  );
}
