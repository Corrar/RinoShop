import Link from "next/link";
import { ChevronRight, ListChecks } from "lucide-react";
import { itemsText } from "@/lib/addons";
import { cn } from "@/lib/utils";
import { SURFACE } from "../surface";

/** Em Produtos: quantos itens podem ser cadastrados de um jeito melhor. Some quando não há nada */
export function ItemCheckNotice({ count, pending }: { count: number; /** itens que a conferência ainda não olhou */ pending: number }) {
  if (!count && !pending) return null;
  return (
    <Link href="/painel/produtos/conferir" className={cn(SURFACE, "group flex items-center gap-4 p-4 pr-5 transition-transform active:scale-[.99] sm:p-5")}>
      <span className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink">
        <ListChecks className="size-[18px]" aria-hidden />
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5 leading-snug">
        <b className="text-[15px] font-semibold text-ink">{count ? `${itemsText(count)} ${count === 1 ? "pode ficar melhor" : "podem ficar melhores"}` : `${itemsText(pending)} para conferir`}</b>
        <span className="text-[13px] text-fg-2">{count ? "Veja como o cliente vê hoje e como fica." : "Veja se o jeito de cobrar combina com cada um."}</span>
      </span>
      <span className="hidden shrink-0 text-[13.5px] font-semibold text-ink sm:inline">Conferir</span>
      <ChevronRight className="size-[18px] shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden />
    </Link>
  );
}
