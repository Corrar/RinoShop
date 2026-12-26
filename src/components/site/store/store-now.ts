import { openState } from "@/lib/hours";
import { pauseAt } from "@/lib/order-pause";
import type { StoreBasics } from "./types";

type Live = Pick<StoreBasics, "open" | "openLabel" | "openingHours" | "tz" | "acceptingOrders" | "pausedLabel" | "pausedUntil">;

/**
 * A loja como está agora. O servidor diz na hora de montar a página; com ela parada no celular, a loja não pode
 * seguir "aberta" depois de fechar nem "pausada" depois da hora de voltar. Nada mudou = o mesmo objeto.
 */
export function storeAt<T extends Live>(s: T, now: Date): T {
  const hours = s.openingHours === undefined ? { open: s.open, label: s.openLabel } : openState(s.openingHours, now, s.tz);
  const next = { open: hours.open, openLabel: hours.label, ...pauseAt(s, now, s.tz) };
  const same = (Object.keys(next) as (keyof typeof next)[]).every((k) => next[k] === s[k]);
  return same ? s : { ...s, ...next };
}
