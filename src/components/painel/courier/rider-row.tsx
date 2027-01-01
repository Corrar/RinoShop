import Link from "next/link";
import { ChevronRight, ShieldCheck } from "lucide-react";
import type { RiderCard } from "@/lib/courier/queries-store";
import { reais } from "@/lib/courier/rules";
import { weekText } from "@/lib/courier/week";
import { checkedText, cnhText, Glance, nb, recordText, RiderPhoto } from "./ui";

/** "Moto própria · Tem bag · A partir de R$ 6 por entrega" */
export function offerText(r: RiderCard): string {
  const from = [r.deliveryFrom && `${reais(r.deliveryFrom)} por entrega`, r.dailyFrom && `${reais(r.dailyFrom)} a diária`].filter(Boolean).join(" ou ");
  return nb([r.hasBike ? "Moto própria" : "Sem moto", r.hasBag ? "Tem bag" : "Sem bag", from && `A partir de ${from}`].filter(Boolean).join(" · "));
}
export const weekLine = (r: RiderCard) => `Costuma trabalhar: ${weekText(r.week)}`;
export const cityText = (r: RiderCard) => [r.city, r.alsoServes.length && `também atende ${r.alsoServes.join(", ")}`].filter(Boolean).join(", ");

/** Cartão da lista: quem é, o que oferece, o que está conferido, declarado e falta. Leva ao perfil */
export function RiderRow({ rider: r, tz, href }: { rider: RiderCard; tz: string; href: string }) {
  return (
    <li>
      <Link href={href} prefetch={false} className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-[24px] bg-card p-4 shadow-float transition-colors hover:bg-hover">
        <span className="flex items-center gap-3">
          <RiderPhoto name={r.name} photo={r.photo} size={56} />
          <span className="min-w-0 flex-1">
            <b className="block truncate text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink">{r.name}</b>
            <span className="mt-0.5 block text-[13px] leading-snug text-fg-2">{cityText(r)}</span>
            <span className="block text-[13px] leading-snug text-fg-2">{recordText(r.record)}</span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-fg-3" aria-hidden />
        </span>
        <span className="block text-[13.5px] font-medium leading-snug text-ink">{offerText(r)}</span>
        {r.week.length > 0 && <span className="-mt-1.5 block text-[13px] leading-snug text-fg-2">{weekLine(r)}</span>}
        <Glance items={r.items} mei={r.mei} missing={r.missingText} />
        <span className="flex items-start gap-1.5 text-[12.5px] leading-snug text-fg-2">
          <ShieldCheck className="mt-px size-3.5 shrink-0 text-mint" aria-hidden />
          <span>{checkedText(r.checkedAt, tz)} · {cnhText(r.cnhExpires)}</span>
        </span>
      </Link>
    </li>
  );
}
