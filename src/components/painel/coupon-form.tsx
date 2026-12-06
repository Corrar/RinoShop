"use client";

import { useState } from "react";
import { Gift, Percent, Trash2, Truck, Wallet } from "lucide-react";
import { Field, Input, Switch, Textarea } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";
import { centsToInput, date, money, parseMoney } from "@/lib/format";
import { cn, readableOn } from "@/lib/utils";
import type { ActionState } from "./action-state";
import { FormSection, MoneyInput, PendingButton, useActionForm } from "./fields";
import { ActionButton } from "./confirm-button";
import { couponBenefit } from "./coupon-utils";

export type CouponFormData = {
  id?: string;
  code: string;
  title: string;
  description: string;
  discountType: string;
  discountValue: number;
  minOrder: number | null;
  startsAt: string; // YYYY-MM-DD
  endsAt: string;
  maxUses: number | null;
  active: boolean;
  uses?: number;
};

const TYPES = [
  { value: "PERCENT", label: "Porcentagem", hint: "Ex.: 10% OFF", icon: Percent },
  { value: "FIXED", label: "Valor em reais", hint: "Ex.: R$ 5 OFF", icon: Wallet },
  { value: "FREE_DELIVERY", label: "Entrega grátis", hint: "Sem taxa de entrega", icon: Truck },
  { value: "GIFT", label: "Brinde", hint: "Ganha um mimo", icon: Gift },
];

