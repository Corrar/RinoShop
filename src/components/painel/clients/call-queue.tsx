"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { CheckCheck } from "lucide-react";
import { endMonthly, startMonthly } from "@/app/painel/pacientes/[id]/monthly-actions";
import { called, findSlot, noReturn, undoNoReturn } from "@/app/painel/pacientes/return-actions";
import { CourierSheet } from "@/components/painel/courier/sheet";
import { WhatsAppIcon } from "@/components/site/icons";
import { Button, buttonClass, ButtonLink } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { spanText } from "@/lib/calendar-grid";
import { whenText } from "@/lib/clients/forms";
import { renewMessage } from "@/lib/clients/plan-rules";
import type { CallRow, EndingPlan } from "@/lib/clients/queue";
import type { ReturnSlot } from "@/lib/clients/return-slot";
import { backMessage, calledText, markedMessage, shortSlot } from "@/lib/clients/return-text";
import { monthsName } from "@/lib/monthly";
import { runAction } from "@/lib/safe-action";
import { cn, whatsappLink } from "@/lib/utils";
import { bookHref } from "./next-visit";
import { useMarkReturn } from "./use-mark-return";

/** Tempo para o WhatsApp abrir antes de a folha passar para a próxima: o link não pode mudar de pessoa no meio do toque */
const LEAVE_MS = 400;

/** Chama um por um quem é para voltar. `link`: a página da loja, quando dá para a pessoa marcar sozinha */
export function CallAll({ people, link, today }: { people: CallRow[]; link: string | null; today: string }) {
  // a fila da hora em que abriu: quem sai dela no caminho não muda a conta
  const [open, setOpen] = useState<CallRow[] | null>(null);
  return (
    <>
      {people.length > 0 && (
        <Button type="button" variant="ink" size="lg" className="w-full sm:w-auto sm:justify-self-start [&_svg]:size-[18px]" onClick={() => setOpen(people)}>
          <WhatsAppIcon />
          {people.length === 1 ? "Chamar de volta" : `Chamar todos (${people.length})`}
        </Button>
      )}
      {open && <CallSheet list={open} link={link} today={today} onClose={() => setOpen(null)} />}
    </>
  );
}

function CallSheet({ list, link, today, onClose }: { list: CallRow[]; link: string | null; today: string; onClose: () => void }) {
  const [at, setAt] = useState(0);
  const [slots, setSlots] = useState<Record<string, ReturnSlot | null>>({});
  const [taken, setTaken] = useState(0);
  const [busy, setBusy] = useState(false);
  const leaving = useRef(false);
  const { pending, marked, mark } = useMarkReturn((id) => {
    setSlots((all) => Object.fromEntries(Object.entries(all).filter(([k]) => k !== id)));
    setTaken((n) => n + 1);
  });
  const person = list.at(at);
  const id = person?.id;

  useEffect(() => {
    if (!id) return;
    let on = true;
    findSlot(id)
      .catch(() => null)
      .then((slot) => on && setSlots((all) => ({ ...all, [id]: slot })));
    return () => {
      on = false;
    };
  }, [id, taken]);

  const next = () => {
    leaving.current = false;
    setAt((n) => n + 1);
  };
  /** o link já leva ao WhatsApp; na volta, a próxima está na tela */
  function leave(e: MouseEvent, mine?: () => void) {
    if (leaving.current) return e.preventDefault();
    leaving.current = true;
    mine?.();
    window.setTimeout(next, LEAVE_MS);
  }
  async function drop(p: CallRow) {
    setBusy(true);
    const r = await runAction(() => noReturn(p.id, p.plan?.id));
    setBusy(false);
    if (!r?.ok) return;
    toast.success("Saiu da fila.", { label: "Desfazer", run: () => void runAction(() => undoNoReturn(p.id, p.returnOn, p.plan?.id)) });
    next();
  }
  async function renew(p: CallRow, { id, months }: EndingPlan) {
    setBusy(true);
    const r = await runAction(() => startMonthly(p.id, months, id));
    setBusy(false);
    if (!r?.ok) return;
    toast.success(`Renovado: ${monthsName(months)}.`, { label: "Desfazer", run: () => void runAction(() => endMonthly(r.id, true)) });
    next();
  }

  return (
    <CourierSheet title="Chamar de volta" text={person && list.length > 1 ? `${at + 1} de ${list.length}` : undefined} onClose={onClose}>
      {person ? (
        <CallCard
          person={person}
          link={link}
          today={today}
          slot={slots[person.id]}
          marked={marked?.clientId === person.id ? marked.slot : null}
          busy={busy || pending}
          last={at === list.length - 1}
          onCall={(e) => leave(e, () => void runAction(() => called(person.id)))}
          onTell={(e) => leave(e)}
          onMark={(s) => mark(person.id, s)}
          onRenew={(plan) => renew(person, plan)}
          onDrop={() => drop(person)}
          onNext={next}
        />
      ) : (
        <div className="grid justify-items-center gap-1 pb-2 pt-4 text-center">
          <span className="mb-2 grid size-14 place-items-center rounded-full bg-sunken text-ink">
            <CheckCheck className="size-6" aria-hidden />
          </span>
          <p role="status" className="text-[19px] font-semibold tracking-[-0.01em] text-ink">
            Fim da fila
          </p>
          <Button type="button" variant="ink" size="lg" className="mt-4 w-full" onClick={onClose}>
            Fechar
          </Button>
        </div>
      )}
    </CourierSheet>
  );
}

