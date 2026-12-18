"use client";

import { useEffect } from "react";
import { cartItems, cartSignature, hiddenAfter, shouldSync, syncDelay } from "@/lib/cart-reminder-rules";
import { syncCartReminder } from "@/app/(site)/cart-reminder-actions";
import { activeCartNow, cartCardHiddenStore, useActiveCart } from "./active-cart";

const SIG_KEY = "rinoshop:cart-reminder-sig";

function lastSig(): string | null {
  try {
    return window.localStorage.getItem(SIG_KEY);
  } catch {
    return null;
  }
}

/** Inscrição de push que o aparelho já tem; nunca pede permissão nem cria uma nova */
async function existingSubscription(): Promise<PushSubscription | null> {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return null;
  if (!("serviceWorker" in navigator)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/**
 * Lembrete de sacola: quando a sacola muda (outra loja ou outra quantidade), conta ao servidor
 * só a loja e quantos itens, para a notificação do dia seguinte. Só em aparelho que já permitiu
 * aviso. Não desenha nada.
 */
export function CartReminderSync() {
  const cart = useActiveCart();
  const items = cartItems(cart);
  const storeId = items ? (cart?.storeId ?? null) : null;
  const sig = cartSignature(storeId, items);

  useEffect(() => {
    // na hidratação o render ainda vê "sem sacola": só age quando o render bate com o aparelho
    const live = activeCartNow();
    const liveItems = cartItems(live);
    if (cartSignature(liveItems ? (live?.storeId ?? null) : null, liveItems) !== sig) return;
    // sacola esvaziada (pedido feito): o cartão escondido volta a valer para a próxima sacola
    const hidden = cartCardHiddenStore.get();
    if (hiddenAfter(hidden, sig) !== hidden) cartCardHiddenStore.remove();
    if (!shouldSync(lastSig(), sig)) return;
    let alive = true;
    const t = window.setTimeout(async () => {
      try {
        const sub = await existingSubscription();
        if (!alive || !sub) return; // sem permissão: tenta de novo na próxima mudança ou visita
        const res = await syncCartReminder({ sub: sub.toJSON(), storeId, items });
        if (alive && res.ok) window.localStorage.setItem(SIG_KEY, sig);
      } catch {
        /* sem rede ou sem storage: fica para a próxima */
      }
    }, syncDelay(sig));
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [sig, storeId, items]);

  return null;
}
