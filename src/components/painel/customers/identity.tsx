"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { editPerson } from "@/app/painel/clientes/actions";
import { PendingButton, useActionForm } from "@/components/painel/fields";
import { useLiveErrors } from "@/components/painel/nutrition/use-live-errors";
import { maskPhone } from "@/components/painel/phone-mask";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { useBackToClose } from "@/components/ui/use-back-to-close";
import { useUnsavedGuard } from "@/components/ui/use-unsaved-guard";
import { phone as phoneText } from "@/lib/format";
import { TermsSwitch } from "./terms-switch";

type Person = { id: string; name: string; phone: string; one: string; /** falta a confirmação da primeira anotação */ ask: boolean };
const ASK = "O que você escreveu ainda não foi salvo. Sair e perder?";

/** Nome, última vez e WhatsApp. "Editar" troca tudo pelos dois campos. `children`: o botão de conversa */
export function Identity({ seen, canEdit, children, ...p }: Person & { seen: string; canEdit: boolean; children: ReactNode }) {
  const [editing, setEditing] = useState(false);
  const close = useCallback(() => setEditing(false), []);
  if (editing) return <EditForm {...p} onClose={close} />;
  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="break-words text-[26px] font-bold leading-tight tracking-[-0.03em] text-ink">{p.name}</h1>
          <p className="mt-1 text-[14.5px] leading-snug text-fg-2">{seen}</p>
          <p className="text-[14.5px] tabular-nums text-fg-2">{phoneText(p.phone)}</p>
        </div>
        {canEdit && (
          <Button type="button" variant="ghost" className="-mr-3 -mt-1.5 h-11 shrink-0 px-3" onClick={() => setEditing(true)}>
            Editar
          </Button>
        )}
      </div>
      {children}
    </>
  );
}

function EditForm({ id, name: wasName, phone: wasPhone, one, ask, onClose }: Person & { onClose: () => void }) {
  const { state, pending, onSubmit } = useActionForm(editPerson);
  const { err, clear, done } = useLiveErrors(state?.errors);
  const [name, setName] = useState(wasName);
  const [phone, setPhone] = useState(maskPhone(wasPhone));
  const dirty = !state?.ok && (name !== wasName || phone !== maskPhone(wasPhone));
  // salvo: fecha, e a página já vem com o nome novo
  useEffect(() => {
    if (state?.ok) onClose();
  }, [state, onClose]);
  useUnsavedGuard(dirty, { message: ASK });
  useBackToClose(true, onClose, { busy: pending, onStep: () => dirty && !window.confirm(ASK) });
  return (
    <form onSubmit={onSubmit} onChange={(e) => clear((e.target as unknown as HTMLInputElement).name)} noValidate autoComplete="off" className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <input type="hidden" name="id" value={id} />
      <Field label="Nome" error={err("name")}>
        <Input name="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoCapitalize="words" className="text-[16px]" />
      </Field>
      <Field label="WhatsApp" error={err("phone")}>
        <Input name="phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(maskPhone(e.target.value))} placeholder="(00) 00000-0000" className="text-[16px]" />
      </Field>
      {ask && <TermsSwitch one={one} error={err("terms")} />}
      <FormMessage state={done ? null : state} />
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="ghost" size="lg" disabled={pending} onClick={onClose}>
          Cancelar
        </Button>
        <PendingButton pending={pending} pendingText="Salvando…" size="lg" variant="ink">
          Salvar
        </PendingButton>
      </div>
    </form>
  );
}
