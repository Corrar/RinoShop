"use client";

import { activeCartStore, cartStore, type StoredCart } from "./cart-storage";
import { createLocalStore, useLocalStore } from "./local-store";

// sem sacola ativa: um store que nunca tem nada (os hooks não podem ser condicionais)
const NONE = createLocalStore<StoredCart | null>("rinoshop:cart:none", null, () => null);

/** A sacola ativa lida agora do aparelho (fora do render: na hidratação o render ainda vê "sem sacola") */
export function activeCartNow(): StoredCart | null {
  const id = activeCartStore.get();
  return id ? cartStore(id).get() : null;
}

/** A sacola ativa deste aparelho (a única que existe por vez), ou null */
export function useActiveCart(): StoredCart | null {
  const id = useLocalStore(activeCartStore);
  return useLocalStore(id ? cartStore(id) : NONE);
}

/** assinatura da sacola cujo cartão do início foi escondido: volta quando a sacola muda */
export const cartCardHiddenStore = createLocalStore<string | null>("rinoshop:cart-card-hidden", null, (v) =>
  typeof v === "string" && v.length < 80 ? v : null,
);
