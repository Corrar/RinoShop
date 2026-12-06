import Link from "next/link";
import { LayoutGrid } from "lucide-react";
import type { CategoryWithCount } from "@/lib/queries/public";
import { categoryEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";
import { CategoryPager } from "./category-pager";
import { Emoji } from "@/components/brand/emoji";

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
  "grid aspect-square w-full max-w-[64px] place-items-center rounded-[12px] bg-sunken transition-[background-color,transform] duration-200 group-hover:bg-raised group-active:scale-95 sm:max-w-[72px]";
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
          <span className={cn(tile, active === c.slug && "bg-coral-soft ring-1 ring-coral/40")}>
            <CategoryArt category={c} className="text-[30px] sm:text-[34px]" />
          </span>
          <span className={label}>{c.name}</span>
        </Link>
      ))}
      {cut != null && (
        <Link href={moreHref} className="group flex flex-col items-center gap-1.5 sm:hidden">
          <span className={tile}>
            <LayoutGrid className="size-6 text-fg-2" strokeWidth={1.8} />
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
 * Atalhos da home no estilo iFood: quadrado cinza-claro com a ilustração 3D
 * grande e o nome dentro, 4 por linha em 2 linhas, paginado com bolinhas no
 * celular; grade no desktop.
 */
export function CategoryTiles({ categories, className }: { categories: Cat[]; className?: string }) {
  const pages: Cat[][] = [];
  for (let i = 0; i < categories.length; i += 8) pages.push(categories.slice(i, i + 8));
  return (
    <CategoryPager pages={pages.length} className={className}>
      {pages.map((page, pi) => (
        <div key={pi} className="grid w-full shrink-0 snap-start grid-cols-4 gap-2 sm:contents">
          {page.map((c) => (
            <Link
              key={c.slug}
              href={`/categoria/${c.slug}`}
              title={c.name}
              className="group flex aspect-square flex-col items-center justify-center gap-1 rounded-[12px] bg-sunken px-1 pb-1.5 pt-2 transition-[background-color,transform] duration-200 hover:bg-raised active:scale-95 motion-reduce:active:scale-100 sm:aspect-[1/0.9]"
            >
              <CategoryArt
                category={c}
                className="text-[36px] transition-transform duration-300 ease-spring group-hover:-translate-y-0.5 group-hover:scale-105 sm:text-[44px]"
              />
              <span className="line-clamp-1 w-full text-center text-[11px] font-medium leading-tight text-ink sm:text-[12.5px]">
                {shortCategoryName(c.name)}
              </span>
            </Link>
          ))}
        </div>
      ))}
    </CategoryPager>
  );
}

/** Pílulas de categoria com ilustração (ativa: vermelho claro + texto vermelho) */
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
  const chip =
    "inline-flex h-11 shrink-0 items-center gap-2 rounded-[10px] px-3.5 text-[14px] whitespace-nowrap transition-[background-color,color,transform] duration-200 active:scale-[.97] motion-reduce:active:scale-100";
  return (
    <div className={cn("no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0", wrap && "lg:flex-wrap", className)}>
      {allLabel && (
        <Link
          href={hrefFor(null)}
          scroll={false}
          className={cn(chip, !active ? "bg-coral-soft font-medium text-coral" : "bg-sunken text-fg hover:bg-raised")}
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
            aria-pressed={on}
            className={cn(chip, "pl-2.5", on ? "bg-coral-soft font-medium text-coral" : "bg-sunken text-fg hover:bg-raised")}
          >
            <CategoryArt category={c} className="text-[22px]" />
            {c.name}
          </Link>
        );
      })}
    </div>
  );
}
