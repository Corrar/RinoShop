import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/* Linha de uma opção na ficha: nome, preço embaixo e o círculo à direita. A linha inteira é tocável */

const ROW = "relative flex min-h-[60px] w-full cursor-pointer items-center gap-4 px-4 py-2.5 text-left transition-colors [@media(hover:hover)]:hover:bg-hover";

function RowText({ label, price, about }: { label: string; price?: string; about?: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block break-words text-[15px] leading-snug text-ink">{label}</span>
      {price && <span className="mt-0.5 block text-[14.5px] leading-snug tabular-nums text-fg">{price}</span>}
      {about && <span className="mt-0.5 block text-[13px] leading-snug tabular-nums text-fg-2">{about}</span>}
    </span>
  );
}

/** círculo cinza cheio que vira a nossa cor com "v" */
const DOT = "size-6 rounded-full bg-(--dot) shadow-[inset_0_0_0_1px_var(--dot-edge)] transition-colors duration-150 motion-reduce:transition-none";
const MARK = "pointer-events-none absolute size-3.5 text-white";

export function ChoiceRow({
  type,
  name,
  label,
  price,
  about,
  on,
  disabled,
  onToggle,
  undo,
}: {
  type: "radio" | "checkbox";
  name: string;
  label: string;
  /** "+ R$ 6,00" ou o preço da linha */
  price?: string;
  about?: string;
  on: boolean;
  disabled: boolean;
  onToggle: () => void;
  /** opção única que pode ficar sem escolha: tocar de novo desmarca */
  undo: boolean;
}) {
  return (
    <label className={cn(ROW, disabled && "cursor-not-allowed opacity-45")}>
      <RowText label={label} price={price} about={about} />
      <span className="relative grid size-6 shrink-0 place-items-center">
        <input
          type={type}
          name={name}
          checked={on}
          disabled={disabled}
          onChange={onToggle}
          onClick={() => type === "radio" && on && undo && onToggle()}
          className={cn("m-0 cursor-[inherit] appearance-none checked:bg-coral checked:shadow-none", DOT)}
        />
        {on && <Check aria-hidden className={MARK} strokeWidth={3.2} />}
      </span>
    </label>
  );
}

/** A mesma linha em botão, para a resposta que não é um campo do formulário ("Outro") */
export function ChoiceRowButton({ label, on, dim, onClick }: { label: string; on: boolean; dim: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} aria-disabled={dim || undefined} onClick={onClick} className={cn(ROW, dim && "cursor-not-allowed opacity-45")}>
      <RowText label={label} />
      <span aria-hidden className={cn("relative grid shrink-0 place-items-center", DOT, on && "bg-coral! shadow-none!")}>
        {on && <Check className={MARK} strokeWidth={3.2} />}
      </span>
    </button>
  );
}
