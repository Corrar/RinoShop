import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { ItemArt } from "@/components/site/item-art";
import type { StockLeadData, StockRow } from "@/lib/home/stock-lead";
import type { HomeCtx } from "@/lib/home/types";
import { cn } from "@/lib/utils";
import { StockRows } from "./stock-rows";

/** Quantidade por tamanho não se repõe com um número só: o caminho é a ficha. Só fora de venda, volta com um toque como os outros */
const bySize = (r: StockRow) => r.sized && (r.available || r.stock === 0);

/** O que acabou no estoque, o que está acabando e quem espera voltar */
export function StockLead({ data: { rows, out } }: { data: StockLeadData; ctx: HomeCtx }) {
  const sized = rows.filter(bySize);
  const plain = rows.filter((r) => !bySize(r));
  return (
    <section className="glass glass-flat overflow-hidden rounded-[28px] pb-1.5 pt-3" aria-labelledby="repor">
      <div className="flex min-h-11 items-center justify-between gap-3 pl-5 pr-3">
        <h2 id="repor" className="text-[19px] font-bold leading-tight tracking-[-0.025em] text-ink">
          Para repor
        </h2>
        {out > rows.filter((r) => !r.available).length && (
          <Link href="/painel/produtos?filtro=repor" className="flex h-11 shrink-0 items-center gap-0.5 px-2 text-[14px] font-semibold text-ink">
            Ver {out} {out === 1 ? "esgotado" : "esgotados"} <ChevronRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>
      {plain.length > 0 && <StockRows rows={plain} />}
      {sized.length > 0 && (
        <ul>
          {sized.map((r) => (
            <li key={r.id}>
              <Link href={`/painel/produtos/${r.id}`} className="flex min-h-[68px] items-center gap-3.5 pl-4 pr-4 transition-colors hover:bg-hover active:bg-hover sm:px-5">
                <ItemArt name="" imageUrl={r.imageUrl} emoji={r.emoji} dim={!r.available} sizes="48px" rounded="rounded-[14px]" className="size-12" />
                <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5">
                  <b className="truncate text-[15.5px] font-semibold leading-tight tracking-[-0.01em] text-ink">{r.name}</b>
                  <span className={cn("truncate text-[13px] leading-snug", r.waiting ? "font-semibold text-coral" : "text-fg-2")}>
                    {r.waiting ? `${r.waiting} ${r.waiting === 1 ? "cliente esperando" : "clientes esperando"}` : !r.available ? "Acabou" : r.stock === 1 ? "Resta 1" : `Restam ${r.stock}`}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-0.5 text-[14px] font-semibold text-ink">
                  Abrir <ChevronRight className="size-4" aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
