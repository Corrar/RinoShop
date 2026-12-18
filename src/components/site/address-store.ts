"use client";

import { createLocalStore } from "./cart/local-store";
import { customerStore } from "./cart/cart-storage";
import { EMPTY_META, metaAfterWrite, type AddressMeta } from "@/lib/address-sync";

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

/** De qual conta veio o endereço do aparelho, qual endereço salvo está em uso e para quem já preencheu */
export const addressMetaStore = createLocalStore<AddressMeta>("rinoshop:address-meta", EMPTY_META, (v) => {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  return { owner: clip(o.owner, 40), savedId: clip(o.savedId, 40), seededFor: clip(o.seededFor, 40) };
});

/** "Rua Tiradentes, 88 — Vila Nova" (sem número: "s/n"; sem rua: vazio) */
export function formatAddress(a: Pick<AddressParts, "street" | "number" | "neighborhood">) {
  // sem rua não há endereço: ", 88" iria parar no campo Rua e passaria como endereço
  if (!a.street.trim()) return "";
  const head = [a.street.trim(), a.number.trim() || "s/n"].join(", ");
  return a.neighborhood.trim() ? `${head} — ${a.neighborhood.trim()}` : head;
}

/** Rua de verdade: começa por letra ou número e tem pelo menos 3 caracteres (", 1" não vale) */
export function streetOk(street: string) {
  const s = street.trim();
  return s.length >= 3 && /^[\p{L}\p{N}]/u.test(s);
}

/**
 * Partes do endereço na sacola. O endereço antigo (só texto) vira a "rua" apenas quando
 * nada foi separado ainda: com o número ou o complemento já digitados, valem as partes
 * (senão o texto montado voltava para o campo Rua a cada tecla).
 */
export function checkoutAddressParts(saved: AddressParts, legacy: { address: string; reference: string }): AddressParts {
  if (saved.street || saved.number || saved.neighborhood || saved.reference) return saved;
  return { ...EMPTY_ADDRESS, street: streetOk(legacy.address) ? legacy.address : "", reference: legacy.reference };
}

/** Parte curta para o topo: "Rua Tiradentes, 88" */
export function shortAddress(full: string) {
  return full.split(" — ")[0].trim();
}

/** Grava o endereço do aparelho; com login (accountId), ele passa a ser da conta e some quando ela sai */
export function saveAddress(a: AddressParts, accountId: string | null = null) {
  addressStore.set(a);
  if (accountId) addressMetaStore.set((m) => metaAfterWrite(m, accountId));
  customerStore.set((p) => ({ ...p, address: formatAddress(a), reference: a.reference.trim() }));
}

export function clearAddress() {
  addressStore.remove();
  // o aparelho fica sem dono; seededFor fica, para o endereço apagado não voltar sozinho
  addressMetaStore.set((m) => ({ ...m, owner: "", savedId: "" }));
  customerStore.set((p) => ({ ...p, address: "", reference: "" }));
}
