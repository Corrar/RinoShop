import { Check } from "lucide-react";
import type { PeriodPart, PeriodPerson } from "@/lib/home/period-agenda";
import { cn } from "@/lib/utils";
import { ActRow } from "./act-row";
import { DETAIL, NAME, Rail, RowEnd } from "./day-agenda";

/** `onNote`: toque no que a loja anotou. Sem ele, a linha leva à Agenda */
type Taps = { onNote?: (p: PeriodPerson) => void };
const LINK = "flex min-h-[56px] items-stretch pr-4 transition-colors hover:bg-hover active:bg-hover sm:pr-5";

/** Manhã, Tarde, Noite e A combinar, com as pessoas de cada parte */
export const Parts = ({ list, onNote }: { list: PeriodPart[] } & Taps) =>
  list.map((part) => (
    <section key={part.title} aria-label={part.title} className="flex pl-5 [&:not(:last-child)]:border-b [&:not(:last-child)]:border-line-2">
      {/* duas palavras, duas linhas: "A combinar" cabe na coluna */}
      <h3 className="flex min-h-[56px] w-[66px] shrink-0 items-center self-start text-[14px] font-bold leading-[1.15] tracking-[-0.015em] text-ink">{part.title}</h3>
      <People list={part.people} onNote={onNote} />
    </section>
  ));

export const People = ({ list, onNote }: { list: PeriodPerson[] } & Taps) => (
  <ul className="min-w-0 flex-1">
    {list.map((p) => {
      const text = (
        <>
          <Rail />
          <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] content-center gap-0.5 py-2">
            <b className={cn(NAME, "text-[15.5px]")}>{p.name}</b>
            {p.detail && <span className={DETAIL}>{p.detail}</span>}
          </span>
        </>
      );
      if (p.note && onNote)
        return (
          <li key={p.id} className="group/item flex">
            <button type="button" onClick={() => onNote(p)} className={cn("group w-full text-left", LINK)}>
              {text}
              <RowEnd waiting={false} />
            </button>
          </li>
        );
      return (
        <ActRow key={p.id} act={p.act ?? null} href={p.href} name={p.name} text={p.detail} link={LINK} end={p.done ? <Check className="ml-2 size-[18px] shrink-0 self-center text-mint-deep" aria-label="Concluído" /> : <RowEnd waiting={p.waiting} />}>
          {text}
        </ActRow>
      );
    })}
  </ul>
);
