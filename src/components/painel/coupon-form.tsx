"use client";

import { useState } from "react";
import { ChevronRight, Clock, Copy, Pause, Power, Sparkles, Trash2, UserCheck } from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { StoreLogo } from "@/components/brand/store-visuals";
import { StubValue, couponTone, endsSoon, expiresLabel } from "@/components/site/coupon-stub";
import { Field, Input, Textarea } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/misc";
import { useFormDraft } from "@/components/ui/use-draft";
import { DraftNotice } from "@/components/ui/draft-notice";
import { ButtonLink } from "@/components/ui/button";
import { centsToInput, date, money, number, parseMoney } from "@/lib/format";
import { dayEnd } from "@/lib/dates";
import type { StoreZone } from "@/lib/store-zone";
import { oneLine } from "@/lib/multiline";
import { cn } from "@/lib/utils";
import type { ActionState } from "./action-state";
import { FormSection, MoneyInput, OptionCard, PendingButton, useActionForm } from "./fields";
import { ActionButton } from "./confirm-button";
import { OpenedMark } from "./opened-mark";
import {
  COUPON_IDLE,
  COUPON_TEMPLATES,
  addDays,
  couponIsIdle,
  deleteInAdsText,
  followDescription,
  followTitle,
  isDay,
  titleWarning,
  type CouponIdle,
  type CouponTemplate,
} from "./coupon-utils";
import { couponTemplateIcon, couponTypeIcon } from "./coupon-icons";
import { TagPill } from "@/app/(site)/perfil/parts";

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
  oncePerCustomer: boolean;
  /** boas-vindas: só no primeiro pedido do cliente na loja */
  firstOrderOnly: boolean;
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

const shortDay = (day: string) => date(`${day}T12:00:00`, { day: "2-digit", month: "short" });

