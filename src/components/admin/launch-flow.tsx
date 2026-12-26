"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Barcode,
  CalendarCheck2,
  CalendarDays,
  CalendarMinus2,
  Check,
  Clock3,
  CreditCard,
  Loader2,
  QrCode,
  Repeat,
  X,
} from "lucide-react";
import { Emoji } from "@/components/brand/emoji";
import { safeAction } from "@/lib/safe-action";
import { EXPENSE_CATEGORY_LABEL, type ExpenseCategory, type PaymentMethod } from "@/lib/constants";
import { isPostingDay } from "@/lib/finance";
import { date as fmtDate, money, toDateInput } from "@/lib/format";
import { cn } from "@/lib/utils";
import { holdSteps, type StepHold } from "@/lib/step-history";
import { useNotifiedAction } from "./action-notice";
import type { FormAction } from "./action-state";
import { lockPage } from "@/lib/page-lock";
import { useLeave } from "@/components/ui/use-leave";

/**
 * Lançamento manual por etapas, no jeito dos fluxos de pagamento do PicPay:
 * uma pergunta por tela, cartões grandes de escolha, barra de progresso no topo,
 * seta redonda para seguir e uma revisão final antes de lançar.
 */

const CATEGORIES: { key: ExpenseCategory; emoji: string; caption: string; ideas: string[] }[] = [
  { key: "INFRA", emoji: "🔌", caption: "Hospedagem, domínio, e-mail, apps", ideas: ["Hospedagem e banco de dados", "Domínio e e-mail", "Assinatura de software"] },
  { key: "MARKETING", emoji: "📣", caption: "Anúncios, impulsionamento, panfletos", ideas: ["Impulsionamento Instagram", "Panfletos e adesivos para lojas", "Anúncio no rádio"] },
  { key: "PESSOAL", emoji: "👥", caption: "Salários, freelas, ajuda de custo", ideas: ["Freela de design", "Ajuda de custo", "Pró-labore"] },
  { key: "TAXAS", emoji: "💳", caption: "Gateway, banco, maquininha", ideas: ["Taxas do gateway de pagamento", "Tarifa bancária", "Taxa da maquininha"] },
  { key: "IMPOSTOS", emoji: "🧾", caption: "DAS do MEI, notas, guias", ideas: ["DAS do MEI", "Emissão de notas", "Guia de imposto"] },
  { key: "OUTROS", emoji: "📋", caption: "O que não se encaixa acima", ideas: ["Material de escritório", "Transporte", "Brindes"] },
];

const METHODS: { key: PaymentMethod; label: string; caption: string; icon: ReactNode }[] = [
  { key: "PIX", label: "PIX", caption: "Caiu na hora na conta", icon: <QrCode className="size-5" /> },
  { key: "CARD", label: "Cartão", caption: "Crédito ou débito", icon: <CreditCard className="size-5" /> },
  { key: "BOLETO", label: "Boleto", caption: "Compensa em até 3 dias úteis", icon: <Barcode className="size-5" /> },
  { key: "MANUAL", label: "Dinheiro ou outro", caption: "Em mãos, transferência, permuta", icon: <Banknote className="size-5" /> },
];

const REVENUE_IDEAS = ["Patrocínio de evento", "Parceria com comércio local", "Anúncio fora do app", "Ajuste de caixa"];

type DateMode = "today" | "yesterday" | "other";

export type ExpenseInitial = {
  id: string;
  description: string;
  category: string;
  amount: number;
  date: string;
  recurring: boolean;
  notes: string;
};

type Kind = "despesa" | "receita";
type StepId = "category" | "amount" | "description" | "method" | "date" | "repeat" | "received" | "review" | "done";

const STEPS: Record<Kind, StepId[]> = {
  despesa: ["category", "amount", "description", "date", "repeat", "review"],
  receita: ["amount", "description", "method", "date", "received", "review"],
};

