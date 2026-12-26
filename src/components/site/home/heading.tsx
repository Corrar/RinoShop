import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Título de seção do Início: cinza com a palavra-chave em preto ("Para matar a **fome**") */
export function HomeHeading({
  before,
  word,
  after,
  href,
  linkLabel = "Ver mais",
  linkContext,
  scroll,
  as: Tag = "h2",
  className,
}: {
  before?: string;
  word: string;
  after?: ReactNode;
  href?: string;
  linkLabel?: string;
  /** o que o link abre, para quem usa leitor de tela ("Ver mais: Para matar a fome") */
  linkContext?: string;
  scroll?: boolean;
  /** título da página inteira (vitrine) */
  as?: "h1" | "h2";
  className?: string;
}) {
  return (
    <div className={cn("mb-2.5 flex items-center justify-between gap-4 sm:mb-4", className)}>
      <Tag className="min-w-0 text-[16.5px] font-semibold leading-tight tracking-[-0.04em] text-muted sm:text-[24px]">
        {before && `${before} `}
        <b className="font-bold text-ink">{word}</b>
        {after && <> {after}</>}
      </Tag>
      {href && (
        <Link
          href={href}
          scroll={scroll}
          className="hit relative inline-flex shrink-0 items-center gap-0.5 text-[12px] font-semibold text-coral transition-opacity hover:opacity-75 sm:text-[14px]"
        >
          {linkLabel}
          {linkContext && <span className="sr-only">: {linkContext}</span>}
          <ChevronRight className="size-3 sm:size-3.5" strokeWidth={2.4} aria-hidden />
        </Link>
      )}
    </div>
  );
}
