import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { AgendaItem } from "@/lib/agenda-blocks";
import { itemState } from "@/lib/agenda-board";
import type { StoreZone } from "@/lib/store-zone";

/** Início: quem está na cadeira ou é a próxima pessoa de hoje. O toque abre a Agenda */
export function NextUp({ next, after, now, tz }: { next: AgendaItem | null; after: number; now: Date; tz: StoreZone }) {
  if (!next) return null;
  const going = itemState(next, now, tz).tone === "now";
  return (
    <Link href="/painel/agenda" className="glass group flex items-center gap-4 rounded-[26px] px-5 py-4 transition-transform active:scale-[.99]">
      <span className="grid shrink-0 gap-1">
        <span className="text-[12.5px] font-medium leading-none text-fg-2">{going ? "Agora" : "Próximo"}</span>
        <b className="text-[24px] font-bold leading-none tracking-[-0.03em] text-ink tabular-nums">{next.time}</b>
      </span>
      <span aria-hidden className="h-10 w-px shrink-0 bg-line-2" />
      <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5">
        <b className="truncate text-[15.5px] font-semibold leading-tight tracking-[-0.01em] text-ink">{next.name}</b>
        <span className="truncate text-[13px] leading-snug text-fg-2">{[next.services, next.proName && `com ${next.proName}`].filter(Boolean).join(" · ")}</span>
        {after > 0 && <span className="text-[12.5px] leading-snug text-fg-2">E mais {after} hoje</span>}
      </span>
      <ChevronRight className="size-[18px] shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}