const today = () => toDateInput(new Date());
const yesterday = () => toDateInput(new Date(Date.now() - 86_400_000));
const noon = (ymd: string) => new Date(`${ymd}T12:00:00-03:00`);
/** "sex., 25 de dez."; com o ano quando não é o de hoje */
export const dayLabel = (ymd: string) =>
  fmtDate(noon(ymd), { weekday: "short", day: "2-digit", month: "short", ...(ymd.slice(0, 4) !== today().slice(0, 4) && { year: "numeric" }) });
/** Para onde vai o toque num cartão: uma etapa depois de onde ele foi dado. No toque duplo a tela já andou, e o segundo não faz nada. */
export const nextFrom = (steps: StepId[], from: StepId, cur: StepId, fromReview: boolean): StepId =>
  cur !== from ? cur : fromReview ? "review" : (steps[steps.indexOf(from) + 1] ?? cur);
/**
 * Quantas telas o Voltar do celular ainda desfaz antes de sair, igual à seta do topo: 0 = a próxima vez sai.
 * Alterando um item da revisão, a seta volta para a revisão, mesmo na primeira etapa.
 */
export const stepsToUndo = (steps: StepId[], step: StepId, { editing, fromReview }: { editing: boolean; fromReview: boolean }): number => {
  if (step === "done") return 0;
  if (step === "review") return editing ? 0 : steps.indexOf(step);
  if (fromReview) return editing ? 1 : steps.length;
  return steps.indexOf(step);
};
/** o erro aparece na revisão e o lançamento novo tem tela própria; a edição salva só avisa */
const onScreen = (r: { ok: boolean }) => !r.ok;
const always = () => true;
/** centavos -> "1234,56" (o servidor lê vírgula como decimal) */
const centsField = (c: number) => `${Math.floor(c / 100)},${String(c % 100).padStart(2, "0")}`;

