"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays, Clock, Plus, ScanText, Trash2 } from "lucide-react";
import { glue } from "@/components/site/store/deal-view";
import { ButtonLink } from "@/components/ui/button";
import { DraftNotice } from "@/components/ui/draft-notice";
import { Field, Input, Switch, Textarea } from "@/components/ui/field";
import { GlassTabs } from "@/components/ui/glass";
import { ImageInput, type ImageInputHandle } from "@/components/ui/image-input";
import { FormMessage } from "@/components/ui/misc";
import { useFormDraft } from "@/components/ui/use-draft";
import { addDays } from "@/lib/calendar-grid";
import type { PaymentMethod } from "@/lib/cart";
import { dealNames, dealNote, dealRule, dealWhen, type Deal } from "@/lib/deal";
import { cn } from "@/lib/utils";
import { catalogWord, type StoreKind } from "@/lib/verticals";
import type { ActionState } from "./action-state";
import { ActionButton } from "./confirm-button";
import type { CouponIdle } from "./coupon-utils";
import { ADD, Alert, BuyQty, DealDiscount, DealGet, DealMore, Wrong, chip } from "./deal-discount";
import { PartPicker, type DealFormItem } from "./deal-picker";
import { DealFilled, DealReadBox, type DealReadHandle, type Reading } from "./deal-read-box";
import { DEAL_TEXT_MAX, DEAL_TITLE_MAX, dealClosed, dealExample, dealWarning } from "./deal-utils";
import { nextStep, shapeOf } from "./deal-shapes";
import { DealTypePicker } from "./deal-type";
import { EMPTY_DEAL, applyReading, dealOf, dealReady, openAsks, settled, valuesOf, type DealFill, type DealQuestion, type DealValues } from "./deal-values";
import { FormSection, PendingButton, useActionForm, useHiddenInputValue } from "./fields";
import { OpenedMark } from "./opened-mark";

/** Valores para abrir a promoção nova já preenchida (sugestão pronta ou leitura da arte) */
export type { DealFill } from "./deal-values";
export type { DealFormItem } from "./deal-picker";

