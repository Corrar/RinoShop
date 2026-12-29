"use client";

import { useState, useTransition } from "react";
import { Coffee } from "lucide-react";
import { breakAction } from "@/app/motoboy/break-actions";
import { ActSheet, Choices, MainButton } from "@/components/motoboy/sheets";
import { inkButton, softButton } from "@/components/motoboy/ui";
import { BREAKS, type BreakKey } from "@/lib/courier/break-text";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";

/** Em pausa: a faixa com "Voltar agora". Fora dela: o botão que abre a escolha */
export function BreakCard({ pause, onChanged }: { /** "em pausa até 14:30" */ pause: string | null; onChanged: () => Promise<void> }) {
  const [busy, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState<BreakKey>("30");
  const send = (k: BreakKey | null) =>
    start(async () => {
      const r = await runAction(() => breakAction(k));
      if (r?.ok) setOpen(false);
      await onChanged();
    });
  if (pause)
    return (
      <section aria-label="Pausa" className="flex flex-wrap items-center gap-3 rounded-[24px] bg-card p-4 shadow-float">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-amber-soft text-amber-deep"><Coffee className="size-[18px]" /></span>
        <p className="min-w-[150px] flex-1 text-[13.5px] leading-snug text-fg-2">
          <b className="block text-[15.5px] font-semibold text-ink">Você está {pause}</b> A loja vê a pausa, mas ainda pode te passar um pedido.
        </p>
        <button type="button" disabled={busy} onClick={() => send(null)} className={cn(inkButton, "grow")}>
          {busy ? "Salvando…" : "Voltar agora"}
        </button>
      </section>
    );
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cn(softButton, "w-full bg-card! shadow-float")}>
        <Coffee className="size-4" aria-hidden /> Fazer uma pausa
      </button>
      <ActSheet open={open} onClose={() => setOpen(false)} busy={busy} title="Fazer uma pausa" foot={<MainButton busy={busy} onClick={() => send(key)}>Começar a pausa</MainButton>}>
        <p className="text-[14px] leading-snug text-fg">A loja vê que você parou. Se precisar, ela ainda pode te passar um pedido, e você aceita ou não.</p>
        <Choices name="pausa" label="Quanto tempo?" value={key} options={BREAKS} onChange={setKey} />
      </ActSheet>
    </>
  );
}
