import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { PieceArt } from "@/components/site/piece-art";
import type { PiecesLeadData } from "@/lib/home/pieces-lead";
import type { HomeCtx } from "@/lib/home/types";
import { cn } from "@/lib/utils";

/** Peças para repor, paradas e novidades: o toque já abre a folha certa em Peças */
export function PiecesLead({ data: { tiles } }: { data: PiecesLeadData; ctx: HomeCtx }) {
  return (
    <section className="glass glass-flat overflow-hidden rounded-[28px] pb-4 pt-3" aria-labelledby="pecas">
      <div className="flex min-h-11 items-center justify-between gap-3 pl-5 pr-3">
        <h2 id="pecas" className="text-[19px] font-bold leading-tight tracking-[-0.025em] text-ink">
          Suas peças
        </h2>
        <Link href="/painel/produtos" className="flex h-11 shrink-0 items-center gap-0.5 px-2 text-[14px] font-semibold text-ink">
          Ver todas <ChevronRight className="size-4" aria-hidden />
        </Link>
      </div>
      <ul className="no-scrollbar mt-1 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto px-4 sm:scroll-px-5 sm:px-5">
        {tiles.map((t) => (
          <li key={t.mark} className="w-[164px] shrink-0 snap-start">
            <Link href={t.href} className="flex h-full flex-col rounded-[22px] bg-ink/[.06] p-3 transition-[background-color,transform] hover:bg-ink/[.1] active:scale-[.98] motion-reduce:transition-none">
              <span className="flex h-[84px]" aria-hidden>
                {t.images.length ? (
                  t.images.map((url, i) => <PieceArt key={i} name="" imageUrl={url} emoji="" sizes="68px" rounded="rounded-[14px]" className={cn("h-[84px] w-[68px]", t.images.length > 1 && "ring-2 ring-card", i > 0 && "-ml-8")} />)
                ) : (
                  // sem foto: a peça ganha o desenho dela; novidades, o sinal de mais
                  t.button === "Repor" ? <PieceArt name={t.title} imageUrl={null} emoji="" rounded="rounded-[14px]" className="h-[84px] w-[68px]" /> : <span className="grid h-[84px] w-[68px] place-items-center rounded-[14px] bg-card text-ink"><Plus className="size-6" strokeWidth={1.8} /></span>
                )}
              </span>
              <b className="mt-2.5 line-clamp-2 text-[14.5px] font-semibold leading-tight tracking-[-0.01em] text-ink [overflow-wrap:anywhere]">{t.title}</b>
              <span className="mb-3 mt-1 text-[13px] leading-snug text-fg-2">{t.text}</span>
              <span className="mt-auto grid h-10 place-items-center whitespace-nowrap rounded-full bg-ink px-3 text-[13.5px] font-semibold text-on-ink">{t.button}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
