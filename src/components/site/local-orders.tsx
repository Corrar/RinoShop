"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { orderNumber, orderStatusLabel } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { date } from "@/lib/format";
import { DEFAULT_ZONE } from "@/lib/store-zone";
import { estimateText } from "@/lib/price-type";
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
  const status = useOrderStatuses(list);
  if (!list.length) return <>{empty ?? null}</>;
  return (
    <>
      <section className="grid gap-2" aria-label={title ?? "Pedidos neste aparelho"}>
        {title && <h2 className="px-1 text-[13px] sm:text-[14px] font-semibold text-fg-2">{title}</h2>}
        <ul className="rise divide-y divide-line overflow-hidden rounded-[20px] sm:rounded-[26px] bg-card shadow-float" style={{ "--d": 1 } as CSSProperties}>
          {list.map((o) => (
            <li key={o.id}>
              <Link
                href={trackingHref(o)}
                className="flex min-h-[60px] items-center gap-3 px-3.5 py-2.5 sm:min-h-[72px] sm:gap-3.5 sm:py-3.5 transition-colors hover:bg-sunken/50 active:bg-sunken sm:px-5"
              >
                <span className="grid size-10 sm:size-[46px] shrink-0 place-items-center rounded-full bg-sunken text-[12px] sm:text-[12.5px] font-bold tabular-nums text-ink">
                  {orderNumber(o.number).slice(1)}
                </span>
                <span className="grid min-w-0 flex-1 leading-tight">
                  <span className="flex items-baseline justify-between gap-3">
                    <b className="min-w-0 truncate text-[14px] sm:text-[15.5px] font-semibold text-ink">{o.storeName}</b>
                    <span className="shrink-0 text-[14px] sm:text-[15px] font-semibold tabular-nums text-ink">{estimateText(o.total, o.estimate ?? null, true)}</span>
                  </span>
                  <small className="mt-1 flex min-w-0 items-center gap-2 text-[12px] sm:text-[12.5px] text-fg-2">
                    <span className="truncate">
                      {orderNumber(o.number)} · {date(new Date(o.createdAt), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: o.tz ?? DEFAULT_ZONE })}
                    </span>
                    {status[o.id] && (
                      <span
                        className={cn(
                          "shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-semibold",
                          status[o.id].status === "CANCELLED"
                            ? "bg-coral-soft text-coral"
                            : status[o.id].status === "COMPLETED"
                              ? "bg-sunken text-fg-2"
                              : "bg-mint-soft text-mint",
                        )}
                      >
                        {orderStatusLabel(status[o.id].status, status[o.id].mode, status[o.id].service, Boolean(status[o.id].leadTimeDays), Boolean(status[o.id].scheduledSlot))}
                      </span>
                    )}
                  </small>
                </span>
                <ChevronRight className="size-[18px] sm:size-5 shrink-0 text-fg-3" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
      {after}
    </>
  );
}

type Status = { status: string; mode: string | null; leadTimeDays?: number | null; scheduledSlot?: string | null; service?: boolean };

/** Status de agora dos pedidos do aparelho (os mais recentes), pelo mesmo link de acompanhamento */
function useOrderStatuses(list: { id: string; token: string }[]) {
  const [map, setMap] = useState<Record<string, Status>>({});
  const key = list
    .slice(0, 10)
    .map((o) => `${o.id}:${o.token}`)
    .join(",");
  useEffect(() => {
    if (!key) return;
    const ctrl = new AbortController();
    for (const pair of key.split(",")) {
      const [id, token] = pair.split(":");
      fetch(`/api/pedido/${id}?t=${encodeURIComponent(token)}`, { cache: "no-store", signal: ctrl.signal })
        .then((r) => (r.ok ? (r.json() as Promise<Status>) : null))
        .then((s) => {
          if (s?.status) setMap((m) => ({ ...m, [id]: { status: s.status, mode: s.mode ?? null, leadTimeDays: s.leadTimeDays ?? null, scheduledSlot: s.scheduledSlot ?? null, service: s.service } }));
        })
        .catch(() => {
          /* sem rede ou pedido apagado: a linha fica sem status */
        });
    }
    return () => ctrl.abort();
  }, [key]);
  return map;
}
