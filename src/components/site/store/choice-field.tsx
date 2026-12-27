"use client";

import { useId, useState } from "react";
import { Check } from "lucide-react";
import { choiceTextMax, type ChoiceAsk } from "@/lib/choice-ask";
import { cn } from "@/lib/utils";
import { ChoiceRowButton } from "./choice-row";

/** Resposta guardada ("Carne, Queijo") de volta em botões marcados; o que não é botão foi escrito pelo cliente */
export function readChoice(ask: Pick<ChoiceAsk, "choices" | "max">, value: string): { picked: string[]; text: string } {
  const parts = value.split(", ").filter(Boolean);
  const picked = parts.filter((p) => ask.choices.includes(p)).slice(0, ask.max);
  return { picked, text: parts.filter((p) => !ask.choices.includes(p)).join(", ") };
}

/**
 * Sabor, cor… que a loja descreveu sem cadastrar: botões com o que deu para ler no texto dela
 * e "Outro" para escrever (a leitura é uma sugestão); sem lista, só o campo.
 */
export function ChoiceField({
  ask,
  asks = 1,
  initial = "",
  onChange,
  labelledBy,
  describedBy,
  error = false,
  rows = false,
}: {
  ask: ChoiceAsk;
  /** quantas perguntas o produto tem (com mais de uma, cada resposta é mais curta) */
  asks?: number;
  /** resposta de antes, para mudar ("Coca zero") */
  initial?: string;
  /** resposta pronta ("Coca zero", "Carne, Queijo"); vazia = falta escolher */
  onChange: (value: string) => void;
  labelledBy: string;
  describedBy?: string;
  error?: boolean;
  /** na ficha do item: uma linha por opção, como os adicionais */
  rows?: boolean;
}) {
  const [start] = useState(() => readChoice(ask, initial));
  const [picked, setPicked] = useState<string[]>(start.picked);
  const [writing, setWriting] = useState(ask.choices.length === 0 || Boolean(start.text));
  const [text, setText] = useState(start.text);
  const inputId = useId();
  const single = ask.max === 1;
  const limit = choiceTextMax(asks);

  function push(nextPicked: string[], nextWriting: boolean, nextText: string) {
    setPicked(nextPicked);
    setWriting(nextWriting);
    setText(nextText);
    onChange([...nextPicked, nextWriting ? nextText.trim() : ""].filter(Boolean).join(", "));
  }
  function toggle(c: string) {
    if (picked.includes(c)) return push(picked.filter((x) => x !== c), writing, text);
    if (single) return push([c], false, "");
    if (picked.length >= ask.max) return;
    push([...picked, c], writing && picked.length + 1 < ask.max, text);
  }

  const full = !single && picked.length >= ask.max;
  function other() {
    if (writing) return push(picked, false, "");
    if (full) return;
    push(single ? [] : picked, true, "");
  }
  const Option = rows ? ChoiceRowButton : Chip;

  return (
    <div>
      {ask.choices.length > 0 && (
        <div role="group" aria-labelledby={labelledBy} aria-describedby={describedBy} className={rows ? "grid grid-cols-[minmax(0,1fr)]" : "flex flex-wrap gap-2"}>
          {ask.choices.map((c) => (
            <Option key={c} label={c} on={picked.includes(c)} dim={full && !picked.includes(c)} onClick={() => toggle(c)} />
          ))}
          <Option label="Outro" on={writing} dim={full && !writing} onClick={other} />
        </div>
      )}
      {writing && (
        <div className={cn(rows && "p-3", rows && ask.choices.length > 0 && "pt-0.5")}>
          <input
            id={inputId}
            autoFocus={ask.choices.length > 0 && !start.text}
            value={text}
            onChange={(e) => push(picked, true, e.target.value.slice(0, limit))}
            maxLength={limit}
            aria-labelledby={labelledBy}
            aria-describedby={describedBy}
            aria-invalid={error}
            placeholder={ask.placeholder}
            className={cn(
              "block w-full text-ink outline-none transition-colors placeholder:text-fg-3",
              rows
                ? "h-12 rounded-[12px] border border-line-2 bg-transparent px-4 text-[15px] focus:border-ink"
                : "h-11 rounded-[18px] bg-card px-3.5 text-[14px] shadow-float focus:ring-[1.5px] focus:ring-ink sm:h-12",
              !rows && ask.choices.length > 0 && "mt-2.5",
              error && (rows ? "border-coral!" : "ring-[1.5px] ring-coral"),
            )}
          />
        </div>
      )}
    </div>
  );
}

function Chip({ label, on, dim, onClick }: { label: string; on: boolean; dim: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-disabled={dim || undefined}
      onClick={onClick}
      className={cn(
        "hit relative press inline-flex min-h-9 sm:min-h-11 items-center gap-1.5 rounded-full px-4 py-2 text-left text-[13px] sm:text-[14px] font-semibold leading-tight transition-colors",
        on ? "bg-ink text-on-ink" : "bg-card text-ink shadow-float hover:bg-hover",
        dim && "opacity-45",
      )}
    >
      {on && <Check className="size-4 shrink-0" strokeWidth={2.8} aria-hidden />}
      {label}
    </button>
  );
}
