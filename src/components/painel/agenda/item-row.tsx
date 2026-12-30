"use client";

import Link from "next/link";
import { BellRing, ChevronRight } from "lucide-react";
import type { AgendaItem } from "@/lib/agenda-blocks";
import { itemState, needsRemind } from "@/lib/agenda-board";
import type { AgendaTone } from "@/lib/agenda-colors";
import { spanText } from "@/lib/calendar-grid";
import { orderPanelUrl } from "@/lib/order-details";
import type { StoreZone } from "@/lib/store-zone";
import { cn, whatsappLink } from "@/lib/utils";
import { WhatsAppIcon } from "@/components/site/icons";

/** cor da situação, a mesma na lista e na folha */
export const STATE_TONE = { wait: "bg-coral-soft text-coral-deep", ok: "bg-mint-soft text-mint-deep", now: "bg-ink text-on-ink", done: "bg-sunken text-fg-2" };

export function WhatsLink({ phone, text, children, onClick, label }: { phone: string; text: string; children: React.ReactNode; onClick?: () => void; label: string }) {
  const href = whatsappLink(phone, text);
  if (!href) return null;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      onClick={onClick}
      className="inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-mint-soft px-4 text-[13px] font-semibold text-mint-deep transition-[filter,transform] hover:brightness-95 active:scale-[.98] [&_svg]:size-[15px]"
    >
      <WhatsAppIcon /> {children}
    </a>
  );
}

/** Começo da linha: hora, duração e a barra na cor de quem atende */
export function RowTime({ time, minutes, tone, done }: { time: string; minutes: number; tone: AgendaTone; done?: boolean }) {
  return (
    <>
      <span className="w-[52px] shrink-0 pt-px">
        <b className={cn("block text-[17px] font-bold leading-tight tracking-[-0.02em] tabular-nums", done ? "text-fg-2" : "text-ink")}>{time}</b>
        <span className="text-[12px] leading-snug text-fg-2">{spanText(minutes)}</span>
      </span>
      <i aria-hidden data-agenda={tone} className={cn("w-[3px] shrink-0 self-stretch rounded-full bg-(--ag)", done && "opacity-50")} />
    </>
  );
}

/** Um atendimento do dia: o toque abre o pedido, ou a folha dele com `onOpen` (loja com fichas); embaixo, o lembrete para quem não recebe aviso */
export function ItemRow({ i, now, tz, tone, showPro, onOpen }: { i: AgendaItem; now: Date; tz: StoreZone; tone: AgendaTone; showPro: boolean; onOpen?: () => void }) {
  const state = itemState(i, now, tz);
  const remind = needsRemind(i, now, tz);
  const kind = i.kind === "trial" ? "Aula experimental" : i.kind === "lesson" ? "Aula" : null;
  const body = (
    <>
      <RowTime time={i.time} minutes={i.minutes} tone={tone} done={state.tone === "done"} />
      <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5">
        <span className="flex min-w-0 items-center gap-2">
          <b className={cn("min-w-0 truncate text-[15.5px] font-semibold leading-tight tracking-[-0.01em]", state.tone === "done" ? "text-fg-2" : "text-ink")}>{i.name}</b>
          <span className={cn("ml-auto shrink-0 rounded-full px-2 py-1 text-[11.5px] font-semibold leading-none", STATE_TONE[state.tone], /* tela estreita: "Confirmado" é o normal, o nome precisa do espaço */ state.tone === "ok" && "max-[379px]:sr-only")}>{state.text}</span>
        </span>
        <span className="truncate text-[13px] leading-snug text-fg-2">
          {showPro && i.proName && <span className="font-medium text-ink">{i.proName} · </span>}
          {[kind, i.services].filter(Boolean).join(" · ")}
        </span>
        {i.reminded && (
          <span className="flex items-center gap-1 text-[12.5px] leading-snug text-fg-2">
            <BellRing className="size-3" aria-hidden /> Lembrete enviado
          </span>
        )}
      </span>
      {(onOpen || i.orderId) && <ChevronRight className="mt-0.5 size-4 shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5" aria-hidden />}
    </>
  );
  const box = "flex items-start gap-2.5 px-4 pt-3.5 sm:px-5";
  return (
    <li className="group/item">
      {onOpen ? (
        <button type="button" onClick={onOpen} className={cn("group w-full text-left transition-colors hover:bg-hover active:bg-hover", box, remind ? "pb-2" : "pb-3.5")}>
          {body}
        </button>
      ) : i.orderId ? (
        <Link href={orderPanelUrl(i.orderId)} className={cn("group transition-colors hover:bg-hover active:bg-hover", box, remind ? "pb-2" : "pb-3.5")}>
          {body}
        </Link>
      ) : (
        <div className={cn(box, remind ? "pb-2" : "pb-3.5")}>{body}</div>
      )}
      {remind && (
        <div className="px-4 pb-3.5 pl-[91px] sm:px-5 sm:pl-[95px]">
          <WhatsLink phone={i.phone} text={i.remindText} label={`Lembrar ${i.name} no WhatsApp`}>
            Lembrar no WhatsApp
          </WhatsLink>
        </div>
      )}
    </li>
  );
}
