import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { toggleProductAvailable } from "@/app/painel/produtos/actions";
import { ItemArt } from "@/components/site/item-art";
import type { KitchenLeadData, KitchenRow } from "@/lib/home/kitchen-lead";
import type { HomeCtx } from "@/lib/home/types";
import { cn } from "@/lib/utils";
import { AvailabilityToggle } from "../availability-toggle";

const noteOf = (r: KitchenRow) => (r.waiting && !r.available ? `${r.waiting} ${r.waiting === 1 ? "cliente esperando" : "clientes esperando"}` : !r.available ? "Esgotado" : r.sold ? `${r.sold} ${r.sold === 1 ? "vendido" : "vendidos"} em 30 dias` : "");

/** Acabou o prato: desliga aqui, sem abrir o cardápio */
export function KitchenLead({ data: { rows, total } }: { data: KitchenLeadData; ctx: HomeCtx }) {
  return (
    <section className="glass glass-flat overflow-hidden rounded-[28px] pb-1.5 pt-3" aria-labelledby="tem-hoje">
      <div className="flex min-h-11 items-center justify-between gap-3 pl-5 pr-2">
        <h2 id="tem-hoje" className="text-[19px] font-bold leading-tight tracking-[-0.025em] text-ink">
          O que tem hoje
        </h2>
        {total > rows.length && (
          <Link href="/painel/produtos" className="flex h-11 shrink-0 items-center gap-0.5 rounded-full px-3 text-[14px] font-semibold text-ink">
            Ver tudo <ChevronRight className="size-4" aria-hidden />
          </Link>
        )}
      </div>
      <ul>
        {rows.map((r) => {
          const note = noteOf(r);
          return (
            <li key={r.id} className="group/item flex items-center gap-3.5 pl-4 sm:pl-5">
              <ItemArt name="" imageUrl={r.imageUrl} emoji={r.emoji} dim={!r.available} sizes="44px" rounded="rounded-[14px]" className="size-11" />
              <span className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 border-line-2 pr-3 group-[:not(:last-child)]/item:border-b sm:pr-4">
                <Link href={`/painel/produtos/${r.id}`} className="grid min-h-[60px] min-w-0 flex-1 grid-cols-[minmax(0,1fr)] content-center gap-0.5">
                  <b className={cn("truncate text-[15.5px] font-semibold leading-tight tracking-[-0.01em]", r.available ? "text-ink" : "text-fg-2")}>{r.name}</b>
                  {note && <span className={cn("truncate text-[13px] leading-snug", r.available ? "text-fg-2" : "font-semibold text-coral")}>{note}</span>}
                </Link>
                {r.empty ? (
                  <Link href={`/painel/produtos/${r.id}`} aria-label={`Repor: ${r.name}`} className="grid h-11 shrink-0 place-items-center rounded-full bg-ink/[.07] px-4 text-[14px] font-semibold text-ink">
                    Repor
                  </Link>
                ) : (
                  <AvailabilityToggle available={r.available} action={toggleProductAvailable.bind(null, r.id)} name={r.name} compact className="h-11 shrink-0" />
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
