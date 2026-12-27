"use client";

import { safeAction } from "@/lib/safe-action";
import {
  startTransition,
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { Check, Loader2, Plus, X } from "lucide-react";
import { cn, readableOn } from "@/lib/utils";
import { focusFirstError } from "@/lib/form-focus";
import { typeThousands } from "@/lib/format";
import { Emoji } from "@/components/brand/emoji";
import { Input } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import type { ActionState } from "./action-state";

/** Rola a janela (só na vertical) até o topo do elemento, se ele estiver acima da tela */
export function scrollToTopOf(el: HTMLElement | null, offset = 80) {
  if (!el) return;
  const top = el.getBoundingClientRect().top + window.scrollY - offset;
  if (top < window.scrollY) window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
}

/**
 * useActionState + envio manual (evita o reset automático de formulário do React 19,
 * que apagaria o que o lojista digitou quando a validação falha). Recusado, leva a tela ao
 * primeiro campo com erro (`ownFocus`: o formulário já cuida disso).
 */
export function useActionForm(
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>,
  { ownFocus = false }: { ownFocus?: boolean } = {},
) {
  const safe = useMemo(() => safeAction(action), [action]);
  const [state, dispatch, pending] = useActionState(safe, null);
  const form = useRef<HTMLFormElement | null>(null);
  useEffect(() => {
    if (ownFocus || !state || state.ok || !state.errors) return;
    // o formulário pode trocar de assunto antes de mostrar o campo: tenta por meio segundo
    let tries = 0;
    let t = 0;
    const go = () => {
      if (!form.current || focusFirstError(form.current, state.errors) || ++tries > 6) return;
      t = window.setTimeout(go, 80);
    };
    t = window.setTimeout(go, 80);
    return () => window.clearTimeout(t);
  }, [state, ownFocus]);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    form.current = e.currentTarget;
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
    const fd = new FormData(e.currentTarget, submitter);
    startTransition(() => dispatch(fd));
  };
  return { state, pending, onSubmit, err: (k: string) => state?.errors?.[k] };
}

export function PendingButton({
  pending,
  pendingText,
  children,
  ...props
}: ComponentProps<typeof Button> & { pending: boolean; pendingText?: string }) {
  return (
    <Button type="submit" {...props} disabled={pending || props.disabled}>
      {pending && <Loader2 className="size-4 animate-spin" />}
      {pending && pendingText ? pendingText : children}
    </Button>
  );
}

