"use client";

import { activeCartStore, cartStore, type StoredCart } from "./cart-storage";
import { createLocalStore, useLocalStore } from "./local-store";

// sem sacola ativa: um store que nunca tem nada (os hooks não podem ser condicionais)
const NONE = createLocalStore<StoredCart | null>("rinoshop:cart:none", null, () => null);

/** A sacola ativa deste aparelho (a única que existe por vez), ou null */
export function useActiveCart(): StoredCart | null {
  const id = useLocalStore(activeCartStore);
  return useLocalStore(id ? cartStore(id) : NONE);
}
