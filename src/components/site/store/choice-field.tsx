"use client";

import { useId, useState } from "react";
import { Check } from "lucide-react";
import { choiceTextMax, type ChoiceAsk } from "@/lib/choice-ask";
import { cn } from "@/lib/utils";

/**
 * Sabor, cor… que a loja descreveu sem cadastrar: botões com o que deu para ler no texto dela
 * e "Outro" para escrever (a leitura é uma sugestão); sem lista, só o campo.
 */
export function ChoiceField({
  ask,
  asks = 1,
  onChange,
  labelledBy,
  describedBy,
  error = false,
}: {
  ask: ChoiceAsk;
  /** quantas perguntas o produto tem (com mais de uma, cada resposta é mais curta) */
  asks?: number;
  /** resposta pronta ("Coca zero", "Carne, Queijo"); vazia = falta escolher */
  onChange: (value: string) => void;
  labelledBy: string;
  describedBy?: string;
  error?: boolean;
}) {
  const [picked, setPicked] = useState<string[]>([]);
  const [writing, setWriting] = useState(ask.choices.length === 0);
  const [text, setText] = useState("");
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

  return (
    <div>
      {ask.choices.length > 0 && (
        <div role="group" aria-labelledby={labelledBy} aria-describedby={describedBy} className="flex flex-wrap gap-2">
          {ask.choices.map((c) => (
            <Chip key={c} on={picked.includes(c)} dim={!single && !picked.includes(c) && picked.length >= ask.max} onClick={() => toggle(c)}>
              {c}
            </Chip>
          ))}
          <Chip
            on={writing}
            dim={!single && !writing && picked.length >= ask.max}
            onClick={() => {
              if (writing) return push(picked, false, "");
              if (!single && picked.length >= ask.max) return;
              push(single ? [] : picked, true, "");
            }}
          >
            Outro
          </Chip>
        </div>
      )}
      {writing && (
        <input
          id={inputId}
          data-choice-input
          autoFocus={ask.choices.length > 0}
          value={text}
          onChange={(e) => push(picked, true, e.target.value.slice(0, limit))}
          maxLength={limit}
          aria-labelledby={labelledBy}
          aria-describedby={describedBy}
          aria-invalid={error}
          placeholder={ask.placeholder}
          className={cn(
            "block h-11 sm:h-12 w-full rounded-[18px] bg-card px-3.5 text-[14px] text-ink shadow-float outline-none transition-colors placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink",
            ask.choices.length > 0 && "mt-2.5",
            error && "ring-[1.5px] ring-coral",
          )}
        />
      )}
    </div>
  );
}

function Chip({ on, dim, onClick, children }: { on: boolean; dim: boolean; onClick: () => void; children: React.ReactNode }) {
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
      {children}
    </button>
  );
}
