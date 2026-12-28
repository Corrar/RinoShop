"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { emergencyAction } from "@/app/(site)/motoboys/actions";
import { said, SField, SInput } from "@/components/motoboy/signup-kit";
import { card, inkButton, softButton, textButton } from "@/components/motoboy/ui";
import { useAct } from "@/components/motoboy/use-act";
import { maskPhone } from "@/components/painel/phone-mask";
import { cn } from "@/lib/utils";

const EMPTY = { contactName: "", contactPhone: "" };

/** Como a chave Pix: o que está guardado não volta para a tela, só se sabe que existe */
export function EmergencyForm({ saved, text }: { saved: boolean; text: string }) {
  const { busy, act } = useAct();
  const [open, setOpen] = useState(false);
  const [contact, setContact] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const e = (k: string) => errors[k]?.[0];
  const set = (part: Partial<typeof EMPTY>) => (setContact((c) => ({ ...c, ...part })), setErrors({}));
  const close = () => (setOpen(false), setContact(EMPTY), setErrors({}));
  const send = (value: typeof EMPTY | null) =>
    act(async () => {
      const r = await emergencyAction(value);
      setErrors(r.errors ?? {});
      return r.errors ? { ...r, message: undefined } : r;
    }, close);
  return (
    <section className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3`}>
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold leading-tight text-ink">Contato de emergência</h2>
          <p className="mt-0.5 text-[12.5px] leading-snug text-fg-2">{text}</p>
        </div>
        {!open && (
          <button type="button" onClick={() => setOpen(true)} aria-label={`${saved ? "Trocar" : "Informar"} contato de emergência`} className={cn(softButton, "hit relative min-h-10! shrink-0 text-[13px]!")}>
            {saved ? "Trocar" : "Informar"}
          </button>
        )}
      </div>
      {open && (
        <form
          noValidate
          className="grid grid-cols-[minmax(0,1fr)] gap-3"
          onSubmit={(ev) => {
            ev.preventDefault();
            send(contact);
          }}
        >
          <SField id="contactName" label="Nome" error={e("contactName")}>
            <SInput id="contactName" name="contactName" value={contact.contactName} onChange={(x) => set({ contactName: x.target.value })} maxLength={60} autoComplete="off" {...said("contactName", e("contactName"))} />
          </SField>
          <SField id="contactPhone" label="Telefone dessa pessoa" hint="Avise a pessoa. A loja só vê depois do contrato fechado." error={e("contactPhone")}>
            <SInput id="contactPhone" name="contactPhone" type="tel" value={contact.contactPhone} onChange={(x) => set({ contactPhone: maskPhone(x.target.value) })} inputMode="tel" autoComplete="off" placeholder="(18) 90000-0000" {...said("contactPhone", e("contactPhone"), 1)} />
          </SField>
          <div className="flex gap-2">
            <button type="button" onClick={close} disabled={busy} className={cn(softButton, "flex-1")}>
              Cancelar
            </button>
            <button type="submit" disabled={busy} className={cn(inkButton, "flex-1")}>
              {busy && <Loader2 className="size-4 animate-spin" aria-hidden />} Guardar
            </button>
          </div>
          {saved && (
            <button type="button" onClick={() => send(null)} disabled={busy} className={cn(textButton, "justify-self-center")}>
              Apagar o contato guardado
            </button>
          )}
        </form>
      )}
    </section>
  );
}
