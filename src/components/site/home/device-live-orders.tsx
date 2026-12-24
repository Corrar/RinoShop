"use client";

import { useEffect, useState } from "react";
import { OPEN_ORDER_STATUS } from "@/lib/constants";
import { MAX_LIVE, recentDeviceOrders } from "@/lib/home-personal-rules";
import { slotText } from "@/lib/preferred-slot";
import { DEFAULT_ZONE, type StoreZone } from "@/lib/store-zone";
import { useLocalStore } from "@/components/site/cart/local-store";
import { myOrdersStore, trackingHref, type LocalOrder } from "@/components/site/cart/my-orders";
import { LiveOrderCard } from "./live-order-card";

type Live = { order: LocalOrder; status: string; mode: string | null; leadTimeDays: number | null; scheduledSlot: string | null; service: boolean; tz: StoreZone };
const open = new Set<string>(OPEN_ORDER_STATUS);

/**
 * Sem login: pedidos deste aparelho das últimas 24 h que ainda estão em aberto.
 * Pedido apagado ou link inválido some sem erro; sem nenhum aberto, não desenha nada.
 */
export function DeviceLiveOrders({ className }: { className?: string }) {
  const all = useLocalStore(myOrdersStore);
  const [live, setLive] = useState<Live[]>([]);
  // a chave muda só quando a lista de pedidos recentes muda (não a cada render)
  const [now] = useState(() => Date.now());
  const recent = recentDeviceOrders(all, now);
  const key = recent.map((o) => `${o.id}:${o.token}`).join(",");

  useEffect(() => {
    if (!key) return;
    const ctrl = new AbortController();
    const list = recentDeviceOrders(myOrdersStore.get(), now);
    Promise.all(
      list.map((o) =>
        fetch(`/api/pedido/${o.id}?t=${encodeURIComponent(o.token)}`, { cache: "no-store", signal: ctrl.signal })
          .then((r) => (r.ok ? (r.json() as Promise<{ status?: string; mode?: string | null; leadTimeDays?: number | null; scheduledSlot?: string | null; service?: boolean; tz?: StoreZone }>) : null))
          .then((s) => (s?.status && open.has(s.status) ? { order: o, status: s.status, mode: s.mode ?? null, leadTimeDays: s.leadTimeDays ?? null, scheduledSlot: s.scheduledSlot ?? null, service: s.service ?? false, tz: s.tz ?? DEFAULT_ZONE } : null))
          .catch(() => null),
      ),
    ).then((rows) => {
      if (!ctrl.signal.aborted) setLive(rows.filter((r): r is Live => r !== null).slice(0, MAX_LIVE));
    });
    return () => ctrl.abort();
  }, [key, now]);

  if (!live.length) return null;
  return (
    <div className={className}>
      <div className="mx-auto grid max-w-xl gap-2.5">
        {live.map((l) => (
          <LiveOrderCard
            key={l.order.id}
            storeName={l.order.storeName}
            logoUrl={null}
            brandColor={null}
            number={l.order.number}
            status={l.status}
            mode={l.mode}
            leadTimeDays={l.leadTimeDays}
            scheduledWhen={slotText(l.scheduledSlot, undefined, { tz: l.tz }) || null}
            service={l.service}
            href={trackingHref(l.order)}
          />
        ))}
      </div>
    </div>
  );
}
