"use client";

import { useEffect, useState } from "react";
import { Bell, BellRing } from "lucide-react";
import { currentPushEndpoint, iosNeedsInstall, pushSupported, subscribePush } from "@/components/painel/order-sound";
import { toast } from "@/components/ui/toast";
import { reloadIfNewVersion } from "@/lib/safe-action";
import { cn } from "@/lib/utils";

/** Ações do servidor de cada assunto (pedido ou orçamento). Constante fora do componente: não muda a cada desenho da tela */
export type PushActions = {
  watching: (id: string, endpoint: string) => Promise<boolean>;
  watch: (id: string, token: string | null, sub: unknown) => Promise<{ ok: boolean; message: string }>;
  unwatch: (id: string, endpoint: string) => Promise<unknown>;
  /** aviso ao desligar */
  offText: string;
};

/** Falhou: diz o que a pessoa tentou (`wasOn` = os avisos estavam ligados, e ela quis desligar) */
export const pushErrorText = (wasOn: boolean) => `Não deu para ${wasOn ? "desligar" : "ativar"} os avisos agora.`;

/** "Avisar no celular": push neste aparelho quando o pedido ou o orçamento andar */
export function PushToggle({ id, token, pushKey, actions, tall = false }: { id: string; token: string | null; pushKey: string; actions: PushActions; tall?: boolean }) {
  const [state, setState] = useState<"hidden" | "off" | "on" | "busy">("hidden");

  useEffect(() => {
    let alive = true;
    if (!pushSupported() && !iosNeedsInstall()) return;
    void (async () => {
      const endpoint = await currentPushEndpoint();
      const on = endpoint ? await actions.watching(id, endpoint).catch(() => false) : false;
      if (alive) setState(on ? "on" : "off");
    })();
    return () => {
      alive = false;
    };
  }, [id, actions]);

  if (state === "hidden") return null;
  const on = state === "on";

  const toggle = async () => {
    if (iosNeedsInstall()) {
      toast("No iPhone, toque em Compartilhar › Adicionar à Tela de Início e abra o Vitraa por lá para receber avisos.");
      return;
    }
    setState("busy");
    try {
      if (on) {
        const endpoint = await currentPushEndpoint();
        if (endpoint) await actions.unwatch(id, endpoint);
        setState("off");
        toast.success(actions.offText);
        return;
      }
      const perm = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
      if (perm !== "granted") {
        toast.error("Avisos bloqueados no navegador. Libere as notificações do site para ativar.");
        setState("off");
        return;
      }
      const sub = await subscribePush(pushKey);
      if (!sub) {
        toast.error("Este aparelho não aceitou os avisos. A página continua se atualizando sozinha.");
        setState("off");
        return;
      }
      const r = await actions.watch(id, token, sub);
      if (r.ok) toast.success(r.message);
      else toast.error(r.message);
      setState(r.ok ? "on" : "off");
    } catch (e) {
      if (reloadIfNewVersion(e)) return;
      toast.error(pushErrorText(on));
      setState(on ? "on" : "off");
    }
  };

  return (
    <button
      type="button"
      onClick={toggle}
      disabled={state === "busy"}
      aria-pressed={on}
      className={cn(
        "hit press relative inline-flex items-center gap-2 rounded-full px-4 text-[13px] sm:text-[13.5px] font-semibold disabled:opacity-60",
        tall ? "h-9 sm:h-11" : "h-9 sm:h-10",
        on ? "bg-mint-soft text-mint hover:bg-mint-soft/80" : "bg-sunken text-ink hover:bg-raised",
      )}
    >
      {on ? <BellRing className="size-4" /> : <Bell className="size-4" />}
      {on ? "Avisos ligados" : "Avisar no celular"}
    </button>
  );
}
