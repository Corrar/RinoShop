"use client";

import { useState, useTransition } from "react";
import { Phone, TriangleAlert } from "lucide-react";
import { troubleAction } from "@/app/motoboy/trouble-actions";
import { ActSheet, Choices, MainButton } from "@/components/motoboy/sheets";
import { said, SField, SInput } from "@/components/motoboy/signup-kit";
import { inkButton, softButton } from "@/components/motoboy/ui";
import { TROUBLE_NOTE_MAX, TROUBLES, type TroubleKey } from "@/lib/courier/trouble-text";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { tile } from "./tile";

/** Com aviso valendo: a faixa com "Já resolvi". Sem ele: o atalho que abre a escolha */
export function TroubleCard({ trouble, onChanged }: { /** "o pneu furou" */ trouble: string | null; onChanged: () => Promise<void> }) {
  const [busy, start] = useTransition();
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState<TroubleKey | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string>();
  const send = (k: TroubleKey | null) =>
    start(async () => {
      const r = await runAction(() => troubleAction(k, note));
      if (r?.ok) setOpen(false);
      await onChanged();
    });
  const ask = () => (key === "OTHER" && note.trim().length < 3 ? setError("Conte o que aconteceu.") : send(key));
  if (trouble)
    return (
      <section aria-label="Problema avisado" className="flex flex-wrap items-center gap-3 rounded-[24px] vd p-4">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-amber-soft text-amber-deep"><TriangleAlert className="size-[18px]" /></span>
        <p className="min-w-[150px] flex-1 text-[13.5px] leading-snug text-fg-2 [overflow-wrap:anywhere]">
          <b className="block text-[15.5px] font-semibold text-ink">A loja foi avisada</b> Você avisou: {trouble}. Fale com ela para combinar.
        </p>
        <button type="button" disabled={busy} onClick={() => send(null)} className={cn(inkButton, "grow")}>
          {busy ? "Salvando…" : "Já resolvi"}
        </button>
      </section>
    );
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={cn(tile, "text-ink")}>
        <TriangleAlert aria-hidden /> Problema
      </button>
      <ActSheet open={open} onClose={() => setOpen(false)} busy={busy} title="Tive um problema" foot={<MainButton busy={busy} disabled={!key} onClick={ask}>Avisar a loja</MainButton>}>
        <p className="text-[14px] leading-snug text-fg">Pare em um lugar seguro. Um toque avisa todas as lojas com pedido na sua mão.</p>
        <Choices name="problema" label="O que aconteceu?" value={key} options={TROUBLES} onChange={(k) => (setKey(k), setError(undefined))} />
        {key === "CRASH" && (
          <a href="tel:192" className={cn(softButton, "min-h-12! w-full text-danger-deep!")}>
            <Phone className="size-4" aria-hidden /> Alguém ferido? Ligue 192 primeiro
          </a>
        )}
        {key === "OTHER" && (
          <SField id="problema-texto" label="Conte em poucas palavras" error={error}>
            <SInput id="problema-texto" maxLength={TROUBLE_NOTE_MAX} autoComplete="off" value={note} onChange={(e) => (setNote(e.target.value), setError(undefined))} {...said("problema-texto", error)} />
          </SField>
        )}
      </ActSheet>
    </>
  );
}
