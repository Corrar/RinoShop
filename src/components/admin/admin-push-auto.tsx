"use client";

import { useEffect } from "react";
import { pushSupported, subscribePush } from "@/components/painel/order-sound";
import { saveAdminPushSubscription } from "@/app/admin/lojas/push-actions";

const DONE = "vitraa:admin-push";

/**
 * Liga sozinho, em qualquer tela do admin, o aviso de loja nova neste aparelho quando o
 * navegador já permite notificações (ex.: liberadas antes no painel ou no app instalado).
 * Uma vez por aba; sem permissão não pergunta nada (o e-mail chega de qualquer jeito).
 */
export function AdminPushAuto({ pushKey }: { pushKey: string | null }) {
  useEffect(() => {
    if (!pushKey || !pushSupported() || Notification.permission !== "granted") return;
    try {
      if (sessionStorage.getItem(DONE)) return;
      sessionStorage.setItem(DONE, "1");
    } catch {}
    void subscribePush(pushKey)
      .then((sub) => (sub ? saveAdminPushSubscription(sub, navigator.userAgent) : null))
      .catch(() => {});
  }, [pushKey]);
  return null;
}
