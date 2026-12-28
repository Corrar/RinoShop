"use client";

import { useState } from "react";
import { CalendarOff, CalendarX2, Check, Undo2 } from "lucide-react";
import { returnSent } from "@/app/painel/agenda/actions";
import { blockDays, blockHours, blockText, blockWho, type AgendaBlock, type BoardDay } from "@/lib/agenda-board";
import { runAction } from "@/lib/safe-action";
import { cn } from "@/lib/utils";
import { SURFACE } from "../surface";
import { WhatsLink } from "./item-row";
import { PILL, TITLE } from "./ui";

export type ReturnRow = { orderId: string; name: string; phone: string; service: string; ago: number; text: string };

/** Folgas: fechar o dia que está na tela, bloquear vários dias, e as que já estão marcadas */
export function DaysOff({ list, pros, day, onRelease, onPeriod }: { list: AgendaBlock[]; pros: BoardDay["pros"]; day: { closed: boolean; text: string; onToggle: () => void } | null; onRelease: (b: AgendaBlock) => void; onPeriod: () => void }) {
  return (
    <section className={cn(SURFACE, "overflow-hidden pb-1")} aria-labelledby="agenda-folgas">
      <div className="px-4 pb-4 pt-5 sm:px-5">
        <h2 id="agenda-folgas" className={TITLE}>
          Folgas
        </h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {day && (
            <button type="button" onClick={day.onToggle} className={PILL}>
              {day.closed ? <Undo2 aria-hidden /> : <CalendarX2 aria-hidden />}
              {day.text}
            </button>
          )}
          <button type="button" onClick={onPeriod} className={PILL}>
            <CalendarOff aria-hidden /> Férias ou vários dias
          </button>
        </div>
      </div>
      {list.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {list.map((b) => (
            <li key={b.id} className="flex min-h-14 items-center gap-3 px-4 py-2.5 sm:px-5">
              <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)]">
                <b className="truncate text-[14.5px] font-semibold text-ink">{b.note || "Folga"}</b>
                <span className="text-[12.5px] leading-snug text-fg-2">{[blockDays(b), blockHours(b), blockWho(b, pros)].filter(Boolean).join(" · ")}</span>
              </span>
              <button type="button" onClick={() => onRelease(b)} aria-label={`Liberar: ${blockText(b, pros)}`} className={PILL}>
                Liberar
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Quem já passou do prazo do serviço e não recebe aviso: a loja chama no WhatsApp e tira da lista */
export function Returns({ list }: { list: ReturnRow[] }) {
  const [gone, setGone] = useState<string[]>([]);
  const [called, setCalled] = useState<string[]>([]);
  const left = list.filter((r) => !gone.includes(r.orderId));
  if (!left.length) return null;
  async function done(id: string) {
    setGone((l) => [...l, id]);
    const res = await runAction(() => returnSent(id));
    if (!res?.ok) setGone((l) => l.filter((x) => x !== id));
  }
  return (
    <section className={cn(SURFACE, "overflow-hidden pb-1")} aria-labelledby="agenda-voltar">
      <div className="px-4 pb-2.5 pt-5 sm:px-5">
        <h2 id="agenda-voltar" className={TITLE}>
          Hora de voltar
        </h2>
        <p className="mt-0.5 text-[13px] leading-snug text-fg-2">Já está na época de marcar de novo.</p>
      </div>
      <ul className="divide-y divide-line border-t border-line">
        {left.map((r) => (
          <li key={r.orderId} className="flex items-center gap-2 py-3 pl-4 pr-3 sm:pl-5 sm:pr-4">
            <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5">
              <b className="truncate text-[15px] font-semibold leading-tight text-ink">{r.name}</b>
              <span className="truncate text-[12.5px] text-fg-2">
                há {r.ago} dias · {r.service}
              </span>
            </span>
            <WhatsLink phone={r.phone} text={r.text} label={`Chamar ${r.name} no WhatsApp`} onClick={() => setCalled((l) => [...l, r.orderId])}>
              Chamar
            </WhatsLink>
            <button
              type="button"
              onClick={() => done(r.orderId)}
              aria-label={`Já falei com ${r.name}, tirar da lista`}
              title="Já falei"
              className={cn("hit relative grid size-9 shrink-0 place-items-center rounded-full transition-colors [&_svg]:size-[17px]", called.includes(r.orderId) ? "bg-ink text-on-ink" : "bg-sunken text-fg-2 hover:text-ink")}
            >
              <Check aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
