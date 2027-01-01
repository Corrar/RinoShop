import { ChevronDown } from "lucide-react";
import { SeeMore } from "@/components/painel/home/day-agenda";
import { SectionHead, SURFACE } from "@/components/painel/surface";
import type { CardField } from "@/lib/client-card";
import { whenText } from "@/lib/clients/forms";
import type { CustomerPage } from "@/lib/clients/light";
import { agoText, type CameWord } from "@/lib/clients/light-rules";
import { calledText } from "@/lib/clients/return-text";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { CardForm } from "./card-form";
import { ChatButton } from "./chat-button";
import { Identity } from "./identity";
import { RemoveCard } from "./remove-card";
import { ReturnPicker } from "./return-picker";

export function CustomerSheet({ person: p, one, came, fields, note, open, ask, message, today }: {
  person: CustomerPage;
  /** "cliente" ou "paciente" */
  one: string;
  came: CameWord;
  fields: readonly CardField[];
  note: boolean;
  /** o cofre está pronto */
  open: boolean;
  /** falta a confirmação da primeira anotação */
  ask: boolean;
  /** passou da data: a conversa já vai escrita */
  message?: string;
  today: string;
}) {
  const writes = note || fields.length > 0;
  // fechadas, as anotações mostram o que já foi escrito, ou o que cabe ali
  const written = p.card && [...fields.map((f) => p.card!.fields[f.key]), note && p.card.note].filter(Boolean).join(" · ");
  const hint = [...fields.map((f) => f.label), ...(fields.length ? [] : ["Observação"])].join(", ");
  return (
    <>
      <section className={cn(SURFACE, "grid gap-4 p-5 sm:p-6")}>
        <Identity id={p.id} name={p.name} phone={p.phone} seen={<Facts p={p} came={came} today={today} />} one={one} ask={ask} canEdit={open && !p.card?.broken}>
          <ChatButton id={p.id} phone={p.phone} message={message} />
        </Identity>
      </section>

      {/* quem já tem dia marcado não precisa de lembrete para voltar */}
      {(!p.next || p.returnOn) && (
        <section className={cn(SURFACE, "grid gap-4 p-5 sm:p-6")}>
          <SectionHead title="Volta em" caption={calledText(p, today)} />
          {open || p.returnOn ? <ReturnPicker id={p.id} day={p.returnOn} due={p.due} today={today} open={open} /> : <Closed />}
        </section>
      )}

      {writes && (
        <details className={cn(SURFACE, "group/notes")}>
          <summary className="flex min-h-[64px] cursor-pointer list-none items-center gap-3 px-5 py-3 sm:px-6 [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">
              <b className="block text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink">Anotações</b>
              <span className="block truncate text-[13.5px] leading-snug text-fg-2 group-open/notes:hidden">{written || hint}</span>
            </span>
            <ChevronDown className="size-5 shrink-0 text-fg-3 transition-transform group-open/notes:rotate-180 motion-reduce:transition-none" aria-hidden />
          </summary>
          <div className="px-5 pb-5 sm:px-6 sm:pb-6">
            {!open ? (
              <Closed />
            ) : p.card?.broken ? (
              <p className="text-[14.5px] leading-snug text-fg-2">Não consegui abrir estas anotações. Nada foi apagado.</p>
            ) : (
              <CardForm id={p.id} fields={fields} note={note} data={p.card} ask={ask} />
            )}
          </div>
        </details>
      )}

      {p.visits.length > 0 && (
        <section className={cn(SURFACE, "grid gap-3 p-5 sm:p-6")}>
          <SectionHead title="Últimas vezes" />
          <ul className="divide-y divide-line">
            {p.visits.slice(0, SHOWN).map((v) => (
              <Visit key={v.id} v={v} today={today} />
            ))}
          </ul>
          {p.visits.length > SHOWN && (
            <SeeMore n={p.visits.length - SHOWN}>
              <ul className="divide-y divide-line border-t border-line">
                {p.visits.slice(SHOWN).map((v) => (
                  <Visit key={v.id} v={v} today={today} />
                ))}
              </ul>
            </SeeMore>
          )}
        </section>
      )}

      {p.card && <RemoveCard id={p.id} />}
    </>
  );
}

const SHOWN = 3;

const Visit = ({ v, today }: { v: CustomerPage["visits"][number]; today: string }) => (
  <li className="flex min-h-11 items-center justify-between gap-4 py-2 text-[14.5px]">
    <span className="min-w-0 break-words text-ink">{v.items || "Atendimento"}</span>
    <span className="shrink-0 tabular-nums text-fg-2">{whenText(v.day, today)}</span>
  </li>
);

/** O essencial em poucos números. O que não existe não ocupa lugar */
function Facts({ p, came, today }: { p: CustomerPage; came: CameWord; today: string }) {
  const facts = [
    p.next && { label: "Marcado para", value: whenText(p.next, today) },
    p.last && { label: came === "Veio" ? "Última vez" : came === "Pediu" ? "Último pedido" : "Último serviço", value: agoText(p.last, today) },
    p.times > 1 && { label: "Vezes", value: String(p.times) },
    p.spent && { label: "Já gastou", value: money(p.spent) },
  ].filter((f) => !!f);
  if (!facts.length) return <p className="text-[14.5px] leading-snug text-fg-2">Ainda sem atendimento</p>;
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line-2 pt-4">
      {facts.map((f) => (
        <div key={f.label} className="min-w-0">
          <dt className="text-[13px] leading-snug text-fg-2">{f.label}</dt>
          <dd className="truncate text-[16px] font-semibold leading-snug tabular-nums text-ink first-letter:uppercase">{f.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const Closed = () => <p className="text-[14.5px] leading-snug text-fg-2">Não disponível agora.</p>;
