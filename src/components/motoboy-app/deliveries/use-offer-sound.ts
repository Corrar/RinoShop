"use client";

import { useEffect, useRef } from "react";
import { playChime, soundStore, unlockSound } from "@/components/painel/order-sound";
import { createRinger } from "./ringer";

/** O mesmo toque do painel da loja, com vibração onde o celular deixa */
export function ringOffer() {
  if (!soundStore.get()) return;
  playChime();
  if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.([250, 120, 250]);
}

/** Toca quando chega pedido novo com o app aberto. `ids`: os pedidos novos de agora, separados por vírgula */
export function useOfferSound(ids: string, riding: boolean) {
  const ringer = useRef<ReturnType<typeof createRinger> | null>(null);
  useEffect(() => {
    const list = ids.split(",").filter(Boolean);
    ringer.current ??= createRinger(list, ringOffer);
    ringer.current.see(list, riding);
  }, [ids, riding]);
  useEffect(() => {
    // o navegador só libera o som depois de um toque; e quem tocou na tela já viu o pedido
    const touch = () => {
      unlockSound();
      ringer.current?.hush();
    };
    window.addEventListener("pointerdown", touch);
    return () => {
      window.removeEventListener("pointerdown", touch);
      ringer.current?.hush();
    };
  }, []);
}