export function CouponForm({
  coupon,
  storeName,
  brandColor,
  action,
  deleteAction,
}: {
  coupon: CouponFormData;
  storeName: string;
  brandColor: string;
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  deleteAction?: () => Promise<unknown>;
}) {
  const { state, pending, onSubmit, err } = useActionForm(action);
  const [code, setCode] = useState(coupon.code);
  const [title, setTitle] = useState(coupon.title);
  const [type, setType] = useState(coupon.discountType);
  const [value, setValue] = useState(
    coupon.discountType === "FIXED" ? centsToInput(coupon.discountValue) : coupon.discountValue ? String(coupon.discountValue) : "",
  );
  const [minOrder, setMinOrder] = useState(centsToInput(coupon.minOrder));
  const [endsAt, setEndsAt] = useState(coupon.endsAt);

  const numeric = type === "FIXED" ? parseMoney(value) : Number.parseInt(value || "0", 10) || 0;
  const benefit = couponBenefit({ discountType: type, discountValue: numeric });

  return (
    <form onSubmit={onSubmit} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      {coupon.id && <input type="hidden" name="id" value={coupon.id} />}
      <div className="grid gap-5">
        <FormSection title="Qual é o desconto?">
          <input type="hidden" name="discountType" value={type} />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Tipo de desconto">
            {TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={type === t.value}
                onClick={() => setType(t.value)}
                className={cn(
                  "grid min-h-[92px] content-start gap-1.5 rounded-2xl p-3 text-left transition-colors",
                  type === t.value ? "bg-fg text-ink shadow-key" : "bg-sunken text-fg-2 shadow-hi hover:text-fg",
                )}
              >
                <t.icon className="size-5" />
                <span className="text-[13.5px] font-semibold leading-tight">{t.label}</span>
                <span className={cn("text-[11.5px]", type === t.value ? "text-ink/60" : "text-fg-3")}>{t.hint}</span>
              </button>
            ))}
          </div>
          {err("discountType") && <p className="text-xs text-danger">{err("discountType")?.[0]}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            {type === "PERCENT" && (
              <Field label="Porcentagem de desconto" htmlFor="discountValue" error={err("discountValue")}>
                <div className="relative">
                  <Input
                    id="discountValue"
                    name="discountValue"
                    inputMode="numeric"
                    value={value}
                    onChange={(e) => setValue(e.target.value.replace(/\D/g, "").slice(0, 3))}
                    placeholder="10"
                    className="pr-9"
                  />
                  <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-fg-3">%</span>
                </div>
              </Field>
            )}
            {type === "FIXED" && (
              <Field label="Valor do desconto" htmlFor="discountValue" error={err("discountValue")}>
                <MoneyInput id="discountValue" name="discountValue" value={value} onChange={(e) => setValue(e.target.value)} />
              </Field>
            )}
            <Field label="Pedido mínimo (opcional)" htmlFor="minOrder" error={err("minOrder")}>
              <MoneyInput id="minOrder" name="minOrder" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} />
            </Field>
          </div>
        </FormSection>

        <FormSection title="Como o cliente vê" description="O código é o que o cliente copia e mostra no balcão ou manda no WhatsApp.">
          <div className="grid gap-4 sm:grid-cols-[220px_1fr]">
            <Field label="Código" htmlFor="code" error={err("code")} hint="Sem espaços. Ex.: BEMVINDO10">
              <Input
                id="code"
                name="code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 20))}
                className="font-mono tracking-wider"
                placeholder="BEMVINDO10"
                required
              />
            </Field>
            <Field label="Título" htmlFor="title" error={err("title")}>
              <Input
                id="title"
                name="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={60}
                placeholder="10% OFF na primeira compra"
                required
              />
            </Field>
          </div>
          <Field label="Regras (opcional)" htmlFor="description" error={err("description")} hint="Ex.: válido de segunda a quinta, não cumulativo.">
            <Textarea id="description" name="description" defaultValue={coupon.description} maxLength={300} rows={2} />
          </Field>
        </FormSection>

        <FormSection title="Validade e limite">
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Começa em" htmlFor="startsAt" error={err("startsAt")}>
              <Input id="startsAt" name="startsAt" type="date" defaultValue={coupon.startsAt} required />
            </Field>
            <Field label="Termina em (opcional)" htmlFor="endsAt" error={err("endsAt")} hint="Em branco = sem data para acabar.">
              <Input id="endsAt" name="endsAt" type="date" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} />
            </Field>
            <Field label="Quantidade (opcional)" htmlFor="maxUses" error={err("maxUses")} hint="Quantos cupons no total.">
              <Input id="maxUses" name="maxUses" inputMode="numeric" defaultValue={coupon.maxUses ?? ""} placeholder="Sem limite" />
            </Field>
          </div>
          <div className="rounded-2xl bg-sunken p-4">
            <Switch
              name="active"
              defaultChecked={coupon.active}
              label="Cupom ligado"
              description="Desligue para pausar sem apagar."
            />
          </div>
        </FormSection>
      </div>

      <aside className="grid gap-3 lg:sticky lg:top-6">
        <span className="eyebrow">Prévia no app</span>
        <div
          className="relative overflow-hidden rounded-3xl shadow-vivid"
          style={{ background: brandColor, color: readableOn(brandColor) }}
        >
          <div className="absolute inset-y-0 right-[34%] w-px border-l-2 border-dashed border-current opacity-25" />
          <span className="absolute -top-3 right-[calc(34%-12px)] size-6 rounded-full bg-bg" />
          <span className="absolute -bottom-3 right-[calc(34%-12px)] size-6 rounded-full bg-bg" />
          <div className="grid grid-cols-[1fr_34%]">
            <div className="grid gap-1 p-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider opacity-70">{storeName}</span>
              <span className="font-display text-[26px] font-bold leading-none tracking-[-0.04em]">{benefit}</span>
              <span className="line-clamp-2 text-[13px] font-medium opacity-80">{title || "Título do cupom"}</span>
              {minOrder && parseMoney(minOrder) > 0 && (
                <span className="text-[11.5px] opacity-70">Pedido mínimo {money(parseMoney(minOrder))}</span>
              )}
            </div>
            <div className="grid place-items-center gap-1 p-3 text-center">
              <span className="break-all font-mono text-[13px] font-bold tracking-wider">{code || "CODIGO"}</span>
              <span className="rounded-full bg-black/80 px-3 py-1 text-[11px] font-semibold text-white">Copiar</span>
            </div>
          </div>
        </div>
        <p className="text-center text-xs text-fg-3">
          {endsAt ? `Válido até ${date(`${endsAt}T12:00:00`)}` : "Sem data de término"}
          {coupon.uses ? ` · ${coupon.uses} usos registrados` : ""}
        </p>
      </aside>

      <div className="glass sticky bottom-3 z-10 flex flex-col gap-3 rounded-3xl border-[.5px] border-line-2 p-3 shadow-pop sm:flex-row sm:items-center lg:col-span-2">
        <div className="min-w-0 flex-1">
          <FormMessage state={state} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {deleteAction && (
            <ActionButton action={deleteAction} confirm="Excluir este cupom?" variant="danger" size="lg">
              <Trash2 className="size-4" /> Excluir
            </ActionButton>
          )}
          <ButtonLink href="/painel/cupons" variant="ghost" size="lg">
            Cancelar
          </ButtonLink>
          <PendingButton pending={pending} size="lg" pendingText="Salvando…" className="flex-1 sm:flex-none">
            {coupon.id ? "Salvar cupom" : "Criar cupom"}
          </PendingButton>
        </div>
      </div>
    </form>
  );
}
