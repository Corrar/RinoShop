"use client";

import { useEffect, useState, useTransition } from "react";
import { Bell } from "lucide-react";
import { savePushSubscription } from "@/app/painel/pedidos/actions";
import { iosNeedsInstall, notificationsSupported, pushSupported, subscribePush } from "@/components/painel/order-sound";
import { toast } from "@/components/ui/toast";
import { card, inkButton } from "./ui";

/** "Ligar avisos": vaga nova e recado da loja no celular. Some quando este aparelho já recebe; com `always`, diz que está ligado */
export function PushCard({ pushKey, always, text = "Vaga nova e resposta da loja, na hora.", done = "Pronto. A gente te chama quando aparecer vaga." }: { pushKey: string | null; always?: boolean; text?: string; done?: string }) {
  const [state, setState] = useState<"hidden" | "ask" | "denied" | "ios" | "on" | "none">("hidden");
  const [busy, start] = useTransition();
  const save = async () => {
    const sub = pushKey ? await subscribePush(pushKey) : null;
    return sub ? (await savePushSubscription(sub, navigator.userAgent)).ok : false;
  };
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (iosNeedsInstall()) return setState("ios");
      if (!pushKey || !pushSupported()) return always ? setState("none") : undefined;
      if (Notification.permission === "granted")
        void save()
          .catch(() => false)
          .then((ok) => always && setState(ok ? "on" : "ask"));
      else setState(Notification.permission === "denied" ? "denied" : "ask");
    }, 0);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao abrir a página
  }, []);
  if (state === "hidden") return null;
  return (
    <div className={`${card} flex items-center gap-3`}>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-ink sm:size-10" aria-hidden>
        <Bell className="size-[17px]" />
      </span>
      <p className="min-w-0 flex-1 text-[12.5px] leading-snug text-fg-2 sm:text-[13.5px]">
        <b className="block text-[14px] font-semibold text-ink sm:text-[15px]">Avisos no celular</b>
        {state === "ios"
          ? "No iPhone, adicione o Vitraa à Tela de Início e abra por lá para receber."
          : state === "denied"
            ? "Estão bloqueados. Libere as notificações do Vitraa nas configurações do celular."
            : state === "on"
              ? "Ligados neste aparelho."
              : state === "none"
                ? "Este aparelho não recebe avisos por aqui."
                : text}
      </p>
      {state === "ask" && (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            start(async () => {
              if (!notificationsSupported()) return;
              const p = await Notification.requestPermission();
              if (p !== "granted") return setState(p === "denied" ? "denied" : "ask");
              if (await save().catch(() => false)) {
                setState(always ? "on" : "hidden");
                toast.success(done);
              } else toast.error("Não deu para ligar os avisos neste aparelho.");
            })
          }
          className={`${inkButton} min-h-10! shrink-0 text-[13.5px]!`}
        >
          Ligar
        </button>
      )}
    </div>
  );
}
