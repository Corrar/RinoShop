import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export const list = "divide-y divide-line overflow-hidden rounded-[20px] bg-card shadow-float";
export const rowClass = "flex min-h-[56px] w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors hover:bg-sunken/60";

/** Ícone redondo, título e dica: o miolo de uma linha */
export function RowBody({ icon, title, hint, arrow, tone }: { icon: ReactNode; title: string; hint?: string; arrow?: boolean; tone?: "bad" }) {
  return (
    <>
      <span className={cn("grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-sunken [&_svg]:size-[17px]", tone === "bad" ? "text-coral-deep" : "text-ink")} aria-hidden>
        {icon}
      </span>
      <span className="min-w-0 flex-1 leading-tight">
        <b className={cn("block text-[14px] font-semibold [overflow-wrap:anywhere]", tone === "bad" ? "text-coral-deep" : "text-ink")}>{title}</b>
        {hint && <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-2">{hint}</span>}
      </span>
      {arrow && <ChevronRight className="size-[18px] shrink-0 text-fg-3" aria-hidden />}
    </>
  );
}

/** Linha que abre outra tela. `load`: carga inteira, para sair deste app para o do cliente */
export function Row({ href, load, ...body }: { href: string; load?: boolean; icon: ReactNode; title: string; hint?: string }) {
  const outside = !href.startsWith("/");
  if (!outside && !load)
    return (
      <Link href={href} className={rowClass}>
        <RowBody {...body} arrow />
      </Link>
    );
  return (
    <a href={href} className={rowClass} {...(/^https/.test(href) ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      <RowBody {...body} arrow />
    </a>
  );
}
