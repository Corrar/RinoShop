import Link from "next/link";
import type { CSSProperties } from "react";
import { EmojiArt } from "@/components/brand/illustration";
import type { CategoryWithCount } from "@/lib/queries/public";
import { categoryEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";

/** Fundo ilustrado da categoria (gradiente suave da cor + brilho) */
export const categoryTileStyle = (color: string): CSSProperties => ({
  background: `radial-gradient(100% 100% at 28% 18%, color-mix(in srgb, ${color} 62%, #fff) 0%, color-mix(in srgb, ${color} 82%, #141413) 78%)`,
  boxShadow: `inset 0 1px 0 rgb(255 255 255 / .35), inset 0 0 0 .5px rgb(255 255 255 / .12), 0 10px 22px -14px color-mix(in srgb, ${color} 70%, #000)`,
});

/**
 * Trilho de categorias estilo iFood: blocos ilustrados (emoji sobre a cor da
 * categoria) com o nome abaixo. Uma linha rolável no celular, grade no desktop.
 */
export function CategoryGrid({
  categories,
  active,
  className,
}: {
  categories: Pick<CategoryWithCount, "slug" | "name" | "color" | "icon">[];
  active?: string | null;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-1 overflow-x-auto px-3 pb-1 sm:-mx-6 sm:scroll-px-6 sm:px-5",
        "lg:mx-0 lg:grid lg:grid-cols-9 lg:gap-x-2 lg:gap-y-4 lg:overflow-visible lg:px-0",
        className,
      )}
    >
      {categories.map((c, i) => (
        <Link
          key={c.slug}
          href={`/categoria/${c.slug}`}
          aria-current={active === c.slug ? "page" : undefined}
          className="group flex w-[78px] shrink-0 snap-start flex-col items-center gap-1.5 rounded-[20px] p-1 text-center transition-transform duration-300 ease-spring active:scale-[.95] motion-reduce:active:scale-100 lg:w-auto"
        >
          <span
            className={cn(
              "relative grid size-[64px] place-items-center overflow-hidden rounded-[22px] transition-transform duration-300 ease-spring group-hover:-translate-y-0.5 motion-reduce:transition-none lg:aspect-[4/3] lg:size-auto lg:w-full lg:rounded-[24px]",
              active === c.slug && "ring-2 ring-fg ring-offset-2 ring-offset-bg",
            )}
            style={categoryTileStyle(c.color)}
          >
            <span
              aria-hidden
              className="absolute inset-0 opacity-30"
              style={{
                backgroundImage: "radial-gradient(rgb(255 255 255 / .6) 1px, transparent 1.4px)",
                backgroundSize: "12px 12px",
                maskImage: "linear-gradient(135deg, #000, transparent 60%)",
              }}
            />
            <EmojiArt
              emoji={categoryEmoji(c)}
              className={cn(
                "relative text-[34px] transition-transform duration-500 ease-spring group-hover:scale-110 motion-reduce:transition-none lg:text-[46px]",
                i % 2 ? "group-hover:rotate-6" : "group-hover:-rotate-6",
              )}
            />
          </span>
          <span className="line-clamp-2 min-h-[2.3em] text-[12px] font-medium leading-[1.15] text-fg-2 transition-colors group-hover:text-fg lg:text-[12.5px]">
            {c.name}
          </span>
        </Link>
      ))}
    </div>
  );
}

/** Pílulas de categoria (filtros) com a ilustração da categoria */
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
    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border-[.5px] px-3.5 text-[13px] font-medium whitespace-nowrap transition-[background-color,color,transform] duration-200 active:scale-[.96] motion-reduce:active:scale-100";
  return (
    <div className={cn("no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0", wrap && "lg:flex-wrap", className)}>
      <Link
        href={hrefFor(null)}
        scroll={false}
        className={cn(chip, !active ? "border-transparent bg-fg text-ink" : "border-line-2 bg-card text-fg-2 hover:bg-raised hover:text-fg")}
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
            aria-pressed={on}
            className={cn(
              chip,
              "pl-1.5",
              on ? "border-transparent text-ink" : "border-line-2 bg-card text-fg-2 hover:bg-raised hover:text-fg",
            )}
            style={on ? { background: c.color } : undefined}
          >
            <span
              aria-hidden
              className="grid size-[26px] place-items-center rounded-full text-[15px] leading-none"
              style={on ? { background: "rgb(255 255 255 / .45)" } : categoryTileStyle(c.color)}
            >
              {categoryEmoji(c)}
            </span>
            {c.name}
          </Link>
        );
      })}
    </div>
  );
}
