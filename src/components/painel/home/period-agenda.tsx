import { CalendarClock } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import type { PeriodAgendaData } from "@/lib/home/period-agenda";
import type { HomeCtx } from "@/lib/home/types";
import { sectionHref } from "@/lib/store-sections";
import { cn } from "@/lib/utils";
import { FootRow, SeeMore, TodayHead } from "./day-agenda";
import { Parts, People } from "./period-parts";

/** Hoje em Manhã, Tarde, Noite e A combinar, para quem atende sem hora marcada. Mesmo desenho da agenda com hora */
export function PeriodAgenda({ data: { today, more, rest = [], empty, invite } }: { data: PeriodAgendaData; ctx: HomeCtx }) {
  const hour = invite && <FootRow href={sectionHref("servico")} icon={<CalendarClock />} title="Ligue a hora marcada" hint="O cliente escolhe o dia e a hora." />;
  // loja sem nada cadastrado: a página mostra o primeiro passo, e daqui fica só o convite
  if (!today.length && !empty) return hour ? <div className="glass glass-flat overflow-hidden rounded-[28px]">{hour}</div> : null;
  return (
    <section className={cn("glass glass-flat overflow-hidden rounded-[28px]", hour ? "pb-0" : "pb-1.5", "pt-2.5")} aria-labelledby="hoje">
      <TodayHead more={today.length > 0 ? { href: "/painel/agenda", label: "Ver agenda" } : null} />

      <Parts list={today} />
      {rest.length > 0 && (
        <SeeMore n={more} className="pl-[108px]">
          <Parts list={rest} />
        </SeeMore>
      )}

      {empty && (
        <>
          <p className="px-5 pb-3 text-[15.5px] font-semibold leading-tight text-ink">{empty.title}</p>
          {empty.next && (
            <section aria-labelledby="proximo-dia" className="border-t border-line-2 pl-5 pt-3">
              <h3 id="proximo-dia" className="text-[14px] font-semibold leading-tight text-fg-2">
                {empty.next.title}
              </h3>
              <People list={empty.next.people} />
            </section>
          )}
          {empty.step && (
            <div className="px-5 pb-3 pt-1">
              <ButtonLink href={empty.step.href} variant="ink" className="h-11 w-full text-[14.5px] font-semibold sm:w-auto">
                {empty.step.label}
              </ButtonLink>
            </div>
          )}
        </>
      )}
      {hour && <div className="border-t border-line-2">{hour}</div>}
    </section>
  );
}