export function LaunchFlow({
  kind,
  action,
  backHref,
  recent = [],
  initial,
}: {
  kind: Kind;
  action: FormAction;
  backHref: string;
  /** descrições usadas antes (por categoria, na despesa) para sugerir */
  recent?: string[] | Record<string, string[]>;
  /** despesa em edição: abre direto na revisão */
  initial?: ExpenseInitial | null;
}) {
  const leave = useLeave(backHref);
  const steps = STEPS[kind];
  const editing = Boolean(initial);
  const [step, setStep] = useState<StepId>(editing ? "review" : steps[0]);
  const [dir, setDir] = useState<"next" | "back">("next");
  const [fromReview, setFromReview] = useState(editing);

  const initialDate = initial?.date ?? today();
  const [category, setCategory] = useState<string>(initial?.category ?? "");
  const [amount, setAmount] = useState<number>(initial?.amount ?? 0);
  const [description, setDescription] = useState(initial?.description ?? "");
  const [method, setMethod] = useState<PaymentMethod | "">("");
  const [dateMode, setDateMode] = useState<DateMode | "">(
    initial ? (initialDate === today() ? "today" : initialDate === yesterday() ? "yesterday" : "other") : "",
  );
  const [customDate, setCustomDate] = useState(initialDate);
  const [recurring, setRecurring] = useState<boolean | null>(initial ? initial.recurring : null);
  const [received, setReceived] = useState<boolean | null>(null);
  const [notes, setNotes] = useState(initial?.notes ?? "");

  const ymd = dateMode === "today" ? today() : dateMode === "yesterday" ? yesterday() : customDate;
  const cat = CATEGORIES.find((c) => c.key === category);
  const noun = kind === "despesa" ? "despesa" : "receita";

  const safe = useMemo(() => safeAction(action), [action]);
  const [state, formAction, pending] = useNotifiedAction(safe, editing ? { onScreen, goTo: leave } : { onScreen: always });
  const [doneAt, setDoneAt] = useState<typeof state>(null);
  if (state?.ok && !editing && state !== doneAt) {
    // ajuste de estado no render: o envio deu certo, vai para a tela de sucesso
    setDoneAt(state);
    setDir("next");
    setStep("done");
  }

  const index = steps.indexOf(step);
  const progress = step === "done" ? 1 : (index + 1) / steps.length;

  const valid: Record<StepId, boolean> = {
    category: Boolean(category),
    amount: amount >= 1,
    description: description.trim().length >= (kind === "despesa" ? 2 : 3),
    method: Boolean(method),
    date: dateMode !== "" && isPostingDay(ymd),
    repeat: recurring !== null,
    received: received !== null,
    review: false,
    done: true,
  };
  valid.review = steps.every((s) => s === "review" || valid[s]);

  const go = (to: StepId, d: "next" | "back") => {
    setDir(d);
    setStep(to);
  };
  const next = () => {
    if (!valid[step]) return;
    if (fromReview) return go("review", "next");
    const n = steps[index + 1];
    if (n) go(n, "next");
  };
  const back = () => {
    if (step === "review") {
      if (editing) return leave();
      setFromReview(false);
      return go(steps[steps.length - 2], "back");
    }
    if (fromReview) return go("review", "back");
    if (index <= 0) return leave();
    go(steps[index - 1], "back");
  };
  // o Voltar do celular faz o mesmo que a seta do topo, em vez de sair e perder o que foi digitado
  const hold = useRef<StepHold>({ depth: null, coming: false });
  useEffect(() => holdSteps(hold.current, { step: stepsToUndo(steps, step, { editing, fromReview }), busy: pending, onBack: back }));
  const edit = (s: StepId) => {
    setFromReview(true);
    go(s, "back");
  };
  // escolha num cartão já avança, como no app
  const pick = (fn: () => void) => {
    fn();
    const from = step;
    window.setTimeout(() => {
      setDir("next");
      setStep((cur) => nextFrom(steps, from, cur, fromReview));
    }, 240);
  };

  const restart = () => {
    setCategory("");
    setAmount(0);
    setDescription("");
    setMethod("");
    setDateMode("");
    setCustomDate(today());
    setRecurring(null);
    setReceived(null);
    setNotes("");
    setFromReview(false);
    go(steps[0], "back");
  };

  // a tela cobre o painel: trava a rolagem do fundo e fecha no Esc
  useEffect(() => {
    const unlock = lockPage();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") leave();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      unlock();
      window.removeEventListener("keydown", onKey);
    };
  }, [leave]);

  // foco no título de cada etapa (leitores de tela anunciam a pergunta)
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (step !== "amount" && step !== "description") titleRef.current?.focus({ preventScroll: true });
  }, [step]);

  const errors = state && !state.ok ? state : null;
  // vai num portal no <body>: dentro do painel há ancestrais com transform (animação de
  // entrada da página), que prendem o "fixed" e deixam a barra de abas por cima
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  if (!mounted) return null;

  return createPortal(
    <div className="fixed inset-0 z-[80] bg-bg roomy:grid roomy:place-items-center roomy:p-6" role="dialog" aria-modal="true" aria-labelledby="flow-title">
      <div className="relative flex h-dvh w-full flex-col bg-card roomy:h-[min(780px,calc(100dvh-48px))] roomy:max-w-[468px] roomy:overflow-hidden roomy:rounded-[36px] roomy:shadow-[0_30px_80px_-30px_rgb(30_28_24/.35),0_0_0_1px_rgb(30_28_24/.05)]">
        {/* topo: voltar, progresso e fechar */}
        <header className="grid grid-cols-[44px_minmax(0,1fr)_44px] items-center gap-6 px-5 pt-[max(20px,env(safe-area-inset-top))]">
          {step === "done" ? (
            <span />
          ) : (
            <button type="button" onClick={back} aria-label="Voltar" className="grid size-11 place-items-center rounded-full bg-sunken text-ink transition-colors hover:bg-raised">
              <ArrowLeft className="size-5" />
            </button>
          )}
          <div
            role="progressbar"
            aria-label={`Etapa ${Math.min(index + 1, steps.length)} de ${steps.length}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
            className="mx-auto h-[3px] w-full max-w-[160px] overflow-hidden rounded-full bg-black/[.08]"
          >
            <div className="h-full rounded-full bg-ink transition-[width] duration-500 ease-out" style={{ width: `${progress * 100}%` }} />
          </div>
          <button type="button" onClick={leave} aria-label="Fechar" className="grid size-11 place-items-center rounded-full bg-sunken text-ink transition-colors hover:bg-raised">
            <X className="size-5" />
          </button>
        </header>

        <form action={formAction} className="flex min-h-0 flex-1 flex-col">
          {/* o que vai para o servidor */}
          {initial && <input type="hidden" name="id" value={initial.id} />}
          {kind === "despesa" && <input type="hidden" name="category" value={category} />}
          {kind === "receita" && <input type="hidden" name="method" value={method} />}
          <input type="hidden" name="amount" value={amount ? centsField(amount) : ""} />
          <input type="hidden" name="description" value={description.trim()} />
          <input type="hidden" name="date" value={ymd} />
          {kind === "despesa" && recurring && <input type="hidden" name="recurring" value="on" />}
          {kind === "despesa" && <input type="hidden" name="notes" value={notes.trim()} />}
          {kind === "receita" && received === false && <input type="hidden" name="pending" value="on" />}

          <div key={step} data-dir={dir} className="flow-step min-h-0 flex-1 overflow-y-auto px-6 pb-6 pt-9 sm:px-7">
            {step === "category" && (
              <>
                <Question titleRef={titleRef} title="Com o que foi essa despesa?" caption="Escolha a categoria. Ela organiza o gráfico de despesas e a DRE." />
                <Options label="Categoria">
                  {CATEGORIES.map((c) => (
                    <Option
                      key={c.key}
                      selected={category === c.key}
                      onSelect={() => pick(() => setCategory(c.key))}
                      icon={<Emoji char={c.emoji} eager className="text-[26px]" />}
                      title={EXPENSE_CATEGORY_LABEL[c.key]}
                      caption={c.caption}
                    />
                  ))}
                </Options>
              </>
            )}

            {step === "amount" && (
              <>
                <Question
                  titleRef={titleRef}
                  title={kind === "despesa" ? "Quanto custou?" : "Quanto entrou?"}
                  caption={kind === "despesa" ? `${cat ? `${EXPENSE_CATEGORY_LABEL[cat.key]} · ` : ""}digite o valor total pago.` : "Digite o valor que a plataforma recebeu."}
                />
                <MoneyInput cents={amount} onChange={setAmount} onEnter={next} />
              </>
            )}

            {step === "description" && (
              <>
                <Question
                  titleRef={titleRef}
                  title={kind === "despesa" ? "O que foi, exatamente?" : "De onde veio esse dinheiro?"}
                  caption={kind === "despesa" ? "Um nome curto, do jeito que vai aparecer na lista." : "Ex.: patrocínio, parceria ou anúncio vendido fora do app."}
                />
                <label className="sr-only" htmlFor="flow-desc">
                  Descrição
                </label>
                <div className="mt-7 text-[22px]">
                <input
                  id="flow-desc"
                  autoFocus
                  value={description}
                  maxLength={140}
                  onChange={(e) => setDescription(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      next();
                    }
                  }}
                  placeholder={kind === "despesa" ? cat?.ideas[0] ?? "Ex.: Hospedagem do servidor" : "Ex.: Patrocínio da Festa do Peão"}
                  className="w-full border-b-2 border-line-2 bg-transparent pb-2.5 text-[22px] font-semibold tracking-[-0.01em] text-ink outline-none transition-colors placeholder:font-normal placeholder:text-fg-3 focus:border-ink"
                />
                </div>
                <Suggestions
                  items={dedupe([...(Array.isArray(recent) ? recent : (recent[category] ?? [])), ...(kind === "despesa" ? cat?.ideas ?? [] : REVENUE_IDEAS)])}
                  current={description}
                  onPick={(s) => setDescription(s)}
                />
              </>
            )}

            {step === "method" && (
              <>
                <Question titleRef={titleRef} title="Como você recebeu?" caption="Só para o extrato: a taxa de receitas avulsas é zero." />
                <Options label="Forma de recebimento">
                  {METHODS.map((m) => (
                    <Option
                      key={m.key}
                      selected={method === m.key}
                      onSelect={() => pick(() => setMethod(m.key))}
                      icon={m.icon}
                      title={m.label}
                      caption={m.caption}
                    />
                  ))}
                </Options>
              </>
            )}

            {step === "date" && (
              <>
                <Question
                  titleRef={titleRef}
                  title={kind === "despesa" ? "Quando foi paga?" : "Quando entrou?"}
                  caption="A data define em qual mês ela aparece no caixa e na DRE."
                />
                <Options label="Data">
                  <Option
                    selected={dateMode === "today"}
                    onSelect={() => pick(() => setDateMode("today"))}
                    icon={<CalendarCheck2 className="size-5" />}
                    title="Hoje"
                    caption={dayLabel(today())}
                  />
                  <Option
                    selected={dateMode === "yesterday"}
                    onSelect={() => pick(() => setDateMode("yesterday"))}
                    icon={<CalendarMinus2 className="size-5" />}
                    title="Ontem"
                    caption={dayLabel(yesterday())}
                  />
                  <Option
                    selected={dateMode === "other"}
                    onSelect={() => setDateMode("other")}
                    icon={<CalendarDays className="size-5" />}
                    title="Outra data"
                    caption={dateMode === "other" && customDate ? dayLabel(customDate) : "Escolher no calendário"}
                  >
                    {dateMode === "other" && (
                      <>
                        <input
                          type="date"
                          autoFocus
                          aria-label="Data"
                          aria-describedby="flow-date-hint"
                          aria-invalid={!valid.date}
                          value={customDate}
                          min="2020-01-01"
                          max={today()}
                          onChange={(e) => setCustomDate(e.target.value)}
                          className="mt-3 h-12 w-full rounded-[14px] bg-sunken px-4 text-[15px] text-ink outline-none focus:ring-2 focus:ring-ink"
                        />
                        {/* no computador dá para digitar além do max: o aviso diz por que a seta não anda */}
                        <p id="flow-date-hint" className={cn("mt-2 text-[13px]", valid.date ? "text-fg-2" : "text-danger-deep")}>
                          Vale de 2020 até hoje.
                        </p>
                      </>
                    )}
                  </Option>
                </Options>
              </>
            )}

            {step === "repeat" && (
              <>
                <Question titleRef={titleRef} title="Ela se repete todo mês?" caption="As recorrentes ficam marcadas na lista para você não esquecer de lançar." />
                <Options label="Recorrência">
                  <Option
                    selected={recurring === false}
                    onSelect={() => pick(() => setRecurring(false))}
                    icon={<CalendarCheck2 className="size-5" />}
                    title="Só desta vez"
                    caption="Um gasto pontual"
                  />
                  <Option
                    selected={recurring === true}
                    onSelect={() => pick(() => setRecurring(true))}
                    icon={<Repeat className="size-5" />}
                    title="Todo mês"
                    caption="Ex.: hospedagem, domínio, assinaturas"
                  />
                </Options>
              </>
            )}

            {step === "received" && (
              <>
                <Question titleRef={titleRef} title="Já caiu na conta?" caption="O que ainda não entrou fica em “A receber” até você marcar como pago." />
                <Options label="Situação">
                  <Option
                    selected={received === true}
                    onSelect={() => pick(() => setReceived(true))}
                    icon={<Check className="size-5" />}
                    title="Já recebi"
                    caption="Entra no caixa como pago"
                  />
                  <Option
                    selected={received === false}
                    onSelect={() => pick(() => setReceived(false))}
                    icon={<Clock3 className="size-5" />}
                    title="Ainda vou receber"
                    caption="Fica pendente em “A receber”"
                  />
                </Options>
              </>
            )}

            {step === "review" && (
              <>
                <Question
                  titleRef={titleRef}
                  title={editing ? "Revise a despesa" : "Confere antes de lançar"}
                  caption={editing ? "Toque em alterar no que quiser mudar." : "Se algo estiver errado, é só tocar em alterar."}
                />
                <div className="mt-7 rounded-[22px] bg-sunken/70 px-5 pb-2 pt-5">
                  <p className="text-[13px] font-medium text-fg-2">{kind === "despesa" ? "Saída de" : "Entrada de"}</p>
                  <div className="mt-1 flex items-center justify-between gap-3">
                    <p className={cn("text-[34px] font-bold leading-none tracking-[-0.03em] tabular-nums", valid.amount ? "text-ink" : "text-danger")}>{money(amount)}</p>
                    <EditPill onClick={() => edit("amount")} label="Alterar valor" />
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-3">
                    <p className={cn("min-w-0 text-[15px] leading-snug", valid.description ? "text-ink" : "text-danger")}>
                      {valid.description ? description.trim() : "Falta a descrição"}
                    </p>
                    <EditPill onClick={() => edit("description")} label="Alterar descrição" />
                  </div>
                  <dl className="mt-4 divide-y divide-black/[.06] border-t border-black/[.06]">
                    {kind === "despesa" && (
                      <ReviewRow label="Categoria" value={cat ? EXPENSE_CATEGORY_LABEL[cat.key] : "—"} onEdit={() => edit("category")} invalid={!valid.category} />
                    )}
                    {kind === "receita" && (
                      <ReviewRow label="Recebido por" value={METHODS.find((m) => m.key === method)?.label ?? "—"} onEdit={() => edit("method")} invalid={!valid.method} />
                    )}
                    <ReviewRow label="Data" value={valid.date ? dayLabel(ymd) : "—"} onEdit={() => edit("date")} invalid={!valid.date} />
                    {kind === "despesa" && (
                      <ReviewRow label="Repete" value={recurring == null ? "—" : recurring ? "Todo mês" : "Só desta vez"} onEdit={() => edit("repeat")} invalid={!valid.repeat} />
                    )}
                    {kind === "receita" && (
                      <ReviewRow label="Situação" value={received == null ? "—" : received ? "Já recebido" : "A receber"} onEdit={() => edit("received")} invalid={!valid.received} />
                    )}
                  </dl>
                </div>
                {kind === "despesa" && (
                  <details className="group mt-4" open={Boolean(notes)}>
                    <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-full bg-sunken px-3.5 py-1.5 text-[13px] font-semibold text-ink [&::-webkit-details-marker]:hidden">
                      {notes ? "Observação" : "+ Adicionar observação"}
                    </summary>
                    <textarea
                      value={notes}
                      maxLength={500}
                      rows={2}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Opcional: nota fiscal, quem pagou, combinado…"
                      aria-label="Observação"
                      className="mt-2.5 w-full resize-none rounded-[16px] bg-sunken px-4 py-3 text-[14.5px] text-ink outline-none placeholder:text-fg-3 focus:ring-2 focus:ring-ink"
                    />
                  </details>
                )}
                {errors && (
                  <p role="alert" className="mt-4 rounded-[14px] bg-danger/10 px-4 py-3 text-[13.5px] text-danger-deep">
                    {Object.values(errors.errors ?? {})[0]?.[0] ?? errors.message ?? "Não deu para lançar. Tente de novo."}
                  </p>
                )}
              </>
            )}

            {step === "done" && (
              <div className="grid justify-items-center pt-10 text-center">
                <span className="flow-pop grid size-20 place-items-center rounded-full bg-ink text-on-ink">
                  <Check className="size-9" strokeWidth={2.6} />
                </span>
                <h1 id="flow-title" ref={titleRef} tabIndex={-1} className="mt-6 text-[26px] font-bold leading-tight tracking-[-0.02em] text-ink outline-none">
                  {kind === "despesa" ? "Despesa lançada!" : received === false ? "Receita a receber lançada!" : "Receita lançada!"}
                </h1>
                <p className="mt-2 max-w-[300px] text-[15px] leading-snug text-fg-2">
                  {money(amount)} · {description.trim()}. {kind === "despesa" ? "Já entrou no caixa e na DRE." : received === false ? "Está em “A receber”." : "Já entrou no caixa."}
                </p>
              </div>
            )}
          </div>

          {/* rodapé: seta redonda nas etapas; botão cheio na revisão e no fim */}
          <footer className="flex items-center justify-end gap-3 px-6 pb-[max(24px,env(safe-area-inset-bottom))] pt-2 sm:px-7">
            {step === "review" ? (
              // chaves próprias: sem elas o React reaproveita o <button> da seta, que vira
              // "submit" no meio do clique e lançaria sem passar pela revisão
              <button
                key="submit"
                type="submit"
                disabled={pending || !valid.review}
                className="inline-flex h-14 w-full items-center justify-center gap-2 rounded-full bg-ink text-[16px] font-semibold text-on-ink transition-[background-color,opacity,transform] hover:bg-ink/90 active:scale-[.99] disabled:opacity-40"
              >
                {pending && <Loader2 className="size-4 animate-spin" />}
                {pending ? (editing ? "Salvando…" : "Lançando…") : editing ? "Salvar alterações" : `Lançar ${noun}`}
              </button>
            ) : step === "done" ? (
              <div key="done" className="grid w-full gap-2">
                <button
                  type="button"
                  onClick={leave}
                  className="inline-flex h-14 w-full items-center justify-center rounded-full bg-ink text-[16px] font-semibold text-on-ink transition-colors hover:bg-ink/90"
                >
                  Voltar ao financeiro
                </button>
                <button
                  type="button"
                  onClick={restart}
                  className="inline-flex h-12 w-full items-center justify-center rounded-full text-[15px] font-semibold text-ink transition-colors hover:bg-sunken"
                >
                  Lançar outra {noun}
                </button>
              </div>
            ) : (
              <button
                key="next"
                type="button"
                onClick={next}
                disabled={!valid[step]}
                aria-label={fromReview ? "Voltar para a revisão" : "Continuar"}
                className="grid size-14 place-items-center rounded-full bg-ink text-on-ink transition-[background-color,opacity,transform] hover:bg-ink/90 active:scale-95 disabled:opacity-25"
              >
                <ArrowRight className="size-6" />
              </button>
            )}
          </footer>
        </form>
      </div>
    </div>,
    document.body,
  );
}

function dedupe(list: string[]) {
  const seen = new Set<string>();
  return list.filter((s) => {
    const k = s.trim().toLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  }).slice(0, 6);
}

function Question({ title, caption, titleRef }: { title: string; caption: string; titleRef: React.RefObject<HTMLHeadingElement | null> }) {
  return (
    <>
      <h1 id="flow-title" ref={titleRef} tabIndex={-1} className="text-[28px] font-bold leading-[1.12] tracking-[-0.025em] text-ink outline-none">
        {title}
      </h1>
      <p className="mt-3 text-[15px] leading-snug text-fg-2">{caption}</p>
    </>
  );
}

function Options({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="radiogroup" aria-label={label} className="stagger mt-7 grid grid-cols-[minmax(0,1fr)] gap-3">
      {children}
    </div>
  );
}

/** Cartão grande de escolha: ícone num quadradinho, título, legenda e a caixinha de seleção */
function Option({
  selected,
  onSelect,
  icon,
  title,
  caption,
  children,
}: {
  selected: boolean;
  onSelect: () => void;
  icon: ReactNode;
  title: string;
  caption: string;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-[20px] transition-[background-color,box-shadow] duration-200",
        selected ? "bg-card shadow-[inset_0_0_0_2px_var(--color-ink)]" : "bg-sunken/70 hover:bg-sunken",
      )}
    >
      <button type="button" role="radio" aria-checked={selected} onClick={onSelect} className="flex w-full items-center gap-4 rounded-[20px] px-4 py-4 text-left outline-none focus-visible:ring-2 focus-visible:ring-ink">
        <span className={cn("grid size-12 shrink-0 place-items-center rounded-[14px] text-ink", selected ? "bg-sunken" : "bg-card")}>{icon}</span>
        <span className="min-w-0 flex-1 leading-tight">
          <span className="block text-[15.5px] font-semibold text-ink">{title}</span>
          <span className="mt-1 block truncate text-[13.5px] text-fg-2">{caption}</span>
        </span>
        <span
          aria-hidden
          className={cn("grid size-6 shrink-0 place-items-center rounded-[7px] transition-colors", selected ? "bg-ink text-on-ink" : "bg-card shadow-[inset_0_0_0_1px_var(--color-line-2)]")}
        >
          {selected && <Check className="size-4" strokeWidth={2.8} />}
        </span>
      </button>
      {children && <div className="px-4 pb-4">{children}</div>}
    </div>
  );
}

/** Valor grande digitado da direita para a esquerda (1990 vira R$ 19,90), como nos apps de banco */
function MoneyInput({ cents, onChange, onEnter }: { cents: number; onChange: (c: number) => void; onEnter: () => void }) {
  return (
    <div className="mt-9">
      <label htmlFor="flow-amount" className="sr-only">
        Valor em reais
      </label>
      {/* o tamanho fica no pai: nos celulares os campos usam max(16px, 1em) para o iPhone não dar zoom */}
      <div className="text-[44px] leading-none">
      <input
        id="flow-amount"
        autoFocus
        inputMode="numeric"
        autoComplete="off"
        value={money(cents)}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 9);
          onChange(digits ? Number(digits) : 0);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            onEnter();
          }
        }}
        onFocus={(e) => {
          const el = e.currentTarget;
          requestAnimationFrame(() => el.setSelectionRange(el.value.length, el.value.length));
        }}
        className={cn(
          "w-full border-b-2 bg-transparent pb-2 text-[44px] font-bold tracking-[-0.035em] tabular-nums outline-none transition-colors",
          cents ? "border-ink text-ink" : "border-line-2 text-fg-3 focus:border-ink",
        )}
      />
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {[5000, 10000, 20000, 50000].map((v) => (
          <button
            key={v}
            type="button"
            onClick={() => onChange(v)}
            className={cn(
              "h-9 rounded-full px-4 text-[13.5px] font-semibold tabular-nums transition-colors",
              cents === v ? "bg-ink text-on-ink" : "bg-sunken text-ink hover:bg-raised",
            )}
          >
            {money(v).replace(",00", "")}
          </button>
        ))}
      </div>
    </div>
  );
}

function Suggestions({ items, current, onPick }: { items: string[]; current: string; onPick: (s: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="mt-6">
      <p className="text-[12.5px] font-medium text-fg-2">Sugestões</p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {items.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onPick(s)}
            className={cn(
              "h-9 max-w-full truncate rounded-full px-4 text-[13.5px] font-medium transition-colors",
              current.trim() === s ? "bg-ink text-on-ink" : "bg-sunken text-ink hover:bg-raised",
            )}
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}

function EditPill({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="h-7 shrink-0 rounded-full bg-card px-3 text-[12.5px] font-semibold text-ink shadow-[inset_0_0_0_1px_var(--color-line-2)] transition-colors hover:bg-raised"
    >
      Alterar
    </button>
  );
}

function ReviewRow({ label, value, onEdit, invalid }: { label: string; value: string; onEdit: () => void; invalid?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <dt className="shrink-0 text-[13.5px] text-fg-2">{label}</dt>
      <dd className="flex min-w-0 items-center gap-2.5">
        <span className={cn("truncate text-right text-[14.5px] font-medium", invalid ? "text-danger" : "text-ink")}>{invalid ? "Falta preencher" : value}</span>
        <EditPill onClick={onEdit} label={`Alterar ${label.toLowerCase()}`} />
      </dd>
    </div>
  );
}
