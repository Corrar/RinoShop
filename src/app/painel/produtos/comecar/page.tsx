import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SuggestedReady } from "@/components/painel/suggested-ready";
import { SuggestedWorks } from "@/components/painel/suggested-works";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { isServiceStore, readyKind, readyMenus } from "@/lib/ready-items";
import { cleanServiceKind } from "@/lib/service-kinds";

export const metadata: Metadata = { title: "Lista pronta" };

/** Os começos em página própria: a lista pronta, ou os trabalhos (?por=trabalhos) */
export default async function ComecarPage({ searchParams }: PageProps<"/painel/produtos/comecar">) {
  const { store } = await requireMerchant();
  const { por } = await searchParams;
  const about = { ...store, categorySlug: store.category.slug };
  if (por === "trabalhos") {
    const works = await db.portfolioItem.count({ where: { storeId: store.id } });
    return (
      <div className="grid max-w-3xl grid-cols-[minmax(0,1fr)]">
        <SuggestedWorks page works={works} kind={cleanServiceKind(store.serviceKind) ?? readyKind(about)} nextHref="/painel/produtos/comecar" />
      </div>
    );
  }
  const names = await db.product.findMany({ where: { storeId: store.id }, select: { name: true } });
  const { services, items, first } = readyMenus(about, names.map((p) => p.name));
  // ramo sem lista, ou a loja já tem tudo dela: o cadastro comum
  if (!first) redirect("/painel/produtos/novo");
  return (
    <div className="grid max-w-3xl grid-cols-[minmax(0,1fr)]">
      <SuggestedReady page menus={[items, services].filter((m) => m != null)} first={first} serviceStore={isServiceStore(about)} />
    </div>
  );
}
