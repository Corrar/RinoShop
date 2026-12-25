"use client";

import { cn } from "@/lib/utils";

/** Um dia da agenda com horário marcado, como a rota da agenda devolve */
export type TimeDay = { day: string; label: string; times: string[] };
export type TimePro = { id: string; name: string };

const pill = (active: boolean, off = false) =>
  cn(
    "hit relative h-9 sm:h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-[13px] sm:text-[14px] font-medium transition-[background-color,border-color,transform] duration-200 active:scale-[.97]",
    active ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-fg hover:border-fg-3/60",
    off && "cursor-not-allowed border-line bg-sunken text-fg-3 line-through hover:border-line",
  );

/**
 * Horário marcado na sacola: profissional (se a loja cadastrou), dia e um dos horários
 * livres. Só mostra; quem guarda a escolha e busca os horários é a sacola.
 */
export function TimeSlotPicker({
  pros,
  pro,
  onPro,
  days,
  day,
  onDay,
  time,
  onTime,
  purpose = "atendimento",
  failed = false,
  onRetry,
}: {
  /** o que o leitor de tela diz: horário do atendimento (serviço) ou do pedido (agendado) */
  purpose?: "atendimento" | "pedido";
  pros: TimePro[];
  pro: string | null;
  onPro: (id: string | null) => void;
  /** null = carregando */
  days: TimeDay[] | null;
  day: string | null;
  onDay: (day: string) => void;
  time: string | null;
  onTime: (t: string) => void;
  /** a busca dos horários falhou (só conta enquanto não há lista) */
  failed?: boolean;
  onRetry?: () => void;
}) {
  const times = days?.find((d) => d.day === day)?.times ?? [];
  return (
    <div className="grid gap-2.5">
      {pros.length > 0 && (
        <div className="no-scrollbar -mx-4 -mb-0.5 -mt-1 flex gap-2 overflow-x-auto px-4 py-1" role="radiogroup" aria-label="Profissional">
          {[{ id: null as string | null, name: "Sem preferência" }, ...pros].map((p) => (
            <button key={p.id ?? "any"} type="button" role="radio" aria-checked={pro === p.id} onClick={() => onPro(p.id)} className={pill(pro === p.id)}>
              {p.id ? `Com ${p.name}` : p.name}
            </button>
          ))}
        </div>
      )}

      {days === null && failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-[12.5px] sm:text-[13.5px] text-fg-2">Não deu para buscar os horários agora.</p>
          <button
            type="button"
            onClick={onRetry}
            className="hit relative inline-flex h-9 sm:h-10 items-center rounded-full border border-line-2 bg-card px-4 text-[13px] sm:text-[14px] font-semibold text-ink transition-colors hover:border-fg-3/60"
          >
            Tentar de novo
          </button>
        </div>
      ) : days === null ? (
        <p className="text-[12.5px] sm:text-[13.5px] text-fg-2" role="status">
          Buscando horários livres…
        </p>
      ) : (
        <div className="no-scrollbar -mx-4 -mb-0.5 -mt-1 flex gap-2 overflow-x-auto px-4 py-1" role="radiogroup" aria-label={`Dia do ${purpose}`}>
          {days.map((d) => {
            const off = d.times.length === 0;
            return (
              <button
                key={d.day}
                type="button"
                role="radio"
                aria-checked={day === d.day}
                disabled={off}
                aria-label={off ? `${d.label}, sem horário livre` : d.label}
                onClick={() => onDay(d.day)}
                className={pill(day === d.day, off)}
              >
                {d.label}
              </button>
            );
          })}
        </div>
      )}

      {days && day && (
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6" role="radiogroup" aria-label={`Horário do ${purpose}`}>
          {times.length === 0 && <p className="col-span-full text-[12.5px] sm:text-[13.5px] text-fg-2">Sem horário livre nesse dia. Escolha outro.</p>}
          {times.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={time === t}
              onClick={() => onTime(t)}
              className={cn(
                "hit relative h-9 sm:h-10 rounded-[8px] border text-[13px] sm:text-[14px] font-medium tabular-nums transition-[background-color,border-color,transform] duration-200 active:scale-[.97]",
                time === t ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-fg hover:border-fg-3/60",
              )}
            >
              {t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
