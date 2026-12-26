"use client";

import { createLocalStore } from "./cart/local-store";
import { customerStore } from "./cart/cart-storage";
import { EMPTY_META, metaAfterWrite, pickSeed, syncDecision, type AddressMeta } from "@/lib/address-sync";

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
  return { owner: clip(o.owner, 40), savedId: clip(o.savedId, 40), seededFor: clip(o.seededFor, 40), city: clip(o.city, 60) };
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
  // rua sem o texto montado é sobra de uma troca de cidade antiga: os campos mostrariam o que a sacola recusa
  const leftover = Boolean(saved.street.trim()) && !legacy.address.trim();
  if (!leftover && (saved.street || saved.number || saved.neighborhood || saved.reference)) return saved;
  return { ...EMPTY_ADDRESS, street: streetOk(legacy.address) ? legacy.address : "", reference: legacy.reference };
}

/** Parte curta para o topo: "Rua Tiradentes, 88" */
export function shortAddress(full: string) {
  return full.split(" — ")[0].trim();
}

/**
 * Grava o endereço do aparelho; com login (accountId), ele passa a ser da conta e some quando ela sai.
 * `city`: slug da cidade onde fica a rua ("" = não se sabe); sem ele, continua a que estava (mudou só o número)
 */
export function saveAddress(a: AddressParts, accountId: string | null = null, city?: string) {
  addressStore.set(a);
  if (city !== undefined) addressMetaStore.set((m) => ({ ...m, city }));
  if (accountId) addressMetaStore.set((m) => metaAfterWrite(m, accountId));
  customerStore.set((p) => ({ ...p, address: formatAddress(a), reference: a.reference.trim() }));
}

/** accountId: quem tocou no X com a conta aberta. O endereço dela não volta sozinho neste aparelho (regra 9) */
export function clearAddress(accountId: string | null = null) {
  addressStore.remove();
  addressMetaStore.set((m) => ({ owner: "", savedId: "", seededFor: accountId ?? m.seededFor }));
  customerStore.set((p) => ({ ...p, address: "", reference: "" }));
}

/** Trocou a cidade da vitrine: o endereço era da outra e sai inteiro. O que a conta tem na cidade nova pode entrar */
export function leaveCityAddress() {
  const had = Boolean(customerStore.get().address.trim() || addressStore.get().street.trim());
  clearAddress();
  // sem endereço para levar, nada muda: o que foi apagado no X não volta sozinho
  if (had) addressMetaStore.set((m) => ({ ...m, seededFor: "" }));
}

/** Quem está na conta agora (null = ninguém): tira o endereço de quem saiu, passa para ela o digitado sem login e diz se é hora de preencher (regras 8 e 9) */
export function syncAddress(userId: string | null): boolean {
  const { clear, seed } = syncDecision({ userId, meta: addressMetaStore.get(), deviceEmpty: !customerStore.get().address.trim() });
  if (clear) clearAddress();
  // o que foi digitado antes de entrar passa a ser desta conta: some quando ela sair
  if (userId && !addressMetaStore.get().owner) addressMetaStore.set((m) => metaAfterWrite(m, userId));
  // "já preencheu" vale por login: quem sai e entra de novo pode ter o endereço de volta
  const { seededFor } = addressMetaStore.get();
  if (seededFor && seededFor !== userId) addressMetaStore.set((m) => ({ ...m, seededFor: "" }));
  return seed;
}

/** Chegou a lista da conta: preenche com o mais recente da cidade da vitrine */
export function seedAddress(accountId: string, list: readonly (AddressParts & { id: string; city: string })[], citySlug: string) {
  const a = pickSeed(list, citySlug);
  // nenhum nesta cidade ainda: não marca, para procurar de novo na próxima abertura
  if (!a) return;
  // o cliente pode ter digitado um endereço enquanto a lista chegava: o dele fica
  if (customerStore.get().address.trim()) return addressMetaStore.set((m) => ({ ...m, seededFor: accountId }));
  saveAddress({ street: a.street, number: a.number, neighborhood: a.neighborhood, reference: a.reference });
  addressMetaStore.set({ owner: accountId, savedId: a.id, seededFor: accountId, city: a.city });
}
