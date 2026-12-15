"use client";

import { useEffect, useState, useTransition } from "react";
import { Bell, BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { currentPushEndpoint, notificationsSupported, pushSupported, subscribePush } from "@/components/painel/order-sound";
import { saveAdminPushSubscription, sendAdminTestPush } from "@/app/admin/lojas/push-actions";

/**
 * Push de loja nova neste aparelho. O e-mail aos admins é automático e, se o navegador já
 * permite notificações, o AdminPushAuto liga o push sozinho; este botão só serve para o
 * navegador que ainda não deu permissão (ele exige um toque) e para testar.
 */
export function AdminPushButton({ pushKey }: { pushKey: string | null }) {
  const [on, setOn] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, start] = useTransition();

  useEffect(() => {
    let alive = true;
    void currentPushEndpoint().then((e) => {
      if (!alive) return;
      setOn(Boolean(e));
      setReady(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!pushKey || !ready || !notificationsSupported() || !pushSupported()) return null;

  function enable() {
    start(async () => {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        toast.error("Os avisos foram bloqueados no navegador. Libere nas configurações do site.");
        return;
      }
      try {
        const sub = await subscribePush(pushKey!);
        if (!sub) throw new Error("sem inscrição");
        const res = await saveAdminPushSubscription(sub, navigator.userAgent);
        if (res.ok) {
          setOn(true);
          toast.success(res.message);
        } else toast.error(res.message);
      } catch {
        toast.error("Este navegador não deixou ativar os avisos.");
      }
    });
  }

  function test() {
    start(async () => {
      const res = await sendAdminTestPush();
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    });
  }

  return on ? (
    <Button variant="secondary" onClick={test} disabled={busy}>
      <BellRing className="size-4" /> Testar aviso
    </Button>
  ) : (
    <Button variant="secondary" onClick={enable} disabled={busy}>
      <Bell className="size-4" /> Avisos no celular
    </Button>
  );
}
