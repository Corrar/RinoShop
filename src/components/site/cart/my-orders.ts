"use client";

import type { Estimate } from "@/lib/price-type";
import type { StoreZone } from "@/lib/store-zone";
import { createLocalStore } from "./local-store";

/* Pedidos feitos neste aparelho (quem pediu sem conta acompanha por aqui) */

export type LocalOrder = {
  id: string;
  token: string;
  number: number;
  storeName: string;
  storeSlug: string;
  total: number;
  /** valor em aberto: tem item "a partir de" (FROM), sob orçamento (QUOTE) ou para pesar (ABOUT) */
  estimate?: Estimate;
  createdAt: number;
  /** fuso da cidade da loja (pedido guardado antes disso: Brasília) */
  tz?: StoreZone;
  /** pedido agendado: hora combinada (ms), para seguir no início até ela chegar */
  scheduledFor?: number;
  /** conta que fez o pedido (vazio = sem login); o início sem login não mostra pedido de conta */
  account?: string;
  /** feito sem login por quem depois entrou nesta conta, sem guardar o pedido nela: neste aparelho, só ela vê */
  owner?: string;
};

const MAX = 20;

export const myOrdersStore = createLocalStore<LocalOrder[]>("rinoshop:orders", [], (v) => {
  if (!Array.isArray(v)) return null;
  return v
    .filter(
      (o): o is LocalOrder =>
        !!o &&
        typeof o === "object" &&
        typeof o.id === "string" &&
        typeof o.token === "string" &&
        typeof o.number === "number" &&
        typeof o.storeName === "string",
    )
    .slice(0, MAX);
});

/** Guarda o pedido neste aparelho (a hora é a do envio, se não vier) */
export function rememberOrder(input: Omit<LocalOrder, "createdAt"> & { createdAt?: number }) {
  const o: LocalOrder = { ...input, createdAt: input.createdAt ?? Date.now() };
  myOrdersStore.set((prev) => [o, ...prev.filter((x) => x.id !== o.id)].slice(0, MAX));
}

/** Os pedidos sem conta deste aparelho passam a ser de quem entrou nele */
export function ownOrders(account: string) {
  const loose = (o: LocalOrder) => !o.account && !o.owner;
  if (myOrdersStore.get().some(loose)) myOrdersStore.set((prev) => prev.map((o) => (loose(o) ? { ...o, owner: account } : o)));
}

export const trackingHref = (o: { id: string; token: string }) => `/pedido/${o.id}?t=${encodeURIComponent(o.token)}`;
