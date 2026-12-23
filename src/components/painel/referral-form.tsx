"use client";

import { useEffect, useState } from "react";
import { Gift } from "lucide-react";
import { saveReferralSettings } from "@/app/painel/cupons/indicacao/actions";
import { FRIEND_DAYS, REFERRAL_MONTH_MAX, REWARD_DAYS } from "@/lib/referral-rules";
import { Field, Input, Switch } from "@/components/ui/field";
import { toast } from "@/components/ui/toast";
import { FormSection, MoneyInput, PendingButton, PillRadio, useActionForm } from "./fields";

const reais = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

export function ReferralForm({ enabled, type: initialType, value, minOrder }: { enabled: boolean; type: "PERCENT" | "FIXED"; value: number; minOrder: number | null }) {
  const { state, pending, onSubmit, err } = useActionForm(saveReferralSettings);
  const [type, setType] = useState(initialType);
  useEffect(() => {
    if (state?.message) toast(state.message, state.ok ? "success" : "error");
  }, [state]);
  return (
    <form onSubmit={onSubmit} noValidate>
      <FormSection icon={<Gift />} title="Como funciona na sua loja">
        <Switch name="enabled" defaultChecked={enabled} label="Aceitar indicações" description="Quem já teve um pedido concluído vê o convite na sua página." />
        <Field label="Desconto para cada um dos dois">
          <PillRadio
            name="type"
            value={type}
            onChange={setType}
            options={[
              { value: "PERCENT", label: "Porcentagem" },
              { value: "FIXED", label: "Valor em reais" },
            ]}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          {type === "PERCENT" ? (
            <Field key="percent" label="Porcentagem" error={err("percent")}>
              <Input name="percent" inputMode="numeric" autoComplete="off" maxLength={3} defaultValue={initialType === "PERCENT" ? value : 10} />
            </Field>
          ) : (
            <Field key="amount" label="Desconto em reais" htmlFor="ref-amount" error={err("amount")}>
              <MoneyInput id="ref-amount" name="amount" defaultValue={initialType === "FIXED" ? reais(value) : ""} />
            </Field>
          )}
          <Field label={type === "FIXED" ? "Pedido mínimo" : "Pedido mínimo (opcional)"} htmlFor="ref-min" error={err("minOrder")}>
            <MoneyInput id="ref-min" name="minOrder" defaultValue={minOrder ? reais(minOrder) : ""} />
          </Field>
        </div>
        <ul className="grid list-disc gap-1.5 rounded-[20px] bg-sunken py-4 pl-8 pr-4 text-[13.5px] leading-snug text-fg-2">
          <li>O amigo precisa ter conta e nunca ter pedido na sua loja. O cupom dele vale {FRIEND_DAYS} dias.</li>
          <li>Quem indicou só ganha quando o primeiro pedido do amigo for concluído. O cupom vale {REWARD_DAYS} dias.</li>
          <li>Cada cliente ganha no máximo {REFERRAL_MONTH_MAX} cupons por indicação a cada 30 dias.</li>
          <li>Mudar ou desligar aqui não cancela os cupons já dados.</li>
        </ul>
        <PendingButton pending={pending} pendingText="Salvando…" className="w-full sm:w-auto sm:justify-self-start">
          Salvar
        </PendingButton>
      </FormSection>
    </form>
  );
}
