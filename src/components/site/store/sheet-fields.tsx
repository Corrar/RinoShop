"use client";

import { useId, useRef, useState, type ComponentProps, type ReactNode, type RefObject } from "react";
import { flushSync } from "react-dom";
import { Check, ChevronDown, MessageCircleMore } from "lucide-react";
import type { OptionGroup } from "@/lib/cart";
import type { ChoiceAsk } from "@/lib/choice-ask";
import { money } from "@/lib/format";
import { questionExample } from "@/lib/quote-questions";
import { ANSWER_MAX, NO, YES, durationText, type ServiceQuestion } from "@/lib/service-questions";
import { cn } from "@/lib/utils";
import { missingText, ruleText } from "./by-amount";
import { ChoiceField } from "./choice-field";
import { ChoiceRow } from "./choice-row";

/* Peças da ficha do item: cartão de escolha (adicionais, sabor, perguntas) e observação */

/** Campo de texto da ficha: caixa com borda fina */
export const SHEET_INPUT =
  "block w-full rounded-[12px] border border-line-2 bg-transparent px-4 text-[15px] text-ink outline-none transition-colors placeholder:text-fg-3 focus:border-ink disabled:opacity-50";

/** O que todo cartão de escolha recebe da ficha */
export type CardState = {
  /** tentou adicionar sem escolher */
  error: boolean;
  /** quantas vezes tentou: cada uma abre de novo o cartão recolhido */
  tries: number;
};

/**
 * Cartão cinza de um grupo: título, regra embaixo e a seta que recolhe; dentro, o cartão branco com as opções.
 * Recolhido, mostra o que foi escolhido.
 */
