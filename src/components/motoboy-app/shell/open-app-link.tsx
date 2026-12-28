import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { RIDER_APP } from "./app";

/** Das outras telas para o Vitraa Entrega. <a>, e não Link: carregar a página inteira troca o manifesto, e o convite de instalar passa a ser o deste app */
export function OpenRiderApp({ className }: { className?: string }) {
  return (
    <a href={RIDER_APP.start} className={cn("press flex min-h-[60px] items-center gap-3 rounded-[20px] bg-card px-3.5 py-2 shadow-float transition-colors hover:bg-hover", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={RIDER_APP.icon} alt="" width={40} height={40} className="size-10 shrink-0" />
      <span className="min-w-0 flex-1 leading-snug">
        <b className="block text-[14.5px] font-semibold text-ink">Abrir o {RIDER_APP.name}</b>
        <span className="block text-[13px] text-fg-2">Entregas, ganhos e trabalhos num lugar só.</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-fg-3" aria-hidden />
    </a>
  );
}