/** Promoção nova: nenhum tipo vem marcado, a loja vê todos os cartões */
const NEW_DEAL: DealValues = { ...EMPTY_DEAL, type: "" };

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
  opened,
  items,
  today,
  loyalty,
  openingHours,
  kind,
  fee,
  idle,
  payments,
  delivery,
  pickup,
  reads = false,
  fill,
  action,
  deleteAction,
}: {
  /** null = promoção nova */
  deal: Deal | null;
  /** promoção salva: como ela estava quando a tela abriu (openedMark) */
  opened?: string;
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
  /** o que a loja aceita e como ela entrega: só isso vira condição da promoção */
  payments: PaymentMethod[];
  delivery: boolean;
  pickup: boolean;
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
  const byId = useMemo(() => dealNames(items), [items]);
  const [initial] = useState(() => (deal ? valuesOf(deal, names, items) : fill ? applyReading(NEW_DEAL, fill, [], names, items) : NEW_DEAL));
  const [v, setV] = useState(initial);
  const [noting, setNoting] = useState(false);
  const [showArt, setShowArt] = useState(false);
  const [filled, setFilled] = useState<Filled | null>(() => (!deal && fill ? { from: "idea", found: [], asks: [], changed: false, before: { v: NEW_DEAL, art: null } } : null));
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
  const shape = shapeOf(v);
  const buying = shape === "BUY" || shape === "GIFT";
  /** o que estava salvo e saiu da loja */
  const lost = (scope: string, left: string[], ids: string[], had?: string[], hadIds?: string[]) =>
    scope === "SECTIONS" && !left.length && had?.length ? "A seção desta promoção não existe mais no cardápio. Escolha outra." : scope === "ITEMS" && !ids.length && hadIds?.length ? "Os itens desta promoção não estão mais na loja. Escolha outros." : null;
  const gone = lost(v.scope, v.sections, v.productIds, deal?.sections, deal?.productIds);
  const goneGet = lost(v.getScope, v.getSections, v.getProductIds, deal?.getSections, deal?.getProductIds);
  // por peso, medida ou mês não pode ser levado com desconto
  const gifts = useMemo(() => items.filter((i) => !i.loose && !i.monthly), [items]);
  const giftNames = useMemo(() => names.filter((n) => gifts.some((i) => i.section === n)), [names, gifts]);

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
      <OpenedMark value={opened} />
      <div className="lg:col-span-2 empty:hidden">
        <DraftNotice show={draft.restored} onDiscard={draft.discard} />
      </div>
      {filled && (
        <div className="lg:col-span-2">
          <DealFilled
            // sugestão: as mesmas etiquetas da leitura dizem o que veio preenchido
            title={filled.from === "idea" ? "Sugestão pronta" : missing ? "Preenchi o que entendi" : "Preenchi para você"}
            found={filled.from === "idea" ? [dealWhen(dealOf(initial)), glue(dealRule(dealOf(initial), kind, byId))].filter(Boolean) : filled.found.map(glue)}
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

        <FormSection title="Tipo de promoção" className={CARD}>
          <DealTypePicker v={v} set={set} err={err} kind={kind} question={v.type ? null : question("discount")} />
        </FormSection>

        {/* sem o tipo, só os cartões: a tela começa curta */}
        <FormSection title={buying ? "O cliente compra" : "O que participa"} hidden={!v.type && !question("scope")} className={CARD}>
          <input type="hidden" name="scope" value={v.scope} />
          <input type="hidden" name="sections" value={JSON.stringify(v.sections)} />
          <input type="hidden" name="productIds" value={JSON.stringify(v.productIds)} />
          {question("scope")}
          <PartPicker label={buying ? "O cliente compra" : "O que participa"} scopes={SCOPES} value={v} onChange={set} names={names} items={items} gone={gone} />
          <Wrong text={err("sections") ?? err("productIds") ?? err("scope")} />
          {v.type === "BUY" && <BuyQty v={v} set={set} err={err} label={buying ? "Quantos" : "Quantos pelo preço normal"} ask={question("minQty")} />}
        </FormSection>

        {v.type && (
          // outro tipo, outros campos: o que cada um lembra não passa para o seguinte
          <FormSection key={v.type} title={buying ? "E leva" : v.type === "TIERS" ? "As faixas" : v.type === "PRICE" ? "Preço" : v.type === "DELIVERY" || v.type === "PAY" ? "A regra" : "Desconto"} className={CARD}>
            {question("discount")}
            {v.type === "BUY" ? (
              <DealGet v={v} set={set} err={err}>
                {buying && (
                  <PartPicker
                    label="O cliente leva"
                    scopes={shape === "GIFT" ? GETS_FREE : GETS}
                    value={{ scope: v.getScope, sections: v.getSections, productIds: v.getProductIds }}
                    onChange={(n) => set({ ...(n.scope !== undefined && { getScope: n.scope }), ...(n.sections && { getSections: n.sections }), ...(n.productIds && { getProductIds: n.productIds }) })}
                    names={giftNames}
                    items={gifts}
                    gone={goneGet}
                  />
                )}
              </DealGet>
            ) : (
              <DealDiscount v={v} set={set} err={err} askQty={question("minQty")} />
            )}
            {warning && <Alert>{warning}</Alert>}
          </FormSection>
        )}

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

        <FormSection label="Mais opções" className={CARD}>
          <DealMore v={v} set={set} err={err} kind={kind} payments={payments} delivery={delivery} pickup={pickup} />
        </FormSection>
      </div>

      <aside aria-label="Resumo" className="min-w-0 rounded-[28px] bg-card p-5 shadow-float lg:sticky lg:top-6">
        <p className="text-[13px] font-medium text-fg-3">O cliente lê assim</p>
        <h2 className={cn("mt-2 text-[20px] font-bold leading-tight tracking-[-0.02em] [overflow-wrap:anywhere]", v.title.trim() ? "text-ink" : "text-fg-3")}>{v.title.trim() || "Nome da promoção"}</h2>
        <p aria-live="polite" className={cn("mt-1 text-[16px] font-semibold leading-snug [overflow-wrap:anywhere]", ready ? "text-coral" : "text-fg-3")}>
          {ready ? glue(dealRule(live, kind, byId)) : (nextStep(v) ?? "Complete os campos")}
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
const [DAYS, HOURS, SCOPE, GET] = [["days", "day"], ["from", "to"], ["scope", "sections", "productIds"], ["getScope", "getSections", "getProductIds"]];
const ERRORS: Partial<Record<keyof DealValues, string[]>> = {
  when: DAYS, days: DAYS, day: DAYS, timed: [...HOURS, "day"], from: [...HOURS, "day"], to: HOURS, scope: SCOPE, sections: SCOPE, productIds: SCOPE,
  type: ["discountType", "discountValue", "minQty", "payQty", "tiers", "maxOff", "receive", ...GET], value: ["discountValue"], minQty: ["minQty", "payQty", "discountValue"], payQty: ["payQty"],
  getScope: GET, getSections: GET, getProductIds: GET, getKind: ["getKind", "discountValue"], tierBy: ["tiers"],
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
const SCOPES = ["ALL", "SECTIONS", "ITEMS"] as const;
const GETS = ["SECTIONS", "ITEMS"] as const;
/** brinde: também serve mais um do que ele comprou */
const GETS_FREE = ["SECTIONS", "ITEMS", "SAME"] as const;
