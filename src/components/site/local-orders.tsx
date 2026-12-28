"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import { orderNumber } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { date } from "@/lib/format";
import { DEFAULT_ZONE } from "@/lib/store-zone";
import { slotText } from "@/lib/preferred-slot";
import { estimateText } from "@/lib/price-type";
import { useLocalStore } from "@/components/site/cart/local-store";
import { myOrdersStore, trackingHref, type LocalOrder } from "@/components/site/cart/my-orders";
import { useAccountId } from "@/components/site/account-context";
import { followOrders, orderNowText, type OrderNow, type OrdersNow } from "@/components/site/order-live";

/**
 * Pedido com login (account) fica fora: num celular dividido, quem entra depois não vê o de quem saiu.
 * O feito sem login por quem entrou depois (owner) só aparece para ela. viewer: a conta de agora (null = sem login)
 */
export const deviceOrders = (all: readonly LocalOrder[], exclude: readonly string[], viewer: string | null = null) =>
  all.filter((o) => !o.account && (!o.owner || o.owner === viewer) && !exclude.includes(o.id));

/** Removido do histórico sai do aparelho também: o feito sem conta e guardado nela depois voltaria nesta lista */
export const forgetOrders = (ids: readonly string[]) => myOrdersStore.set((prev) => prev.filter((o) => !ids.includes(o.id)));

/** Feito sem conta e guardado nela depois: no aparelho também passa a ser da conta, e some da lista quando ela sai */
export function linkOrders(ids: readonly string[], account: string) {
  const loose = (o: LocalOrder) => !o.account && ids.includes(o.id);
  if (myOrdersStore.get().some(loose)) myOrdersStore.set((prev) => prev.map((o) => (loose(o) ? { ...o, account } : o)));
}

/** Pedido por peso: o total guardado na hora do pedido era aproximado, e o de depois de pesar entra no lugar */
export function syncTotals(now: OrdersNow) {
  const moved = (o: LocalOrder) => {
    const n = now[o.id];
    return n?.measured && n.total !== undefined && (n.total !== o.total || (n.estimate ?? null) !== (o.estimate ?? null));
  };
  if (myOrdersStore.get().some(moved))
    myOrdersStore.set((prev) => prev.map((o) => (moved(o) ? { ...o, total: now[o.id]!.total!, estimate: now[o.id]!.estimate ?? null } : o)));
}

/** Marca neste aparelho os pedidos que o servidor já mostrou na conta de quem está usando */
export function LinkOrders({ ids }: { ids: string[] }) {
  const account = useAccountId();
  const key = ids.join(",");
  useEffect(() => {
    if (account && key) linkOrders(key.split(","), account);
  }, [account, key]);
  return null;
}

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
  const list = deviceOrders(useLocalStore(myOrdersStore), exclude, useAccountId());
  const status = useOrderStatuses(list);
  if (!list.length) return <>{empty ?? null}</>;
  return (
    <>
      <section className="grid grid-cols-[minmax(0,1fr)] gap-2" aria-label={title ?? "Pedidos neste aparelho"}>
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
                <span className="grid grid-cols-[minmax(0,1fr)] min-w-0 flex-1 leading-tight">
                  <span className="flex items-baseline justify-between gap-3">
                    <b className="min-w-0 truncate text-[14px] sm:text-[15.5px] font-semibold text-ink">{o.storeName}</b>
                    <span className="shrink-0 text-[14px] sm:text-[15px] font-semibold tabular-nums text-ink">{estimateText(o.total, o.estimate ?? null, true)}</span>
                  </span>
                  <small className="mt-1 flex min-w-0 items-center gap-2 text-[12px] sm:text-[12.5px] text-fg-2">
                    <span className="truncate">
                      {orderNumber(o.number)}
                      {!status[o.id]?.bookedSlot && ` · ${date(new Date(o.createdAt), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: o.tz ?? DEFAULT_ZONE })}`}
                    </span>
                    <StatusPill now={status[o.id]} />
                  </small>
                  {/* hora marcada: é o que a pessoa procura aqui, e não a hora em que pediu */}
                  {status[o.id]?.bookedSlot && (
                    <small className="mt-1 text-[12.5px] font-medium text-ink first-letter:uppercase sm:text-[13px]">{slotText(status[o.id]!.bookedSlot, undefined, { tz: status[o.id]!.tz })}</small>
                  )}
                  {status[o.id]?.measured && <small className="mt-1 truncate text-[12px] sm:text-[12.5px] text-fg-2 first-letter:uppercase">{status[o.id]!.measured}</small>}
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

function StatusPill({ now }: { now: OrderNow | undefined }) {
  // sem rede ou pedido apagado: a linha fica sem status
  if (!now) return null;
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-2 py-0.5 text-[11.5px] font-semibold",
        now.status === "CANCELLED" ? "bg-coral-soft text-coral" : now.status === "COMPLETED" ? "bg-sunken text-fg-2" : "bg-mint-soft text-mint",
      )}
    >
      {orderNowText(now)}
    </span>
  );
}

/** Status de agora dos pedidos do aparelho, pelo mesmo link de acompanhamento */
function useOrderStatuses(list: { id: string; token: string }[]): OrdersNow {
  const [map, setMap] = useState<OrdersNow>({});
  const key = list.map((o) => `${o.id}:${o.token}`).join(",");
  useEffect(() => {
    if (!key) return;
    const pairs = key.split(",").map((pair) => pair.split(":"));
    return followOrders(
      pairs.map(([id, token]) => ({ id, token })),
      (now) => {
        setMap((m) => ({ ...m, ...now }));
        syncTotals(now);
      },
    );
  }, [key]);
  return map;
}
