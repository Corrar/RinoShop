"use client";

import { useEffect, useState } from "react";
import { MAX_LIVE, recentDeviceOrders } from "@/lib/home-personal-rules";
import { slotText } from "@/lib/preferred-slot";
import { useLocalStore } from "@/components/site/cart/local-store";
import { myOrdersStore, trackingHref } from "@/components/site/cart/my-orders";
import { aheadNow, followOrders, isOpenStatus, type OrdersNow } from "@/components/site/order-live";
import { LiveOrderCard } from "./live-order-card";

/**
 * Sem login: pedidos deste aparelho das últimas 24 h que ainda estão em aberto.
 * Pedido apagado ou link inválido some sem erro; sem nenhum aberto, não desenha nada.
 */
export function DeviceLiveOrders({ className }: { className?: string }) {
  const all = useLocalStore(myOrdersStore);
  const [status, setStatus] = useState<OrdersNow>({});
  // a chave muda só quando a lista de pedidos recentes muda (não a cada render)
  const [now] = useState(() => Date.now());
  const recent = recentDeviceOrders(all, now);
  const key = recent.map((o) => `${o.id}:${o.token}`).join(",");

  useEffect(() => {
    if (!key) return;
    // espera todas as respostas: um cartão por vez empurraria a página duas vezes
    return followOrders(recentDeviceOrders(myOrdersStore.get(), now), (map, done) => {
      if (done) setStatus(map);
    });
  }, [key, now]);

  const live = recent
    .flatMap((order) => {
      const s = status[order.id];
      return s && isOpenStatus(s.status) ? [{ order, ...s }] : [];
    })
    .slice(0, MAX_LIVE);
  if (!live.length) return null;
  return (
    <div className={className}>
      <div className="mx-auto grid max-w-xl grid-cols-[minmax(0,1fr)] gap-2.5">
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
            scheduledWhen={slotText(l.scheduledSlot ?? l.bookedSlot, undefined, { tz: l.tz }) || null}
            scheduledAhead={aheadNow(l)}
            service={l.service}
            href={trackingHref(l.order)}
          />
        ))}
      </div>
    </div>
  );
}
