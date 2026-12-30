"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { CalendarRange, Loader2, SlidersHorizontal } from "lucide-react";
import { bookMonthly, endMonthly, keepMonthly, rebookMonthly, setMonthlyVisits, startMonthly, unbookMonthly } from "@/app/painel/pacientes/[id]/monthly-actions";
import { Stepper } from "@/components/painel/lessons/stepper";
import { SURFACE } from "@/components/painel/surface";
import { WhatsAppIcon } from "@/components/site/icons";
import { Button, buttonClass } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { whenText } from "@/lib/clients/forms";
import type { ClientPlanView } from "@/lib/clients/plan";
import { bookedToast, countText, daysText, farText, leftText, planStatus, type LeftVisits } from "@/lib/clients/plan-rules";
import { datesMessage, type Contact } from "@/lib/clients/return-text";
import { CONSULT, MAX_MONTH_VISITS, MONTHS, monthsName, type VisitWord } from "@/lib/monthly";
import { runAction } from "@/lib/safe-action";
import { cn, whatsappLink } from "@/lib/utils";

export type PlanCardProps = {
  clientId: string;
  /** o que vale agora; null = nenhum */
  plan: ClientPlanView | null;
  /** consultas marcadas que nenhum pacote conta mais */
  left?: LeftVisits | null;
  word?: VisitWord;
  /** para quem mandar as datas; null = ficha sem telefone */
  contact?: Contact | null;
  today: string;
  /** no arquivo só se lê */
  archived?: boolean;
};

const H11 = "h-11";

