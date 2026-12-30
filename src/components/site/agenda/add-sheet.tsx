"use client";

import type { ReactNode } from "react";
import { CalendarPlus, ChevronRight, Download } from "lucide-react";
import { SlotSheet } from "@/components/site/slot/slot-sheet";
import { dayName } from "@/lib/calendar-grid";
import { customerGoogleLink, eventPage } from "@/lib/customer-calendar";
import { hoursText, type MyAgendaItem } from "@/lib/my-agenda";
import { slotDay } from "@/lib/preferred-slot";

/** "Pôr na minha agenda": o horário no calendário que a pessoa já usa */
export function AddSheet({ open, onClose, item, token, site, now }: { open: boolean; onClose: () => void; item: MyAgendaItem; /** pedido sem conta: a chave vai só no pedido do arquivo */ token: string | null; site: string; now: Date }) {
  const query = new URLSearchParams({ ...(token && { t: token }), ...(item.visitId && { horario: item.visitId }) }).toString();
  const google = customerGoogleLink(item, eventPage(site, item.orderId, token === null));
  return (
    <SlotSheet open={open} onClose={onClose} busy={false} title="Pôr na minha agenda" text={`${item.services}. ${dayName(item.day, slotDay(now, 0, item.tz))}, ${hoursText(item)}.`}>
      <div className="grid gap-3 overflow-y-auto px-4 pb-5">
        <div className="divide-y divide-line overflow-hidden rounded-[22px] bg-card shadow-float">
          {google && <Choice href={google} icon={<CalendarPlus />} title="Google Agenda" hint="Abre com tudo preenchido" onClick={onClose} />}
          <Choice href={`/api/pedido/${item.orderId}/agenda.ics${query && `?${query}`}`} icon={<Download />} title="iPhone, Outlook e outros" hint="Baixa o arquivo do horário" onClick={onClose} />
        </div>
        <p className="px-1 text-[12.5px] leading-snug text-fg-2">Se remarcar, ponha de novo.</p>
      </div>
    </SlotSheet>
  );
}

function Choice({ href, icon, title, hint, onClick }: { href: string; icon: ReactNode; title: string; hint: string; onClick: () => void }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" onClick={onClick} className="flex min-h-[60px] items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-sunken/60 active:bg-sunken">
      <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-ink [&_svg]:size-[18px]">
        {icon}
      </span>
      <span className="grid min-w-0 flex-1 leading-tight">
        <b className="text-[15px] font-semibold text-ink">{title}</b>
        <span className="mt-0.5 text-[12.5px] text-fg-2">{hint}</span>
      </span>
      <ChevronRight aria-hidden className="size-[18px] shrink-0 text-fg-3" />
    </a>
  );
}
