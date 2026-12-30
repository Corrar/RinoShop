"use client";

import { Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { MAX_PROFESSIONALS, PROFESSIONAL_NAME_MAX, type Booking, type Professional } from "@/lib/booking";
import { AutoAgenda } from "./auto-agenda";
import { PillRadio } from "./fields";

const DAYS = [
  { id: 1, label: "Seg" },
  { id: 2, label: "Ter" },
  { id: 3, label: "Qua" },
  { id: 4, label: "Qui" },
  { id: 5, label: "Sex" },
  { id: 6, label: "Sáb" },
  { id: 0, label: "Dom" },
];

const MODES: { id: Booking["mode"]; title: string; text: string }[] = [
  { id: "PERIOD", title: "Por período", text: "O cliente escolhe manhã, tarde ou noite. Você combina a hora com ele." },
  { id: "TIME", title: "Horário marcado", text: "O cliente escolhe a hora exata, nos seus horários de funcionamento, pela duração de cada serviço." },
];

/**
 * Como o cliente escolhe o horário: por período (a agenda de vagas, logo abaixo) ou
 * horário marcado, com intervalo, confirmação sozinha e profissionais opcionais. Grava o campo "booking".
 */
export function BookingEditor({
  value,
  onChange,
  openDays,
  periodOrders,
  untimedServices,
  error,
  children,
}: {
  value: Booking;
  onChange: (b: Booking) => void;
  /** dias da semana com horário de funcionamento (vazio = sem horário cadastrado) */
  openDays: number[];
  /** pedidos futuros marcados por período (avisa ao trocar para horário marcado) */
  periodOrders: number;
  /** serviços sem duração: no horário marcado, não ocupam a agenda nem pedem horário */
  untimedServices: string[];
  error?: string;
  /** a agenda por período, mostrada no modo "Por período" */
  children: React.ReactNode;
}) {
  const hasHours = openDays.length > 0;
  const time = value.mode === "TIME";
  const setPro = (i: number, p: Partial<Professional>) => onChange({ ...value, pros: value.pros.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  const addPro = () =>
    onChange({
      ...value,
      pros: [...value.pros, { id: Math.random().toString(36).slice(2, 10), name: "", days: openDays.length ? [...openDays] : [1, 2, 3, 4, 5] }],
    });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <input type="hidden" name="booking" value={JSON.stringify(value)} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        <p id="booking-mode" className="text-[13.5px] font-semibold text-ink">
          Como o cliente escolhe o horário
        </p>
        <div role="radiogroup" aria-labelledby="booking-mode" className="grid grid-cols-[minmax(0,1fr)] gap-2 sm:grid-cols-2">
          {MODES.map((m) => {
            const off = m.id === "TIME" && !hasHours && !time;
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={value.mode === m.id}
                disabled={off}
                onClick={() => onChange({ ...value, mode: m.id })}
                className={cn(
                  "rounded-[18px] border-[1.5px] bg-card px-4 py-3 text-left transition-colors focus-visible:ring-4 focus-visible:ring-ink/10",
                  value.mode === m.id ? "border-ink" : "border-line-2 hover:border-fg-3",
                  off && "cursor-not-allowed opacity-60 hover:border-line-2",
                )}
              >
                <span className="block text-[14px] font-semibold text-ink">{m.title}</span>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-fg-2">{m.text}</span>
              </button>
            );
          })}
        </div>
        {!hasHours && (
          <p className="rounded-[14px] bg-amber-soft px-3.5 py-2.5 text-[13px] leading-snug text-fg">
            Cadastre o horário de funcionamento para usar horário marcado: os horários saem dele.
          </p>
        )}
        {error && <p className="text-xs text-danger">{error}</p>}
      </div>

      {!time ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <p className="text-[13.5px] font-semibold text-ink">Quantos atendimentos cabem</p>
          {children}
        </div>
      ) : (
        <>
          {untimedServices.length > 0 && (
            <p className="rounded-[14px] bg-amber-soft px-3.5 py-2.5 text-[13px] leading-snug text-fg">
              Sem duração cadastrada: <b className="font-semibold text-ink">{untimedServices.join(", ")}</b>. Esses serviços não
              ocupam a agenda e o cliente não marca horário para eles. Cadastre a duração em Serviços.
            </p>
          )}
          {periodOrders > 0 && (
            <p className="rounded-[14px] bg-amber-soft px-3.5 py-2.5 text-[13px] leading-snug text-fg">
              Você tem {periodOrders === 1 ? "1 pedido marcado" : `${periodOrders} pedidos marcados`} por período. Esses não ocupam horário:
              combine a hora com esses clientes.
            </p>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
            <p className="text-[13.5px] font-semibold text-ink">De quanto em quanto tempo</p>
            <PillRadio
              name="bookingStep"
              value={value.step}
              onChange={(step) => onChange({ ...value, step })}
              options={[
                { value: 15, label: "15 min" },
                { value: 30, label: "30 min" },
                { value: 60, label: "1 hora" },
              ]}
            />
            <p className="text-[12.5px] text-fg-2">
              Os horários começam na abertura. A duração vem do cadastro de cada serviço; serviço sem duração não ocupa a agenda.
            </p>
          </div>

          <AutoAgenda value={value} onChange={onChange} />

          <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
            <p className="text-[13.5px] font-semibold text-ink">Profissionais (opcional)</p>
            <p className="text-[12.5px] leading-snug text-fg-2">
              Sem profissionais, atende uma pessoa por vez. Com elas, cada uma tem a própria agenda nos dias marcados, e o cliente pode
              escolher com quem.
            </p>
            {value.pros.map((p, i) => (
              <div key={p.id} className="grid grid-cols-[minmax(0,1fr)] gap-2 rounded-[18px] border-[1.5px] border-line-2 p-3">
                <div className="flex items-center gap-2">
                  <input
                    aria-label={`Nome da profissional ${i + 1}`}
                    value={p.name}
                    maxLength={PROFESSIONAL_NAME_MAX}
                    placeholder="Nome (ex.: Ana)"
                    onChange={(e) => setPro(i, { name: e.target.value })}
                    className="h-11 w-full min-w-0 flex-1 rounded-[12px] border-[1.5px] border-line-2 bg-card px-3 text-[14.5px] text-ink outline-none focus:border-ink"
                  />
                  <button
                    type="button"
                    aria-label={`Tirar ${p.name.trim() || `a profissional ${i + 1}`}`}
                    onClick={() => onChange({ ...value, pros: value.pros.filter((_, j) => j !== i) })}
                    className="grid size-11 shrink-0 place-items-center rounded-full text-fg-2 hover:bg-sunken hover:text-danger [&_svg]:size-[18px]"
                  >
                    <Trash2 />
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Dias de ${p.name.trim() || `a profissional ${i + 1}`}`}>
                  {DAYS.map((d) => {
                    const on = p.days.includes(d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setPro(i, { days: on ? p.days.filter((x) => x !== d.id) : [...p.days, d.id].sort() })}
                        className={cn(
                          "h-9 rounded-full border px-3 text-[13px] font-medium transition-colors",
                          on ? "border-ink bg-ink text-on-ink" : "border-line-2 bg-card text-fg hover:border-fg-3",
                        )}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
                {(!p.name.trim() || p.days.length === 0) && (
                  <p className="text-[12.5px] text-danger">{!p.name.trim() ? "Sem nome, ela não é salva." : "Escolha pelo menos um dia."}</p>
                )}
              </div>
            ))}
            {value.pros.length < MAX_PROFESSIONALS && (
              <button
                type="button"
                onClick={addPro}
                className="inline-flex h-10 w-fit items-center gap-1.5 rounded-full border-[1.5px] border-line-2 px-4 text-[13.5px] font-semibold text-ink hover:border-ink [&_svg]:size-4"
              >
                <Plus /> Adicionar profissional
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