/** Acompanhamento por mês: quantas já foram, marcar as próximas num toque, renovar e começar pela duração */
export function PlanCard({ clientId, plan, left = null, word = CONSULT, contact = null, today, archived = false }: PlanCardProps) {
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  /** o que "Marcar as próximas" deixou de fora, na tela até ela mexer de novo */
  const [note, setNote] = useState<string | null>(null);
  const adjust = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // o que abriu nasce embaixo da barra do celular
    if (open) adjust.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [open]);
  if (archived) left = null;
  if (archived && !plan) return null;

  /** o erro, a própria runAction mostra */
  const run = <T extends { ok: true }>(act: () => Promise<T | { ok: false; message: string }>, then: (r: T) => void) =>
    start(async () => {
      setNote(null);
      const r = await runAction(act);
      if (r?.ok) then(r);
    });
  const undo = (act: () => Promise<unknown>) => ({ label: "Desfazer", run: () => (setNote(null), void runAction(act)) });

  const begin = (months: number) =>
    run(
      () => startMonthly(clientId, months, plan?.id ?? null),
      (r) => {
        setOpen(false);
        toast.success(`${plan ? "Renovado" : "Começou"}: ${monthsName(months)}.`, undo(() => endMonthly(r.id, true)));
      },
    );
  const book = (p: ClientPlanView) =>
    run(
      () => bookMonthly(p.id),
      (r) => {
        const did = countText(r.booked.length, word, ["marcada", "marcadas"]);
        // o aviso já diz as marcadas: na tela, só quando sobrou alguma
        setNote(r.text === did ? null : r.text);
        if (r.booked.length) toast.success(bookedToast(r.booked, today, word), undo(() => unbookMonthly(p.id, r.booked)));
      },
    );
  const drop = (l: LeftVisits) =>
    run(
      () => unbookMonthly(l.planId, l.booked),
      (r) => toast.success(countText(r.count, word, ["desmarcada", "desmarcadas"]), undo(() => rebookMonthly(l.planId, l.booked))),
    );

  const more = plan && !archived;
  const canBook = more && plan.next.length > 0 && Boolean(plan.left);
  const ahead = (more && plan.ahead) || [];
  const tell = ahead.length > 0 && contact ? whatsappLink(contact.phone, datesMessage(contact, ahead)) : null;
  return (
    <section className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-3.5 p-5")} aria-label="Acompanhamento" aria-busy={pending}>
      {left && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 rounded-[20px] bg-amber-soft p-4">
          <p className="text-[15px] font-semibold leading-snug text-ink">
            {leftText(left, today, word).title}
            <span className="mt-0.5 block text-[14px] font-normal text-ink">{leftText(left, today, word).body}</span>
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="ink" className={H11} disabled={pending} onClick={() => drop(left)}>
              Desmarcar
            </Button>
            <Button type="button" variant="outline" className={H11} disabled={pending} onClick={() => run(() => keepMonthly(left.planId, left.booked), () => toast.success(left.booked.length === 1 ? "Continua na agenda." : "Continuam na agenda."))}>
              Manter
            </Button>
          </div>
        </div>
      )}

      {plan ? (
        <div className="flex items-center gap-3">
          <CalendarRange className="size-5 shrink-0 text-ink" aria-hidden />
          <h2 className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-ink">
            <span className="block truncate">{plan.name}</span>
            {/* o ponto é de cada parte: na que começa a linha, ele fica para fora e some */}
            <span className="block overflow-hidden text-[13.5px] font-normal tabular-nums text-fg-2">
              <span className="-ml-3 flex flex-wrap">
                {planStatus(plan, today, word).map((t) => (
                  <span key={t} className="whitespace-nowrap before:inline-block before:w-3 before:text-center before:content-['·']">
                    {t}{" "}
                  </span>
                ))}
              </span>
            </span>
          </h2>
          {more && (
            <button
              type="button"
              aria-expanded={open}
              aria-label="Ajustar o acompanhamento"
              onClick={() => setOpen(!open)}
              className={cn("grid size-11 shrink-0 place-items-center rounded-full transition-colors [&_svg]:size-[18px]", open ? "bg-ink text-on-ink" : "bg-sunken text-ink hover:bg-raised")}
            >
              <SlidersHorizontal aria-hidden />
            </button>
          )}
        </div>
      ) : (
        !archived && (
          <div className="grid gap-3">
            <h2 className="text-[15px] font-semibold leading-snug text-ink">
              Acompanhamento
              <span className="block text-[13.5px] font-normal text-fg-2">Fechou um pacote? Toque na duração.</span>
            </h2>
            <Durations label="Começar" disabled={pending} onPick={begin} />
          </div>
        )
      )}

      {plan?.visits != null && (
        <div className="h-1.5 overflow-hidden rounded-full bg-sunken" aria-hidden>
          <div className="flex h-full" style={{ width: `${(Math.min(plan.visits, plan.done + plan.booked) / plan.visits) * 100}%` }}>
            <i className="h-full bg-ink" style={{ flexGrow: plan.done }} />
            <i className="h-full bg-ink/35" style={{ flexGrow: plan.booked }} />
          </div>
        </div>
      )}

      {ahead.length > 0 && (
        <p className="text-[13.5px] leading-snug tabular-nums text-fg-2">
          {ahead.length === 1 ? "Próxima" : "Próximas"}: <span className="text-ink">{daysText(ahead.map((s) => s.slice(0, 10)), today, 12)}</span>
        </p>
      )}

      {more && !open && (
        <>
          {canBook && (
            <Button type="button" variant="ink" className={H11} disabled={pending} onClick={() => book(plan)}>
              {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {pending ? "Um instante…" : plan.next.length === 1 ? "Marcar a próxima" : "Marcar as próximas"}
            </Button>
          )}
          {plan.ending && (
            <Button type="button" variant={canBook ? "secondary" : "ink"} className={H11} disabled={pending} onClick={() => begin(plan.months)}>
              Renovar por {monthsName(plan.months)}
            </Button>
          )}
          {tell && (
            <a href={tell} target="_blank" rel="noopener noreferrer" className={buttonClass("secondary", "md", cn(H11, "[&_svg]:size-[18px]"))}>
              <WhatsAppIcon />
              {ahead.length === 1 ? "Mandar a data" : "Mandar as datas"}
            </a>
          )}
          {plan.visits === null && !plan.ending && (
            <Button type="button" variant="secondary" className={H11} onClick={() => setOpen(true)}>
              Dizer quantas {word[1]}
            </Button>
          )}
        </>
      )}
      {note ? (
        <p role="status" className="text-[13.5px] leading-snug text-fg-2">
          {note}
        </p>
      ) : (
        more && !canBook && plan.far > 0 && <p className="text-[13.5px] leading-snug text-fg-2">{farText(plan.far)}</p>
      )}
      {plan?.after && <p className="text-[13.5px] leading-snug text-fg-2">Renovado até {whenText(plan.after, today)}</p>}

      {more && open && (
        <div ref={adjust} className="grid scroll-mb-28 scroll-mt-20 grid-cols-[minmax(0,1fr)] gap-4 border-t border-line pt-4">
          <Visits
            // o número que está valendo mudou: começa dele
            key={plan.visits ?? "sem"}
            plan={plan}
            word={word}
            pending={pending}
            onSave={(n) =>
              run(
                () => setMonthlyVisits(plan.id, n),
                (r) => {
                  setOpen(false);
                  toast.success(`Agora: ${countText(n, word)}`, undo(() => setMonthlyVisits(plan.id, r.was)));
                },
              )
            }
          />
          {!plan.after && (
            <div className="grid gap-2">
              <p className="text-[14px] font-semibold text-ink">Renovar por mais</p>
              <Durations label="Renovar por" disabled={pending} onPick={begin} />
            </div>
          )}
          <Button
            type="button"
            variant="danger"
            className={H11}
            disabled={pending}
            onClick={() =>
              run(
                () => endMonthly(plan.id, true),
                () => {
                  setOpen(false);
                  toast.success("Acompanhamento encerrado.", undo(() => endMonthly(plan.id, false)));
                },
              )
            }
          >
            Encerrar acompanhamento
          </Button>
        </div>
      )}
    </section>
  );
}

const Durations = ({ label, disabled, onPick }: { label: string; disabled: boolean; onPick: (months: number) => void }) => (
  <div className="grid grid-cols-2 gap-2 min-[400px]:grid-cols-4">
    {MONTHS.map((n) => (
      <Button key={n} type="button" variant="secondary" className={cn(H11, "px-0 text-[14px] font-semibold")} aria-label={`${label} ${monthsName(n)}`} disabled={disabled} onClick={() => onPick(n)}>
        {monthsName(n)}
      </Button>
    ))}
  </div>
);

/** Quantas vêm no período inteiro. Sem número, parte de uma por mês ou das que já existem */
function Visits({ plan, word, pending, onSave }: { plan: ClientPlanView; word: VisitWord; pending: boolean; onSave: (n: number) => void }) {
  const [n, setN] = useState(plan.visits ?? Math.max(plan.months, plan.done + plan.booked));
  const name = `${word[1].charAt(0).toUpperCase()}${word[1].slice(1)} no pacote`;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[14px] font-semibold text-ink">{name}</p>
        <Stepper label={name} text={String(n)} less={n > 1 ? () => setN(n - 1) : null} more={n < plan.months * MAX_MONTH_VISITS ? () => setN(n + 1) : null} />
      </div>
      {n !== plan.visits && (
        <Button type="button" variant="ink" className={H11} disabled={pending} onClick={() => onSave(n)}>
          Salvar
        </Button>
      )}
    </div>
  );
}
