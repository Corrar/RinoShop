"use client";

import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { orderNumber } from "@/lib/constants";
import { date, money } from "@/lib/format";
import { useLocalStore } from "@/components/site/cart/local-store";
import { myOrdersStore, trackingHref } from "@/components/site/cart/my-orders";

/**
 * Pedidos feitos neste aparelho (sem conta): links de acompanhamento guardados localmente.
 * Lista agrupada num cartão branco, como as do Perfil; `after` aparece logo abaixo quando há pedidos.
 */
export function LocalOrders({
  exclude = [],
  title,
  empty,
  after,
}: {
  exclude?: string[];
  title?: string;
  empty?: ReactNode;
  after?: ReactNode;
}) {
  const all = useLocalStore(myOrdersStore);
  const skip = new Set(exclude);
  const list = all.filter((o) => !skip.has(o.id));
  if (!list.length) return <>{empty ?? null}</>;
  return (
    <>
      <section className="grid gap-2" aria-label={title ?? "Pedidos neste aparelho"}>
        {title && <h2 className="px-1 text-[14px] font-semibold text-fg-2">{title}</h2>}
        <ul className="rise divide-y divide-line overflow-hidden rounded-[26px] bg-card shadow-float" style={{ "--d": 1 } as CSSProperties}>
          {list.map((o) => (
            <li key={o.id}>
              <Link
                href={trackingHref(o)}
                className="flex min-h-[72px] items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-sunken/50 active:bg-sunken sm:px-5"
              >
                <span className="grid size-[46px] shrink-0 place-items-center rounded-full bg-sunken text-[12.5px] font-bold tabular-nums text-ink">
                  {orderNumber(o.number).slice(1)}
                </span>
                <span className="grid min-w-0 flex-1 leading-tight">
                  <span className="flex items-baseline justify-between gap-3">
                    <b className="min-w-0 truncate text-[15.5px] font-semibold text-ink">{o.storeName}</b>
                    <span className="shrink-0 text-[15px] font-semibold tabular-nums text-ink">{money(o.total)}</span>
                  </span>
                  <small className="mt-1 text-[12.5px] text-fg-2">
                    {orderNumber(o.number)} · {date(new Date(o.createdAt), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </small>
                </span>
                <ChevronRight className="size-5 shrink-0 text-fg-3" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {after}
    </>
  );
}
