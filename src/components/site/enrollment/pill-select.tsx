"use client";

import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Escolha em pílula: por cima, o seletor do próprio celular (16px, para o iPhone não dar zoom) */
export function PillSelect({ label, value, options, onChange, className }: { label: string; value: string; options: { value: string; text: string }[]; onChange: (v: string) => void; className?: string }) {
  return (
    <span className={cn("relative inline-flex h-9 min-w-0 max-w-full items-center gap-1 rounded-full border border-line-2 bg-card pl-3.5 pr-2.5 text-[13px] font-medium text-ink has-focus-visible:ring-2 has-focus-visible:ring-ink sm:h-10 sm:text-[14px]", className)}>
      <span className="truncate" aria-hidden>
        {options.find((o) => o.value === value)?.text ?? options[0]?.text}
      </span>
      <ChevronDown className="size-4 shrink-0 text-fg-2" aria-hidden />
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="absolute -inset-y-1 inset-x-0 h-11 w-full cursor-pointer appearance-none text-[16px] opacity-0 outline-none">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.text}
          </option>
        ))}
      </select>
    </span>
  );
}
