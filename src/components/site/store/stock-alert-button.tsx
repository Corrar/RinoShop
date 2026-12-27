"use client";

import { useEffect, useState } from "react";
import { Bell, BellRing } from "lucide-react";
import { cn } from "@/lib/utils";
import { reloadIfNewVersion } from "@/lib/safe-action";
import { currentPushEndpoint, iosNeedsInstall, pushSupported, subscribePush } from "@/components/painel/order-sound";
import { amIWatchingStock, stockAlertKey, unwatchStockAlert, watchStockAlert } from "@/app/(site)/stock-alert-actions";

type State = "unsupported" | "off" | "on" | "busy";

/**
 * Produto esgotado: "Avise-me quando voltar". Liga o aviso neste aparelho (sem conta); quando a
 * loja volta a vender, chega uma notificação que abre o produto. Tocar de novo cancela.
 * Aparelho sem notificação fica com o botão apagado de antes.
 */
export function StockAlertButton({ productId, toast }: { productId: string; toast: (text: string, tone?: "ok" | "info") => void }) {
  const [state, setState] = useState<State>(() =>
    typeof window !== "undefined" && !pushSupported() && !iosNeedsInstall() ? "unsupported" : "off",
  );

  useEffect(() => {
    let alive = true;
    if (!pushSupported()) return;
    void (async () => {
      const endpoint = await currentPushEndpoint();
      const on = endpoint ? await amIWatchingStock({ endpoint, productId }).catch(() => false) : false;
      if (alive && on) setState("on");
    })();
    return () => {
      alive = false;
    };
  }, [productId]);

  if (state === "unsupported")
    return (
      <button type="button" disabled className="h-11 sm:h-12 w-full rounded-[14px] bg-sunken text-[14.5px] sm:text-[15px] font-semibold text-fg-3">
        Indisponível no momento
      </button>
    );

  const on = state === "on";

  async function toggle() {
    if (iosNeedsInstall()) {
      toast("No iPhone, toque em Compartilhar › Adicionar à Tela de Início e abra o Vitraa por lá para receber avisos.", "info");
      return;
    }
    const was = state;
    setState("busy");
    try {
      if (was === "on") {
        const endpoint = await currentPushEndpoint();
        if (endpoint) await unwatchStockAlert({ endpoint, productId });
        setState("off");
        toast("Aviso cancelado.", "info");
        return;
      }
      const perm = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
      if (perm !== "granted") {
        toast("Avisos bloqueados no navegador. Libere as notificações do site para ativar.", "info");
        setState("off");
        return;
      }
      const key = await stockAlertKey();
      const sub = key ? await subscribePush(key) : null;
      if (!sub) {
        toast("Este aparelho não aceitou os avisos agora.", "info");
        setState("off");
        return;
      }
      const r = await watchStockAlert({ sub, productId });
      toast(r.message, r.ok ? "ok" : "info");
      setState(r.ok ? "on" : "off");
    } catch (e) {
      if (reloadIfNewVersion(e, "produto", productId)) return;
      toast(was === "on" ? "Não deu para cancelar o aviso agora." : "Não deu para ativar o aviso agora.", "info");
      setState(was);
    }
  }

  return (
    <div>
      <p className="mb-2 text-center text-[12.5px] sm:text-[13px] text-fg-2">Indisponível no momento</p>
      <button
        type="button"
        data-autofocus
        onClick={toggle}
        disabled={state === "busy"}
        aria-pressed={on}
        className={cn(
          "press flex h-11 sm:h-12 w-full items-center justify-center gap-2 rounded-[14px] px-4 text-[14.5px] sm:text-[15px] font-semibold transition-colors disabled:opacity-60",
          on ? "bg-mint-soft text-mint-deep hover:bg-mint-soft/80" : "bg-ink text-on-ink hover:brightness-110",
        )}
      >
        {on ? <BellRing className="size-[18px] sm:size-5" aria-hidden /> : <Bell className="size-[18px] sm:size-5" aria-hidden />}
        {on ? "Vamos avisar quando voltar" : "Avise-me quando voltar"}
      </button>
      {on && <p className="mt-2 text-center text-[12px] sm:text-[12.5px] text-fg-3">Toque de novo para cancelar.</p>}
    </div>
  );
}
