"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { orderNumber } from "@/lib/constants";
import { date, money } from "@/lib/format";
import { useLocalStore } from "@/components/site/cart/local-store";
import { myOrdersStore, trackingHref } from "@/components/site/cart/my-orders";

/** Pedidos feitos neste aparelho (sem conta): links de acompanhamento guardados localmente */
export function LocalOrders({ exclude = [], title, empty }: { exclude?: string[]; title?: string; empty?: ReactNode }) {
  const all = useLocalStore(myOrdersStore);
  const skip = new Set(exclude);
  const list = all.filter((o) => !skip.has(o.id));
  if (!list.length) return <>{empty ?? null}</>;
  return (
    <section className="mt-8">
      {title && <h2 className="mb-3 text-[15px] font-semibold text-fg-2">{title}</h2>}
      <ul className="stagger grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {list.map((o) => (
          <li key={o.id}>
            <Link
              href={trackingHref(o)}
              className="lift flex items-center gap-3 rounded-[20px] bg-card p-4 shadow-float"
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-full bg-sunken text-[12px] font-bold tabular-nums text-fg-2">
                {orderNumber(o.number).slice(1)}
              </span>
              <span className="grid min-w-0 flex-1 leading-tight">
                <b className="truncate text-[15px] font-semibold text-ink">{o.storeName}</b>
                <small className="mt-0.5 text-[12.5px] text-fg-2">
                  {orderNumber(o.number)} · {date(new Date(o.createdAt), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} ·{" "}
                  {money(o.total)}
                </small>
              </span>
              <span className="inline-flex shrink-0 items-center text-[13px] font-semibold text-coral">
                Ver <ChevronRight className="size-4" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
