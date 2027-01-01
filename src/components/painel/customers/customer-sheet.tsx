import { SectionHead, SURFACE } from "@/components/painel/surface";
import type { CardField } from "@/lib/client-card";
import { whenText } from "@/lib/clients/forms";
import type { CustomerPage } from "@/lib/clients/light";
import { seenText } from "@/lib/clients/light-rules";
import { calledText } from "@/lib/clients/return-text";
import { cn } from "@/lib/utils";
import { CardForm } from "./card-form";
import { ChatButton } from "./chat-button";
import { Identity } from "./identity";
import { RemoveCard } from "./remove-card";
import { ReturnPicker } from "./return-picker";

export function CustomerSheet({ person: p, one, fields, note, open, ask, message, today }: {
  person: CustomerPage;
  /** "cliente" ou "paciente" */
  one: string;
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
  return (
    <>
      <section className={cn(SURFACE, "grid gap-4 p-5 sm:p-6")}>
        <Identity id={p.id} name={p.name} phone={p.phone} seen={seenText(p, today)} one={one} ask={ask} canEdit={open && !p.card?.broken}>
          <ChatButton id={p.id} phone={p.phone} message={message} />
        </Identity>
      </section>

      <section className={cn(SURFACE, "grid gap-4 p-5 sm:p-6")}>
        <SectionHead title="Volta em" caption={calledText(p, today)} />
        {open || p.returnOn ? <ReturnPicker id={p.id} day={p.returnOn} due={p.due} today={today} open={open} /> : <Closed />}
      </section>

      {writes && (
        <section className={cn(SURFACE, "grid gap-4 p-5 sm:p-6")}>
          <SectionHead title="Anotações" />
          {!open ? (
            <Closed />
          ) : p.card?.broken ? (
            <p className="text-[14.5px] leading-snug text-fg-2">Não consegui abrir estas anotações. Nada foi apagado.</p>
          ) : (
            <CardForm id={p.id} fields={fields} note={note} data={p.card} ask={ask} />
          )}
        </section>
      )}

      {p.visits.length > 0 && (
        <section className={cn(SURFACE, "grid gap-3 p-5 sm:p-6")}>
          <SectionHead title="Últimas vezes" />
          <ul className="divide-y divide-line">
            {p.visits.map((v) => (
              <li key={v.id} className="flex min-h-11 items-center justify-between gap-4 py-2 text-[14.5px]">
                <span className="min-w-0 break-words text-ink">{v.items || "Atendimento"}</span>
                <span className="shrink-0 tabular-nums text-fg-2">{whenText(v.day, today)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {p.card && <RemoveCard id={p.id} />}
    </>
  );
}

const Closed = () => <p className="text-[14.5px] leading-snug text-fg-2">Não disponível agora.</p>;
