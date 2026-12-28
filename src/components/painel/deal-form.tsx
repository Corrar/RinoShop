"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Clock, Plus, ScanText, Search, Trash2 } from "lucide-react";
import { ItemArt } from "@/components/site/item-art";
import { glue } from "@/components/site/store/deal-view";
import { ButtonLink } from "@/components/ui/button";
import { DraftNotice } from "@/components/ui/draft-notice";
import { Field, Input, Switch, Textarea } from "@/components/ui/field";
import { GlassTabs } from "@/components/ui/glass";
import { ImageInput, type ImageInputHandle } from "@/components/ui/image-input";
import { FormMessage } from "@/components/ui/misc";
import { useFormDraft } from "@/components/ui/use-draft";
import { addDays } from "@/lib/calendar-grid";
import { dealNote, dealRule, dealWhen, type Deal } from "@/lib/deal";
import { money } from "@/lib/format";
import { cn, normalize } from "@/lib/utils";
import { catalogWord, type StoreKind } from "@/lib/verticals";
import type { ActionState } from "./action-state";
import { Box } from "./addons/items-sheet";
import { ActionButton } from "./confirm-button";
import type { CouponIdle } from "./coupon-utils";
import { ADD, Alert, DealDiscount, Wrong, chip } from "./deal-discount";
import { DealFilled, DealReadBox, type DealReadHandle, type Reading } from "./deal-read-box";
import { DEAL_TEXT_MAX, DEAL_TITLE_MAX, dealClosed, dealExample, dealWarning, joining, type DealItem } from "./deal-utils";
import { EMPTY_DEAL, applyReading, dealOf, dealReady, openAsks, settled, valuesOf, type DealFill, type DealQuestion, type DealValues } from "./deal-values";
import { FormSection, PendingButton, useActionForm, useHiddenInputValue } from "./fields";

/** Valores para abrir a promoção nova já preenchida (sugestão pronta ou leitura da arte) */
export type { DealFill } from "./deal-values";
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

/** O preenchimento automático que está na tela: o que mostrar e para onde o desfazer volta */
type Filled = { from: "read" | "idea"; found: string[]; asks: DealQuestion[]; changed: boolean; before: { v: DealValues; /** null = a imagem não mudou */ art: string | null } };

