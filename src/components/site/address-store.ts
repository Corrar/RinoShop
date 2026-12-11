"use client";

import { createLocalStore } from "./cart/local-store";
import { customerStore } from "./cart/cart-storage";

/**
 * Endereço de entrega do aparelho, em partes (rua, número, bairro, complemento).
 * O texto montado vai para os dados do cliente da sacola (customerStore.address /
 * reference), então o checkout já abre preenchido. As partes ficam aqui só para
 * reabrir o formulário do topo já separado.
 */
export type AddressParts = { street: string; number: string; neighborhood: string; reference: string };

export const EMPTY_ADDRESS: AddressParts = { street: "", number: "", neighborhood: "", reference: "" };

const clip = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export const addressStore = createLocalStore<AddressParts>("rinoshop:address", EMPTY_ADDRESS, (v) => {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  return { street: clip(o.street, 120), number: clip(o.number, 12), neighborhood: clip(o.neighborhood, 60), reference: clip(o.reference, 140) };
});

/** "Rua Tiradentes, 88 — Vila Nova" (sem número: "s/n") */
export function formatAddress(a: Pick<AddressParts, "street" | "number" | "neighborhood">) {
  const head = [a.street.trim(), a.number.trim() || "s/n"].join(", ");
  return a.neighborhood.trim() ? `${head} — ${a.neighborhood.trim()}` : head;
}

/** Parte curta para o topo: "Rua Tiradentes, 88" */
export function shortAddress(full: string) {
  return full.split(" — ")[0].trim();
}

export function saveAddress(a: AddressParts) {
  addressStore.set(a);
  customerStore.set((p) => ({ ...p, address: formatAddress(a), reference: a.reference.trim() }));
}

export function clearAddress() {
  addressStore.remove();
  customerStore.set((p) => ({ ...p, address: "", reference: "" }));
}
