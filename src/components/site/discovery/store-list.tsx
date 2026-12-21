import Link from "next/link";
import type { ReactNode } from "react";
import type { EventSource } from "@/lib/constants";
import type { StoreCardData } from "@/lib/queries/public";
import { groupByOpen } from "@/lib/hours";
import { cn } from "@/lib/utils";
import { StoreListRow } from "../store-card";

type Listed = StoreCardData & { sponsored?: boolean; promotionId?: string | null };

/** quantas lojas a lista mostra de cada vez */
export const LIST_STEP = 12;

/** Lista principal em linhas estilo iFood (1 coluna no celular, 2–3 no desktop) */
export function StoreList<T extends Listed>({
  stores,
  from,
  className,
  columns = 3,
  favoriteIds,
  renderRow,
  limit,
  moreHref,
}: {
  stores: T[];
  from: EventSource;
  className?: string;
  /** máximo de colunas no desktop */
  columns?: 2 | 3;
  /** ids favoritados (mostra o coração em cada linha); undefined = sem coração */
  favoriteIds?: readonly string[];
  /** linha personalizada (ex.: resultado da busca com produtos) */
  renderRow?: (store: T) => ReactNode;
  /** mostra só as primeiras N (abertas primeiro); o resto vem pelo link `moreHref` */
  limit?: number;
  /** link "Ver mais lojas" (recebe quantas mostrar na próxima página) */
  moreHref?: (next: number) => string;
}) {
  // abertas primeiro, depois as que não informaram horário (não dá para dizer que estão fechadas);
  // fechadas pelo horário num grupo separado (ordem estável em cada grupo)
  const all = groupByOpen(stores);
  const ordered = [...all.open, ...all.unknown, ...all.closed];
  const shown = limit != null ? ordered.slice(0, limit) : ordered;
  const hidden = ordered.length - shown.length;
  const shownGroups = groupByOpen(shown);
  const open = [...shownGroups.open, ...shownGroups.unknown];
  const closed = shownGroups.closed;
  const closedTotal = all.closed.length;
  const grid = cn("stagger grid grid-cols-1 gap-x-10 gap-y-2 md:grid-cols-2", columns === 3 && "xl:grid-cols-3");
  const row = (s: T) =>
    renderRow ? (
      <div key={s.id} className="min-w-0">
        {renderRow(s)}
      </div>
    ) : (
      <StoreListRow
        key={s.id}
        store={s}
        from={from}
        sponsored={s.sponsored}
        promotionId={s.promotionId}
        favorite={favoriteIds ? favoriteIds.includes(s.id) : undefined}
      />
    );
  return (
    <div className={className}>
      {open.length > 0 && <div className={grid}>{open.map(row)}</div>}
      {closed.length > 0 && (
        <>
          <h3 className={cn("text-[15px] font-semibold text-fg-2", open.length > 0 ? "mb-1 mt-6" : "mb-1")}>
            Fechadas no momento <span className="font-normal text-fg-3">({closedTotal})</span>
          </h3>
          <div className={grid}>{closed.map(row)}</div>
        </>
      )}
      {hidden > 0 && moreHref && limit != null && (
        <div className="mt-6 flex justify-center">
          <Link
            href={moreHref(limit + Math.min(hidden, LIST_STEP))}
            scroll={false}
            className="inline-flex h-11 items-center rounded-full border-[1.5px] border-ink px-5 text-[14.5px] font-semibold text-ink transition-colors hover:bg-ink hover:text-on-ink"
          >
            Ver mais lojas ({hidden})
          </Link>
        </div>
      )}
    </div>
  );
}
