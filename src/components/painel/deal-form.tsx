"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Clock, Plus, Search, Trash2 } from "lucide-react";
import { ItemArt } from "@/components/site/item-art";
import { glue } from "@/components/site/store/deal-view";
import { ButtonLink } from "@/components/ui/button";
import { DraftNotice } from "@/components/ui/draft-notice";
import { Field, Input, Switch, Textarea } from "@/components/ui/field";
import { GlassTabs } from "@/components/ui/glass";
import { ImageInput } from "@/components/ui/image-input";
import { FormMessage } from "@/components/ui/misc";
import { useFormDraft } from "@/components/ui/use-draft";
import { addDays } from "@/lib/calendar-grid";
import { DEAL_QTY_MAX, dealRule, dealWhen, type Deal } from "@/lib/deal";
import { centsToInput, money } from "@/lib/format";
import { cn, normalize } from "@/lib/utils";
import type { ActionState } from "./action-state";
import { Box } from "./addons/items-sheet";
import { ActionButton } from "./confirm-button";
import { DEAL_TEXT_MAX, DEAL_TITLE_MAX, dealClosed, dealExample, dealWarning, joining, readDiscount, realDay, type DealItem } from "./deal-utils";
import { FormSection, MoneyInput, PendingButton, useActionForm, useHiddenInputValue } from "./fields";
import { Stepper } from "./lessons/stepper";

export type DealFormItem = DealItem & { imageUrl: string | null; emoji: string };

/** segunda primeiro, como no horário da loja */
const WEEK: [number, string, string][] = [
  [1, "Seg", "Segunda"],
  [2, "Ter", "Terça"],
  [3, "Qua", "Quarta"],
  [4, "Qui", "Quinta"],
  [5, "Sex", "Sexta"],
  [6, "Sáb", "Sábado"],
  [0, "Dom", "Domingo"],
];

type Values = {
  title: string;
  description: string;
  when: string;
  days: number[];
  day: string;
  timed: boolean;
  from: string;
  to: string;
  scope: string;
  sections: string[];
  productIds: string[];
  minQty: number;
  each: boolean;
  type: string;
  value: string;
};

const EMPTY: Values = { title: "", description: "", when: "WEEK", days: [], day: "", timed: false, from: "18:00", to: "22:00", scope: "ALL", sections: [], productIds: [], minQty: 1, each: false, type: "FIXED", value: "" };

/** O que está salvo, do jeito que os campos mostram. Seção ou item que não existe mais fica de fora */
function valuesOf(d: Deal | null, names: string[], items: readonly DealFormItem[]): Values {
  if (!d) return EMPTY;
  const timed = d.from !== d.to;
  return {
    title: d.title,
    description: d.description,
    when: d.days.length ? "WEEK" : "DAY",
    days: d.days,
    day: d.startDay ?? "",
    timed,
    from: timed ? d.from : EMPTY.from,
    to: timed ? d.to : EMPTY.to,
    scope: d.productIds.length ? "ITEMS" : d.sections.length ? "SECTIONS" : "ALL",
    sections: names.filter((n) => d.sections.some((s) => normalize(s.trim()) === normalize(n))),
    productIds: d.productIds.filter((id) => items.some((i) => i.id === id)),
    minQty: d.minQty,
    each: d.each,
    type: d.discountType,
    value: d.discountType === "PERCENT" ? String(d.discountValue) : centsToInput(d.discountValue),
  };
}

