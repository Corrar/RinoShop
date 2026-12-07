"use client";

import { useState } from "react";
import { ChevronRight, Clock, Copy, Trash2 } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { StoreLogo } from "@/components/brand/store-visuals";
import { StubValue, couponTone, endsSoon, expiresLabel } from "@/components/site/coupon-stub";
import { Field, Input, Textarea } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";
import { centsToInput, date, money, number, parseMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ActionState } from "./action-state";
import { FormSection, MoneyInput, OptionCard, PendingButton, useActionForm } from "./fields";
import { ActionButton } from "./confirm-button";
import { COUPON_TEMPLATES, type CouponTemplate } from "./coupon-utils";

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
  { value: "PERCENT", label: "Porcentagem", hint: "Ex.: 10% OFF" },
  { value: "FIXED", label: "Valor em reais", hint: "Ex.: R$ 5 OFF" },
  { value: "FREE_DELIVERY", label: "Entrega grátis", hint: "Sem taxa de entrega" },
  { value: "GIFT", label: "Brinde", hint: "Ganha um mimo" },
];

/** Atalhos de validade, contados a partir do início */
const DURATIONS = [
  { days: 0, label: "Sem fim" },
  { days: 7, label: "1 semana" },
  { days: 15, label: "15 dias" },
  { days: 30, label: "1 mês" },
];