export function GroupCard({
  title,
  hint,
  need = false,
  done = false,
  count,
  chosen = "",
  error = false,
  errorText = "Escolha para continuar",
  tries = 0,
  collapsible = true,
  compact = false,
  titleId,
  hintId,
  children,
  ...rest
}: {
  title: ReactNode;
  hint: ReactNode;
  /** é obrigatória */
  need?: boolean;
  done?: boolean;
  /** "2 de 3" (grupo de várias escolhas) */
  count?: string;
  /** o que está escolhido, para o cartão recolhido */
  chosen?: string;
  /** o que falta, no lugar da regra */
  errorText?: string;
  collapsible?: boolean;
  /** pergunta opcional: começa fechada, numa linha só, e ao abrir o campo já recebe a escrita */
  compact?: boolean;
  titleId?: string;
  hintId?: string;
  children: ReactNode;
} & Partial<CardState> &
  Omit<ComponentProps<"section">, "title">) {
  const auto = useId();
  const head = titleId ?? `${auto}-t`;
  const rule = hintId ?? `${auto}-r`;
  const [open, setOpen] = useState(!compact);
  const body = useRef<HTMLDivElement>(null);
  function toggle() {
    // na hora, dentro do toque: o iPhone só abre o teclado assim
    flushSync(() => setOpen(!open));
    if (compact && !open) body.current?.querySelector<HTMLInputElement>("input[type=text]")?.focus();
  }
  // fechada e sem resposta, a regra vai na mesma linha do título
  const inline = compact && !open && !chosen && !error;
  const [seen, setSeen] = useState(tries);
  if (tries !== seen) {
    setSeen(tries);
    if (error) setOpen(true);
  }
  const top = (
    <>
      <span className="min-w-0 flex-1">
        <span id={head} className="block break-words text-[15px] font-semibold leading-snug text-ink">
          {title}
        </span>
        <span id={rule} className={cn("mt-0.5 block break-words text-[13px] leading-snug", inline && "sr-only", error ? "font-semibold text-coral-deep" : "text-fg-2")}>
          {error ? errorText : !open && chosen ? <span className="font-medium text-ink">{chosen}</span> : hint}
        </span>
      </span>
      {inline && (
        <span aria-hidden className="shrink-0 text-[13px] text-fg-2">
          Opcional
        </span>
      )}
      {/* faltando, o texto já diz quantas: o espaço fica para o título */}
      {count && !error && <span className="shrink-0 rounded-full bg-card px-2 py-1 text-[12px] font-medium leading-none tabular-nums text-fg-2">{count}</span>}
      {need &&
        (done ? (
          <span className="pop-in grid size-[22px] shrink-0 place-items-center rounded-full bg-mint text-white">
            <Check className="size-3.5" strokeWidth={3} aria-label="Escolhido" />
          </span>
        ) : (
          <span className={cn("shrink-0 rounded-[6px] px-1.5 py-1 text-[11px] font-semibold leading-none", error ? "bg-coral text-white" : "bg-ink text-on-ink")}>Obrigatório</span>
        ))}
    </>
  );
  const row = cn("flex w-full items-center gap-2.5 px-4 text-left", compact ? "min-h-11 py-2" : "py-3");
  return (
    <section
      role="group"
      aria-labelledby={head}
      aria-describedby={rule}
      className={cn("mx-4 scroll-mt-1 rounded-[20px] bg-(--group) p-1 sm:mx-6 sm:scroll-mt-20", error && "ring-[1.5px] ring-coral")}
      {...rest}
    >
      {collapsible ? (
        <button type="button" aria-expanded={open} aria-controls={`${auto}-b`} onClick={toggle} className={cn(row, "rounded-[16px]")}>
          {top}
          <ChevronDown className={cn("size-[18px] shrink-0 text-fg-3 transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} strokeWidth={2.4} aria-hidden />
        </button>
      ) : (
        <div className={row}>{top}</div>
      )}
      {/* a cada tentativa o leitor de tela diz de novo o que falta */}
      {error && (
        <p key={tries} role="alert" className="sr-only">
          {errorText}
        </p>
      )}
      <div ref={body} id={`${auto}-b`} hidden={!open} className="overflow-hidden rounded-[17px] bg-card">
        {children}
      </div>
    </section>
  );
}

/** "+ 20 min" que a escolha soma no serviço */
export const extraTime = (minutes: number | null | undefined) => (minutes ? `+ ${durationText(minutes).replace("≈ ", "")}` : "");

/** Um grupo de opções: uma ou várias, com o preço embaixo de cada uma. `line` troca o preço e a linha de apoio (sabor, quantidade, kg) */
export function OptionGroupBlock({
  group: g,
  title = g.name,
  hint,
  sections = [{ name: "", choices: g.choices }],
  line,
  selected,
  onToggle,
  timed,
  disabled,
  error,
  tries,
}: {
  group: OptionGroup;
  title?: string;
  hint?: string;
  /** escolhas separadas por grupo de preço ("Tradicional", "Especial") */
  sections?: { name: string; choices: OptionGroup["choices"] }[];
  line?: (c: OptionGroup["choices"][number]) => { price: string; about?: string };
  selected: string[];
  onToggle: (choiceId: string) => void;
  /** serviço com duração: mostra o tempo que cada opção soma */
  timed: boolean;
  disabled: boolean;
} & CardState) {
  const name = useId();
  const single = g.max === 1;
  const full = !single && selected.length >= g.max;
  return (
    <GroupCard
      data-group={g.id}
      title={title}
      hint={hint ?? ruleText(g.min, g.max, g.choices.length)}
      need={g.min > 0}
      done={selected.length >= g.min}
      count={!single && selected.length > 0 ? `${selected.length} de ${Math.min(g.max, g.choices.length)}` : undefined}
      chosen={g.choices.filter((c) => selected.includes(c.id)).map((c) => c.name).join(", ")}
      error={error}
      errorText={missingText(g.min, selected.length)}
      tries={tries}
    >
      {sections.map((s, i) => (
        <div key={i} className={cn(i > 0 && "border-t border-line")}>
          {s.name && <p className="break-words px-4 pt-3.5 text-[13px] font-semibold text-fg-2">{s.name}</p>}
          <ul>
            {s.choices.map((c) => {
              const on = selected.includes(c.id);
              const { price, about } = line?.(c) ?? { price: c.price > 0 ? `+ ${money(c.price)}` : "" };
              return (
                <li key={c.id}>
                  <ChoiceRow
                    type={single && g.min > 0 ? "radio" : "checkbox"}
                    name={name}
                    label={c.name}
                    price={price}
                    about={[about, timed && extraTime(c.minutes)].filter(Boolean).join(" · ")}
                    on={on}
                    disabled={disabled || (full && !on)}
                    onToggle={() => onToggle(c.id)}
                    // opcional: tocar de novo desmarca
                    undo={g.min === 0}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </GroupCard>
  );
}

/** Pergunta da loja: texto curto, sim/não ou uma escolha. A opcional começa fechada */
export function QuestionBlock({
  question: q,
  value,
  onChange,
  disabled,
  error,
  tries,
}: {
  question: ServiceQuestion;
  value: string;
  onChange: (v: string) => void;
  disabled: boolean;
} & CardState) {
  const id = useId();
  const choices = q.kind === "yesno" ? [YES, NO] : q.kind === "choice" ? (q.choices ?? []) : [];
  const text = q.kind === "text";
  return (
    <GroupCard
      data-question={q.id}
      title={q.label}
      hint={!q.required ? "Opcional" : text ? "A loja precisa saber" : ruleText(1, 1, choices.length)}
      need={q.required}
      done={Boolean(value.trim())}
      chosen={value.trim()}
      error={error}
      errorText="Responda para continuar"
      tries={tries}
      titleId={id}
      compact={!q.required}
    >
      {text ? (
        <div className="p-3">
          <input
            type="text"
            value={value}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value.slice(0, ANSWER_MAX))}
            maxLength={ANSWER_MAX}
            autoComplete="off"
            aria-labelledby={id}
            aria-invalid={error}
            placeholder={questionExample(q.label)}
            className={cn(SHEET_INPUT, "h-12", error && "border-coral!")}
          />
        </div>
      ) : (
        <ul>
          {choices.map((c) => (
            <li key={c}>
              <ChoiceRow type="radio" name={id} label={c} on={value === c} disabled={disabled} onToggle={() => onChange(value === c && !q.required ? "" : c)} undo={!q.required} />
            </li>
          ))}
        </ul>
      )}
    </GroupCard>
  );
}

/** Sabor, cor… que a loja descreveu sem cadastrar */
export function AskBlock({
  ask: a,
  asks,
  initial,
  onChange,
  error,
  tries,
}: {
  ask: ChoiceAsk;
  /** quantas perguntas o produto tem */
  asks: number;
  initial: string | undefined;
  onChange: (v: string) => void;
} & CardState) {
  const id = useId();
  return (
    <GroupCard
      data-ask={a.key}
      title={a.label}
      hint={a.choices.length ? ruleText(1, a.max, a.choices.length) : "A loja precisa saber"}
      need
      done={Boolean(initial)}
      chosen={initial}
      error={error}
      errorText={a.choices.length ? undefined : "Responda para continuar"}
      tries={tries}
      titleId={id}
      hintId={`${id}-hint`}
    >
      <ChoiceField rows ask={a} asks={asks} initial={initial} labelledBy={id} describedBy={`${id}-hint`} error={error} onChange={onChange} />
    </GroupCard>
  );
}

/** "Alguma observação?" com o contador à direita */
export function NoteField({
  value,
  onChange,
  max,
  placeholder,
  inputRef,
}: {
  value: string;
  onChange: (v: string) => void;
  max: number;
  placeholder: string;
  inputRef: RefObject<HTMLTextAreaElement | null>;
}) {
  const id = useId();
  const over = value.length > max;
  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-fg-2">
        <label htmlFor={id} className="flex min-w-0 items-center gap-2 text-[15.5px] font-semibold">
          {/* balão cheio, com os pontinhos na cor do fundo */}
          <MessageCircleMore className="size-[18px] shrink-0 [&>path:first-child]:fill-current [&>path:not(:first-child)]:stroke-card" strokeWidth={2.2} aria-hidden /> Alguma observação?
        </label>
        <span className={cn("shrink-0 text-[14px] tabular-nums", over && "font-semibold text-coral")}>
          {value.length}/{max}
        </span>
      </div>
      <textarea
        ref={inputRef}
        id={id}
        value={value}
        // o que passou do limite (outra escolha encurtou o espaço) não é cortado sozinho
        onChange={(e) => onChange(e.target.value.slice(0, Math.max(max, value.length)))}
        maxLength={max}
        rows={2}
        placeholder={placeholder}
        className={cn(SHEET_INPUT, "no-scrollbar mt-3.5 field-sizing-content max-h-[154px] min-h-[80px] resize-none py-3.5 leading-normal", over && "border-coral!")}
      />
    </div>
  );
}
