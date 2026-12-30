import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { ItemCheckBoard } from "@/components/painel/item-check/board";
import { BackLink } from "@/components/ui/back-link";
import { requireMerchant } from "@/lib/auth";
import { loadItemChecks } from "@/lib/item-check/server";
import { catalogWord, itemsTitle, storeKindOf } from "@/lib/verticals";

export const metadata: Metadata = { title: "Conferir itens" };
// conferir o cardápio todo espera a leitura de até 20 itens por vez
export const maxDuration = 120;

/** Itens que podem ser cadastrados de um jeito melhor. Nada muda sem o toque da loja */
export default async function ConferirPage() {
  const { store } = await requireMerchant();
  const { items, pending } = await loadItemChecks(store);
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  return (
    <div className="grid max-w-[860px] grid-cols-[minmax(0,1fr)] gap-5 pb-8 sm:gap-6">
      <header className="grid gap-4">
        <BackLink href="/painel/produtos" exact className="hit-y relative inline-flex w-fit items-center gap-1.5 text-[14px] font-medium text-fg-2 hover:text-ink">
          <ArrowLeft className="size-4" /> {itemsTitle(kind)}
        </BackLink>
        <div className="grid gap-1.5">
          <h1 className="text-[30px] font-bold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[38px]">Conferir itens</h1>
          <p className="text-pretty text-[15px] leading-snug text-fg-2">Veja como o cliente vê hoje e como pode ficar. Nada muda sem o seu toque.</p>
        </div>
      </header>
      <ItemCheckBoard items={items} pending={pending} word={catalogWord(kind)} place={itemsTitle(kind)} category={{ slug: store.category.slug, icon: store.category.icon }} serviceKind={store.serviceKind} />
    </div>
  );
}
