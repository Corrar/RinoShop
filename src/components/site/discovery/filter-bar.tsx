import Link from "next/link";
import type { ReactNode } from "react";
import { PersonStanding, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { SORT_OPTIONS, activeFilterCount, type DiscoveryFilters, type ToggleKey } from "./filters";
import { SortMenu } from "./sort-menu";

/** ordem dos chips (como no iFood: "Pra retirar" e "Entrega Grátis" primeiro) */
const ORDER: ToggleKey[] = ["retirada", "gratis", "aberto", "cupom", "verificadas", "entrega"];

const TOGGLES: Record<ToggleKey, { label: string; icon?: typeof PersonStanding }> = {
  retirada: { label: "Pra retirar", icon: PersonStanding },
  gratis: { label: "Entrega Grátis" },
  aberto: { label: "Aberto agora" },
  cupom: { label: "Com cupom" },
  verificadas: { label: "Verificadas" },
  entrega: { label: "Faz entrega" },
};

/** Chip contornado estilo iFood (ativo: vermelho claro + texto vermelho) */
export const chipClass = (on: boolean) =>
  cn(
    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[14px] whitespace-nowrap",
    "transition-[background-color,color,border-color,transform] duration-200 active:scale-[.96] motion-reduce:active:scale-100",
    on ? "border-coral bg-coral-soft text-coral" : "border-line-2 bg-card text-fg-2 hover:border-fg-3/60 hover:text-fg",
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
  /** chips/abas extras antes dos filtros (ex.: categoria ativa) */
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
  const keys = ORDER.filter((k) => k !== "entrega" || filters.entrega || forceOn?.entrega);
  return (
    <div
      className={cn(
        "sticky top-[var(--site-header-h,0px)] z-30 -mx-4 bg-bg px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0",
        "transition-[top] duration-300 ease-soft",
        className,
      )}
    >
      {top}
      <div className="flex items-center gap-2 py-3">
        {/* fora do trilho rolável: o popover do desktop não pode ser cortado */}
        <SortMenu
          options={SORT_OPTIONS.filter((s) => !s.hidden || s.value === filters.ordem).map((s) => ({
            value: s.value,
            label: s.label,
            hint: s.hint,
            href: hrefFor({ ordem: s.value }),
            active: filters.ordem === s.value,
          }))}
        />
        <div className="no-scrollbar -mr-4 flex min-w-0 flex-1 gap-2 overflow-x-auto pr-4 sm:mr-0 sm:pr-0">
          {children}
          {keys.map((k) => {
            const on = filters[k] || Boolean(forceOn?.[k]);
            const T = TOGGLES[k];
            return (
              <Link key={k} href={hrefFor({ [k]: !on })} scroll={false} aria-pressed={on} className={chipClass(on)}>
                {T.icon && <T.icon className="-ml-0.5 size-4" strokeWidth={1.8} />}
                {T.label}
                {on && <X className="-mr-1 size-3.5" strokeWidth={2.4} />}
              </Link>
            );
          })}
        </div>
        {(count != null || (active > 0 && clearHref)) && (
          <div className="hidden shrink-0 items-center gap-3 pl-2 text-[13px] md:flex">
            {count != null && (
              <span className="text-fg-2">
                {count} {count === 1 ? noun[0] : noun[1]}
              </span>
            )}
            {active > 0 && clearHref && (
              <Link href={clearHref} scroll={false} className="font-medium text-coral hover:underline">
                Limpar filtros
              </Link>
            )}
          </div>
        )}
      </div>
      {/* celular: contagem + limpar numa linha discreta quando há filtro */}
      {active > 0 && (
        <div className="-mt-1 flex items-center justify-between pb-2.5 text-[13px] md:hidden">
          <span className="text-fg-2">
            {count != null && (
              <>
                {count} {count === 1 ? noun[0] : noun[1]} ·{" "}
              </>
            )}
            {active} {active === 1 ? "filtro" : "filtros"}
          </span>
          {clearHref && (
            <Link href={clearHref} scroll={false} className="font-medium text-coral">
              Limpar filtros
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
