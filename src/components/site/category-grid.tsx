import Link from "next/link";
import { LayoutGrid } from "lucide-react";
import type { CategoryWithCount } from "@/lib/queries/public";
import { categoryEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";
import { CategoryPager } from "./category-pager";
import { Emoji } from "@/components/brand/emoji";
import { pill } from "./bits";

type Cat = Pick<CategoryWithCount, "slug" | "name" | "color" | "icon">;

/** Ilustração da categoria (emoji "3D" com sombra suave) */
export function CategoryArt({ category, className }: { category: Cat; className?: string }) {
  return (
    <span aria-hidden className={cn("select-none leading-none drop-shadow-[0_4px_5px_rgb(0_0_0/.16)]", className)}>
      <Emoji char={categoryEmoji(category)} />
    </span>
  );
}

const tile =
  "grid aspect-square w-full max-w-[64px] place-items-center rounded-[18px] bg-card shadow-float transition-[box-shadow,transform] duration-200 group-hover:shadow-[0_0_0_1px_var(--color-line-2),var(--shadow-float)] group-active:scale-95 sm:max-w-[72px]";
const label = "line-clamp-2 text-center text-[11.5px] leading-[1.2] text-fg sm:text-[12px]";

/**
 * Grade de categorias estilo iFood: ilustração sobre quadrado cinza-claro
 * arredondado com o nome abaixo. No celular mostra `limit` itens + "Ver mais".
 */
export function CategoryGrid({
  categories,
  active,
  limit,
  moreHref = "/buscar#categorias",
  className,
}: {
  categories: Cat[];
  active?: string | null;
  /** celular: quantos tiles antes do "Ver mais" (undefined = todos) */
  limit?: number;
  moreHref?: string;
  className?: string;
}) {
  const cut = limit != null && categories.length > limit ? limit - 1 : null;
  return (
    <div
      className={cn(
        "grid grid-cols-5 gap-x-1.5 gap-y-3.5 sm:grid-cols-[repeat(auto-fill,minmax(84px,1fr))] sm:gap-x-2",
        className,
      )}
    >
      {categories.map((c, i) => (
        <Link
          key={c.slug}
          href={`/categoria/${c.slug}`}
          aria-current={active === c.slug ? "page" : undefined}
          className={cn("group flex flex-col items-center gap-1.5", cut != null && i >= cut && "max-sm:hidden")}
        >
          <span className={cn(tile, active === c.slug && "ring-[1.5px] ring-ink")}>
            <CategoryArt category={c} className="text-[30px] sm:text-[34px]" />
          </span>
          <span className={label}>{c.name}</span>
        </Link>
      ))}
      {cut != null && (
        <Link href={moreHref} className="group flex flex-col items-center gap-1.5 sm:hidden">
          <span className={tile}>
            <LayoutGrid className="size-6 text-fg-2" strokeWidth={2} />
          </span>
          <span className={label}>Ver mais</span>
        </Link>
      )}
    </div>
  );
}

/** Nome curto para o atalho: "Padarias e Cafés" → "Padarias" (só quando não cabe) */
export function shortCategoryName(name: string) {
  if (name.length <= 12) return name;
  const first = name.split(/\s+(?:e|&)\s+/i)[0];
  return first.length >= 3 ? first : name;
}

/**
 * Atalhos de categoria: blocos claros flutuantes com a ilustração 3D
 * grande. No celular a 1ª página abre com 2 blocos largos (nome à esquerda,
 * ilustração grande à direita) + 4 quadrados; as próximas, 8 quadrados,
 * paginadas com bolinhas. No desktop vira uma grade simples.
 */
export function CategoryTiles({ categories, className }: { categories: Cat[]; className?: string }) {
  const wide = categories.length >= 6 ? 2 : 0;
  const pages: Cat[][] = [];
  if (wide) pages.push(categories.slice(0, 6));
  for (let i = wide ? 6 : 0; i < categories.length; i += 8) pages.push(categories.slice(i, i + 8));
  let n = 0;
  return (
    <CategoryPager pages={pages.length} className={className}>
      {pages.map((page, pi) => (
        <div key={pi} className="stagger grid w-full shrink-0 snap-start grid-cols-4 gap-2 sm:contents">
          {page.map((c) => {
            const big = pi === 0 && n++ < wide;
            return (
              <Link
                key={c.slug}
                href={`/categoria/${c.slug}`}
                title={c.name}
                className={cn(
                  "press group relative flex flex-col items-center justify-center gap-1 overflow-hidden rounded-[18px] bg-card px-1 pb-1.5 pt-2 shadow-float transition-shadow duration-200 hover:shadow-[0_0_0_1px_var(--color-line-2),var(--shadow-float)] sm:aspect-[1/0.9]",
                  big
                    ? "max-sm:col-span-2 max-sm:aspect-[2.1/1] max-sm:items-start max-sm:justify-start max-sm:px-3 max-sm:pt-2.5"
                    : "aspect-square",
                )}
              >
                <CategoryArt
                  category={c}
                  className={cn(
                    "transition-transform duration-500 ease-spring group-hover:-translate-y-0.5 group-hover:scale-105 sm:text-[44px]",
                    big ? "text-[36px] max-sm:absolute max-sm:-bottom-1 max-sm:right-1 max-sm:text-[58px] max-sm:rotate-[-6deg]" : "text-[36px]",
                  )}
                />
                <span
                  className={cn(
                    "line-clamp-1 w-full text-center text-[11px] font-medium leading-tight text-ink sm:text-[12.5px]",
                    big && "max-sm:relative max-sm:w-auto max-sm:text-left max-sm:text-[14px] max-sm:font-semibold",
                  )}
                >
                  {big ? c.name : shortCategoryName(c.name)}
                </span>
              </Link>
            );
          })}
        </div>
      ))}
    </CategoryPager>
  );
}

/** Pílulas de categoria com ilustração (claras; ativa com contorno escuro) */
export function CategoryChips({
  categories,
  active,
  hrefFor,
  allLabel = "Todas",
  wrap = true,
  className,
}: {
  categories: Cat[];
  active?: string | null;
  hrefFor: (slug: string | null) => string;
  allLabel?: string | null;
  /** no desktop, quebra em várias linhas (false = uma linha rolável) */
  wrap?: boolean;
  className?: string;
}) {
  const chip = "h-10 px-4";
  return (
    <div className={cn("no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0", wrap && "lg:flex-wrap", className)}>
      {allLabel && (
        <Link
          href={hrefFor(null)}
          scroll={false}
          className={cn(pill(!active), chip)}
        >
          {allLabel}
        </Link>
      )}
      {categories.map((c) => {
        const on = active === c.slug;
        return (
          <Link
            key={c.slug}
            href={hrefFor(on ? null : c.slug)}
            scroll={false}
            aria-current={on ? "true" : undefined}
            className={cn(pill(on), chip, "pl-2")}
          >
            <CategoryArt category={c} className="text-[22px]" />
            {c.name}
          </Link>
        );
      })}
    </div>
  );
}
