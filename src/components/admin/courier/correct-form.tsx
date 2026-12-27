"use client";

import { useState } from "react";
import { PencilLine } from "lucide-react";
import { correctCourier } from "@/app/admin/motoboys/actions";
import { ActionForm, ConfirmSubmit } from "@/components/admin/action-form";
import { Sheet, SheetHeader } from "@/components/site/store/sheet";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";

/** Corrigir nome, nome nas lojas, CPF ou nascimento de quem já está na rede. Só o que for preenchido muda */
export function CorrectButton({ profileId, name, publicName }: { profileId: string; name: string; publicName: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" className="!h-11" onClick={() => setOpen(true)}>
        <PencilLine className="size-4" aria-hidden /> Corrigir dados
      </Button>
      <Sheet open={open} onClose={() => setOpen(false)} labelledBy="corrigir-dados">
        <SheetHeader title="Corrigir dados" titleId="corrigir-dados" onClose={() => setOpen(false)} />
        <ActionForm action={correctCourier} onSuccess={() => setOpen(false)} className="grid min-h-0 grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto overscroll-contain px-4 pb-4 pt-4 sm:px-5" messageClassName="mt-0">
          {(state) => (
            <>
              <p className="text-[13px] leading-snug text-fg-2">Preencha só o que está errado. Ele é avisado.</p>
              <input type="hidden" name="id" value={profileId} />
              <Field label="Nome completo" error={state?.errors?.fullName?.[0]}>
                <Input name="fullName" placeholder={name} maxLength={120} autoComplete="off" />
              </Field>
              <Field label="Nome que as lojas veem" error={state?.errors?.publicName?.[0]}>
                <Input name="publicName" placeholder={publicName} maxLength={40} autoComplete="off" />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="CPF" error={state?.errors?.cpf?.[0]}>
                  <Input name="cpf" inputMode="numeric" maxLength={14} autoComplete="off" />
                </Field>
                <Field label="Nascimento" error={state?.errors?.birth?.[0]}>
                  <Input name="birth" type="date" />
                </Field>
              </div>
              <Field label="Por que está corrigindo?" hint="Sem repetir nome, CPF nem data." error={state?.errors?.reason?.[0]}>
                <Textarea name="reason" rows={2} maxLength={300} required placeholder="Digitou um número errado no envio." />
              </Field>
              <p className="rounded-[14px] bg-sunken px-3.5 py-2.5 text-[12.5px] leading-snug text-fg-2">
                Contrato fechado não muda. Proposta que ele já aceitou e a loja ainda não respondeu volta para ele aceitar de novo, se mudar nome completo, CPF ou nascimento.
              </p>
              <ConfirmSubmit variant="primary" size="lg" className="w-full">
                Salvar correção
              </ConfirmSubmit>
            </>
          )}
        </ActionForm>
      </Sheet>
    </>
  );
}
