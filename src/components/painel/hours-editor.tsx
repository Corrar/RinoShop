"use client";

import { useState } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import { WEEKDAYS } from "@/lib/constants";
import { CLOSED_WEEK, neverOpens, type OpeningHours } from "@/lib/hours";
import { cn } from "@/lib/utils";
import { slotText } from "@/lib/store-sections";
import { nextShift, withDay } from "./hours-shift";

// Segunda primeiro (como o lojista pensa a semana); domingo por último
const ORDER = [1, 2, 3, 4, 5, 6, 0];

const timeClass =
  "h-12 w-full min-w-0 rounded-[14px] border border-line-2 bg-card px-3 text-[16px] tabular-nums text-ink outline-none focus:border-ink focus:ring-4 focus:ring-ink/[.06] [&::-webkit-calendar-picker-indicator]:m-0 [&::-webkit-calendar-picker-indicator]:p-0 [&::-webkit-calendar-picker-indicator]:opacity-50";

export function HoursEditor({
  name,
  value,
  onChange,
}: {
  name: string;
  value: OpeningHours;
  onChange: (v: OpeningHours) => void;
}) {
  // a semana inteira cabe na tela; tocar em um dia abre os horários dele
  const [editing, setEditing] = useState<number | null>(null);
  const setDay = (d: number, slots: [string, string][]) => onChange(withDay(value, d, slots));
  const copyToAll = (d: number) => {
    const slots = value[String(d)] ?? [];
    const next: OpeningHours = {};
    for (const k of ORDER) if (slots.length) next[String(k)] = slots.map((s) => [...s] as [string, string]);
    onChange(next);
  };
  const copyToWeekdays = (d: number) => {
    const slots = value[String(d)] ?? [];
    const next: OpeningHours = { ...value };
    for (const k of [1, 2, 3, 4, 5]) {
      if (slots.length) next[String(k)] = slots.map((s) => [...s] as [string, string]);
      else delete next[String(k)];
    }
    onChange(next);
  };

  // nenhum dia ligado: "não informado" (recebe pedidos) ou fechada todos os dias (não recebe), e o aviso diz qual
  const anyDay = ORDER.some((d) => value[String(d)]?.length);
  const closedWeek = neverOpens(value);

  const chip = "inline-flex h-10 items-center gap-1.5 rounded-full bg-sunken px-4 text-[13.5px] font-semibold text-ink transition-colors hover:bg-raised active:scale-[.98]";

  return (
    <div className="grid gap-3">
      <input type="hidden" name={name} value={JSON.stringify(value)} />
      <ul className="-my-2 divide-y divide-line">
        {ORDER.map((d) => {
          const slots = value[String(d)] ?? [];
          const open = slots.length > 0;
          const day = WEEKDAYS[d];
          // horário apagado no relógio do celular: a linha do dia precisa mostrar onde falta
          const missing = slots.some(([a, b]) => !a || !b);
          const allDay = !missing && slots.length === 1 && slots[0][0] === slots[0][1];
          // com mais de uma faixa, abrir e fechar na mesma hora é engano: sozinho, quer dizer 24 horas
          const wrong = missing || (slots.length > 1 && slots.some(([a, b]) => a === b));
          const shift = slots.length < 3 && !allDay && !missing ? nextShift(slots) : null;
          const editingDay = editing === d && open;
          return (
            <li key={d} className="py-1">
              <div className="flex min-h-[56px] items-center gap-3">
                <label className="flex h-11 shrink-0 cursor-pointer items-center">
                  <span className="relative inline-flex">
                    <input
                      id={`abre-${d}`}
                      type="checkbox"
                      className="peer sr-only"
                      checked={open}
                      aria-label={`${day}: loja abre`}
                      onChange={(e) => {
                        setDay(d, e.target.checked ? [["08:00", "18:00"]] : []);
                        setEditing(e.target.checked ? d : null);
                      }}
                    />
                    <span className="h-7 w-[46px] rounded-full bg-ink/15 transition-colors peer-checked:bg-ink peer-focus-visible:ring-4 peer-focus-visible:ring-ink/15" />
                    <span className="absolute left-0.5 top-0.5 size-6 rounded-full bg-white shadow-[0_1px_3px_rgb(0_0_0/.25)] transition-transform duration-300 ease-soft peer-checked:translate-x-[18px] peer-checked:bg-on-ink" />
                  </span>
                </label>
                {open ? (
                  <button
                    type="button"
                    aria-expanded={editingDay}
                    aria-controls={`horario-${d}`}
                    onClick={() => setEditing(editingDay ? null : d)}
                    className="group flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    {/* sem min-w-0: o nome do dia não quebra no meio, quem cede espaço são os horários */}
                    <span className="flex-1 text-[15.5px] font-semibold text-ink">{day}</span>
                    <span className={cn("max-w-[60%] text-right text-[14.5px] leading-snug tabular-nums", wrong ? "font-semibold text-danger" : "text-fg-2 group-hover:text-ink")}>
                      {wrong ? "Corrija o horário" : slotText(slots)}
                    </span>
                    <ChevronDown className={cn("size-[18px] shrink-0 text-fg-3 transition-transform duration-300 ease-soft", editingDay && "rotate-180")} aria-hidden />
                  </button>
                ) : (
                  // tocar na linha também abre o dia, como nos dias abertos
                  <label htmlFor={`abre-${d}`} className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 pr-[26px]">
                    <span className="text-[15.5px] font-medium text-fg-2">{day}</span>
                    <span className="text-[14.5px] text-fg-3">Fechado</span>
                  </label>
                )}
              </div>

              <div id={`horario-${d}`} hidden={!editingDay} className="grid gap-3 pb-4 pt-1 motion-safe:animate-[fade-up_.3s_var(--ease-soft)_both]">
                {wrong && (
                  <p role="status" className="text-[13px] font-medium leading-snug text-danger">
                    {missing
                      ? "Preencha a hora de abrir e a de fechar."
                      : "Um dos horários abre e fecha na mesma hora, e isso quer dizer aberto 24 horas. Corrija ou apague esse horário."}
                  </p>
                )}
                {slots.map(([a, b], i) => (
                  <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto] items-center gap-2 sm:max-w-[420px]">
                    <input
                      type="time"
                      value={a}
                      aria-label={`${day} abre às`}
                      onChange={(e) => setDay(d, slots.map((s, j) => (j === i ? [e.target.value, s[1]] : s)))}
                      className={timeClass}
                    />
                    <span className="text-[13.5px] text-fg-2">até</span>
                    <input
                      type="time"
                      value={b}
                      aria-label={`${day} fecha às`}
                      onChange={(e) => setDay(d, slots.map((s, j) => (j === i ? [s[0], e.target.value] : s)))}
                      className={timeClass}
                    />
                    {slots.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => setDay(d, slots.filter((_, j) => j !== i))}
                        className="grid size-10 shrink-0 place-items-center rounded-full text-fg-2 hover:bg-hover hover:text-danger"
                        aria-label={`Tirar o horário das ${a} às ${b}`}
                      >
                        <X className="size-[18px]" />
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
                <div className="flex flex-wrap gap-2">
                  {shift && (
                    <button type="button" onClick={() => setDay(d, [...slots, shift].sort((x, y) => x[0].localeCompare(y[0])))} className={chip}>
                      <Plus className="size-4" aria-hidden /> Outro horário
                    </button>
                  )}
                  {!allDay && (
                    <button type="button" onClick={() => setDay(d, [["00:00", "00:00"]])} aria-label={`${day}: aberto 24 horas`} className={chip}>
                      24 horas
                    </button>
                  )}
                  {d >= 1 && d <= 5 && (
                    <button type="button" onClick={() => copyToWeekdays(d)} aria-label={`Repetir o horário de ${day} de segunda a sexta`} className={chip}>
                      Repetir seg a sex
                    </button>
                  )}
                  <button type="button" onClick={() => copyToAll(d)} aria-label={`Repetir o horário de ${day} todos os dias`} className={chip}>
                    Repetir todo dia
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {!anyDay && (
        <div role="status" className="rounded-[14px] bg-amber-soft px-3.5 py-3 text-[13px] leading-snug text-fg">
          <p>
            {closedWeek
              ? "Todos os dias estão fechados: a loja não recebe pedidos. Para voltar a receber, ligue os dias em que ela abre."
              : "Você ainda não informou o horário. Os clientes veem “Horário não informado” e a loja continua recebendo pedidos."}
          </p>
          <button type="button" onClick={() => onChange(closedWeek ? {} : CLOSED_WEEK)} className="-mb-2 inline-flex h-11 items-center font-semibold text-ink underline underline-offset-2">
            {closedWeek ? "Não informar horário" : "Fechar todos os dias"}
          </button>
        </div>
      )}
      <p className="border-t border-line pt-3.5 text-[13px] leading-snug text-fg-2">
        Fecha depois da meia-noite? Coloque, por exemplo, 18:00 até 00:30. O app entende que vira a madrugada.
      </p>
    </div>
  );
}
