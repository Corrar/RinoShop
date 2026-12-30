import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { StoreReview } from "@/lib/store-review/types";
import { cn } from "@/lib/utils";
import { SURFACE } from "../surface";

export type Next = { title: string; label: string; href: string };
/** Um próximo passo só: o que mais atrapalha a loja hoje; sem nada, ver a loja como o cliente vê */
export function nextOf(review: StoreReview | null | undefined, publicHref: string | null): Next | null {
  const first = review?.findings[0];
  if (first) return { title: first.title, label: first.label, href: first.href };
  return publicHref ? { title: "Veja como ficou para o cliente", label: "Ver a minha loja", href: publicHref } : null;
}

/** Depois de fazer: uma linha, no lugar da lista de pontos da loja */
export function NextStep({ next }: { next: Next }) {
  return (
    <Link href={next.href} className={cn(SURFACE, "flex min-h-14 min-w-0 items-center gap-3 px-4 py-3 transition-colors hover:bg-sunken sm:px-5")}>
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <span className="block text-[13.5px] leading-snug text-fg-2">Próximo passo</span>
        <span className="mt-0.5 block text-[15px] font-semibold leading-snug text-ink">{next.title}</span>
        <span className="sr-only">. {next.label}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-fg-3" aria-hidden />
    </Link>
  );
}
