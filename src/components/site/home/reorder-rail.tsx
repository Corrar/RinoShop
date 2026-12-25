import Link from "next/link";
import { RotateCcw } from "lucide-react";
import type { HomeReorder } from "@/lib/home-personal";
import { closedByHours, openWord } from "@/lib/hours";
import { Rail } from "../bits";
import { StoreAvatar } from "../store-card";

/** "Peça de novo": as lojas dos últimos pedidos; o botão remonta a sacola daquele pedido */
export function ReorderRail({ items }: { items: HomeReorder[] }) {
  return (
    <Rail className="gap-2.5">
      {items.map(({ orderId, items: line, store: s }) => (
        <article key={orderId} className="flex w-[204px] shrink-0 snap-start flex-col rounded-[20px] bg-card p-3 shadow-float sm:w-[232px] sm:rounded-[24px] sm:p-3.5">
          <div className="flex items-center gap-2.5">
            <StoreAvatar store={s} size={44} dim={closedByHours(s)} className="max-sm:size-[38px]! max-sm:text-[13.5px]!" />
            <div className="grid min-w-0 leading-tight">
              <b className="truncate text-[14px] font-semibold text-ink sm:text-[14.5px]">{s.name}</b>
              <small className="truncate text-[11.5px] text-fg-3 sm:text-[12px]">
                {s.open && s.deliveryAvailable && s.deliveryTimeMin ? `${s.deliveryTimeMin} min` : openWord(s)}
              </small>
            </div>
          </div>
          <p className="mt-2 line-clamp-2 min-h-[2.6em] text-[12px] leading-[1.3] text-fg-2 sm:mt-2.5 sm:text-[12.5px]">{line}</p>
          <Link
            href={`/loja/${s.slug}?pedido=${orderId}&from=HOME`}
            className="hit relative mt-2 inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-ink text-[13px] font-semibold text-on-ink transition-transform active:scale-[.97] sm:mt-3"
            aria-label={`Pedir de novo em ${s.name}`}
          >
            <RotateCcw className="size-3.5" strokeWidth={2.6} />
            Pedir de novo
          </Link>
        </article>
      ))}
    </Rail>
  );
}
