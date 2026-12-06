import Link from "next/link";
import { CategoryIcon } from "@/components/brand/category-icon";
import type { CategoryWithCount } from "@/lib/queries/public";
import { cn } from "@/lib/utils";

/** Grade de categorias (trilho no celular, grade no desktop) */
export function CategoryGrid({ categories }: { categories: CategoryWithCount[] }) {
  return (
    <div className="no-scrollbar -mx-4 grid snap-x scroll-px-4 auto-cols-[92px] grid-flow-col grid-rows-2 gap-2.5 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:grid-flow-row lg:grid-cols-9 lg:grid-rows-none lg:overflow-visible lg:px-0">
      {categories.map((c) => (
        <Link
          key={c.slug}
          href={`/categoria/${c.slug}`}
          className="group flex snap-start flex-col items-center gap-2 rounded-[22px] border-[.5px] border-line bg-card px-2 pb-3 pt-3.5 text-center transition-[transform,border-color,background-color] duration-300 ease-spring hover:-translate-y-1 hover:border-line-2 hover:bg-raised"
        >
          <span
            className="grid size-12 place-items-center rounded-[16px] transition-transform duration-300 ease-spring group-hover:-rotate-6 group-hover:scale-110"
            style={{
              background: `color-mix(in srgb, ${c.color} 18%, transparent)`,
              color: c.color,
              boxShadow: `inset 0 0 0 .5px color-mix(in srgb, ${c.color} 35%, transparent)`,
            }}
          >
            <CategoryIcon name={c.icon} className="size-[22px]" />
          </span>
          <span className="line-clamp-2 text-[12px] font-medium leading-tight text-fg-2 group-hover:text-fg">{c.name}</span>
        </Link>
      ))}
    </div>
  );
}

/** Pílulas de categoria (filtros) */
export function CategoryChips({
  categories,
  active,
  hrefFor,
  allLabel = "Todas",
  wrap = true,
  className,
}: {
  categories: { slug: string; name: string; icon: string; color: string }[];
  active?: string | null;
  hrefFor: (slug: string | null) => string;
  allLabel?: string;
  /** no desktop, quebra em várias linhas (false = uma linha rolável) */
  wrap?: boolean;
  className?: string;
}) {
  const chip =
    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border-[.5px] px-3.5 text-[13px] font-medium whitespace-nowrap transition-colors";
  return (
    <div className={cn("no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0", wrap && "lg:flex-wrap", className)}>
      <Link
        href={hrefFor(null)}
        scroll={false}
        className={cn(chip, !active ? "border-transparent bg-fg text-ink" : "border-line-2 text-fg-2 hover:bg-hover hover:text-fg")}
      >
        {allLabel}
      </Link>
      {categories.map((c) => {
        const on = active === c.slug;
        return (
          <Link
            key={c.slug}
            href={hrefFor(on ? null : c.slug)}
            scroll={false}
            className={cn(chip, on ? "border-transparent text-ink" : "border-line-2 text-fg-2 hover:bg-hover hover:text-fg")}
            style={on ? { background: c.color } : undefined}
          >
            <CategoryIcon name={c.icon} className="size-3.5" />
            {c.name}
          </Link>
        );
      })}
    </div>
  );
}
