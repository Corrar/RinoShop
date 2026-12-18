"use client";

import { useEffect } from "react";
import { pickSeed, syncDecision } from "@/lib/address-sync";
import type { SavedAddressView } from "@/lib/saved-addresses";
import { useAccountId } from "./account-context";
import { useCity } from "./city-context";
import { customerStore } from "./cart/cart-storage";
import { addressMetaStore, clearAddress, saveAddress } from "./address-store";

/**
 * Endereço do aparelho x conta (regras 8 e 9 do desenho): some quando a conta muda ou sai;
 * com o aparelho vazio, preenche uma vez por login com o endereço mais recente da conta
 * na cidade da vitrine. Não desenha nada.
 */
export function AddressAccountSync() {
  const userId = useAccountId();
  const city = useCity();

  useEffect(() => {
    const decision = syncDecision({ userId, meta: addressMetaStore.get(), deviceEmpty: !customerStore.get().address.trim() });
    if (decision.clear) clearAddress();
    if (!decision.seed || !userId) return;
    let alive = true;
    fetch("/api/enderecos", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ addresses: SavedAddressView[] }>) : null))
      .then((data) => {
        if (!alive || !data) return; // sem rede: tenta de novo na próxima abertura
        const a = pickSeed(data.addresses, city.slug);
        // o cliente pode ter digitado um endereço enquanto a lista chegava: o dele fica
        if (a && !customerStore.get().address.trim()) {
          saveAddress({ street: a.street, number: a.number, neighborhood: a.neighborhood, reference: a.reference });
          addressMetaStore.set({ owner: userId, savedId: a.id, seededFor: userId });
        } else addressMetaStore.set((m) => ({ ...m, seededFor: userId }));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [userId, city.slug]);

  return null;
}