function addDays(day: string, n: number) {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** fim do dia em Rinópolis (UTC-3) */
const dayEnd = (day: string) => new Date(`${day}T23:59:59-03:00`);

export function CouponForm({
  coupon,
  store,
  copies,
  template: initialTemplate,
  action,
  deleteAction,
}: {
  coupon: CouponFormData;
  store: { name: string; brandColor: string; logoUrl: string | null };
  /** quantas vezes o código foi copiado no app (só ao editar) */
  copies?: number;
  /** modelo que originou o cupom (?modelo=), para marcar o cartão */
  template?: string;
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  deleteAction?: () => Promise<unknown>;
}) {
  const { state, pending, onSubmit, err } = useActionForm(action);
  const [code, setCode] = useState(coupon.code);
  const [title, setTitle] = useState(coupon.title);
  const [description, setDescription] = useState(coupon.description);
  const [type, setType] = useState(coupon.discountType);
  const [value, setValue] = useState(valueInput(coupon.discountType, coupon.discountValue));
  const [minOrder, setMinOrder] = useState(centsToInput(coupon.minOrder));
  const [startsAt, setStartsAt] = useState(coupon.startsAt);
  const [endsAt, setEndsAt] = useState(coupon.endsAt);
  const [active, setActive] = useState(coupon.active);
  const [template, setTemplate] = useState<string | null>(initialTemplate ?? null);

  const numeric = type === "FIXED" ? parseMoney(value) || 0 : Number.parseInt(value || "0", 10) || 0;
  const minCents = minOrder ? parseMoney(minOrder) || 0 : 0;
  const tone = couponTone(type);
  const endsDate = endsAt ? dayEnd(endsAt) : null;

  function applyTemplate(t: CouponTemplate) {
    setTemplate(t.key);
    setCode(t.coupon.code);
    setTitle(t.coupon.title);
    setDescription(t.coupon.description);
    setType(t.coupon.discountType);
    setValue(valueInput(t.coupon.discountType, t.coupon.discountValue));
    setMinOrder(centsToInput(t.coupon.minOrder));
  }

  return (
    <form onSubmit={onSubmit} className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
      {coupon.id && <input type="hidden" name="id" value={coupon.id} />}

      {/* prévia: no celular vem primeiro e acompanha o que você digita */}
      <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 lg:sticky lg:top-6 lg:order-2">
        <div className="rounded-2xl border border-line bg-white p-4">
          <div className="eyebrow mb-3">Assim aparece no app</div>
          <div className="relative flex rounded-[12px] border border-line-2 bg-white">
            <div
              className={cn(
                "flex w-[92px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-l-[11px] px-2 py-3",
                active ? [tone.bg, tone.text] : "bg-sunken text-fg-3",
              )}
            >
              <Emoji
                char={tone.emoji}
                className={cn("text-[34px] drop-shadow-[0_6px_6px_rgb(0_0_0/.14)]", !active && "opacity-60 grayscale")}
              />
              <StubValue type={type} value={numeric} />
            </div>
            <i aria-hidden className="absolute -top-[7px] left-[calc(92px-7px)] size-[14px] rounded-full border border-line-2 bg-white [clip-path:inset(50%_0_0_0)]" />
            <i aria-hidden className="absolute -bottom-[7px] left-[calc(92px-7px)] size-[14px] rounded-full border border-line-2 bg-white [clip-path:inset(0_0_50%_0)]" />
            <i aria-hidden className="my-3 border-l border-dashed border-line-2" />
            <div className="flex min-w-0 flex-1 flex-col p-3">
              <span className="flex min-w-0 items-center gap-2">
                <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor} size={22} />
                <span className="truncate text-[13px] font-medium text-ink">{store.name}</span>
                <ChevronRight className="-ml-1 size-3.5 shrink-0 text-fg-3" />
              </span>
              <p className={cn("mt-1.5 line-clamp-2 text-[14px] font-semibold leading-snug", title ? "text-ink" : "text-fg-3")}>
                {title || "Título do cupom"}
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[12px] text-fg-2">
                <span className={cn("inline-flex items-center gap-1", endsSoon(endsDate) && "font-medium text-coral")}>
                  <Clock className="size-3.5" />
                  {expiresLabel(endsDate)}
                </span>
                <span aria-hidden className="text-fg-3">•</span>
                <span>{minCents > 0 ? `Mín. ${money(minCents)}` : "Sem mínimo"}</span>
              </p>
              <span className="mt-3 inline-flex h-10 items-center justify-between gap-3 rounded-[8px] border border-dashed border-fg-3/60 pl-3.5 pr-3 text-[14px]">
                <span className={cn("truncate font-semibold tracking-[.04em]", code ? "text-ink" : "text-fg-3")}>{code || "CODIGO"}</span>
                <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-semibold text-coral">
                  <Copy className="size-4" /> Copiar
                </span>
              </span>
            </div>
          </div>
          {!active && (
            <p className="mt-3 flex items-center gap-2 rounded-xl bg-sunken px-3 py-2 text-[12.5px] text-fg-2">
              <Emoji char="⏳" className="text-[16px]" /> Pausado: não aparece no app até você ligar.
            </p>
          )}
        </div>

        {copies != null && (
          <div className="grid grid-cols-2 gap-3">
            <MiniStat emoji="📋" value={number(copies)} label={copies === 1 ? "cópia no app" : "cópias no app"} />
            <MiniStat
              emoji="📅"
              value={date(`${startsAt}T12:00:00`, { day: "2-digit", month: "short" })}
              label={endsAt ? `até ${date(`${endsAt}T12:00:00`, { day: "2-digit", month: "short" })}` : "sem data de fim"}
            />
          </div>
        )}

        {!endsAt && (
          <p className="flex items-start gap-2.5 rounded-2xl border border-line bg-white p-3.5 text-[12.5px] leading-snug text-fg-2">
            <Emoji char="🎯" className="text-[20px]" />
            <span>
              <b className="font-semibold text-ink">Dica:</b> cupom com data para acabar cria urgência — o app mostra
              “Acaba em 3 dias” em destaque.
            </span>
          </p>
        )}
      </aside>

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5 lg:order-1">
        {!coupon.id && (
          <section aria-labelledby="modelos" className="rounded-2xl border border-line bg-white p-4 sm:p-5">
            <h2 id="modelos" className="flex items-center gap-2 text-[15px] font-semibold text-ink">
              <Emoji char="✨" className="text-[20px]" /> Comece com um modelo
            </h2>
            <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-4 sm:px-0">
              {COUPON_TEMPLATES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => applyTemplate(t)}
                  aria-pressed={template === t.key}
                  className={cn(
                    "flex w-[128px] shrink-0 flex-col items-start gap-2 rounded-xl border p-2.5 text-left transition-colors sm:w-auto",
                    template === t.key ? "border-coral bg-coral-soft" : "border-line-2 bg-white hover:border-fg-3/40",
                  )}
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken">
                    <Emoji char={t.emoji} className="text-[20px]" />
                  </span>
                  <span className="grid leading-tight">
                    <b className={cn("text-[13px] font-semibold", template === t.key ? "text-coral" : "text-ink")}>{t.label}</b>
                    <span className="mt-0.5 text-[11.5px] text-fg-2">{t.hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        <FormSection emoji="🏷️" title="Qual é o desconto?" description="Escolha o tipo e o valor.">
          <input type="hidden" name="discountType" value={type} />
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" role="radiogroup" aria-label="Tipo de desconto">
            {TYPES.map((t) => {
              const on = type === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    if (t.value !== type) setValue("");
                    setType(t.value);
                  }}
                  className={cn(
                    "relative grid content-start justify-items-start gap-1 rounded-2xl border-2 p-3 text-left transition-colors",
                    on ? "border-coral bg-coral-soft" : "border-line-2 bg-white hover:border-fg-3/40",
                  )}
                >
                  <span className="mb-1 grid size-11 place-items-center rounded-full bg-white ring-1 ring-line">
                    <Emoji char={couponTone(t.value).emoji} className="text-[26px]" />
                  </span>
                  <span className={cn("text-[14px] font-semibold leading-tight", on ? "text-coral" : "text-ink")}>{t.label}</span>
                  <span className="text-[12px] text-fg-2">{t.hint}</span>
                  <span
                    aria-hidden
                    className={cn(
                      "absolute right-2.5 top-2.5 size-5 rounded-full border-2 transition-colors",
                      on ? "border-coral bg-coral shadow-[inset_0_0_0_3px_white]" : "border-line-2 bg-white",
                    )}
                  />
                </button>
              );
            })}
          </div>
          {err("discountType") && <p className="text-xs text-danger">{err("discountType")?.[0]}</p>}
          <div className="mt-1 grid items-start gap-4 sm:grid-cols-2">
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
            <Field
              label="Pedido mínimo (opcional)"
              htmlFor="minOrder"
              error={err("minOrder")}
              hint={minCents > 0 ? `Vale para pedidos a partir de ${money(minCents)}.` : "Em branco = vale para qualquer pedido."}
            >
              <MoneyInput id="minOrder" name="minOrder" value={minOrder} onChange={(e) => setMinOrder(e.target.value)} />
            </Field>
          </div>
        </FormSection>

        <FormSection
          emoji="💬"
          title="Como o cliente vê"
          description="O código é o que o cliente copia e mostra no balcão ou manda no WhatsApp."
        >
          <div className="grid items-start gap-4 sm:grid-cols-[220px_1fr]">
            <Field label="Código" htmlFor="code" error={err("code")} hint="Sem espaços. Ex.: BEMVINDO10">
              <Input
                id="code"
                name="code"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, "").slice(0, 20))}
                className="font-semibold uppercase tracking-wide"
                placeholder="BEMVINDO10"
                required
              />
            </Field>
            <Field label="Título" htmlFor="title" error={err("title")} hint={`${title.length}/60`}>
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
          <Field
            label="Regras (opcional)"
            htmlFor="description"
            error={err("description")}
            hint={`Ex.: válido de segunda a quinta, não cumulativo. ${description.length}/300`}
          >
            <Textarea
              id="description"
              name="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={300}
              rows={2}
            />
          </Field>
        </FormSection>

        <FormSection emoji="📅" title="Validade e limite" description="Quando o cupom vale e quantos você quer liberar.">
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field label="Começa em" htmlFor="startsAt" error={err("startsAt")}>
              <Input
                id="startsAt"
                name="startsAt"
                type="date"
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                required
              />
            </Field>
            <Field label="Termina em (opcional)" htmlFor="endsAt" error={err("endsAt")} hint="Em branco = sem data para acabar.">
              <Input id="endsAt" name="endsAt" type="date" value={endsAt} min={startsAt} onChange={(e) => setEndsAt(e.target.value)} />
            </Field>
          </div>
          <div className="-mt-1 flex flex-wrap gap-1.5" aria-label="Atalhos de validade">
            {DURATIONS.map((d) => {
              const target = d.days ? addDays(startsAt, d.days) : "";
              const on = endsAt === target;
              return (
                <button
                  key={d.label}
                  type="button"
                  onClick={() => setEndsAt(target)}
                  aria-pressed={on}
                  className={cn(
                    "h-8 rounded-full border px-3 text-[12.5px] transition-colors",
                    on ? "border-coral bg-coral-soft font-semibold text-coral" : "border-line-2 bg-white font-medium text-fg-2 hover:text-ink",
                  )}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field label="Quantidade (opcional)" htmlFor="maxUses" error={err("maxUses")} hint="Quantas pessoas podem pegar o cupom. Esgotou, ele sai do app. Em branco = sem limite.">
              <Input id="maxUses" name="maxUses" inputMode="numeric" defaultValue={coupon.maxUses ?? ""} placeholder="Sem limite" />
            </Field>
            <OptionCard
              name="active"
              checked={active}
              onChange={setActive}
              emoji="✅"
              title="Cupom ligado"
              text="Desmarque para pausar sem apagar."
            />
          </div>
        </FormSection>
      </div>

      <div className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-white p-2.5 shadow-pop lg:order-3 lg:col-span-2 lg:bottom-4">
        {state?.message && (
          <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
            <FormMessage state={state} />
          </div>
        )}
        {!state?.message && <p className="hidden flex-1 px-2 text-[13px] text-fg-3 sm:block">Confira a prévia e salve.</p>}
        {deleteAction && (
          <ActionButton action={deleteAction} confirm="Excluir este cupom? Esta ação não pode ser desfeita." variant="danger" size="lg">
            <Trash2 className="size-4" /> Excluir
          </ActionButton>
        )}
        <ButtonLink href="/painel/cupons" variant="ghost" size="lg" className="max-sm:hidden">
          Cancelar
        </ButtonLink>
        <PendingButton pending={pending} size="lg" pendingText="Salvando…" className="flex-1 sm:flex-none">
          {coupon.id ? "Salvar cupom" : "Criar cupom"}
        </PendingButton>
      </div>
    </form>
  );
}

function valueInput(type: string, value: number) {
  if (type === "FIXED") return centsToInput(value);
  if (type === "PERCENT") return value ? String(value) : "";
  return "";
}

function MiniStat({ emoji, value, label }: { emoji: string; value: string; label: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-2xl border border-line bg-white p-3">
      <Emoji char={emoji} className="text-[24px]" />
      <span className="grid min-w-0 leading-tight">
        <b className="truncate text-[16px] font-extrabold text-ink">{value}</b>
        <span className="truncate text-[11.5px] text-fg-2">{label}</span>
      </span>
    </div>
  );
}
