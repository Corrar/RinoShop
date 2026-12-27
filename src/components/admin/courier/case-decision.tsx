"use client";

import { useState } from "react";
import { reopenCourier, settleCase } from "@/app/admin/motoboys/actions";
import { ActionForm, ConfirmSubmit } from "@/components/admin/action-form";
import { Card } from "@/components/ui/card";
import { Field, Textarea } from "@/components/ui/field";
import { cn } from "@/lib/utils";

export type CaseChoice = { key: "CLOSE" | "ASK" | "REMOVE" | "RESTORE" | "REOPEN"; title: string; text: string; button: string; danger?: boolean };

/** Decisão do caso: uma escolha, o motivo escrito e um botão só */
export function CaseDecision({ caseId, profileId, choices }: { caseId: string; profileId: string | null; choices: CaseChoice[] }) {
  const [key, setKey] = useState<CaseChoice["key"] | null>(null);
  const one = choices.find((c) => c.key === key);
  const reopen = key === "REOPEN";
  return (
    <Card className="p-4 sm:p-5">
      <ActionForm action={reopen ? reopenCourier : settleCase} goTo="/admin/motoboys" className="grid grid-cols-[minmax(0,1fr)] gap-4" messageClassName="mt-0">
        {(state) => (
          <>
            <input type="hidden" name="id" value={reopen ? (profileId ?? "") : caseId} />
            {reopen ? <input type="hidden" name="caseId" value={caseId} /> : <input type="hidden" name="decision" value={key === "ASK" ? "REMOVE" : (key ?? "")} />}
            <fieldset className="min-w-0">
              <legend className="mb-2.5 text-[16px] font-semibold text-ink">Sua decisão</legend>
              <div className="grid gap-2">
                {choices.map((c) => (
                  <label key={c.key} className={cn("flex min-h-14 cursor-pointer items-start gap-3 rounded-[16px] border px-3.5 py-3 transition-colors", key === c.key ? "border-ink bg-sunken" : "border-line-2")}>
                    <input type="radio" name="escolha" checked={key === c.key} onChange={() => setKey(c.key)} className="mt-0.5 size-5 shrink-0 accent-[var(--color-coral)]" />
                    <span className="grid gap-0.5 leading-snug">
                      <b className="text-[14.5px] font-semibold text-ink">{c.title}</b>
                      <small className="text-[12.5px] text-fg-2">{c.text}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            {one && (
              <>
                <Field label={reopen ? "O que precisa mandar de novo" : "Motivo da decisão"} hint="A pessoa lê este texto. Não diga quem relatou." error={state?.errors?.resolution?.[0] ?? state?.errors?.reason?.[0]}>
                  <Textarea key={reopen ? "reason" : "resolution"} name={reopen ? "reason" : "resolution"} rows={3} maxLength={reopen ? 300 : 500} required />
                </Field>
                <ConfirmSubmit variant={one.danger ? "danger" : "primary"} size="lg" className="w-full" confirm={one.key === "REMOVE" ? "Tirar mesmo?" : undefined} confirmLabel="Tirar">
                  {one.button}
                </ConfirmSubmit>
              </>
            )}
          </>
        )}
      </ActionForm>
    </Card>
  );
}
