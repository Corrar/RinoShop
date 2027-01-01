import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

/** Uma sugestão em uma linha, sem cartão: não empurra a lista nem compete com ela */
export const HintLine = ({ icon, href, action, children }: { icon: ReactNode; href: string; action?: string; children: ReactNode }) => (
  <Link href={href} className="-my-1.5 flex min-h-11 items-center gap-2 px-1 text-[14px] text-fg-2 [&>svg]:size-[17px] [&>svg]:shrink-0">
    {icon}
    <span className="min-w-0 flex-1 truncate">{children}</span>
    {action && <span className="shrink-0 font-semibold text-ink">{action}</span>}
    <ChevronRight className="text-fg-3" aria-hidden />
  </Link>
);
