"use client";

import { Minus, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { AGENDA_PERIODS, MAX_PER_PERIOD, hasAgenda, type Agenda, type AgendaPeriod } from "@/lib/service-agenda";

const DAYS: { id: "0" | "1" | "2" | "3" | "4" | "5" | "6"; label: string }[] = [
  { id: "1", label: "Seg" },
  { id: "2", label: "Ter" },
  { id: "3", label: "Qua" },
  { id: "4", label: "Qui" },
  { id: "5", label: "Sex" },
  { id: "6", label: "Sáb" },
  { id: "0", label: "Dom" },
];
const PERIOD_LABEL: Record<AgendaPeriod, string> = { MORNING: "Manhã", AFTERNOON: "Tarde", EVENING: "Noite" };

/**
 * Vagas por dia e período: quantos atendimentos cabem. Zero = não atende.
 * Tudo zerado = sem agenda (o cliente escolhe qualquer dia, como antes).
 */
export function AgendaEditor({ value, onChange }: { value: Agenda; onChange: (a: Agenda) => void }) {
  const get = (d: (typeof DAYS)[number]["id"], p: AgendaPeriod) => value[d]?.[p] ?? 0;
  const set = (d: (typeof DAYS)[number]["id"], p: AgendaPeriod, n: number) => {
    const next: Agenda = { ...value, [d]: { ...value[d], [p]: Math.max(0, Math.min(MAX_PER_PERIOD, n)) } };
    onChange(next);
  };
  const copyMonday = () => {
    const mon = value["1"] ?? {};
    onChange({ ...value, "2": { ...mon }, "3": { ...mon }, "4": { ...mon }, "5": { ...mon } });
  };
  const on = hasAgenda(value);

  return (
    <div className="grid gap-3">
      <input type="hidden" name="serviceAgenda" value={JSON.stringify(value)} />
      <div className="overflow-x-auto rounded-[20px] border-[1.5px] border-line-2">
        <table className="w-full border-collapse text-[13px]">
          <thead>
            <tr className="text-left text-fg-3">
              <th className="py-2 pl-3 pr-1 font-medium">Dia</th>
              {AGENDA_PERIODS.map((p) => (
                <th key={p} className="px-0.5 py-2 text-center font-medium">
                  {PERIOD_LABEL[p]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {DAYS.map((d) => (
              <tr key={d.id} className="border-t border-line">
                <th scope="row" className="py-1.5 pl-3 pr-1 text-left font-semibold text-ink">
                  {d.label}
                </th>
                {AGENDA_PERIODS.map((p) => {
                  const n = get(d.id, p);
                  const label = `${PERIOD_LABEL[p]} de ${d.label}`;
                  return (
                    <td key={p} className="px-0.5 py-1.5">
                      <div className={cn("mx-auto flex w-fit items-center gap-0.5 rounded-full", n > 0 ? "bg-ink/5" : "")}>
                        <button
                          type="button"
                          aria-label={`Menos vagas: ${label}`}
                          disabled={n === 0}
                          onClick={() => set(d.id, p, n - 1)}
                          className="grid size-8 place-items-center rounded-full text-fg-2 hover:bg-sunken hover:text-ink disabled:opacity-30 [&_svg]:size-3.5"
                        >
                          <Minus />
                        </button>
                        <span aria-label={`${label}: ${n} vagas`} className={cn("w-4 text-center font-semibold tabular-nums", n ? "text-ink" : "text-fg-3")}>
                          {n || "–"}
                        </span>
                        <button
                          type="button"
                          aria-label={`Mais vagas: ${label}`}
                          disabled={n >= MAX_PER_PERIOD}
                          onClick={() => set(d.id, p, n + 1)}
                          className="grid size-8 place-items-center rounded-full text-fg-2 hover:bg-sunken hover:text-ink disabled:opacity-30 [&_svg]:size-3.5"
                        >
                          <Plus />
                        </button>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={copyMonday}
          className="h-9 rounded-full border-[1.5px] border-line-2 px-3.5 text-[13px] font-semibold text-fg-2 transition-colors hover:border-ink hover:text-ink"
        >
          Copiar segunda para os dias úteis
        </button>
        {on && (
          <button
            type="button"
            onClick={() => onChange({})}
            className="h-9 rounded-full px-3.5 text-[13px] font-semibold text-fg-2 underline-offset-4 hover:text-ink hover:underline"
          >
            Limpar agenda
          </button>
        )}
      </div>
      <p className="text-[12.5px] leading-snug text-fg-2">
        {on
          ? "O cliente só escolhe os períodos com vaga. Quando enche, aparece “Lotado”. Você continua confirmando cada pedido."
          : "Sem agenda, o cliente escolhe qualquer dia e período. Coloque vagas para não receber mais pedidos do que dá conta."}
      </p>
    </div>
  );
}
