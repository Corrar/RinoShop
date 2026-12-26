"use client";

import { Input } from "@/components/ui/field";
import { isAllDay, saleHoursError, saleWindowText, type SaleWindow } from "@/lib/sale-hours";
import { cn } from "@/lib/utils";

/** segunda primeiro, como no horário da loja */
const DAYS: [number, string, string][] = [
  [1, "Seg", "Segunda"],
  [2, "Ter", "Terça"],
  [3, "Qua", "Quarta"],
  [4, "Qui", "Quinta"],
  [5, "Sex", "Sexta"],
  [6, "Sáb", "Sábado"],
  [0, "Dom", "Domingo"],
];

/** Dias da semana e horário em que o produto é vendido */
export function SaleHoursEditor({ value, onChange }: { value: SaleWindow; onChange: (v: SaleWindow) => void }) {
  const allDay = isAllDay(value);
  const wrong = value.days.length > 0 ? saleHoursError(value) : null;
  return (
    <div className="grid min-w-0 gap-3 rounded-[20px] border-[1.5px] border-line-2 p-4">
      <div role="group" aria-label="Dias em que vende" className="flex flex-wrap gap-1.5">
        {DAYS.map(([d, short, full]) => {
          const on = value.days.includes(d);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={on}
              aria-label={full}
              onClick={() => onChange({ ...value, days: (on ? value.days.filter((x) => x !== d) : [...value.days, d]).sort((a, b) => a - b) })}
              className={cn(
                "h-10 min-w-12 rounded-full border-[1.5px] px-3 text-[13px] font-semibold transition-colors",
                on ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink",
              )}
            >
              {short}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Horário">
        {(
          [
            [true, "O dia todo"],
            [false, "Só num horário"],
          ] as const
        ).map(([v, label]) => (
          <button
            key={label}
            type="button"
            role="radio"
            aria-checked={allDay === v}
            onClick={() => allDay !== v && onChange({ ...value, ...(v ? { from: "00:00", to: "00:00" } : { from: "11:00", to: "14:00" }) })}
            className={cn(
              "h-10 rounded-full border-[1.5px] px-4 text-[13px] font-semibold transition-colors",
              allDay === v ? "border-ink bg-ink text-on-ink" : "border-line-2 text-ink hover:border-ink",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {!allDay && (
        <div className="grid grid-cols-[auto_minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-[14px] text-fg-2">
          das
          <Input type="time" aria-label="Começa às" value={value.from} onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} className="min-w-0 px-2 text-[14px]" />
          às
          <Input type="time" aria-label="Termina às" value={value.to} onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} className="min-w-0 px-2 text-[14px]" />
        </div>
      )}
      <p role="status" className={cn("text-[12.5px] leading-snug", wrong ? "text-danger" : "text-fg-2")}>
        {wrong ? (
          wrong
        ) : value.days.length ? (
          <>
            O cliente vê <b className="font-semibold text-ink">“Só {saleWindowText(value)}”</b>. Fora disso ele vê o produto, mas não consegue pedir.
          </>
        ) : (
          "Escolha pelo menos um dia."
        )}
      </p>
    </div>
  );
}
