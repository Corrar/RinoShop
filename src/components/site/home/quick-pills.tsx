import Link from "next/link";
import { Emoji } from "@/components/brand/emoji";

export type QuickPill = { href: string; emoji: string; label: string };

/** Atalhos de quem tem conta: favoritas, selos e repetir pedido (só os que a pessoa tem) */
export function QuickPills({ pills }: { pills: QuickPill[] }) {
  return (
    <nav aria-label="Seus atalhos" className="flex gap-2 sm:max-w-[560px]">
      {pills.map((p) => (
        <Link
          key={p.href}
          href={p.href}
          className="press inline-flex h-11 min-w-0 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-card px-2.5 text-[13px] font-medium text-ink shadow-float max-[374px]:gap-1 max-[374px]:px-1.5 max-[374px]:text-[12px] sm:text-[14px]"
        >
          <span aria-hidden className="shrink-0 text-[20px] leading-none max-[374px]:text-[17px]">
            <Emoji char={p.emoji} />
          </span>
          <span className="truncate">{p.label}</span>
        </Link>
      ))}
    </nav>
  );
}