const chip = (on: boolean) =>
  cn("h-11 rounded-full border-[1.5px] text-[14px] font-semibold transition-colors", on ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink");

const Wrong = ({ text }: { text?: string[] }) => (text?.length ? <p className="text-[13px] leading-snug text-danger">{text[0]}</p> : null);
const Alert = ({ children }: { children: string }) => (
  <p role="status" className="rounded-[16px] bg-amber-soft px-3.5 py-2.5 text-[13px] leading-snug text-amber-deep">
    {children}
  </p>
);

export function DealForm({
  deal,
  items,
  today,
  loyalty,
  openingHours,
  action,
  deleteAction,
}: {
  /** null = promoção nova */
  deal: Deal | null;
  /** itens da loja que podem ter desconto, na ordem do cardápio */
  items: DealFormItem[];
  /** hoje no relógio da loja */
  today: string;
  /** a loja tem cartão fidelidade ligado */
  loyalty: boolean;
  openingHours: string | null;
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  deleteAction?: () => Promise<unknown>;
}) {
  const { state, pending, onSubmit, err } = useActionForm(action);
  const names = useMemo(() => [...new Set(items.map((i) => i.section).filter(Boolean))], [items]);
  const [initial] = useState(() => valuesOf(deal, names, items));
  const [v, setV] = useState(initial);
  const [noting, setNoting] = useState(Boolean(initial.description));
  const set = (next: Partial<Values>) => setV((c) => ({ ...c, ...next }));
  // rascunho: uma ligação no meio não apaga a promoção em criação
  const setters = Object.fromEntries((Object.keys(EMPTY) as (keyof Values)[]).map((k) => [k, (x: never) => set({ [k]: x })])) as { [K in keyof Values]: (x: Values[K]) => void };
  const draft = useFormDraft(`promocao:${deal?.id ?? "nova"}`, v, initial, setters, state);

  // salvar ou apagar volta para a lista sem rolar a página: sem isto o aviso fica escondido no alto
  const left = useRef(false);
  useEffect(
    () => () => {
      if (left.current) requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "instant" }));
    },
    [],
  );

  const artRef = useRef<HTMLDivElement>(null);
  const art = useHiddenInputValue(artRef, "imageUrl", deal?.imageUrl ?? "");

  const week = v.when === "WEEK";
  const fixed = v.type === "FIXED";
  const value = readDiscount(v.type, v.value) || 0;
  const tomorrow = addDays(today, 1);
  const picked = v.scope === "ALL" || (v.scope === "SECTIONS" ? v.sections.length > 0 : v.productIds.length > 0);
  // a promoção como ela vai ficar, para a frase e a conta
  const live: Deal = {
    id: "",
    title: v.title,
    description: v.description,
    imageUrl: null,
    days: week ? v.days : [],
    startDay: !week && realDay(v.day) ? v.day : null,
    endDay: !week && realDay(v.day) ? v.day : null,
    from: v.timed ? v.from : "",
    to: v.timed ? v.to : "",
    sections: v.scope === "SECTIONS" ? v.sections : [],
    productIds: v.scope === "ITEMS" ? v.productIds : [],
    minQty: v.minQty,
    each: fixed && v.each,
    discountType: fixed ? "FIXED" : "PERCENT",
    discountValue: value,
  };
  const ready = value > 0 && picked;
  const example = ready ? dealExample(live, items) : null;
  const warning = ready ? dealWarning(live, items) : null;
  const when = dealWhen(live);
  const closed = dealClosed(live, openingHours);
  const gone =
    deal && v.scope === "SECTIONS" && !v.sections.length && deal.sections.length > 0
      ? "A seção desta promoção não existe mais no cardápio. Escolha outra."
      : deal && v.scope === "ITEMS" && !v.productIds.length && deal.productIds.length > 0
        ? "Os itens desta promoção não estão mais na loja. Escolha outros."
        : null;

  return (
    <form
      onSubmit={(e) => {
        draft.clear();
        left.current = true;
        onSubmit(e);
      }}
      // os avisos aparecem todos juntos, em português, em cada campo
      noValidate
      className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start lg:gap-5"
    >
      {deal && <input type="hidden" name="id" value={deal.id} />}
      <div className="lg:col-span-2 empty:hidden">
        <DraftNotice show={draft.restored} onDiscard={draft.discard} />
      </div>

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
        <FormSection title="Arte e nome" className={CARD}>
          <div ref={artRef} className="grid gap-1.5">
            <ImageInput name="imageUrl" defaultValue={deal?.imageUrl} label="Foto ou arte pronta" whole />
            {!art && <p className="text-[13px] leading-snug text-fg-3">Opcional. Aparece inteira na página da loja, sem cortar.</p>}
            <Wrong text={err("imageUrl")} />
          </div>
          <Field label="Nome da promoção" htmlFor="title" error={err("title")}>
            <Input id="title" name="title" value={v.title} onChange={(e) => set({ title: e.target.value })} maxLength={DEAL_TITLE_MAX} placeholder="Ex.: Segunda em dobro" autoComplete="off" required className={TALL} />
          </Field>
          {noting ? (
            <Field label="Observação (opcional)" htmlFor="description" error={err("description")} hint={`${v.description.length}/${DEAL_TEXT_MAX}`}>
              <Textarea id="description" name="description" value={v.description} onChange={(e) => set({ description: e.target.value })} maxLength={DEAL_TEXT_MAX} rows={2} placeholder="Ex.: vale para qualquer sabor" />
            </Field>
          ) : (
            <button type="button" onClick={() => setNoting(true)} className="-my-1.5 inline-flex h-11 w-fit items-center gap-1.5 text-[14px] font-semibold text-fg-2 hover:text-ink">
              <Plus className="size-4" aria-hidden /> Observação
            </button>
          )}
        </FormSection>

        <FormSection title="Quando vale" className={CARD}>
          <input type="hidden" name="when" value={v.when} />
          <input type="hidden" name="days" value={v.days.join(",")} />
          <input type="hidden" name="timed" value={v.timed ? "1" : ""} />
          <GlassTabs
            kind="radio"
            fill
            label="Quando vale"
            value={v.when}
            onSelect={(when) => set({ when })}
            items={[
              { key: "WEEK", label: "Toda semana" },
              { key: "DAY", label: "Só um dia" },
            ]}
          />
          {week ? (
            <div role="group" aria-label="Dias da semana" className="grid grid-cols-4 gap-1.5 min-[400px]:grid-cols-7">
              {WEEK.map(([d, short, full]) => {
                const on = v.days.includes(d);
                return (
                  <button key={d} type="button" aria-pressed={on} aria-label={full} onClick={() => set({ days: on ? v.days.filter((x) => x !== d) : [...v.days, d].sort((a, b) => a - b) })} className={cn(chip(on), "px-0")}>
                    {short}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {[
                [today, "Hoje"],
                [tomorrow, "Amanhã"],
              ].map(([day, label]) => (
                <button key={day} type="button" aria-pressed={v.day === day} onClick={() => set({ day })} className={cn(chip(v.day === day), "px-4")}>
                  {label}
                </button>
              ))}
              <Input type="date" name="day" aria-label="Dia da promoção" value={v.day} min={today} onChange={(e) => set({ day: e.target.value })} className="min-w-[150px] flex-1" />
            </div>
          )}
          <Wrong text={err("days") ?? err("day")} />
          {closed && <Alert>{closed.text}</Alert>}
          <Switch label="Só em um horário" checked={v.timed} onChange={(e) => set({ timed: e.target.checked })} className="min-h-11 items-center! border-t border-line pt-3.5" />
          {v.timed && (
            <div className="grid grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-[14px] text-fg-2">
              das
              <Input type="time" name="from" aria-label="Começa às" value={v.from} onChange={(e) => set({ from: e.target.value })} className="px-2" />
              às
              <Input type="time" name="to" aria-label="Termina às" value={v.to} onChange={(e) => set({ to: e.target.value })} className="px-2" />
            </div>
          )}
          {v.timed && <Wrong text={err("from") ?? err("to")} />}
        </FormSection>

        <FormSection title="O que participa" className={CARD}>
          <input type="hidden" name="scope" value={v.scope} />
          <input type="hidden" name="sections" value={JSON.stringify(v.sections)} />
          <input type="hidden" name="productIds" value={JSON.stringify(v.productIds)} />
          <GlassTabs
            kind="radio"
            fill
            label="O que participa"
            value={v.scope}
            onSelect={(scope) => set({ scope })}
            items={[
              { key: "ALL", label: "Loja toda" },
              { key: "SECTIONS", label: "Uma seção" },
              // celular estreito: "Escolher itens" não cabe ao lado das outras duas
              { key: "ITEMS", label: <><span className="max-[380px]:hidden">Escolher itens</span><span className="min-[380.02px]:hidden">Itens</span></> },
            ]}
          />
          {gone && <Alert>{gone}</Alert>}
          {v.scope === "SECTIONS" &&
            (names.length ? (
              <div role="group" aria-label="Seções" className="flex flex-wrap gap-1.5">
                {names.map((s) => {
                  const on = v.sections.includes(s);
                  return (
                    <button key={s} type="button" aria-pressed={on} onClick={() => set({ sections: on ? v.sections.filter((x) => x !== s) : [...v.sections, s] })} className={cn(chip(on), "max-w-full truncate px-4")}>
                      {s}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-[14px] text-fg-2">Seu cardápio ainda não tem seções.</p>
            ))}
          {v.scope === "ITEMS" && <ItemPicker items={items} chosen={v.productIds} onChange={(productIds) => set({ productIds })} />}
          <Wrong text={err("sections") ?? err("productIds") ?? err("scope")} />
        </FormSection>

        <FormSection title="Desconto" className={CARD}>
          <input type="hidden" name="minQty" value={v.minQty} />
          <input type="hidden" name="discountType" value={v.type} />
          <input type="hidden" name="each" value={fixed && v.each ? "1" : ""} />
          <div className="flex items-center justify-between gap-3">
            <span className="text-[15px] font-medium text-ink">A partir de</span>
            <Stepper label="itens na sacola" text={`${v.minQty} ${v.minQty === 1 ? "item" : "itens"}`} less={v.minQty > 1 ? () => set({ minQty: v.minQty - 1 }) : null} more={v.minQty < DEAL_QTY_MAX ? () => set({ minQty: v.minQty + 1 }) : null} />
          </div>
          <Wrong text={err("minQty")} />
          <div className="flex items-center gap-2.5 border-t border-line pt-4">
            <GlassTabs
              kind="radio"
              label="Tipo de desconto"
              value={v.type}
              onSelect={(type) => type !== v.type && set({ type, value: "" })}
              className="shrink-0"
              items={[
                { key: "FIXED", label: "R$" },
                { key: "PERCENT", label: "%" },
              ]}
            />
            {fixed ? (
              <MoneyInput id="discountValue" name="discountValue" aria-label="Desconto em reais" aria-invalid={Boolean(err("discountValue"))} placeholder="5,00" value={v.value} onChange={(e) => set({ value: e.target.value })} className="min-w-0 flex-1" />
            ) : (
              <span className="relative min-w-0 flex-1">
                <Input id="discountValue" name="discountValue" inputMode="numeric" aria-label="Desconto em porcentagem" aria-invalid={Boolean(err("discountValue"))} placeholder="10" value={v.value} onChange={(e) => set({ value: e.target.value.replace(/\D/g, "").slice(0, 3) })} className="pr-9" />
                <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-fg-3">%</span>
              </span>
            )}
          </div>
          <Wrong text={err("discountValue") ?? err("discountType")} />
          {fixed && (
            <GlassTabs
              kind="radio"
              fill
              label="Quantas vezes o desconto entra"
              value={v.each ? "EACH" : "ONCE"}
              onSelect={(k) => set({ each: k === "EACH" })}
              items={[
                { key: "ONCE", label: "Uma vez por pedido" },
                { key: "EACH", label: v.minQty === 1 ? "Em cada item" : `A cada ${v.minQty} itens` },
              ]}
            />
          )}
          {warning && <Alert>{warning}</Alert>}
        </FormSection>
      </div>

      <aside aria-label="Resumo" className="min-w-0 rounded-[28px] bg-card p-5 shadow-float lg:sticky lg:top-6">
        <p className="text-[13px] font-medium text-fg-3">O cliente lê assim</p>
        <h2 className={cn("mt-2 text-[20px] font-bold leading-tight tracking-[-0.02em] [overflow-wrap:anywhere]", v.title.trim() ? "text-ink" : "text-fg-3")}>{v.title.trim() || "Nome da promoção"}</h2>
        <p aria-live="polite" className={cn("mt-1 text-[16px] font-semibold leading-snug [overflow-wrap:anywhere]", ready ? "text-coral" : "text-fg-3")}>
          {ready ? glue(dealRule(live)) : "Escolha os itens e o desconto"}
        </p>
        {when && (
          <p className="mt-2 flex items-start gap-1.5 text-[14px] leading-snug text-fg-2">
            {v.timed ? <Clock className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CalendarDays className="mt-0.5 size-4 shrink-0" aria-hidden />}
            {when}
          </p>
        )}
        {example && <p className="mt-3.5 rounded-[14px] bg-sunken px-3.5 py-2.5 text-[14px] leading-snug text-ink">{example}</p>}
        <p className="mt-3.5 text-[13px] leading-snug text-fg-2">
          Entra sozinho na sacola. Não soma com cupom: vale o maior desconto.{loyalty && " Com o prêmio do cartão fidelidade, vale só o prêmio."}
        </p>
      </aside>

      <div data-save-bar className="sticky bottom-[calc(72px+env(safe-area-inset-bottom))] z-20 flex flex-wrap items-center gap-2 rounded-[20px] bg-card p-2.5 shadow-pop lg:col-span-2 lg:bottom-4">
        {state?.message ? (
          <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
            <FormMessage state={state} />
          </div>
        ) : (
          <span className="flex-1 max-sm:hidden" />
        )}
        {deleteAction && (
          <ActionButton
            action={() => {
              left.current = true;
              return deleteAction();
            }}
            confirm="Apagar esta promoção? Os pedidos já feitos não mudam."
            variant="danger"
            size="lg"
          >
            <Trash2 className="size-4" /> Apagar
          </ActionButton>
        )}
        <ButtonLink href="/painel/promocoes" variant="ghost" size="lg" className="max-sm:hidden">
          Cancelar
        </ButtonLink>
        <PendingButton pending={pending} size="lg" pendingText="Salvando…" className="flex-1 sm:flex-none">
          {deal ? "Salvar" : "Criar promoção"}
        </PendingButton>
      </div>
    </form>
  );
}

const CARD = "grid-cols-[minmax(0,1fr)] max-sm:p-4!";
const TALL = "h-12!";

/** Lista da loja com busca; o que já estava escolhido vem primeiro */
function ItemPicker({ items, chosen, onChange }: { items: DealFormItem[]; chosen: string[]; onChange: (ids: string[]) => void }) {
  const [q, setQ] = useState("");
  // a ordem é a de quando a lista abriu: marcar não faz o item pular de lugar
  const [first] = useState(() => new Set(chosen));
  const nq = normalize(q.trim());
  const shown = items.filter((p) => !nq || normalize(`${p.name} ${p.section}`).includes(nq)).sort((a, b) => Number(first.has(b.id)) - Number(first.has(a.id)));
  if (!items.length) return <p className="text-[14px] text-fg-2">Sua loja ainda não tem item com preço.</p>;
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2.5">
      {items.length > 8 && (
        <label className="flex h-12 items-center gap-2.5 rounded-full bg-sunken px-4 focus-within:ring-[1.5px] focus-within:ring-ink">
          <Search className="size-[18px] shrink-0 text-fg-3" aria-hidden />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.preventDefault()} placeholder="Buscar item ou seção" aria-label="Buscar item ou seção" className="min-w-0 flex-1 bg-transparent text-[16px] text-ink outline-none placeholder:text-fg-3" />
        </label>
      )}
      <ul className="-mx-1 max-h-[336px] divide-y divide-line overflow-y-auto px-1">
        {shown.map((p) => {
          const on = chosen.includes(p.id);
          return (
            <li key={p.id}>
              <label className="flex min-h-[56px] cursor-pointer items-center gap-3 py-2">
                <input type="checkbox" checked={on} onChange={() => onChange(on ? chosen.filter((id) => id !== p.id) : [...chosen, p.id])} className="peer sr-only" />
                <Box on={on} />
                <ItemArt name="" imageUrl={p.imageUrl} emoji={p.emoji} rounded="rounded-[10px]" className="size-10 shrink-0" sizes="40px" />
                <span className="min-w-0 flex-1 leading-tight">
                  <span className="line-clamp-2 text-[15px] font-medium text-ink">{p.name}</span>
                  <span className="block truncate text-[13px] text-fg-2">{p.section}</span>
                </span>
                <span className="shrink-0 text-[14px] tabular-nums text-fg-2">{money(p.price)}</span>
              </label>
            </li>
          );
        })}
        {!shown.length && <li className="py-4 text-[14px] text-fg-2">Nenhum item com “{q.trim()}”.</li>}
      </ul>
      <p aria-live="polite" className="text-[13px] font-medium text-fg-2">
        {chosen.length ? `${joining({ sections: [], productIds: chosen }, items).length} de ${items.length} escolhidos` : "Nenhum escolhido"}
      </p>
    </div>
  );
}
