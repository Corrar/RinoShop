"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { Bell, Eye, EyeOff, Volume2 } from "lucide-react";
import { availableAction } from "@/app/(site)/motoboys/actions";
import { PushCard } from "@/components/equipe/delivery-list";
import { ActSheet, MainButton } from "@/components/motoboy/sheets";
import { softButton } from "@/components/motoboy/ui";
import { useAct } from "@/components/motoboy/use-act";
import { soundStore } from "@/components/painel/order-sound";
import { createLocalStore, useLocalStore } from "@/components/site/cart/local-store";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ringOffer } from "./use-offer-sound";

/* O que flutua sobre o mapa: ganho de hoje, Disponível, avisos e o botão de posição */

export const pill = "pointer-events-auto inline-flex h-11 items-center rounded-full text-ink";
const hiddenStore = createLocalStore<boolean>("vt-entrega-esconde-ganho", false, (v) => (typeof v === "boolean" ? v : null));
const never = () => () => {};
/** false no servidor e no primeiro desenho */
const useOnDevice = () => useSyncExternalStore(never, () => true, () => false);

export function MapTop({ earnedCents, available, pushKey, position }: { earnedCents: number; available: boolean | null; pushKey: string | null; position: ReactNode }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-[calc(12px+env(safe-area-inset-top))] z-10 flex items-start gap-2 px-3">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        <Earned cents={earnedCents} />
        {/* o servidor mudou (outra aba, outro aparelho): começa de novo do que ele diz */}
        {available !== null && <AvailablePill key={String(available)} on={available} />}
      </div>
      <div className="grid shrink-0 gap-2">
        <AlertBell pushKey={pushKey} />
        {position}
      </div>
    </div>
  );
}

/** Quem escolheu esconder não pode ver o valor piscar: antes de ler o aparelho, a tela não mostra número */
function Earned({ cents }: { cents: number }) {
  const ready = useOnDevice();
  const hidden = useLocalStore(hiddenStore);
  const show = ready && !hidden;
  return (
    <div className={cn(pill, "glass min-w-0")}>
      <Link href="/motoboy/ganhos?p=dia" className="flex h-11 min-w-0 flex-col justify-center rounded-l-full pl-4 leading-none">
        <span className="text-[11px] font-medium text-fg-2">Ganho de hoje </span>
        <b className="mt-0.5 truncate text-[15.5px] font-bold tabular-nums tracking-[-0.02em]">{show ? money(cents) : "R$ ••••"}</b>
      </Link>
      <button type="button" aria-label={hidden ? "Mostrar o ganho" : "Esconder o ganho"} onClick={() => hiddenStore.set(!hidden)} className="grid size-11 shrink-0 place-items-center rounded-full text-fg-2 hover:text-ink">
        {show ? <Eye className="size-[18px]" /> : <EyeOff className="size-[18px]" />}
      </button>
    </div>
  );
}

function AvailablePill({ on: saved }: { on: boolean }) {
  const { busy, act } = useAct();
  const [on, setOn] = useState(saved);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Disponível para as lojas da rede"
      disabled={busy}
      onClick={() => {
        setOn(!on);
        act(async () => {
          const r = await availableAction(!on);
          if (!r.ok) setOn(on);
          return r;
        });
      }}
      className={cn(pill, "gap-1.5 px-3.5 text-[13.5px] font-semibold transition-colors", on ? "vd-tinta [--vd-luz:rgb(255_255_255/.1)] bg-[#2e7d4f] text-white!" : "glass")}
    >
      <span aria-hidden className={cn("size-2 rounded-full", on ? "bg-white" : "bg-fg-3")} />
      {on ? "Disponível" : "Indisponível"}
    </button>
  );
}

function AlertBell({ pushKey }: { pushKey: string | null }) {
  const [open, setOpen] = useState(false);
  const ready = useOnDevice();
  const granted = ready && "Notification" in window && Notification.permission === "granted";
  const close = () => setOpen(false);
  const sound = useLocalStore(soundStore);
  return (
    <>
      <button type="button" aria-label={ready && !granted ? "Avisos: desligados neste aparelho" : "Avisos"} onClick={() => setOpen(true)} className={cn(pill, "glass relative w-11 justify-center")}>
        <Bell className="size-[19px]" />
        {ready && !granted && <span aria-hidden className="absolute right-2.5 top-2.5 size-2.5 rounded-full border-2 border-card bg-coral" />}
      </button>
      <ActSheet open={open} onClose={close} busy={false} title="Avisos neste aparelho" foot={<MainButton busy={false} onClick={close}>Fechar</MainButton>}>
        <p className="text-[14.5px] leading-snug text-fg">
          {granted ? "Os avisos estão ligados. Quando a loja te passar um pedido, o celular avisa." : "Com os avisos ligados, o celular te chama quando a loja passar um pedido, mesmo com o app fechado."}
        </p>
        {!granted && <PushCard pushKey={pushKey} />}
        <button type="button" role="switch" aria-checked={sound} onClick={() => soundStore.set(!sound)} className="flex min-h-12 w-full items-center gap-3 text-left text-[14.5px] font-semibold leading-snug text-ink">
          <span className="min-w-0 flex-1">
            Som de pedido novo <span className="block text-[13px] font-normal text-fg-2">Toca com o app aberto. Se não ouvir, aumente o volume do celular.</span>
          </span>
          <span aria-hidden className={cn("vd-trilho relative h-7 w-12 shrink-0 rounded-full transition-colors", sound ? "bg-mint" : "bg-line-2")}>
            <span className={cn("vd-bola absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow-key transition-transform", sound && "translate-x-5")} />
          </span>
        </button>
        {sound && (
          <button type="button" onClick={ringOffer} className={cn(softButton, "w-full")}>
            <Volume2 className="size-4" aria-hidden /> Ouvir o som
          </button>
        )}
      </ActSheet>
    </>
  );
}
