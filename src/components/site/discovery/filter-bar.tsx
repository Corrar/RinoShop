import Link from "next/link";
import type { ReactNode } from "react";
import { BadgeCheck, Bike, Check, Store, TicketPercent, X, Zap } from "lucide-react";
import { cn } from "@/lib/utils";
import { SORT_OPTIONS, TOGGLE_KEYS, activeFilterCount, type DiscoveryFilters, type ToggleKey } from "./filters";
import { SortMenu } from "./sort-menu";

const TOGGLES: Record<ToggleKey, { label: string; icon: typeof Zap }> = {
  gratis: { label: "Entrega grátis", icon: Bike },
  aberto: { label: "Aberto agora", icon: Zap },
  cupom: { label: "Com cupom", icon: TicketPercent },
  retirada: { label: "Retirada", icon: Store },
  verificadas: { label: "Verificadas", icon: BadgeCheck },
  entrega: { label: "Faz entrega", icon: Bike },
};

export const chipClass = (on: boolean) =>
  cn(
    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border-[.5px] px-3.5 text-[13px] font-medium whitespace-nowrap",
    "transition-[background-color,color,border-color,transform] duration-200 active:scale-[.96] motion-reduce:active:scale-100",
    on ? "border-transparent bg-fg text-ink" : "border-line-2 bg-card text-fg-2 hover:bg-raised hover:text-fg",
  );

/**
 * Barra de filtros fixa (sticky logo abaixo do cabeçalho). Server component:
 * cada chip é um link que alterna um parâmetro da URL.
 */
export function FilterBar({
  filters,
  hrefFor,
  count,
  noun = ["loja", "lojas"],
  clearHref,
  top,
  className,
  /** chips/abas extras antes dos filtros (ex.: Lojas | Produtos) */
  children,
  /** força exibir um filtro mesmo desligado (ex.: "Faz entrega" vinda da intenção da busca) */
  forceOn,
}: {
  filters: DiscoveryFilters;
  hrefFor: (patch: Partial<DiscoveryFilters>) => string;
  count?: number;
  noun?: [string, string];
  clearHref?: string;
  top?: ReactNode;
  className?: string;
  children?: ReactNode;
  forceOn?: Partial<Record<ToggleKey, boolean>>;
}) {
  const active = activeFilterCount(filters);
  const keys = TOGGLE_KEYS.filter((k) => k !== "entrega" || filters.entrega || forceOn?.entrega);
  return (
    <div
      className={cn(
        "sticky top-[var(--site-header-h,112px)] z-30 md:top-[var(--site-header-h,64px)] -mx-4 border-b-[.5px] border-line bg-bg/90 px-4 backdrop-blur-xl backdrop-saturate-150 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8",
        "transition-[top] duration-300 ease-soft",
        className,
      )}
    >
      {top}
      <div className="flex items-center gap-2 py-2.5">
        <SortMenu
          options={SORT_OPTIONS.filter((s) => !s.hidden || s.value === filters.ordem).map((s) => ({
            value: s.value,
            label: s.label,
            hint: s.hint,
            href: hrefFor({ ordem: s.value }),
            active: filters.ordem === s.value,
          }))}
        />
        <div className="no-scrollbar -mr-4 flex min-w-0 flex-1 gap-1.5 overflow-x-auto pr-4 sm:mr-0 sm:pr-0">
          {children}
          {keys.map((k) => {
            const on = filters[k] || Boolean(forceOn?.[k]);
            const T = TOGGLES[k];
            return (
              <Link key={k} href={hrefFor({ [k]: !on })} scroll={false} aria-pressed={on} className={chipClass(on)}>
                {on ? <Check className="size-3.5" strokeWidth={2.6} /> : <T.icon className="size-3.5" />}
                {T.label}
              </Link>
            );
          })}
        </div>
        {(count != null || (active > 0 && clearHref)) && (
          <div className="hidden shrink-0 items-center gap-2 pl-1 text-[13px] sm:flex">
            {count != null && (
              <span className="text-fg-3">
                <b className="font-semibold text-fg">{count}</b> {count === 1 ? noun[0] : noun[1]}
              </span>
            )}
            {active > 0 && clearHref && (
              <Link
                href={clearHref}
                scroll={false}
                className="inline-flex h-8 items-center gap-1 rounded-full px-2.5 font-medium text-coral transition-colors hover:bg-coral/10"
              >
                <X className="size-3.5" /> Limpar
              </Link>
            )}
          </div>
        )}
      </div>
      {/* celular: contagem + limpar numa linha discreta quando há filtro */}
      {active > 0 && (
        <div className="-mt-1 flex items-center justify-between pb-2.5 text-[12.5px] sm:hidden">
          <span className="text-fg-3">
            {count != null && (
              <>
                <b className="font-semibold text-fg">{count}</b> {count === 1 ? noun[0] : noun[1]} ·{" "}
              </>
            )}
            {active} {active === 1 ? "filtro ativo" : "filtros ativos"}
          </span>
          {clearHref && (
            <Link href={clearHref} scroll={false} className="inline-flex items-center gap-1 font-semibold text-coral">
              <X className="size-3.5" /> Limpar
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
