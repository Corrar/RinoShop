import type { ReactNode } from "react";
import type { EventSource } from "@/lib/constants";
import type { StoreCardData } from "@/lib/queries/public";
import { cn } from "@/lib/utils";
import { StoreListRow } from "../store-card";

type Listed = StoreCardData & { sponsored?: boolean; promotionId?: string | null };

/** Lista principal em linhas estilo iFood (1 coluna no celular, 2–3 no desktop) */
export function StoreList<T extends Listed>({
  stores,
  from,
  className,
  columns = 3,
  favoriteIds,
  renderRow,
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
}) {
  // abertas primeiro (ordem estável); fechadas num grupo separado
  const open = stores.filter((s) => s.open);
  const closed = stores.filter((s) => !s.open);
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
            Fechadas no momento <span className="font-normal text-fg-3">({closed.length})</span>
          </h3>
          <div className={grid}>{closed.map(row)}</div>
        </>
      )}
    </div>
  );
}
