"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Contact } from "lucide-react";
import { newCustomer } from "@/app/painel/clientes/actions";
import { contactPicker, pickContact } from "@/components/painel/clients/pick-contact";
import { FormSection, PendingButton, useActionForm } from "@/components/painel/fields";
import { useEntryExit } from "@/components/painel/nutrition/use-entry-exit";
import { useLiveErrors } from "@/components/painel/nutrition/use-live-errors";
import { maskPhone } from "@/components/painel/phone-mask";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { toast } from "@/components/ui/toast";
import { afterWindows } from "@/lib/sheet-history";
import { TermsSwitch } from "./terms-switch";

const LIST = "/painel/clientes";
const never = () => () => {};

/** `ask`: ainda falta a confirmação. `ddd`: o da loja, para o contato salvo sem ele */
export function NewCustomer({ one, ask, ddd }: { one: string; ask: boolean; ddd?: string }) {
  const { state, pending, onSubmit } = useActionForm(newCustomer);
  const { err, clear, done } = useLiveErrors(state?.errors);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState<string>();
  const canPick = useSyncExternalStore(never, () => contactPicker() !== null, () => false);
  const router = useRouter();
  const made = state?.ok ? state.data?.id : undefined;
  useEntryExit(LIST, { dirty: !made && Boolean(name || phone), busy: pending, saved: false });
  // a ficha abre no lugar do formulário: o Voltar dela leva à lista
  useEffect(() => {
    if (!made) return;
    if (state?.message) toast(state.message);
    afterWindows(() => router.replace(`${LIST}/${made}`));
  }, [made, state, router]);

  /** Fechar o seletor sem escolher não é erro. Nada é guardado antes de Salvar */
  const pick = async () => {
    const chosen = pickContact((await contactPicker()?.select(["name", "tel"], { multiple: false }).catch(() => []))?.[0], ddd);
    if (!chosen) return;
    setName(chosen.name);
    setPhone(maskPhone(chosen.phone));
    setNote(chosen.note);
    clear("name", "phone");
  };

  return (
    <form onSubmit={onSubmit} onChange={(e) => clear((e.target as unknown as HTMLInputElement).name)} noValidate autoComplete="off" className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <FormSection label="Dados">
        {canPick && (
          <Button type="button" variant="secondary" size="lg" onClick={() => void pick()}>
            <Contact className="size-[18px]" aria-hidden />
            Escolher dos contatos
          </Button>
        )}
        <Field label="Nome" error={err("name")}>
          <Input name="name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoCapitalize="words" autoFocus className="text-[16px]" />
        </Field>
        <Field label="WhatsApp" hint={note} error={err("phone")}>
          <Input name="phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(maskPhone(e.target.value))} placeholder="(00) 00000-0000" className="text-[16px]" />
        </Field>
        {ask && <TermsSwitch one={one} error={err("terms")} />}
      </FormSection>
      <FormMessage state={done || state?.ok ? null : state} />
      <PendingButton pending={pending || Boolean(made)} pendingText="Salvando…" size="lg" variant="ink" className="w-full sm:w-auto sm:justify-self-end">
        Salvar
      </PendingButton>
    </form>
  );
}
