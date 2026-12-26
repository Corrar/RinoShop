"use client";

import { useEffect } from "react";
import type { SavedAddressView } from "@/lib/saved-addresses";
import { useAccountId } from "./account-context";
import { useCity } from "./city-context";
import { seedAddress, syncAddress } from "./address-store";

/**
 * Endereço do aparelho x conta (regras 8 e 9 do desenho): some quando a conta muda ou sai;
 * com o aparelho vazio, preenche uma vez por login com o endereço mais recente da conta
 * na cidade da vitrine. Não desenha nada.
 */
export function AddressAccountSync() {
  const userId = useAccountId();
  const city = useCity();

  useEffect(() => {
    if (!syncAddress(userId) || !userId) return;
    let alive = true;
    fetch("/api/enderecos", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ addresses: SavedAddressView[] }>) : null))
      .then((data) => {
        // sem rede: tenta de novo na próxima abertura
        if (alive && data) seedAddress(userId, data.addresses, city.slug);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [userId, city.slug]);

  return null;
}
