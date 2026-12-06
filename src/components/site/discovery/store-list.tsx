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
  renderRow,
}: {
  stores: T[];
  from: EventSource;
  className?: string;
  /** máximo de colunas no desktop */
  columns?: 2 | 3;
  /** linha personalizada (ex.: resultado da busca com produtos) */
  renderRow?: (store: T) => ReactNode;
}) {
  // abertas primeiro (ordem estável); fechadas num grupo separado e apagado
  const open = stores.filter((s) => s.open);
  const closed = stores.filter((s) => !s.open);
  const grid = cn(
    "-mx-2.5 grid grid-cols-1 gap-x-4 gap-y-0.5 sm:-mx-3 md:grid-cols-2",
    columns === 3 && "xl:grid-cols-3",
  );
  const row = (s: T) =>
    renderRow ? (
      <div key={s.id} className="min-w-0">
        {renderRow(s)}
      </div>
    ) : (
      <StoreListRow key={s.id} store={s} from={from} sponsored={s.sponsored} promotionId={s.promotionId} />
    );
  return (
    <div className={className}>
      {open.length > 0 && <div className={grid}>{open.map(row)}</div>}
      {closed.length > 0 && (
        <>
          <div className={cn("flex items-center gap-3", open.length > 0 ? "mb-2 mt-6" : "mb-2")}>
            <span className="eyebrow !text-[10.5px] !text-fg-3">Fechadas agora</span>
            <span className="h-px flex-1 bg-line" />
            <span className="font-mono text-[11px] text-fg-3">{closed.length}</span>
          </div>
          <div className={grid}>{closed.map(row)}</div>
        </>
      )}
    </div>
  );
}
