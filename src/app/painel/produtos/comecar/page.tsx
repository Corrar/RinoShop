import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, Link2 } from "lucide-react";
import { linkWord } from "@/components/painel/link/texts";
import { SuggestedReady } from "@/components/painel/suggested-ready";
import { SuggestedWorks } from "@/components/painel/suggested-works";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { isServiceStore, readyKind, readyMenus } from "@/lib/ready-items";
import { cleanServiceKind } from "@/lib/service-kinds";
import { storeKindOf } from "@/lib/verticals";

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
        <SuggestedWorks page aside={<ByLink href="/painel/trabalhos/link" title="Suas fotos já estão num site?" />} works={works} kind={cleanServiceKind(store.serviceKind) ?? readyKind(about)} nextHref="/painel/produtos/comecar" />
      </div>
    );
  }
  const names = await db.product.findMany({ where: { storeId: store.id }, select: { name: true } });
  const { services, items, first } = readyMenus(about, names.map((p) => p.name));
  // ramo sem lista, ou a loja já tem tudo dela: o cadastro comum
  if (!first) redirect("/painel/produtos/novo");
  return (
    <div className="grid max-w-3xl grid-cols-[minmax(0,1fr)]">
      <SuggestedReady page aside={<ByLink href="/painel/produtos/link" title={`Já tem ${linkWord(storeKindOf(about))} na internet?`} />} menus={[items, services].filter((m) => m != null)} first={first} serviceStore={isServiceStore(about)} />
    </div>
  );
}

/** Quem já tem tudo num site não precisa marcar um por um */
function ByLink({ href, title }: { href: string; title: string }) {
  if (!productPhotoEnabled()) return null;
  return (
    <Link href={href} className="flex min-h-[60px] items-center gap-3.5 rounded-[24px] bg-card px-4 py-3 shadow-float transition-transform active:scale-[.99]">
      <Link2 className="size-5 shrink-0 text-ink" aria-hidden />
      <span className="min-w-0 flex-1 leading-snug">
        <span className="block text-[14.5px] font-semibold text-ink">{title}</span>
        <span className="block text-[13px] text-fg-2">Trazer pelo link</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-fg-3" aria-hidden />
    </Link>
  );
}