export function CouponForm({
  coupon,
  opened,
  store,
  copies,
  adTitles = [],
  template: initialTemplate,
  action,
  deleteAction,
}: {
  coupon: CouponFormData;
  /** cupom salvo: como ele estava quando a tela abriu (openedMark) */
  opened?: string;
  /** tz: os dias do cupom são contados no relógio da loja; idle: por que a entrega grátis não serve aqui (freeDeliveryIdle); noBag: nada para pôr na sacola, nenhum cupom aparece */
  store: { name: string; brandColor: string; logoUrl: string | null; tz: StoreZone; idle: CouponIdle | null; noBag: boolean };
  /** quantas vezes o código foi copiado no app (só ao editar) */
  copies?: number;
  /** anúncios pagos que mostram este cupom: excluir avisa quais são */
  adTitles?: string[];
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
  const [maxUses, setMaxUses] = useState(coupon.maxUses == null ? "" : String(coupon.maxUses));
  const [active, setActive] = useState(coupon.active);
  // ligado ou pausado quando a tela abriu: sem mexer na chave, o servidor mantém o de agora
  const [openedActive] = useState(coupon.active);
  const [oncePerCustomer, setOncePerCustomer] = useState(coupon.oncePerCustomer);
  const [firstOrderOnly, setFirstOrderOnly] = useState(coupon.firstOrderOnly);
  const [template, setTemplate] = useState<string | null>(initialTemplate ?? null);

  // rascunho: uma ligação ou a aba recarregando no meio não apaga o cupom em criação
  const draft = useFormDraft(
    `cupom:${coupon.id ?? "novo"}`,
    { code, title, description, type, value, minOrder, startsAt, endsAt, maxUses, active, oncePerCustomer, firstOrderOnly },
    {
      code: coupon.code,
      title: coupon.title,
      description: coupon.description,
      type: coupon.discountType,
      value: valueInput(coupon.discountType, coupon.discountValue),
      minOrder: centsToInput(coupon.minOrder),
      startsAt: coupon.startsAt,
      endsAt: coupon.endsAt,
      maxUses: coupon.maxUses == null ? "" : String(coupon.maxUses),
      active: coupon.active,
      oncePerCustomer: coupon.oncePerCustomer,
      firstOrderOnly: coupon.firstOrderOnly,
    },
    {
      code: setCode,
      title: setTitle,
      description: setDescription,
      type: setType,
      value: setValue,
      minOrder: setMinOrder,
      startsAt: setStartsAt,
      endsAt: setEndsAt,
      maxUses: setMaxUses,
      active: setActive,
      oncePerCustomer: setOncePerCustomer,
      firstOrderOnly: setFirstOrderOnly,
    },
    state,
  );

  const numeric = numericValue(type, value);
  const minCents = minOrder ? parseMoney(minOrder) || 0 : 0;
  const terms = { discountType: type, discountValue: numeric, minOrder: minCents || null, firstOrderOnly };
  const warning = titleWarning(title, terms);
  const idle = couponIsIdle(type, store.idle);
  // o título que veio do modelo acompanha o valor, o mínimo e a regra; o que o lojista escreveu fica
  const follow = (change: Partial<typeof terms>) => setTitle((t) => followTitle(t, terms, { ...terms, ...change }));
  const tone = couponTone(type);
  const endsDate = isDay(endsAt) ? dayEnd(endsAt, store.tz) : null;

  function changeFirstOrder(on: boolean) {
    follow({ firstOrderOnly: on });
    setDescription((d) => followDescription(d, on));
    setFirstOrderOnly(on);
  }

  function applyTemplate(t: CouponTemplate) {
    setTemplate(t.key);
    setCode(t.coupon.code);
    setTitle(t.coupon.title);
    setDescription(t.coupon.description);
    setType(t.coupon.discountType);
    setValue(valueInput(t.coupon.discountType, t.coupon.discountValue));
    setMinOrder(centsToInput(t.coupon.minOrder));
    // o modelo "Boas-vindas" liga a regra de primeiro pedido (que também exige conta)
    setFirstOrderOnly(Boolean(t.coupon.firstOrderOnly));
    if (t.coupon.firstOrderOnly) setOncePerCustomer(true);
  }

  return (
    <form
      onSubmit={(e) => {
        draft.clear();
        onSubmit(e);
      }}
      className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start"
    >
      {coupon.id && <input type="hidden" name="id" value={coupon.id} />}
      {coupon.id && <input type="hidden" name="activeBefore" value={openedActive ? "1" : "0"} />}
      <OpenedMark value={opened} />
      <div className="grid gap-3 lg:col-span-2 empty:hidden">
        {store.noBag && (
          <p role="status" className="rounded-[16px] bg-amber-soft px-3.5 py-2.5 text-[13px] leading-snug text-amber-deep">
            Sua loja ainda não tem produto para o cliente pôr na sacola. O cupom só aparece quando tiver.
          </p>
        )}
        <DraftNotice show={draft.restored} onDiscard={draft.discard} />
      </div>

      {/* prévia: no celular vem primeiro e acompanha o que você digita */}
      <aside className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3 lg:sticky lg:top-6 lg:order-2">
        <div className="rounded-[28px] bg-card p-5 shadow-float">
          <p className="mb-3.5 text-[13px] font-medium text-fg-3">Assim aparece no app</p>
          <div className="relative flex rounded-[20px] bg-card shadow-float">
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
            <i aria-hidden className="absolute -top-[7px] left-[calc(92px-7px)] size-[14px] rounded-full bg-card shadow-float [clip-path:inset(50%_0_0_0)]" />
            <i aria-hidden className="absolute -bottom-[7px] left-[calc(92px-7px)] size-[14px] rounded-full bg-card shadow-float [clip-path:inset(0_0_50%_0)]" />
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
              {description.trim() && <p className="mt-1 text-[12.5px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{oneLine(description)}</p>}
              <p className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[12px] text-fg-2">
                <span className={cn("inline-flex items-center gap-1", endsSoon(endsDate) && "font-medium text-coral")}>
                  <Clock className="size-3.5" />
                  {expiresLabel(endsDate, undefined, store.tz)}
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
            <p className="mt-3.5 flex items-center gap-2 rounded-[16px] bg-sunken/70 px-3.5 py-2.5 text-[13px] text-fg-2">
              <Pause className="size-4 shrink-0" /> Pausado: não aparece no app até você ligar.
            </p>
          )}
        </div>

        {copies != null && (
          <div className="grid grid-cols-2 gap-3">
            <MiniStat value={number(copies)} label="Cópias no app" />
            <MiniStat
              label="Validade"
              value={!isDay(startsAt) ? "—" : isDay(endsAt) ? `${shortDay(startsAt)} – ${shortDay(endsAt)}` : `Desde ${shortDay(startsAt)}`}
            />
          </div>
        )}

        {!endsAt && (
          <p className="flex items-start gap-3 rounded-[24px] bg-card p-4 text-[13.5px] leading-snug text-fg-2 shadow-float">
            <TagPill size="sm" className="mt-px">
              Dica
            </TagPill>
            <span>Cupom com data para acabar cria urgência: o app mostra “Acaba em 3 dias” em destaque.</span>
          </p>
        )}
      </aside>

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5 lg:order-1">
        {!coupon.id && (
          <section aria-labelledby="modelos" className="rounded-[28px] bg-card p-5 shadow-float sm:p-6">
            <h2 id="modelos" className="text-[18px] font-semibold tracking-[-0.01em] text-ink">
              Comece com um modelo
            </h2>
            <p className="mt-1 text-[13px] text-fg-2">Preenche tudo com um cupom que já funciona.</p>
            <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-4 sm:px-0">
              {COUPON_TEMPLATES.filter((t) => !couponIsIdle(t.coupon.discountType, store.idle)).map((t) => {
                const on = template === t.key;
                const Icon = couponTemplateIcon(t.key);
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => applyTemplate(t)}
                    aria-pressed={on}
                    className={cn(
                      "flex w-[136px] shrink-0 flex-col items-start gap-3 rounded-[20px] border-[1.5px] p-3.5 text-left transition-colors sm:w-auto",
                      on ? "border-ink" : "border-line-2 hover:border-fg-3",
                    )}
                  >
                    <span
                      className={cn(
                        "grid size-9 shrink-0 place-items-center rounded-full border-[1.5px]",
                        on ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink",
                      )}
                    >
                      <Icon className="size-4" />
                    </span>
                    <span className="grid leading-tight">
                      <b className="text-[14px] font-semibold text-ink">{t.label}</b>
                      <span className="mt-0.5 text-[12px] text-fg-2">{t.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <FormSection title="Qual é o desconto?" description="Escolha o tipo e o valor.">
          <input type="hidden" name="discountType" value={type} />
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4" role="radiogroup" aria-label="Tipo de desconto">
            {TYPES.map((t) => {
              const on = type === t.value;
              const Icon = couponTypeIcon(t.value);
              return (
                <button
                  key={t.value}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    if (t.value !== type) {
                      setValue("");
                      follow({ discountType: t.value, discountValue: 0 });
                    }
                    setType(t.value);
                  }}
                  className={cn(
                    "relative grid content-start justify-items-start gap-1 rounded-[20px] border-[1.5px] p-3.5 text-left transition-colors",
                    on ? "border-ink" : "border-line-2 hover:border-fg-3",
                  )}
                >
                  <span
                    className={cn(
                      "mb-1.5 grid size-10 place-items-center rounded-full border-[1.5px]",
                      on ? "border-ink text-ink" : "border-line-2 text-fg-2",
                    )}
                  >
                    <Icon className="size-[18px]" />
                  </span>
                  <span className="text-[14.5px] font-semibold leading-tight text-ink">{t.label}</span>
                  <span className="text-[12px] text-fg-2">{t.hint}</span>
                  <span
                    aria-hidden
                    className={cn(
                      "absolute right-3 top-3 size-5 rounded-full border-2 transition-colors",
                      on ? "border-ink bg-ink shadow-[inset_0_0_0_3px_white]" : "border-line-2 bg-card",
                    )}
                  />
                </button>
              );
            })}
          </div>
          {err("discountType") && <p className="text-xs text-danger">{err("discountType")?.[0]}</p>}
          {idle && (
            <p role="status" className="rounded-[16px] bg-amber-soft px-3.5 py-2.5 text-[13px] leading-snug text-amber-deep">
              {COUPON_IDLE[idle].form}
            </p>
          )}
          <div className="mt-1 grid items-start gap-4 sm:grid-cols-2">
            {type === "PERCENT" && (
              <Field label="Porcentagem de desconto" htmlFor="discountValue" error={err("discountValue")}>
                <div className="relative">
                  <Input
                    id="discountValue"
                    name="discountValue"
                    inputMode="numeric"
                    value={value}
                    onChange={(e) => {
                      const v = e.target.value.replace(/\D/g, "").slice(0, 3);
                      follow({ discountValue: numericValue(type, v) });
                      setValue(v);
                    }}
                    placeholder="10"
                    className="pr-9"
                  />
                  <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-fg-3">%</span>
                </div>
              </Field>
            )}
            {type === "FIXED" && (
              <Field label="Valor do desconto" htmlFor="discountValue" error={err("discountValue")}>
                <MoneyInput
                  id="discountValue"
                  name="discountValue"
                  value={value}
                  onChange={(e) => {
                    follow({ discountValue: numericValue(type, e.target.value) });
                    setValue(e.target.value);
                  }}
                />
              </Field>
            )}
            <Field
              label="Pedido mínimo (opcional)"
              htmlFor="minOrder"
              error={err("minOrder")}
              hint={minCents > 0 ? `Vale para pedidos a partir de ${money(minCents)}.` : "Em branco = vale para qualquer pedido."}
            >
              <MoneyInput
                id="minOrder"
                name="minOrder"
                value={minOrder}
                onChange={(e) => {
                  follow({ minOrder: parseMoney(e.target.value) || null });
                  setMinOrder(e.target.value);
                }}
              />
            </Field>
          </div>
        </FormSection>

        <FormSection
          title="Como o cliente vê"
          description="O código é o que o cliente copia e mostra no balcão ou manda no WhatsApp. O desconto vale para o pedido todo: não prometa no título desconto num item só (ex.: “na marmitex”)."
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
            <Field label="Título" htmlFor="title" error={err("title")} hint={warning ? <span className="text-amber-deep">{warning}</span> : `${title.length}/60`}>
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

        <FormSection title="Validade e limite" description="Quando o cupom vale e quantos você quer liberar.">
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
              // o dia do início conta: "1 semana" de segunda termina no domingo (7 dias, não 8)
              const target = d.days ? addDays(startsAt, d.days - 1) : "";
              const waiting = d.days > 0 && !target;
              const on = !waiting && endsAt === target;
              return (
                <button
                  key={d.label}
                  type="button"
                  onClick={() => setEndsAt(target)}
                  disabled={waiting}
                  aria-pressed={on}
                  className={cn(
                    "h-9 rounded-full px-3.5 text-[13px] font-semibold transition-colors disabled:pointer-events-none disabled:opacity-45",
                    on ? "bg-ink text-on-ink" : "border-[1.5px] border-line-2 text-fg-2 hover:border-ink hover:text-ink",
                  )}
                >
                  {d.label}
                </button>
              );
            })}
          </div>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            <Field label="Quantidade (opcional)" htmlFor="maxUses" error={err("maxUses")} hint="Quantos pedidos podem usar o cupom. Esgotou, ele sai do app. Em branco = sem limite.">
              <Input id="maxUses" name="maxUses" inputMode="numeric" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} placeholder="Sem limite" />
            </Field>
            <OptionCard
              name="active"
              checked={active}
              onChange={setActive}
              icon={<Power />}
              title="Cupom ligado"
              text="Desmarque para pausar sem apagar."
            />
            <OptionCard
              name="oncePerCustomer"
              checked={oncePerCustomer || firstOrderOnly}
              onChange={(v) => {
                setOncePerCustomer(v);
                // primeiro pedido só faz sentido com conta e uma vez por cliente
                if (!v) changeFirstOrder(false);
              }}
              icon={<UserCheck />}
              title="Uma vez por cliente"
              text="Só clientes com conta usam, e cada um usa uma vez. Desmarque para valer também sem conta."
            />
            <OptionCard
              name="firstOrderOnly"
              checked={firstOrderOnly}
              onChange={(v) => {
                changeFirstOrder(v);
                if (v) setOncePerCustomer(true);
              }}
              icon={<Sparkles />}
              title="Só no primeiro pedido"
              text="Cupom de boas-vindas: vale para quem ainda não comprou na sua loja. Quem já é cliente não vê nem usa."
            />
          </div>
        </FormSection>
      </div>

      <div data-save-bar className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center gap-2 rounded-[20px] bg-card p-2.5 shadow-pop lg:order-3 lg:col-span-2 lg:bottom-4">
        {state?.message && (
          <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
            <FormMessage state={state} />
          </div>
        )}
        {!state?.message && <p className="hidden flex-1 px-2 text-[13px] text-fg-3 sm:block">Confira a prévia e salve.</p>}
        {deleteAction && (
          <ActionButton
            action={deleteAction}
            confirm={adTitles.length > 0 ? deleteInAdsText(adTitles) : "Excluir este cupom? Esta ação não pode ser desfeita."}
            variant="danger"
            size="lg"
          >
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

const numericValue = (type: string, text: string) => (type === "FIXED" ? parseMoney(text) : Number.parseInt(text || "0", 10)) || 0;

function valueInput(type: string, value: number) {
  if (type === "FIXED") return centsToInput(value);
  if (type === "PERCENT") return value ? String(value) : "";
  return "";
}

function MiniStat({ value, label }: { value: string; label: string }) {
  return (
    <div className="min-w-0 rounded-[24px] bg-card p-4 shadow-float">
      <p className="truncate text-[12.5px] font-medium text-fg-2">{label}</p>
      <b className="mt-1.5 block truncate text-[22px] font-bold leading-none tracking-[-0.02em] text-ink">{value}</b>
    </div>
  );
}
