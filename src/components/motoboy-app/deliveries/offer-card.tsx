"use client";

import { useState, useTransition, type ReactNode } from "react";
import { House, Loader2, Store } from "lucide-react";
import { acceptDeliveryAction, refuseDeliveryAction } from "@/app/motoboy/offer-actions";
import { ActSheet, MainButton } from "@/components/motoboy/sheets";
import { softButton, Tag } from "@/components/motoboy/ui";
import { orderNumber } from "@/lib/constants";
import { money } from "@/lib/format";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { payText, type Offer } from "./board";
import { wayText } from "./route";

/**
 * Pedido novo: o que é, quanto vale pelo combinado, e aceitar ou não. Sem contagem regressiva nem tempo estimado:
 * a lei 12.436/2011 proíbe apressar quem entrega de moto, e recusar não tem consequência.
 */
export function OfferCard({ d, store, hired = false, highlight = false, pinned = false, way, onChanged, onAccepted }: { d: Offer; store: { name: string; address?: string; neighborhood?: string }; hired?: boolean; highlight?: boolean; /** na tela com abas: os botões ficam presos acima delas, e o cartão rola por trás */ pinned?: boolean; /** distância pela rua, na tela que tem o mapa; sem isto, em linha reta */ way?: ReactNode; onChanged: () => Promise<void>; /** aceitou e deu certo */ onAccepted?: () => void }) {
  const [busy, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const pay = payText(d.ask, hired);
  const line = wayText(null, d.ask.km);
  const act = (fn: typeof acceptDeliveryAction) =>
    start(async () => {
      const r = await runAction(() => fn(d.id));
      setAsking(false);
      // também quando não deu: a loja pode ter passado o pedido para outra pessoa
      await onChanged();
      if (r?.ok && fn === acceptDeliveryAction) onAccepted?.();
    });
  return (
    <article id={`entrega-${d.id}`} aria-label={`Pedido novo ${orderNumber(d.number)}`} className={cn("scroll-mt-24 rounded-[24px] bg-card p-4 shadow-float sm:p-5", highlight && "ring-2 ring-ink")}>
      <div className="flex items-center justify-between gap-3">
        <Tag tone="good">Pedido novo</Tag>
        <b className="text-[14px] font-semibold tabular-nums text-fg-2">{orderNumber(d.number)}</b>
      </div>
      {pay && (
        <p className="mt-2 leading-tight">
          {pay.lead && <span className="block text-[13px] font-medium text-fg-2">{pay.lead} </span>}
          {pay.cents !== null && <b className="text-[34px] font-bold tabular-nums tracking-[-0.03em] text-ink">{money(pay.cents)}</b>}{" "}
          <span className={pay.cents === null ? "text-[22px] font-bold tracking-[-0.02em] text-ink" : "whitespace-nowrap text-[14px] text-fg-2"}>{pay.text}</span>
        </p>
      )}
      {way ?? (line && <p className="mt-1 text-[14px] text-fg-2">{line}</p>)}

      <ol className="mt-3 grid gap-4">
        <Stop kind="store" label="Coleta" title={store.name} line={[store.address, store.neighborhood].filter(Boolean).join(", ")} />
        <Stop kind="door" label="Entrega" title={d.address} line={d.address.toLowerCase().includes(d.neighborhood.toLowerCase()) ? undefined : d.neighborhood} />
      </ol>

      {/* letra grande no celular: se não couberem lado a lado, "Aceitar pedido" fica em cima */}
      <div data-resposta={pinned || undefined} className={cn("flex flex-wrap-reverse gap-2", pinned ? "sticky bottom-[calc(54px+max(14px,env(safe-area-inset-bottom)))] z-10 -mx-4 -mb-4 mt-1 rounded-[24px] bg-card px-[10px] pb-[24px] pt-3 sm:-mx-5 sm:-mb-5 sm:px-5 sm:pb-5" : "mt-4")}>
        <button type="button" disabled={busy} onClick={() => setAsking(true)} className={cn(softButton, "min-h-[56px]! grow whitespace-nowrap px-[11px]! py-2")}>
          Não posso
        </button>
        <button type="button" disabled={busy} onClick={() => act(acceptDeliveryAction)} className="press inline-flex min-h-[56px] grow-[99] items-center justify-center gap-2 whitespace-nowrap rounded-full bg-ink px-[11px] py-2 text-[17px] font-bold text-on-ink transition-opacity hover:opacity-90 disabled:opacity-60">
          {busy && !asking && <Loader2 className="size-5 animate-spin" aria-hidden />}
          Aceitar pedido
        </button>
      </div>

      <ActSheet
        open={asking}
        onClose={() => setAsking(false)}
        busy={busy}
        title="Não pode levar este pedido?"
        foot={
          <>
            <MainButton busy={busy} onClick={() => act(refuseDeliveryAction)}>
              Não posso levar
            </MainButton>
            <button type="button" disabled={busy} onClick={() => setAsking(false)} className={cn(softButton, "min-h-12! w-full")}>
              Voltar
            </button>
          </>
        }
      >
        <p className="text-[14.5px] leading-snug text-fg">Tudo bem. A loja recebe o aviso e escolhe outra pessoa para este pedido.</p>
      </ActSheet>
    </article>
  );
}

/** Uma parada da rota, com a linha que liga a loja ao endereço */
function Stop({ kind, label, title, line }: { kind: "store" | "door"; label: string; title: string; line?: string }) {
  return (
    <li className="relative min-h-10 pl-13">
      <span aria-hidden className={cn("absolute left-0 top-0 grid size-10 place-items-center rounded-full [&_svg]:size-5", kind === "store" ? "bg-ink text-on-ink" : "bg-coral text-white")}>
        {kind === "store" ? <Store /> : <House />}
      </span>
      {kind === "store" && <span aria-hidden className="absolute -bottom-3 left-[calc(1.25rem-1px)] top-11 w-[2px] rounded-full bg-line-2" />}
      <span className="block text-[12px] leading-tight text-fg-2">{label} </span>
      <span className="line-clamp-2 text-[15.5px] font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{title} </span>
      {line && <span className="line-clamp-2 text-[13.5px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{line}</span>}
    </li>
  );
}
