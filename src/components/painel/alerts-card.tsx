"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { BellOff, BellRing, Check } from "lucide-react";
import { savePushSubscription, sendTestPush } from "@/app/painel/pedidos/actions";
import { toast } from "@/components/ui/toast";
import { reportActionFailure, runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { NOTIFY_HELP_TITLE, NotifySteps } from "./notify-help";
import { iosNeedsInstall, notificationsSupported, pushSupported, subscribePush, unlockSound } from "./order-sound";

/** o que dá para fazer neste aparelho: pedir a permissão, instalar (iPhone), desbloquear ou trocar de navegador */
export type DeviceState = "ask" | "ios" | "denied" | "unsupported";

export function deviceState(d: { ios: boolean; supported: boolean; permission: NotificationPermission | "unsupported" }): DeviceState {
  if (d.ios) return "ios";
  if (!d.supported || d.permission === "unsupported") return "unsupported";
  return d.permission === "denied" ? "denied" : "ask";
}

const readDevice = () =>
  deviceState({ ios: iosNeedsInstall(), supported: pushSupported(), permission: notificationsSupported() ? Notification.permission : "unsupported" });

/** voltou das configurações do celular: a permissão pode ter mudado */
function watchDevice(change: () => void) {
  document.addEventListener("visibilitychange", change);
  window.addEventListener("focus", change);
  return () => {
    document.removeEventListener("visibilitychange", change);
    window.removeEventListener("focus", change);
  };
}

/**
 * Início do painel: convite grande para ligar os avisos de pedido, enquanto nenhum aparelho do dono
 * os recebe (`off`). Salvar a inscrição refaz a página com `off` falso: quem acabou de ligar continua
 * vendo o cartão, agora com a confirmação e o teste. Na próxima visita ele não aparece mais.
 */
export function AlertsCard({ off, pushKey }: { off: boolean; pushKey: string }) {
  // no servidor (e na primeira passada do navegador) vale o caso comum: o botão
  const device = useSyncExternalStore(watchDevice, readDevice, () => "ask" as const);
  const [on, setOn] = useState(false);
  const [busy, start] = useTransition();

  if (!off && !on && !busy) return null;

  function enable() {
    unlockSound();
    start(async () => {
      try {
        const permission = await Notification.requestPermission();
        // bloqueou: o cartão troca para o passo a passo
        if (permission === "denied") return;
        if (permission !== "granted") {
          toast("Para receber os avisos, toque em Permitir quando o aparelho perguntar.", "info");
          return;
        }
        const sub = await subscribePush(pushKey).catch(() => null);
        if (!sub) {
          toast.error("Este navegador não deixou ligar os avisos. Tente de novo ou use o Chrome.");
          return;
        }
        const res = await savePushSubscription(sub, navigator.userAgent);
        if (res.ok) setOn(true);
        else toast.error(res.message);
      } catch (e) {
        reportActionFailure(e);
      }
    });
  }

  const test = () => start(async () => void (await runAction(() => sendTestPush())));

  return (
    <section className="glass glass-flat rounded-[28px] p-5 sm:p-6" aria-labelledby="ligar-avisos">
      <div className="flex items-start gap-3.5" aria-live="polite">
        <span className={cn("grid size-11 shrink-0 place-items-center rounded-full", on ? "bg-mint-soft text-mint" : "bg-coral-soft text-coral")}>
          {on ? <Check className="size-[22px]" strokeWidth={2.6} aria-hidden /> : <BellOff className="size-[21px]" aria-hidden />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="ligar-avisos" className="text-[20px] font-bold leading-tight tracking-[-0.025em] text-ink">
            {on ? "Avisos ligados neste aparelho" : "Ligue os avisos de pedido"}
          </h2>
          <p className="mt-1 text-[14.5px] leading-snug text-fg-2">
            {on ? "Pedido novo avisa aqui mesmo com a tela apagada. Faça um teste para ver como chega." : "Você fica sabendo de cada pedido na hora, mesmo com a tela apagada."}
          </p>
        </div>
      </div>

      {on || device === "ask" ? (
        <button
          type="button"
          onClick={on ? test : enable}
          disabled={busy}
          className="mt-4 inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-full bg-ink px-5 text-[16px] font-semibold text-on-ink transition-[opacity,transform] hover:opacity-90 active:scale-[.98] disabled:opacity-60"
        >
          <BellRing className="size-5" aria-hidden />
          {on ? (busy ? "Enviando…" : "Testar aviso") : busy ? "Ligando…" : "Ligar avisos"}
        </button>
      ) : (
        <div className="mt-4 rounded-[20px] bg-sunken p-4 text-[14px]">
          {device === "unsupported" ? (
            <>
              <p className="font-semibold text-ink">Este navegador não recebe avisos</p>
              <p className="mt-1 leading-snug text-fg-2">
                No Android ou no computador, abra o Vitraa no Chrome. No iPhone, use o Safari com o iOS atualizado (16.4 ou mais novo).
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold leading-snug text-ink">{NOTIFY_HELP_TITLE[device]}</p>
              <NotifySteps kind={device} where="home" />
            </>
          )}
        </div>
      )}
    </section>
  );
}
