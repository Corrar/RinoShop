"use client";

import Link from "next/link";
import { useState } from "react";
import { useLeave } from "@/components/ui/use-leave";
import { GripVertical, Plus, X } from "lucide-react";
import { ActionForm } from "./action-form";
import type { FormAction } from "./action-state";
import { Field, Input, Switch, Textarea } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { centsToInput } from "@/lib/format";

export type PlanValue = {
  id: string;
  name: string;
  slug: string;
  description: string;
  priceMonthly: number;
  features: string[];
  maxProducts: number | null;
  maxCoupons: number | null;
  highlighted: boolean;
  active: boolean;
  sortOrder: number;
};

const LIST = "/admin/planos";

/** Editor da lista de benefícios (inputs "features" repetidos) */
function FeaturesEditor({ initial }: { initial: string[] }) {
  const [items, setItems] = useState(() => (initial.length ? initial : [""]).map((v, i) => ({ id: i, v })));
  const [seq, setSeq] = useState(items.length);
  const add = () => {
    setItems((xs) => [...xs, { id: seq, v: "" }]);
    setSeq((s) => s + 1);
  };
  return (
    <div className="grid grid-cols-1 gap-2">
      {items.map((it, i) => (
        <div key={it.id} className="flex items-center gap-2">
          <GripVertical className="size-4 shrink-0 text-fg-3" />
          <Input
            name="features"
            value={it.v}
            placeholder={i === 0 ? "Ex.: Até 100 produtos" : "Outro benefício"}
            onChange={(e) => setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, v: e.target.value } : x)))}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            className="h-10"
          />
          <button
            type="button"
            onClick={() => setItems((xs) => (xs.length > 1 ? xs.filter((x) => x.id !== it.id) : [{ id: it.id, v: "" }]))}
            className="grid grid-cols-1 size-9 shrink-0 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg"
            aria-label="Remover benefício"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
      <button type="button" onClick={add} className="inline-flex w-fit items-center gap-1.5 px-1 text-[13px] font-semibold text-coral hover:underline">
        <Plus className="size-3.5" /> Adicionar benefício
      </button>
    </div>
  );
}

export function PlanForm({ action, plan }: { action: FormAction; plan?: PlanValue | null }) {
  // após criar um plano o form é resetado; o editor de benefícios (controlado) também
  const [version, setVersion] = useState(0);
  // salvar e cancelar voltam à lista de onde veio, e o Voltar seguinte sai da página
  const leave = useLeave(LIST);
  return (
    <ActionForm action={action} className="grid grid-cols-1 gap-3.5" key={plan?.id ?? "new"} onSuccess={() => setVersion((v) => v + 1)} goTo={plan ? leave : undefined}>
      {(state) => (
        <>
          {plan && <input type="hidden" name="id" value={plan.id} />}
          <div className="grid grid-cols-2 items-start gap-3">
            <Field label="Nome" error={state?.errors?.name}>
              <Input name="name" required defaultValue={plan?.name} placeholder="Ex.: Essencial" />
            </Field>
            <Field label="Identificador" hint="usado na URL" error={state?.errors?.slug}>
              <Input name="slug" defaultValue={plan?.slug} placeholder="automático" />
            </Field>
          </div>
          <Field label="Descrição" error={state?.errors?.description}>
            <Textarea name="description" rows={2} className="min-h-16" defaultValue={plan?.description} placeholder="Para quem é este plano?" />
          </Field>
          <div className="grid grid-cols-2 items-start gap-3">
            <Field label="Preço mensal (R$)" error={state?.errors?.priceMonthly} hint="0 = gratuito">
              <Input name="priceMonthly" inputMode="decimal" required defaultValue={centsToInput(plan?.priceMonthly ?? 0)} />
            </Field>
            <Field label="Ordem" error={state?.errors?.sortOrder}>
              <Input name="sortOrder" type="number" min={0} defaultValue={plan?.sortOrder ?? 0} />
            </Field>
            <Field label="Máx. produtos" hint="vazio = ilimitado" error={state?.errors?.maxProducts}>
              <Input name="maxProducts" type="number" min={0} defaultValue={plan?.maxProducts ?? ""} placeholder="ilimitado" />
            </Field>
            <Field label="Máx. cupons" hint="vazio = ilimitado" error={state?.errors?.maxCoupons}>
              <Input name="maxCoupons" type="number" min={0} defaultValue={plan?.maxCoupons ?? ""} placeholder="ilimitado" />
            </Field>
          </div>
          <Field label="Benefícios exibidos">
            <FeaturesEditor key={version} initial={plan?.features ?? []} />
          </Field>
          <Switch name="highlighted" label="Destacar como “mais popular”" defaultChecked={plan?.highlighted} />
          <Switch name="active" label="Ativo" description="Plano inativo não aparece para novas assinaturas." defaultChecked={plan?.active ?? true} />
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <SubmitButton pendingText="Salvando…">{plan ? "Salvar plano" : "Criar plano"}</SubmitButton>
            {plan && (
              <Link
                href={LIST}
                scroll={false}
                onNavigate={(e) => {
                  e.preventDefault();
                  leave();
                }}
                className="px-3 text-[13px] text-fg-3 hover:text-fg">
                Cancelar
              </Link>
            )}
          </div>
        </>
      )}
    </ActionForm>
  );
}
