"use client";

import { useRouter } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { WhatsAppIcon } from "@/components/site/icons";
import { Button, buttonClass, ButtonLink } from "@/components/ui/button";
import { spanText } from "@/lib/calendar-grid";
import { whenText } from "@/lib/clients/forms";
import type { ReturnSlot } from "@/lib/clients/return-slot";
import { markedMessage, shortSlot, type Contact } from "@/lib/clients/return-text";
import { slotText } from "@/lib/preferred-slot";
import type { StoreZone } from "@/lib/store-zone";
import { whatsappLink } from "@/lib/utils";
import { useMarkReturn, type Marked } from "./use-mark-return";

type Props = {
  clientId: string;
  next: { slot: string } | null;
  returnOn: string | null;
  /** horário livre perto do retorno, quando ainda não há consulta marcada */
  suggestion: ReturnSlot | null;
  contact: Contact | null;
  today: string;
  tz: StoreZone;
};
/** A folha de nova consulta já nesta pessoa e perto do dia de voltar. O que passou vira hoje, o dia em que a agenda abre */
export const bookHref = (clientId: string, day: string | null, today: string) => `/painel/agenda?novo=1&paciente=${clientId}${day && day > today ? `&dia=${day}` : ""}`;

const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** A próxima consulta. Com retorno e sem nada marcado, já traz o horário: um toque marca */
export function NextVisit(p: Props) {
  const router = useRouter();
  const { pending, marked, mark } = useMarkReturn(() => router.refresh());
  return <NextVisitView {...p} pending={pending} marked={marked} onMark={(s) => mark(p.clientId, s)} />;
}

export function NextVisitView({ clientId, next, returnOn, suggestion, contact, today, tz, pending, marked, onMark }: Props & { pending: boolean; marked: Marked | null; onMark: (s: ReturnSlot) => void }) {
  const offer = next ? null : suggestion;
  const other = bookHref(clientId, offer?.day ?? returnOn, today);
  // só quem ela acabou de marcar: o resto a agenda lembra
  const tell = next && marked?.slot === next.slot && contact ? whatsappLink(contact.phone, markedMessage(contact, next.slot)) : null;
  const back = returnOn && `Voltar ${whenText(returnOn, today)}`;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3 px-5 py-3">
      <div className="flex min-h-11 items-center gap-3">
        <CalendarDays className="size-5 shrink-0 text-ink" aria-hidden />
        <p className="min-w-0 flex-1 text-[15px] font-semibold leading-snug text-ink" aria-live="polite">
          {next ? upper(slotText(next.slot, undefined, { tz })).replace(" às ", " às\u00a0") : offer ? back : "Próxima consulta"}
          <span className="block text-[13.5px] font-normal text-fg-2">
            {next ? "Próxima consulta" : offer ? `Sugestão: ${shortSlot(`${offer.day}|${offer.time}`, today)} · ${spanText(offer.minutes)}` : (back ?? "Nenhuma marcada")}
          </span>
        </p>
        {next ? (
          <ButtonLink href={`/painel/agenda?dia=${next.slot.slice(0, 10)}`} variant="secondary" className="h-11 shrink-0">
            Ver
          </ButtonLink>
        ) : (
          !offer && (
            <ButtonLink href={other} variant="secondary" className="h-11 shrink-0">
              Marcar<span className="sr-only"> consulta</span>
            </ButtonLink>
          )
        )}
      </div>
      {offer && (
        <div className="grid grid-cols-2 gap-2 pb-1">
          <Button type="button" variant="ink" className="h-11" disabled={pending} onClick={() => onMark(offer)}>
            {pending ? "Marcando…" : "Marcar"}
          </Button>
          <ButtonLink href={other} variant="secondary" className="h-11">
            Outro horário
          </ButtonLink>
        </div>
      )}
      {tell && (
        <a href={tell} target="_blank" rel="noopener noreferrer" className={buttonClass("ink", "md", "mb-1 h-11! [&_svg]:size-[18px]")}>
          <WhatsAppIcon />
          Avisar no WhatsApp
        </a>
      )}
    </div>
  );
}
