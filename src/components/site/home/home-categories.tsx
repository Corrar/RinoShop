import Link from "next/link";
import type { CategoryWithCount } from "@/lib/queries/public";
import { cn } from "@/lib/utils";
import { CategoryArt, shortCategoryName } from "../category-grid";

/** nomes que não cabem embaixo do bloquinho */
const SHORT: Record<string, string> = { "acai-e-doces": "Doces", "casa-e-construcao": "Casa", eletronicos: "Celulares" };

export const tinyCategory = (c: { slug: string; name: string }) => SHORT[c.slug] ?? shortCategoryName(c.name);

/** Categorias no topo do Início: blocos brancos com a ilustração; até 5 cabem na tela, o resto rola */
export function HomeCategories({ categories }: { categories: Pick<CategoryWithCount, "slug" | "name" | "color" | "icon">[] }) {
  const roll = categories.length > 5;
  return (
    <div
      className={cn(
        "grid gap-2.5",
        roll
          ? "no-scrollbar -mx-4 auto-cols-[calc((100%-4*10px)/4.6)] snap-x scroll-px-4 grid-flow-col overflow-x-auto px-4 pb-3 -mb-3 sm:-mx-6 sm:auto-cols-[96px] sm:scroll-px-6 sm:px-6"
          : "grid-cols-5 sm:max-w-[560px]",
      )}
    >
      {categories.map((c) => (
        <Link key={c.slug} href={`/categoria/${c.slug}`} title={c.name} className="press group min-w-0 snap-start text-center">
          <span className="grid h-[60px] place-items-center rounded-[20px] bg-card shadow-float sm:h-[76px]">
            <CategoryArt category={c} className="text-[38px] transition-transform duration-500 ease-spring group-hover:scale-105 sm:text-[46px]" />
          </span>
          <span className="-mx-1 mt-[7px] block truncate text-[12.5px] font-medium text-ink max-[359px]:text-[12px] max-[359px]:tracking-tight">{tinyCategory(c)}</span>
        </Link>
      ))}
    </div>
  );
}