/** Cores sugeridas para a marca */
export const BRAND_SWATCHES = [
  "#EA1D2C",
  "#EE5641",
  "#FF7A45",
  "#FFB938",
  "#F6E05E",
  "#12B886",
  "#38B2AC",
  "#6CC4FF",
  "#5A67D8",
  "#C9B8FF",
  "#9F7AEA",
  "#DE48AD",
  "#FF8FB1",
  "#8B5E3C",
  "#E8E6E1",
  "#2D2D2B",
];

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Escolha de cor: bolinhas + seletor livre + campo hex */
export function ColorField({
  name,
  value,
  onChange,
  swatches = BRAND_SWATCHES,
}: {
  name: string;
  value: string;
  onChange: (hex: string) => void;
  swatches?: string[];
}) {
  const [text, setText] = useState(value);
  const [synced, setSynced] = useState(value);
  if (synced !== value) {
    setSynced(value);
    setText(value);
  }
  return (
    <div className="grid gap-3">
      <input type="hidden" name={name} value={value} />
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cores sugeridas">
        {swatches.map((c) => {
          const active = c.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={c}
              onClick={() => onChange(c)}
              className={cn(
                "grid size-9 place-items-center rounded-full ring-offset-2 ring-offset-white transition-transform duration-200 ease-spring hover:scale-110",
                active ? "ring-2 ring-ink" : "ring-1 ring-black/10",
              )}
              style={{ background: c }}
            >
              {active && <Check className="size-4" style={{ color: readableOn(c) === "#0B0B0B" ? "#1A1A1A" : "#fff" }} />}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2">
        <label
          className="relative grid size-11 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-full ring-1 ring-black/10"
          style={{ background: value }}
          title="Escolher outra cor"
        >
          <input
            type="color"
            value={HEX.test(value) ? value : "#EA1D2C"}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="absolute inset-0 cursor-pointer opacity-0"
            aria-label="Escolher cor personalizada"
          />
          <Plus className="size-4" style={{ color: HEX.test(value) && readableOn(value) === "#0B0B0B" ? "#1A1A1A" : "#fff" }} />
        </label>
        <Input
          value={text}
          onChange={(e) => {
            let v = e.target.value.trim();
            if (v && !v.startsWith("#")) v = `#${v}`;
            setText(v);
            if (HEX.test(v)) onChange(v.toUpperCase());
          }}
          maxLength={7}
          className="w-32! uppercase tabular-nums"
          aria-label="Código da cor (hex)"
          placeholder="#EA1D2C"
        />
        <span className="hidden text-xs text-fg-3 sm:inline">ou digite o código da cor</span>
      </div>
    </div>
  );
}

/** Campo de etiquetas (chips). Enter ou vírgula adiciona. */
export function TagInput({
  name,
  value,
  onChange,
  placeholder = "Digite e aperte Enter",
  suggestions = [],
  max = 15,
  label = "Adicionar etiqueta",
}: {
  name: string;
  /** nome do campo para leitores de tela (o input de digitar não tem <label> próprio) */
  label?: string;
  value: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
  suggestions?: string[];
  max?: number;
}) {
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const parts = raw
      .split(",")
      .map((t) => t.trim().toLowerCase().slice(0, 30))
      .filter(Boolean);
    if (!parts.length) return;
    const next = [...value];
    for (const p of parts) if (!next.includes(p) && next.length < max) next.push(p);
    onChange(next);
    setDraft("");
  };
  const remaining = suggestions.filter((s) => !value.includes(s)).slice(0, 8);
  return (
    <div className="grid gap-2">
      <input type="hidden" name={name} value={value.join(",")} />
      <div className="flex min-h-11 flex-wrap items-center gap-1.5 rounded-[14px] border border-line-2 bg-card p-1.5 focus-within:border-ink focus-within:ring-4 focus-within:ring-ink/[.06]">
        {value.map((t) => (
          <span key={t} className="inline-flex h-8 items-center gap-1 rounded-full bg-sunken pl-3 pr-1 text-[13px] font-medium text-ink">
            {t}
            <button
              type="button"
              onClick={() => onChange(value.filter((x) => x !== t))}
              className="grid size-6 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg"
              aria-label={`Remover ${t}`}
            >
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => {
            const v = e.target.value;
            if (v.includes(",")) add(v);
            else setDraft(v);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && !draft && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => draft && add(draft)}
          aria-label={label}
          placeholder={value.length >= max ? `Máximo de ${max}` : placeholder}
          disabled={value.length >= max}
          className="h-8 min-w-[140px] flex-1 bg-transparent px-2 text-[15px] text-ink outline-none placeholder:text-fg-3"
        />
      </div>
      {remaining.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-fg-3">Sugestões:</span>
          {remaining.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => add(s)}
              className="inline-flex h-7 items-center gap-1 rounded-full border-[1.5px] border-dashed border-line-2 bg-card px-2.5 text-xs font-medium text-fg-2 transition-colors hover:border-ink hover:text-ink"
            >
              <Plus className="size-3" />
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Campo de dinheiro com prefixo R$ (o servidor converte com parseMoney) */
export function MoneyInput({
  className,
  onChange,
  thousands,
  ...props
}: Omit<ComponentProps<"input">, "type"> & { /** preço alto (veículo): põe os pontos enquanto a pessoa digita */ thousands?: boolean }) {
  return (
    <div className={cn("relative", className)}>
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[15px] text-fg-3">R$</span>
      <Input
        inputMode="decimal"
        autoComplete="off"
        placeholder="0,00"
        className="pl-10"
        {...props}
        onChange={(e) => {
          // só números, vírgula e ponto (letras coladas no preço somem na hora)
          const el = e.target;
          const clean = thousands ? typeThousands(el.value) : el.value.replace(/[^\d.,]/g, "");
          if (clean !== el.value) {
            // o cursor fica onde estava, contado do fim (os pontos entram antes dele)
            const fromEnd = el.value.length - (el.selectionEnd ?? el.value.length);
            el.value = clean;
            const at = Math.max(0, clean.length - fromEnd);
            el.setSelectionRange(at, at);
          }
          onChange?.(e);
        }}
      />
    </div>
  );
}

/**
 * Observa o valor de um <input type="hidden" name=...> dentro de um container.
 * Usado para acompanhar o ImageInput (que guarda a URL num hidden input) e
 * atualizar a pré-visualização ao vivo.
 */
export function useHiddenInputValue(ref: RefObject<HTMLElement | null>, name: string, initial: string) {
  const [value, setValue] = useState(initial);
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const read = () => {
      const el = root.querySelector<HTMLInputElement>(`input[type="hidden"][name="${name}"]`);
      if (el) setValue((prev) => (prev === el.value ? prev : el.value));
    };
    const obs = new MutationObserver(read);
    obs.observe(root, { subtree: true, attributes: true, attributeFilter: ["value"], childList: true });
    // reserva: alguns navegadores não refletem `value` como atributo
    const t = window.setInterval(read, 600);
    return () => {
      obs.disconnect();
      window.clearInterval(t);
    };
  }, [ref, name]);
  return value;
}

/** Seção de formulário com âncora, título e descrição */
export function FormSection({
  id,
  title,
  description,
  emoji,
  icon,
  children,
  className,
  hidden,
  label,
}: {
  id?: string;
  /** sem título: a página já mostra (use `label` para o leitor de tela) */
  title?: ReactNode;
  label?: string;
  description?: ReactNode;
  /** fora da tela, mas ainda no formulário (os campos vão junto no salvar) */
  hidden?: boolean;
  /** ilustração 3D ao lado do título; prefira `icon` (traço) nas telas novas */
  emoji?: string;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      id={id}
      hidden={hidden}
      aria-label={label}
      className={cn("scroll-mt-32 rounded-[28px] bg-card shadow-float p-5 sm:p-6", className)}
    >
      {title && <div className={cn("mb-5", (emoji || icon) && "flex items-center gap-3.5")}>
        {icon ? (
          <span className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink [&_svg]:size-[18px]">
            {icon}
          </span>
        ) : emoji && (
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-sunken">
            <Emoji char={emoji} className="text-[28px]" />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-[18px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
          {description && <p className="mt-1 text-[13px] leading-relaxed text-fg-2">{description}</p>}
        </div>
      </div>}
      <div className="grid gap-4">{children}</div>
    </section>
  );
}

/** Grupo de opções em pílula (radio) */
export function PillRadio<T extends string | number>({
  name,
  value,
  onChange,
  options,
  even,
}: {
  name: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: ReactNode; hint?: string }[];
  /** todas na mesma linha, com a mesma largura; no celular estreito o texto quebra dentro da pílula */
  even?: boolean;
}) {
  return (
    <div className={even ? "grid gap-1.5" : "flex flex-wrap gap-1.5"} style={even ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` } : undefined} role="radiogroup">
      <input type="hidden" name={name} value={String(value)} />
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          title={o.hint}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex items-center rounded-full border text-[13.5px] font-medium transition-colors",
            even ? "min-h-11 justify-center text-balance px-1 py-1 text-center leading-[1.15]" : "h-10 px-4",
            o.value === value
              ? "border-ink bg-ink text-on-ink"
              : "border-line-2 bg-card text-fg hover:border-fg-3",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Opção liga/desliga em formato de card com ilustração (ex.: Retirada / Entrega) */
export function OptionCard({
  name,
  checked,
  onChange,
  emoji,
  icon,
  title,
  text,
}: {
  name: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  /** ilustração 3D; prefira `icon` (traço) nas telas novas */
  emoji?: string;
  icon?: ReactNode;
  title: string;
  text: string;
}) {
  return (
    <label
      className={cn(
        "relative flex cursor-pointer flex-col gap-2.5 rounded-[20px] border-[1.5px] p-4 transition-colors has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-ink/10",
        checked ? "border-ink bg-card" : "border-line-2 bg-card hover:border-fg-3",
      )}
    >
      <input type="checkbox" name={name} checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      {icon ? (
        <span
          className={cn(
            "grid size-10 place-items-center rounded-full border-[1.5px] [&_svg]:size-[18px]",
            checked ? "border-ink text-ink" : "border-line-2 text-fg-2",
          )}
        >
          {icon}
        </span>
      ) : emoji ? (
        <span className="grid size-11 place-items-center rounded-full bg-sunken">
          <Emoji char={emoji} className="text-[26px]" />
        </span>
      ) : null}
      <span className="grid gap-0.5">
        <b className="text-[15px] font-semibold text-ink">{title}</b>
        <span className="text-[12.5px] leading-snug text-fg-2">{text}</span>
      </span>
      <span
        className={cn(
          "absolute right-3 top-3 grid size-6 place-items-center rounded-full border-2 transition-colors",
          checked ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-transparent",
        )}
        aria-hidden
      >
        <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2.5">
          <path d="m3.5 8.5 3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </label>
  );
}
