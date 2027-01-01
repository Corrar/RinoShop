import Link from "next/link";
import { CalendarPlus, ChevronRight, MapPin } from "lucide-react";
import { DayCard } from "@/components/motoboy/day-card";
import { workCalendarLink } from "@/lib/courier/day-calendar";
import { PLACES } from "@/lib/courier/places";
import { hourText, stageTag } from "@/components/motoboy/text";
import { card, GroupLabel, softButton, Tag } from "@/components/motoboy/ui";
import { byDate, type RiderDay } from "./days";

const dealHref = (d: RiderDay) => PLACES.app.deal(d.dealId);
const hours = (d: RiderDay) => `${hourText(d.start, d.tz)} às ${hourText(d.end, d.tz)}`;

/** O cartão com os botões do passo de agora */
export function StepCard({ day: d, now }: { day: RiderDay; now: string }) {
  const place = { storeName: d.storeName, slug: d.slug, phone: d.phone, mapHref: d.route, gone: d.slug === null, where: [hours(d), d.address].filter(Boolean).join(". ") };
  return <DayCard day={d} terms={null} tz={d.tz} now={now} dealHref={dealHref(d)} ordersHref={PLACES.app.orders} place={place} />;
}

/** Os dias marcados, por data. O de hoje já vem com os botões; os outros, só loja, horário e caminho */
export function Agenda({ days, now }: { days: RiderDay[]; now: string }) {
  return byDate(days, now).map((g) => (
    <section key={g.title} className="grid grid-cols-[minmax(0,1fr)] gap-2">
      <h3 className="px-1 text-[14.5px] font-bold tracking-[-0.01em] text-ink">{g.title}</h3>
      {g.days.map((d) => (g.title === "Hoje" || g.title === "Agora" ? <StepCard key={d.id} day={d} now={now} /> : <NextDay key={d.id} day={d} />))}
    </section>
  ));
}

function NextDay({ day: d }: { day: RiderDay }) {
  const tag = stageTag(d);
  return (
    <article className={`${card} grid grid-cols-[minmax(0,1fr)] gap-3`}>
      <Link href={dealHref(d)} className="-m-1.5 flex min-h-11 items-center gap-3 rounded-[14px] p-1.5 transition-colors hover:bg-sunken/60 active:bg-sunken">
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="flex items-center gap-2">
            <b className="min-w-0 truncate text-[15.5px] font-bold tracking-[-0.01em] text-ink">{d.storeName}</b>
            <Tag tone={tag.tone}>{tag.label}</Tag>
          </span>
          <span className="text-[14px] font-semibold leading-snug text-ink">{hours(d)}</span>
          {d.address && <span className="text-[13px] leading-snug text-fg-2 [overflow-wrap:anywhere]">{d.address}</span>}
        </span>
        <ChevronRight className="size-[18px] shrink-0 text-fg-3" aria-hidden />
      </Link>
      <div className="flex flex-wrap gap-2">
        {d.route && (
          <a href={d.route} target="_blank" rel="noopener noreferrer" className={`${softButton} flex-1`}>
            <MapPin className="size-4" aria-hidden /> Como chegar
          </a>
        )}
        <a href={workCalendarLink(d)} target="_blank" rel="noopener noreferrer" className={`${softButton} flex-1`}>
          <CalendarPlus className="size-4" aria-hidden /> Pôr na agenda
        </a>
      </div>
    </article>
  );
}

/** Nome de um bloco, com quantos itens ele tem */
export const Block = ({ title, count, alert }: { title: string; count?: number; alert?: boolean }) => (
  <div className="flex items-center gap-2">
    <GroupLabel>{title}</GroupLabel>
    {count ? <span className={`mt-1.5 inline-grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[12px] font-bold tabular-nums ${alert ? "bg-ink text-on-ink" : "bg-sunken text-fg-2"}`}>{count}</span> : null}
  </div>
);
