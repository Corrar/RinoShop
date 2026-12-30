"use client";

import { startClients } from "@/app/painel/pacientes/actions";
import { FormSection, PendingButton, useActionForm } from "@/components/painel/fields";
import { Field, Input, Select } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { CRN_REGIONS } from "@/lib/clients/forms";

export function StartForm({ proName, region, number, accepted }: { proName: string; region: string; number: string; /** já aceitou: só corrige os dados */ accepted: boolean }) {
  const { state, pending, onSubmit, err } = useActionForm(startClients);
  return (
    <form onSubmit={onSubmit} noValidate className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <FormSection label="Seus dados">
        <Field label="Seu nome no relatório" error={err("proName")}>
          <Input name="proName" defaultValue={proName} maxLength={80} autoComplete="name" autoCapitalize="words" />
        </Field>
        <div className="grid grid-cols-[124px_minmax(0,1fr)] items-start gap-3">
          <Field label="Região" error={err("region")}>
            <Select name="region" defaultValue={region}>
              <option value="">Escolha</option>
              {CRN_REGIONS.map((r) => (
                <option key={r} value={r}>
                  CRN-{r}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Número do CRN" error={err("number")}>
            <Input name="number" defaultValue={number} inputMode="numeric" maxLength={8} autoComplete="off" />
          </Field>
        </div>
      </FormSection>

      {!accepted && (
        <FormSection title="Antes de começar">
          <ul className="grid gap-2 text-[14.5px] leading-snug text-fg">
            <li>Os dados dos pacientes são de saúde. No painel, só você vê.</li>
            <li>A guarda das fichas é sua.</li>
            <li>Saúde, avaliações, planos e relatórios ficam cifrados. O Vitraa não usa as fichas para mais nada.</li>
          </ul>
          <div>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px] font-medium text-ink">
              <input type="checkbox" name="terms" className="size-5 shrink-0 accent-ink" aria-invalid={err("terms") ? true : undefined} />
              Li e concordo
            </label>
            {err("terms") && <p className="text-xs text-danger">{err("terms")?.[0]}</p>}
          </div>
          <a href="/privacidade#pacientes" target="_blank" className="inline-flex min-h-11 items-center justify-self-start text-[14px] font-semibold text-ink underline underline-offset-2">
            Ver a privacidade
          </a>
        </FormSection>
      )}

      <FormMessage state={state} />
      <PendingButton pending={pending} pendingText="Salvando…" size="lg" variant="ink" className="w-full sm:w-auto sm:justify-self-end">
        {accepted ? "Salvar" : "Começar"}
      </PendingButton>
    </form>
  );
}