export function DealForm({
  deal,
  items,
  today,
  loyalty,
  openingHours,
  kind,
  fee,
  idle,
  reads = false,
  fill,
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
  kind: StoreKind;
  /** uma taxa de entrega que a loja cobra, em centavos, para o exemplo da entrega grátis (null = não há) */
  fee: number | null;
  /** por que a entrega grátis não serve nesta loja (freeDeliveryIdle) */
  idle: CouponIdle | null;
  /** a leitura da arte ou da frase está ligada (dealReadEnabled); só na promoção nova */
  reads?: boolean;
  /** abre preenchida com a sugestão escolhida */
  fill?: Partial<DealFill> | null;
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  deleteAction?: () => Promise<unknown>;
}) {
  const { state, pending, onSubmit, err: refused } = useActionForm(action);
  // mexeu no campo recusado: o aviso vermelho sai, sem esperar o próximo envio
  const [touched, setTouched] = useState<{ on: ActionState; fields: string[] }>({ on: null, fields: [] });
  const err = (k: string) => (touched.on === state && touched.fields.includes(k) ? undefined : refused(k));
  const names = useMemo(() => [...new Set(items.map((i) => i.section).filter(Boolean))], [items]);
  const [initial] = useState(() => (!deal && fill ? applyReading(EMPTY_DEAL, fill, [], names, items) : valuesOf(deal, names, items)));
  const [v, setV] = useState(initial);
  const [noting, setNoting] = useState(false);
  const [showArt, setShowArt] = useState(false);
  const [filled, setFilled] = useState<Filled | null>(() => (!deal && fill ? { from: "idea", found: [], asks: [], changed: false, before: { v: EMPTY_DEAL, art: null } } : null));
  const set = (next: Partial<DealValues>) => {
    setV((c) => ({ ...c, ...next }));
    if (state?.errors) setTouched({ on: state, fields: [...(touched.on === state ? touched.fields : []), ...Object.keys(next).flatMap((k) => ERRORS[k as keyof DealValues] ?? [k])] });
    if (filled?.asks.length) setFilled({ ...filled, asks: openAsks(filled.asks, next, { ...v, ...next }) });
  };

  const artRef = useRef<HTMLDivElement>(null);
  const image = useRef<ImageInputHandle>(null);
  const reader = useRef<DealReadHandle>(null);
  const readerRef = useRef<HTMLDivElement>(null);
  const saved = deal?.imageUrl ?? "";
  const art = useHiddenInputValue(artRef, "imageUrl", saved);

  // rascunho: uma ligação no meio não apaga a promoção em criação (nem a arte que já subiu)
  const setters = {
    ...(Object.fromEntries((Object.keys(EMPTY_DEAL) as (keyof DealValues)[]).map((k) => [k, (x: never) => set({ [k]: x })])) as { [K in keyof DealValues]: (x: DealValues[K]) => void }),
    imageUrl: (url: string) => image.current?.set(url),
  };
  const [draftKey] = useState(`promocao:${deal?.id ?? (fill ? "sugestao" : "nova")}`);
  const draft = useFormDraft(draftKey, { ...v, imageUrl: art }, { ...initial, imageUrl: saved }, setters, state);

  /* a leitura termina bem depois do toque: precisa da tela como está agora, não como estava */
  const now = useRef({ v, art });
  useEffect(() => {
    now.current = { v, art };
  });
  const [reading, setReading] = useState(false);
  /** a imagem que estava aqui antes da arte enviada para ler */
  const artBefore = useRef("");
  const onArt = (file: File) => {
    artBefore.current = now.current.art;
    setShowArt(true);
    image.current?.send(file);
  };
  const onRead = (r: Reading, sent: boolean) => {
    const before = now.current.v;
    const next = applyReading(before, r.fill, r.asks.map((a) => a.field), names, items);
    const changed = (Object.keys(before) as (keyof DealValues)[]).some((k) => JSON.stringify(before[k]) !== JSON.stringify(initial[k]) && JSON.stringify(next[k]) !== JSON.stringify(before[k]));
    setV(next);
    setFilled({ from: "read", found: r.found, asks: r.asks, changed, before: { v: before, art: sent ? artBefore.current : null } });
  };
  const undo = () => {
    if (!filled) return;
    setV(filled.before.v);
    if (filled.before.art !== null) image.current?.set(filled.before.art);
    setNoting(false);
    setShowArt(false);
    setFilled(null);
  };
  /** leva a tela à pergunta, que fica logo acima do campo */
  const goTo = (field: DealQuestion["field"]) => {
    // sem o tipo escolhido, a quantidade ainda não está na tela: ele vem antes
    const el = document.getElementById(askId(field)) ?? document.getElementById(askId("discount"));
    el?.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    el?.focus({ preventScroll: true });
  };
  const question = (field: DealQuestion["field"]) => {
    const ask = filled?.asks.find((a) => a.field === field);
    return ask && filled ? <Question ask={ask} onOk={settled(field, v) ? () => setFilled({ ...filled, asks: filled.asks.filter((a) => a !== ask) }) : null} /> : null;
  };

  // salvar ou apagar volta para a lista sem rolar a página: sem isto o aviso fica escondido no alto
  const left = useRef(false);
  useEffect(
    () => () => {
      if (left.current) requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: "instant" }));
    },
    [],
  );

  /** a arte é pedida no alto, para ler: aqui fica só um botão discreto, senão a tela pede a mesma coisa duas vezes */
  const noArt = reads && !deal && !art && !showArt;
  /** perguntas de campo ainda sem resposta */
  const missing = filled?.asks.filter((a) => !settled(a.field, v)).length ?? 0;
  const week = v.when === "WEEK";
  const tomorrow = addDays(today, 1);
  const live = dealOf(v);
  const ready = dealReady(v);
  const example = ready ? dealExample(live, items, { fee }) : null;
  const note = ready ? dealNote(live) : null;
  // loja que não entrega: o aviso não espera o resto do formulário
  const warning = ready || v.type === "DELIVERY" ? dealWarning(live, items, { idle }) : null;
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
      {filled && (
        <div className="lg:col-span-2">
          <DealFilled
            // sugestão: as mesmas etiquetas da leitura dizem o que veio preenchido
            title={filled.from === "idea" ? "Sugestão pronta" : missing ? "Preenchi o que entendi" : "Preenchi para você"}
            found={filled.from === "idea" ? [dealWhen(dealOf(initial)), glue(dealRule(dealOf(initial), kind))].filter(Boolean) : filled.found.map(glue)}
            asks={filled.asks}
            missing={missing}
            changed={filled.changed}
            onGo={goTo}
            onUndo={undo}
            undo={filled.from === "idea" ? "Começar do zero" : "Desfazer"}
            onMore={reads && filled.from === "read" ? () => setFilled(null) : undefined}
          />
        </div>
      )}
      {reads && !deal && (
        // continua montado por baixo do resumo: ao desfazer, a frase escrita ainda está lá
        <div ref={readerRef} hidden={Boolean(filled)} className="scroll-mt-24 lg:col-span-2">
          <DealReadBox handle={reader} example={exampleOf(names, kind)} menu={catalogWord(kind)} onArt={onArt} onRead={onRead} onBusy={setReading} />
        </div>
      )}

      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4">
        <FormSection title="Arte e nome" className={CARD}>
          <div ref={artRef} className="grid gap-1.5">
            <ImageInput name="imageUrl" defaultValue={deal?.imageUrl} label="Foto ou arte pronta" whole handle={image} className={cn("[&_img]:max-h-[184px]!", noArt && "hidden")} />
            {noArt && (
              <button
                type="button"
                onClick={() => {
                  setShowArt(true);
                  image.current?.open();
                }}
                className={ADD}
              >
                <Plus className="size-4" aria-hidden /> Foto ou arte
              </button>
            )}
            {reads && !deal && art && !filled && !reading && (
              // pôs a arte aqui embaixo, ou a leitura dela parou no meio
              <button
                type="button"
                onClick={() => {
                  reader.current?.readArt(art);
                  readerRef.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
                }}
                className="inline-flex h-11 items-center gap-2 justify-self-start rounded-full bg-ink px-5 text-[14px] font-semibold text-on-ink"
              >
                <ScanText className="size-[18px]" aria-hidden /> Preencher com esta arte
              </button>
            )}
            {!art && !noArt && <p className="text-[13px] leading-snug text-fg-3">Opcional. Aparece inteira na página da loja, sem cortar.</p>}
            <Wrong text={err("imageUrl")} />
          </div>
          {question("title")}
          <Field label="Nome da promoção" htmlFor="title" error={err("title")}>
            <Input id="title" name="title" value={v.title} onChange={(e) => set({ title: e.target.value })} maxLength={DEAL_TITLE_MAX} placeholder="Ex.: Segunda em dobro" autoComplete="off" required className={TALL} />
          </Field>
          {noting || v.description || err("description") ? (
            <Field label="Observação (opcional)" htmlFor="description" error={err("description")} hint={`${v.description.length}/${DEAL_TEXT_MAX}`}>
              <Textarea id="description" name="description" value={v.description} onChange={(e) => (setNoting(true), set({ description: e.target.value }))} maxLength={DEAL_TEXT_MAX} rows={2} placeholder="Ex.: vale para qualquer sabor" />
            </Field>
          ) : (
            <button type="button" onClick={() => setNoting(true)} className={ADD}>
              <Plus className="size-4" aria-hidden /> Observação
            </button>
          )}
        </FormSection>

        <FormSection title="Quando vale" className={CARD}>
          <input type="hidden" name="when" value={v.when} />
          <input type="hidden" name="days" value={v.days.join(",")} />
          <input type="hidden" name="timed" value={v.timed ? "1" : ""} />
          {question("days")}
          <GlassTabs
            kind="radio"
            fill
            label="Quando vale"
            value={v.when}
            onSelect={(when) => set({ when: when as DealValues["when"] })}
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
          {question("time")}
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
          {question("scope")}
          <GlassTabs
            kind="radio"
            fill
            label="O que participa"
            value={v.scope || null}
            onSelect={(scope) => set({ scope: scope as DealValues["scope"] })}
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
          <DealDiscount v={v} set={set} err={err} kind={kind} question={question("discount")} askQty={question("minQty")} />
          {warning && <Alert>{warning}</Alert>}
        </FormSection>
      </div>

      <aside aria-label="Resumo" className="min-w-0 rounded-[28px] bg-card p-5 shadow-float lg:sticky lg:top-6">
        <p className="text-[13px] font-medium text-fg-3">O cliente lê assim</p>
        <h2 className={cn("mt-2 text-[20px] font-bold leading-tight tracking-[-0.02em] [overflow-wrap:anywhere]", v.title.trim() ? "text-ink" : "text-fg-3")}>{v.title.trim() || "Nome da promoção"}</h2>
        <p aria-live="polite" className={cn("mt-1 text-[16px] font-semibold leading-snug [overflow-wrap:anywhere]", ready ? "text-coral" : "text-fg-3")}>
          {ready ? glue(dealRule(live, kind)) : settled("scope", v) ? "Escolha o desconto" : "Escolha o que participa"}
        </p>
        {when && (
          <p className="mt-2 flex items-start gap-1.5 text-[14px] leading-snug text-fg-2">
            {v.timed ? <Clock className="mt-0.5 size-4 shrink-0" aria-hidden /> : <CalendarDays className="mt-0.5 size-4 shrink-0" aria-hidden />}
            {when}
          </p>
        )}
        {note && <p className="mt-2 text-[13px] leading-snug text-fg-2">{note}</p>}
        {example && <p className="mt-3.5 rounded-[14px] bg-sunken px-3.5 py-2.5 text-[14px] leading-snug text-ink">{example}</p>}
        <p className="mt-3.5 text-[13px] leading-snug text-fg-2">
          Entra sozinho na sacola. Cada pedido leva uma promoção só, sem somar com outra nem com cupom: vale o maior desconto.{loyalty && " Com o prêmio do cartão fidelidade, vale só o prêmio."}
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

