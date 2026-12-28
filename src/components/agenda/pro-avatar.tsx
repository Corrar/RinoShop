import { initialOf, type AgendaTone } from "@/lib/agenda-colors";
import { cn } from "@/lib/utils";

const SIZES = { sm: "size-6 text-[11.5px]", md: "size-8 text-[13.5px]", lg: "size-11 text-[17px]" };

/** Bolinha com a inicial, na cor da pessoa ou da loja. Só enfeite: o nome vai escrito ao lado */
export function ProAvatar({ name, tone, size = "md", className }: { name: string; tone: AgendaTone; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span aria-hidden data-agenda={tone} className={cn("grid shrink-0 place-items-center rounded-full bg-(--ag-soft) font-bold leading-none text-(--ag-ink) ring-1 ring-inset ring-(--ag)/35", SIZES[size], className)}>
      {initialOf(name)}
    </span>
  );
}
