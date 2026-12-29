import { createLocalStore } from "@/components/site/cart/local-store";

/* Conferência dos itens na coleta. Fica só no aparelho, com o código do pedido e a posição de cada item */

export type Checks = Record<string, { of: number; on: number[] }>;
const KEEP = 20;

export const checkedOf = (all: Checks, id: string, of: number): number[] => (all[id]?.of === of ? all[id].on : []);

export function toggleCheck(all: Checks, id: string, of: number, item: number): Checks {
  const on = checkedOf(all, id, of);
  const rest = Object.entries(all).filter(([k]) => k !== id);
  return Object.fromEntries([...rest.slice(-(KEEP - 1)), [id, { of, on: on.includes(item) ? on.filter((i) => i !== item) : [...on, item] }]]);
}

const valid = (v: unknown): v is Checks[string] => {
  const c = v as Checks[string] | null;
  return typeof c === "object" && c !== null && typeof c.of === "number" && Array.isArray(c.on) && c.on.every((i) => typeof i === "number");
};
export const checkStore = createLocalStore<Checks>("vt-entrega-conferidos", {}, (v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, c]) => valid(c))) : null));
