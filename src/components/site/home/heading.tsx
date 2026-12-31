import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Título de seção do Início: grande e preto. Com `href`, o próprio título abre a página da seção. */
export function HomeHeading({
  title,
  href,
  after,
  action,
  as: Tag = "h2",
  className,
}: {
  title: string;
  href?: string;
  /** complemento pequeno ao lado ("patrocinadas") */
  after?: ReactNode;
  /** link pequeno à direita ("Filtrar") */
  action?: { href: string; label: string; scroll?: boolean };
  /** título da página inteira (vitrine) */
  as?: "h1" | "h2";
  className?: string;
}) {
  return (
    <div className={cn("mb-3.5 flex items-center justify-between gap-4 sm:mb-5", className)}>
      <Tag className="min-w-0 text-[27px] font-bold leading-[1.1] tracking-[-0.045em] text-ink max-[379px]:text-[24px] sm:text-[32px]">
        {href ? (
          <Link href={href} className="hit-y relative inline-flex items-center gap-1 transition-opacity hover:opacity-75">
            {title}
            <span className="sr-only">: ver todos</span>
            <ChevronRight className="mt-[3px] size-[21px] shrink-0 text-fg-3 sm:size-6" strokeWidth={2.3} aria-hidden />
          </Link>
        ) : (
          title
        )}
        {after && <> {after}</>}
      </Tag>
      {action && (
        <Link
          href={action.href}
          scroll={action.scroll}
          className="hit relative inline-flex shrink-0 items-center gap-0.5 text-[13px] font-semibold text-coral transition-opacity hover:opacity-75 sm:text-[14px]"
        >
          {action.label}
          <ChevronRight className="size-3 sm:size-3.5" strokeWidth={2.4} aria-hidden />
        </Link>
      )}
    </div>
  );
}
