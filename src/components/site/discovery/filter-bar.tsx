import Link from "next/link";
import type { ReactNode } from "react";
import { PersonStanding, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { chip } from "../bits";
import { SORT_OPTIONS, activeFilterCount, type DiscoveryFilters, type ToggleKey } from "./filters";
import { SortMenu } from "./sort-menu";
import type { StoreKind } from "@/lib/verticals";

/** filtros de entrega não fazem sentido numa lista só de serviços (salão, consultório…) */
const DELIVERY_KEYS: ToggleKey[] = ["retirada", "gratis", "entrega"];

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

/** Pílula de filtro (clara e flutuante; ativa com contorno escuro) */
export const chipClass = (on: boolean) => cn(chip(on), "px-3 sm:px-3.5");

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
  kind,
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
  /** tipo das lojas listadas (página de categoria) */
  kind?: StoreKind;
}) {
  const active = activeFilterCount(filters);
  const keys = ORDER.filter((k) => k !== "entrega" || filters.entrega || forceOn?.entrega).filter(
    (k) => kind !== "service" || !DELIVERY_KEYS.includes(k) || filters[k],
  );
  return (
    <div
      className={cn(
        "sticky top-[max(var(--site-header-h,0px),env(safe-area-inset-top))] z-30 -mx-4 bg-bg px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0",
        "transition-[top] duration-300 ease-soft",
        className,
      )}
    >
      {top}
      <div className="flex items-center gap-2 py-2 sm:py-3">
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
        <div className={cn("no-scrollbar -mr-4 flex min-w-0 flex-1 gap-2 overflow-x-auto pr-4 sm:mr-0 sm:pr-0", "max-sm:-my-1 max-sm:py-1")}>
          {children}
          {keys.map((k) => {
            const on = filters[k] || Boolean(forceOn?.[k]);
            const T = TOGGLES[k];
            return (
              <Link key={k} href={hrefFor({ [k]: !on })} scroll={false} aria-current={on ? "true" : undefined} className={chipClass(on)}>
                {T.icon && <T.icon className="-ml-0.5 size-3.5 sm:size-4" strokeWidth={2} />}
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
              <Link href={clearHref} scroll={false} className="font-medium text-ink underline-offset-2 hover:underline">
                Limpar filtros
              </Link>
            )}
          </div>
        )}
      </div>
      {/* celular: contagem + limpar numa linha discreta quando há filtro */}
      {active > 0 && (
        <div className="flex items-center justify-between pb-2 text-[12.5px] sm:-mt-1 sm:pb-2.5 sm:text-[13px] md:hidden">
          <span className="text-fg-2">
            {count != null && (
              <>
                {count} {count === 1 ? noun[0] : noun[1]} ·{" "}
              </>
            )}
            {active} {active === 1 ? "filtro" : "filtros"}
          </span>
          {clearHref && (
            <Link href={clearHref} scroll={false} className="font-medium text-ink max-sm:-mb-2 max-sm:-mt-1 max-sm:pb-2 max-sm:pt-1">
              Limpar filtros
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
