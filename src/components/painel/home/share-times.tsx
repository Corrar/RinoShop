"use client";

import { useRouter } from "next/navigation";
import { CalendarClock } from "lucide-react";
import { markKitShared } from "@/app/painel/divulgar/actions";
import { copyText } from "@/components/site/copy-code-button";
import { buttonClass } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { BOOKING_LEAD_MINUTES, toMinutes } from "@/lib/booking";
import { minutesNow, slotDay } from "@/lib/preferred-slot";
import type { StoreZone } from "@/lib/store-zone";

const LISTED = 6;
const listText = (times: string[]) => new Intl.ListFormat("pt-BR").format(times.length > LISTED ? [...times.slice(0, LISTED), "outros"] : times);

/** Na linha, em 360 px, só cabem dois; a mensagem leva os outros */
const lineText = (times: string[]) => (times.length > 2 ? `Próximo: ${times[0]}` : listText(times));

/** "Tenho horário hoje: 14:00, 15:30 e 17:00. Marque aqui: link" */
export const timesText = (times: string[], url: string) => `Tenho horário hoje: ${listText(times)}. Marque aqui: ${url}`;

/** O Início pode ter ficado aberto: na hora do toque, só as horas que o cliente ainda consegue marcar */
export const stillFree = (times: string[], day: string, now: Date, tz: StoreZone) => (slotDay(now, 0, tz) === day ? times.filter((t) => toMinutes(t) >= minutesNow(now, tz) + BOOKING_LEAD_MINUTES) : []);

/** Horários livres de hoje; o botão abre o compartilhar do celular com o texto pronto. Sem ele (computador), copia */
export function ShareTimes({ times, url, day, tz }: { times: string[]; url: string | null; day: string; tz: StoreZone }) {
  const router = useRouter();
  async function share(link: string) {
    const left = stillFree(times, day, new Date(), tz);
    if (!left.length) {
      toast.error("Esses horários já passaram.");
      return router.refresh();
    }
    const text = timesText(left, link);
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return void markKitShared("whatsapp").catch(() => undefined);
      } catch (e) {
        if ((e as Error)?.name === "AbortError") return;
      }
    }
    if (!(await copyText(text))) return void toast.error("Não deu para copiar a mensagem.");
    toast.success("Mensagem copiada. Cole no WhatsApp ou no Instagram.");
    void markKitShared("copy").catch(() => undefined);
  }
  return (
    <div className="flex min-h-[64px] items-center gap-3.5 px-4 py-2.5 sm:px-5">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink/[.07] text-ink" aria-hidden>
        <CalendarClock className="size-[19px]" />
      </span>
      <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5">
        <b className="text-[15px] font-semibold leading-tight tracking-[-0.01em] text-ink">{times.length === 1 ? "1 horário livre" : `${times.length} horários livres`}</b>
        <span className="truncate text-[13px] leading-snug tabular-nums text-fg-2">{lineText(times)}</span>
      </span>
      {url && (
        <button type="button" onClick={() => void share(url)} aria-label="Divulgar horários livres" className={buttonClass("ink", "md", "h-11 shrink-0 px-4 text-[14px] font-semibold")}>
          Divulgar
        </button>
      )}
    </div>
  );
}
