"use client";

import { Bike, ChevronDown } from "lucide-react";
import { orderNumber } from "@/lib/constants";
import type { BoardOrder } from "@/lib/orders";
import { cn } from "@/lib/utils";
import { troubleText } from "./trouble-note";

type Rider = { id: string; name: string; until?: string; pause?: string };
type Tone = "free" | "road" | "wait" | "pause" | "alert";
export type RiderNow = Rider & { text: string; tone: Tone; orders: BoardOrder[] };

const out = (o: BoardOrder) => o.mode === "DELIVERY" && (o.status === "ACCEPTED" || o.status === "READY");
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** A situação de cada pessoa, só com o que já está no quadro. Sem nota, sem tempo e sem comparar ninguém */
export function ridersNow(couriers: Rider[], orders: BoardOrder[]): RiderNow[] {
  return couriers.map((c) => {
    const mine = orders.filter((o) => out(o) && o.courierId === c.id);
    const road = mine.filter((o) => o.status === "READY");
    const waiting = mine.filter((o) => o.offer?.waiting);
    const fetch = mine.filter((o) => o.status === "ACCEPTED" && !o.offer?.waiting);
    const onRoad = road.filter((o) => !o.offer?.waiting);
    if (road.some((o) => o.fail?.state === "WAITING")) return { ...c, orders: mine, tone: "alert", text: "Não conseguiu entregar: responda no pedido" };
    const trouble = mine.find((o) => o.courier?.trouble)?.courier?.trouble;
    if (trouble) return { ...c, orders: mine, tone: "alert", text: `Avisou de um problema: ${trouble}` };
    const text = [
      c.pause,
      fetch.some((o) => o.offer?.arrived) && "na loja",
      onRoad.length > 0 && `${onRoad.length} na rua`,
      onRoad.some((o) => o.track?.arrivingAt) && "chegando no cliente",
      fetch.length > 0 && `${fetch.length} para buscar`,
      waiting.length > 0 && `${waiting.length} esperando aceitar`,
    ].filter(Boolean).join(", ");
    return { ...c, orders: mine, text: upper(text || "sem entrega agora"), tone: c.pause ? "pause" : onRoad.length ? "road" : mine.length ? "wait" : "free" };
  });
}

export function ridersSummary(riders: RiderNow[], orders: BoardOrder[]): string {
  const busy = riders.filter((r) => r.orders.length).length;
  const alone = orders.filter((o) => out(o) && !o.courierId).length;
  return [busy > 0 && `${busy} com entrega`, riders.length > busy && `${riders.length - busy} sem entrega`, alone > 0 && `${alone} ${alone === 1 ? "pedido" : "pedidos"} sem entregador`].filter(Boolean).join(" · ");
}

const DOT: Record<Tone, string> = { free: "bg-line-2", road: "bg-mint", wait: "bg-amber", pause: "bg-fg-3", alert: "bg-danger" };

/** Quem está entregando agora, em cima do quadro: uma linha fechada; aberta, cada pessoa e os pedidos dela */
export function RidersNow({ couriers, orders, onOpen }: { couriers: Rider[]; orders: BoardOrder[]; onOpen: (id: string) => void }) {
  if (!couriers.length) return null;
  const riders = ridersNow(couriers, orders);
  const troubles = [...new Set(orders.flatMap((o) => troubleText(o) ?? []))];
  return (
    <details className="group rounded-[22px] bg-card shadow-float">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <Bike className="size-5 shrink-0 text-fg-2" aria-hidden />
        <span className="min-w-0 flex-1 leading-tight">
          <b className="block text-[14.5px] font-semibold text-ink">Quem está entregando</b>
          <span className="text-[13px] text-fg-2">{ridersSummary(riders, orders)}</span>
          {troubles.map((t) => (
            <span key={t} className="mt-0.5 block text-[13px] font-semibold text-danger [overflow-wrap:anywhere]">{t}</span>
          ))}
        </span>
        <ChevronDown className="size-4 shrink-0 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <ul className="divide-y divide-line border-t border-line">
        {riders.map((r) => (
          <li key={r.id} className="grid grid-cols-[minmax(0,1fr)] gap-2 px-4 py-3">
            <span className="flex items-start gap-2.5">
              <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", DOT[r.tone])} aria-hidden />
              <span className="min-w-0 flex-1 leading-snug">
                <b className="text-[14.5px] font-semibold text-ink [overflow-wrap:anywhere]">{r.name}</b>
                {r.until && <span className="text-[13px] text-fg-2"> · {r.until}</span>}
                <span className={cn("block text-[13px]", r.tone === "alert" ? "font-semibold text-danger" : "text-fg-2")}>{r.text}</span>
              </span>
            </span>
            {r.orders.length > 0 && (
              <span className="flex flex-wrap gap-2 pl-5">
                {r.orders.map((o) => (
                  <button key={o.id} type="button" onClick={() => onOpen(o.id)} aria-label={`Abrir pedido ${orderNumber(o.number)}, de ${o.customerName}`} className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full bg-sunken px-3.5 text-[13.5px] text-ink transition-colors hover:bg-raised">
                    <b className="font-semibold tabular-nums">{orderNumber(o.number)}</b> <span className="truncate text-fg-2">{o.customerName}</span>
                  </button>
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