const WIDE = "w-full [&_svg]:size-[18px]";

/** Uma pessoa da fila. `slot` undefined = ainda procurando; null = sem horário livre por perto */
export function CallCard({ person: p, link, today, slot, marked, busy, last, onCall, onTell, onMark, onRenew, onDrop, onNext }: {
  person: CallRow;
  link: string | null;
  today: string;
  slot: ReturnSlot | null | undefined;
  /** o horário que acabou de ser marcado */
  marked: string | null;
  busy: boolean;
  last: boolean;
  onCall: (e: MouseEvent) => void;
  onTell: (e: MouseEvent) => void;
  onMark: (s: ReturnSlot) => void;
  onRenew: (p: EndingPlan) => void;
  onDrop: () => void;
  onNext: () => void;
}) {
  const when = p.plan ? p.plan.text : p.returnOn === today ? "É para voltar hoje" : p.returnOn && `Era para voltar ${whenText(p.returnOn, today)}`;
  const chat = p.contact && whatsappLink(p.contact.phone, marked ? markedMessage(p.contact, marked) : p.plan ? renewMessage(p.contact, p.plan, today, link) : backMessage(p.contact, link));
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
      <div aria-live="polite">
        <p className="break-words text-[24px] font-bold leading-tight tracking-[-0.025em] text-ink">{p.name}</p>
        <p className="mt-1 text-[14.5px] leading-snug text-fg-2">{marked ? `Marcado: ${shortSlot(marked, today)}` : [when, calledText(p, today), slot && `${slot.kind ? "Consulta" : "Retorno"} de ${spanText(slot.minutes)}`].filter(Boolean).join(" · ")}</p>
        {!chat ? <p className="mt-1 text-[14.5px] text-fg-2">Sem telefone na ficha.</p> : p.contact?.of && <p className="mt-1 text-[14.5px] text-fg-2">Falar com {p.contact.name || "o responsável"}</p>}
      </div>
      <div className="grid gap-2">
        {chat && (
          <a href={chat} target="_blank" rel="noopener noreferrer" onClick={marked ? onTell : onCall} className={buttonClass("ink", "lg", WIDE)}>
            <WhatsAppIcon />
            {marked ? "Avisar no WhatsApp" : "Chamar no WhatsApp"}
          </a>
        )}
        {marked ? (
          <Button type="button" variant="secondary" size="lg" className={WIDE} onClick={onNext}>
            {last ? "Terminar" : "Próxima pessoa"}
          </Button>
        ) : (
          <>
            {p.plan && (
              <Button type="button" variant={chat ? "secondary" : "ink"} size="lg" className={WIDE} disabled={busy} onClick={() => onRenew(p.plan!)}>
                Renovar por {monthsName(p.plan.months)}
              </Button>
            )}
            {/* na fila só pelo acompanhamento: renova aqui, e marca na ficha */}
            {!p.returnOn && !slot ? null : slot === null ? (
              <ButtonLink href={bookHref(p.id, p.returnOn, today)} variant="secondary" size="lg" className={WIDE}>
                Marcar consulta
              </ButtonLink>
            ) : (
              <Button type="button" variant={chat || p.plan ? "secondary" : "ink"} size="lg" className={cn(WIDE, "tabular-nums")} disabled={!slot || busy} onClick={() => slot && onMark(slot)}>
                {slot ? `Marcar ${shortSlot(`${slot.day}|${slot.time}`, today)}` : "Procurando horário…"}
              </Button>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="ghost" className="h-11" disabled={busy} onClick={onDrop}>
                Não vai voltar
              </Button>
              <Button type="button" variant="ghost" className="h-11" disabled={busy} onClick={onNext}>
                Pular
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
