"use client";

import { createLocalStore } from "./local-store";

/* Pedidos feitos neste aparelho (quem pediu sem conta acompanha por aqui) */

export type LocalOrder = {
  id: string;
  token: string;
  number: number;
  storeName: string;
  storeSlug: string;
  total: number;
  /** valor em aberto: tem item "a partir de" (FROM) ou sob orçamento (QUOTE) */
  estimate?: "QUOTE" | "FROM" | null;
  createdAt: number;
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

export function rememberOrder(o: LocalOrder) {
  myOrdersStore.set((prev) => [o, ...prev.filter((x) => x.id !== o.id)].slice(0, MAX));
}

export const trackingHref = (o: { id: string; token: string }) => `/pedido/${o.id}?t=${encodeURIComponent(o.token)}`;
