import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { ACCEPTED } from "@/lib/home-kit";
import type { PeriodAgendaData, PeriodPerson } from "@/lib/home/period-agenda";
import type { HomeCtx } from "@/lib/home/types";
import { sectionHref } from "@/lib/store-sections";
import { cn } from "@/lib/utils";
import { DETAIL, FootRow, NAME, Rail, RowEnd, TodayHead } from "./day-agenda";

/** Hoje em Manhã, Tarde, Noite e A combinar, para quem atende sem hora marcada. Mesmo desenho da agenda com hora */
export function PeriodAgenda({ data: { today, more, empty, invite } }: { data: PeriodAgendaData; ctx: HomeCtx }) {
  const hour = invite && <FootRow href={sectionHref("servico")} icon={<CalendarClock />} title="Ligue a hora marcada" hint="O cliente escolhe o dia e a hora." />;
  // loja sem nada cadastrado: a página mostra o primeiro passo, e daqui fica só o convite
  if (!today.length && !empty) return hour ? <div className="glass glass-flat overflow-hidden rounded-[28px]">{hour}</div> : null;
  return (
    <section className={cn("glass glass-flat overflow-hidden rounded-[28px]", hour ? "pb-0" : "pb-1.5", "pt-2.5")} aria-labelledby="hoje">
      <TodayHead more={today.length > 0 ? { href: ACCEPTED, label: "Ver todos" } : null} />

      {today.map((part) => (
        <section key={part.title} aria-labelledby={`parte-${part.title}`} className="flex pl-5 [&:not(:last-child)]:border-b [&:not(:last-child)]:border-line-2">
          {/* duas palavras, duas linhas: "A combinar" cabe na coluna */}
          <h3 id={`parte-${part.title}`} className="flex min-h-[56px] w-[66px] shrink-0 items-center self-start text-[14px] font-bold leading-[1.15] tracking-[-0.015em] text-ink">
            {part.title}
          </h3>
          <People list={part.people} />
        </section>
      ))}
      {more > 0 && (
        <Link href={ACCEPTED} className="flex h-11 items-center pl-[108px] text-[13.5px] font-medium text-fg-2">
          Mais {more} hoje
        </Link>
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

const People = ({ list }: { list: PeriodPerson[] }) => (
  <ul className="min-w-0 flex-1">
    {list.map((p) => (
      <li key={p.id} className="group/item">
        <Link href={p.href} className="group flex min-h-[56px] items-stretch pr-4 transition-colors hover:bg-hover active:bg-hover sm:pr-5">
          <Rail />
          <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] content-center gap-0.5 py-2">
            <b className={cn(NAME, "text-[15.5px]")}>{p.name}</b>
            {p.detail && <span className={DETAIL}>{p.detail}</span>}
          </span>
          <RowEnd waiting={p.waiting} />
        </Link>
      </li>
    ))}
  </ul>
);
