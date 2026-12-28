import { createLocalStore } from "@/components/site/cart/local-store";

/** A ordem das entregas que a pessoa montou, só com o código de cada pedido. Sai do aparelho junto com a conta */
export const orderStore = createLocalStore<string[]>("vt-entrega-ordem", [], (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 60) : null));
