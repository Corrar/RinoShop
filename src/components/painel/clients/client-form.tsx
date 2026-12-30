"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ChevronDown, Contact } from "lucide-react";
import { saveClientForm } from "@/app/painel/pacientes/actions";
import { FormSection, PendingButton, PillRadio, useActionForm } from "@/components/painel/fields";
import { useEntryExit } from "@/components/painel/nutrition/use-entry-exit";
import { GROW } from "@/components/painel/nutrition/use-grow";
import { useLiveErrors } from "@/components/painel/nutrition/use-live-errors";
import { maskPhone } from "@/components/painel/phone-mask";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, Input, Switch, Textarea } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { ABOUT_FIELDS, blankFields } from "@/lib/clients/forms";
import type { ClientData } from "@/lib/clients/types";
import { ageOn } from "@/lib/nutrition/calc";
import { afterWindows } from "@/lib/sheet-history";
import { cn } from "@/lib/utils";
import { contactPicker, pickContact } from "./pick-contact";

const LIST = "/painel/pacientes";
const never = () => () => {};

export type ClientFormValues = { id?: string; name: string; phone: string; data: ClientData };

/** Sem rascunho automático de propósito: ele deixaria dado de saúde legível no aparelho. Sair com algo por salvar pergunta antes */
export function ClientForm({ client: c, orderId, today, ddd }: { client: ClientFormValues; orderId?: string; today: string; /** DDD da loja, para o contato salvo sem ele */ ddd?: string }) {
  const { state, pending, onSubmit } = useActionForm(saveClientForm);
  const { err, clear, done } = useLiveErrors(state?.errors);
  const [birth, setBirth] = useState(c.data.birth ?? "");
  const [sex, setSex] = useState<"" | "F" | "M">(c.data.sex ?? "");
  const [dirty, setDirty] = useState(false);
  const [about, setAbout] = useState(false);
  // escolher de novo troca o que está escrito: a chave remonta os dois campos
  const [who, setWho] = useState<{ key: number; name: string; phone: string; note?: string }>({ key: 0, name: c.name, phone: c.phone });
  // de quando abriu: se o paciente responder com isto aberto, salvar não apaga o que ele escreveu
  const [blank] = useState(() => blankFields(c).join());
  const canPick = useSyncExternalStore(never, () => contactPicker() !== null, () => false);
  const router = useRouter();
  const saved = Boolean(state?.ok);
  const created = !c.id && saved ? state?.data?.id : undefined;
  useEntryExit(c.id ? `${LIST}/${c.id}` : LIST, { dirty: dirty && !created, busy: pending, saved: Boolean(c.id) && saved });
  // a ficha nova abre no lugar do formulário: o Voltar dela leva à lista
  useEffect(() => {
    if (created) afterWindows(() => router.replace(`${LIST}/${created}`));
  }, [created, router]);

  /** Fechar o seletor sem escolher não é erro. Só o contato escolhido chega aqui, e nada é guardado antes de Salvar */
  const pick = async () => {
    const chosen = pickContact((await contactPicker()?.select(["name", "tel"], { multiple: false }).catch(() => []))?.[0], ddd);
    if (!chosen) return;
    setWho((w) => ({ key: w.key + 1, ...chosen }));
    clear("name", "phone");
    setDirty(true);
  };

  const age = ageOn(birth || null, today);
  const minor = age !== null && age < 18;
  const aboutError = ABOUT_FIELDS.some((f) => err(f.key));

  return (
    <form onSubmit={onSubmit} onChange={(e) => (setDirty(true), clear((e.target as HTMLFormElement).name))} noValidate autoComplete="off" className="grid grid-cols-[minmax(0,1fr)] gap-4">
      {c.id && <input type="hidden" name="id" value={c.id} />}
      {c.id && <input type="hidden" name="blank" value={blank} />}
      {orderId && <input type="hidden" name="pedido" value={orderId} />}

      <FormSection label="Dados">
        {!c.id && canPick && (
          <Button type="button" variant="secondary" size="lg" onClick={() => void pick()}>
            <Contact className="size-[18px]" aria-hidden />
            Escolher dos contatos
          </Button>
        )}
        <Field label="Nome" error={err("name")}>
          <Input key={who.key} name="name" defaultValue={who.name} maxLength={80} autoCapitalize="words" autoFocus={!c.id && !c.name && who.key === 0} />
        </Field>
        <Field label="WhatsApp" htmlFor="phone" hint={who.note && <span role="status">{who.note}</span>} error={err("phone")}>
          <PhoneInput key={who.key} name="phone" value={who.phone} wrong={Boolean(err("phone"))} check={Boolean(who.note)} />
        </Field>
        <Field label="Nascimento" error={err("birth")}>
          <Input name="birth" type="date" value={birth} onChange={(e) => setBirth(e.target.value)} min="1900-01-01" max={today} />
        </Field>
        <div className="grid gap-1.5" role="group" aria-label="Sexo">
          <span className="text-[13px] font-medium text-fg-2">Sexo</span>
          <PillRadio
            name="sex"
            value={sex}
            onChange={(v) => {
              setSex(v === sex ? "" : v);
              setDirty(true);
            }}
            options={[
              { value: "F", label: "Feminino" },
              { value: "M", label: "Masculino" },
            ]}
            even
          />
        </div>
        {sex !== "M" && <Switch name="pregnant" label="Gestante" defaultChecked={c.data.pregnant} className="min-h-11 items-center!" />}
        <Field label="Objetivo" error={err("goal")}>
          <Input name="goal" defaultValue={c.data.goal} maxLength={200} />
        </Field>
      </FormSection>

      {/* quem já tem responsável continua com ele à vista depois dos 18: some só se a profissional apagar */}
      {(minor || c.data.guardian) && (
        <FormSection title="Responsável">
          <Field label="Nome" error={err("guardianName")}>
            <Input name="guardianName" defaultValue={c.data.guardian?.name} maxLength={80} autoCapitalize="words" />
          </Field>
          <Field label="WhatsApp" htmlFor="guardianPhone" error={err("guardianPhone")}>
            <PhoneInput name="guardianPhone" value={c.data.guardian?.phone ?? ""} wrong={Boolean(err("guardianPhone"))} />
          </Field>
        </FormSection>
      )}

      <details open={about || aboutError} onToggle={(e) => setAbout(e.currentTarget.open)} className="group rounded-[28px] bg-card shadow-float">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-5 text-[16px] font-semibold text-ink sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1 py-3">
            Sobre a pessoa
            <span className="block text-[13px] font-normal leading-snug text-fg-2">Alergias, remédios, rotina</span>
          </span>
          <ChevronDown className="size-5 shrink-0 text-fg-3 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        <div className="grid gap-4 px-5 pb-5 sm:px-6">
          {ABOUT_FIELDS.map((f) => (
            <Field key={f.key} label={f.label} error={err(f.key)}>
              <Textarea name={f.key} defaultValue={c.data.about[f.key]} maxLength={f.max} rows={2} className={cn(GROW, "min-h-16!")} />
            </Field>
          ))}
        </div>
      </details>

      <FormMessage state={done ? null : state} />
      <div className="flex items-center justify-end gap-2">
        <ButtonLink href={c.id ? `${LIST}/${c.id}` : LIST} variant="ghost" size="lg">
          Cancelar
        </ButtonLink>
        <PendingButton pending={pending || saved} pendingText="Salvando…" size="lg" variant="ink">
          Salvar
        </PendingButton>
      </div>
    </form>
  );
}

/** `check`: o número precisa de um olhar, e o campo já abre pronto para corrigir */
function PhoneInput({ name, value: first, wrong, check = false }: { name: string; value: string; wrong: boolean; check?: boolean }) {
  const [value, setValue] = useState(maskPhone(first));
  return <Input id={name} name={name} autoFocus={check} aria-invalid={wrong || undefined} type="tel" inputMode="tel" value={value} onChange={(e) => setValue(maskPhone(e.target.value))} placeholder="(00) 00000-0000" />;
}