/** Os avisos que cada campo responde, quando o nome no servidor é outro */
const [DAYS, HOURS, SCOPE] = [["days", "day"], ["from", "to"], ["scope", "sections", "productIds"]];
const ERRORS: Partial<Record<keyof DealValues, string[]>> = {
  when: DAYS, days: DAYS, day: DAYS, timed: [...HOURS, "day"], from: [...HOURS, "day"], to: HOURS, scope: SCOPE, sections: SCOPE, productIds: SCOPE,
  type: ["discountType", "discountValue", "minQty", "payQty"], value: ["discountValue"], minQty: ["minQty", "payQty", "discountValue"], payQty: ["payQty"],
};

const askId = (field: DealQuestion["field"]) => `pergunta-${field}`;
/** A pergunta da leitura, logo acima do campo. `onOk`: o campo já tem resposta, e ela só pede uma olhada */
function Question({ ask, onOk }: { ask: DealQuestion; onOk: (() => void) | null }) {
  return (
    <div id={askId(ask.field)} tabIndex={-1} className="flex items-center gap-3 rounded-[16px] bg-amber-soft px-3.5 py-1 text-amber-deep outline-none focus:ring-2 focus:ring-amber-deep/40 has-[button]:pr-1">
      <p className="min-w-0 flex-1 py-1.5 text-[14px] font-medium leading-snug [overflow-wrap:anywhere]">{ask.text}</p>
      {onOk && (
        <button type="button" onClick={onOk} className="inline-flex h-11 shrink-0 items-center rounded-full bg-card px-4 text-[14px] font-semibold text-ink">
          Está certo
        </button>
      )}
    </div>
  );
}

/** O exemplo da frase usa uma seção da própria loja; nome comprido não cabe no campo */
function exampleOf(names: string[], kind: StoreKind): string {
  const name = names.find((n) => n.length <= 18);
  const rule = kind === "service" ? "20% de desconto" : "leve 3 pague 2";
  return `Ex.: toda sexta ${rule} ${name ? `em ${name}` : "na loja toda"}`;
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
