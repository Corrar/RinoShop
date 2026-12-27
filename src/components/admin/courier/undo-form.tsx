"use client";

import { useState } from "react";
import { Undo2 } from "lucide-react";
import { undoCourier } from "@/app/admin/motoboys/actions";
import { ActionForm, ConfirmSubmit } from "@/components/admin/action-form";
import { Sheet, SheetHeader } from "@/components/site/store/sheet";
import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/field";
import { REJECT_REASONS } from "@/lib/courier/rules";
import { cn } from "@/lib/utils";

const TO = [
  { key: "CHECK", label: "Voltar para a conferência", text: "Ele manda os documentos de novo, e quem confere é você." },
  { key: "OUT", label: "Tirar da rede", text: "Ele lê o motivo e pode pedir nova análise em até 15 dias." },
] as const;

/** Desfazer a aprovação que o agente deu. O que uma pessoa aprovou só sai por um caso, com defesa antes */
export function UndoButton({ profileId }: { profileId: string }) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState<"CHECK" | "OUT">("CHECK");
  const row = "flex min-h-12 cursor-pointer items-center gap-3 text-[14.5px] text-ink";
  const radio = "size-5 shrink-0 accent-[var(--color-coral)]";
  return (
    <>
      <Button type="button" variant="secondary" className="!h-11 w-full" onClick={() => setOpen(true)}>
        <Undo2 className="size-4" aria-hidden /> Desfazer aprovação
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} labelledBy="desfazer">
        <SheetHeader title="Desfazer aprovação" titleId="desfazer" onClose={() => setOpen(false)} />
        <ActionForm action={undoCourier} onSuccess={() => setOpen(false)} className="grid min-h-0 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto overscroll-contain px-4 pb-4 pt-4 sm:px-5" messageClassName="mt-0">
          {(state) => (
            <>
              <input type="hidden" name="id" value={profileId} />
              <p className="text-[13px] leading-snug text-fg-2">Ele sai da lista das lojas, e os dias que ainda não começaram são desmarcados. Ele e as lojas são avisados.</p>
              <fieldset className="grid min-w-0 gap-2">
                <legend className="sr-only">O que fazer</legend>
                {TO.map((o) => (
                  <label key={o.key} className={cn("flex cursor-pointer items-start gap-3 rounded-[18px] border-[1.5px] px-3.5 py-3", to === o.key ? "border-ink" : "border-line-2")}>
                    <input type="radio" name="to" value={o.key} checked={to === o.key} onChange={() => setTo(o.key)} className={cn(radio, "mt-0.5")} />
                    <span>
                      <b className="block text-[14.5px] font-semibold leading-tight text-ink">{o.label}</b>
                      <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-2">{o.text}</span>
                    </span>
                  </label>
                ))}
              </fieldset>
              {to === "CHECK" ? (
                <Field key="texto" label="O que ele vai ler" error={state?.errors?.reason?.[0]}>
                  <Textarea name="reason" rows={3} maxLength={300} required placeholder="Precisamos conferir sua CNH de novo. Mande outra foto, inteira e nítida." />
                </Field>
              ) : (
                <fieldset key="lista" className="min-w-0">
                  <legend className="text-[13px] font-semibold text-ink">Motivo</legend>
                  <div className="divide-y divide-line">
                    {Object.entries(REJECT_REASONS).map(([key, label]) => (
                      <label key={key} className={row}>
                        <input type="radio" name="reason" value={key} required className={radio} />
                        {label === "idade" ? "Idade abaixo do mínimo" : label[0].toUpperCase() + label.slice(1)}
                      </label>
                    ))}
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-snug text-fg-2">Documento falso também bloqueia o CPF por 2 anos.</p>
                </fieldset>
              )}
              <ConfirmSubmit variant="primary" size="lg" className="w-full">
                {to === "CHECK" ? "Voltar para a conferência" : "Tirar da rede"}
              </ConfirmSubmit>
            </>
          )}
        </ActionForm>
      </Sheet>
    </>
  );
}
