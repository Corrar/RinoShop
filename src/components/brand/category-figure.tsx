/* eslint-disable @next/next/no-img-element */
import { categoryFigure } from "@/lib/category-figures";
import { cn } from "@/lib/utils";
import { categoryEmoji } from "@/lib/visuals";
import { Emoji } from "./emoji";

/** Figura 3D da categoria, com 1em de lado como o Emoji; categoria sem arte própria fica com o emoji */
export function CategoryFigure({ category, className, eager = false }: { category: { slug: string; icon?: string | null }; className?: string; eager?: boolean }) {
  const src = categoryFigure(category.slug);
  if (!src) return <Emoji char={categoryEmoji(category)} className={className} eager={eager} />;
  return (
    <img
      src={src}
      alt=""
      aria-hidden
      width={264}
      height={264}
      draggable={false}
      decoding="async"
      loading={eager ? undefined : "lazy"}
      className={cn("inline-block size-[1em] max-w-none select-none object-contain align-[-0.125em]", className)}
    />
  );
}
