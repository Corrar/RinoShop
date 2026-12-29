import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { ChevronRight, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { SURFACE } from "./surface";

/* Portas de entrada do Assistente do lojista (/painel/assistente): o mesmo convite em todo o painel. */

export const GUIDE_HREF = "/painel/assistente";

/** Convite em cartão: para a loja que ainda não tem nada */
export function GuideInvite({ title = "Não sabe como cadastrar?", text = "Conte o que você faz e eu monto com você." }: { title?: string; text?: string }) {
  return (
    <Link href={GUIDE_HREF} className={cn(SURFACE, "group flex items-center gap-4 p-4 pr-5 transition-transform active:scale-[.99] sm:p-5")}>
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-ink text-on-ink">
        <Sparkles className="size-[18px]" aria-hidden />
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5 leading-snug">
        <b className="text-[15px] font-semibold text-ink">{title}</b>
        <span className="text-[13px] text-fg-2">{text}</span>
      </span>
      <ChevronRight className="size-[18px] shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5 group-hover:text-ink" aria-hidden />
    </Link>
  );
}

/** Convite em uma linha: onde a tela já tem outro botão principal */
export function GuideLink({ children, onClick, className }: { children: ReactNode; onClick?: (e: MouseEvent<HTMLAnchorElement>) => void; className?: string }) {
  return (
    <Link href={GUIDE_HREF} onClick={onClick} className={cn("inline-flex min-h-11 items-center gap-1.5 text-[13.5px] font-semibold text-ink underline-offset-4 hover:underline", className)}>
      <Sparkles className="size-4 shrink-0" aria-hidden />
      <span className="min-w-0">{children}</span>
    </Link>
  );
}
