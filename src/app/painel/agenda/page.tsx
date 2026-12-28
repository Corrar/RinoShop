import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, CalendarSync, ChevronRight } from "lucide-react";
import { AgendaView } from "@/components/painel/agenda/agenda-view";
import { BigHeader, SURFACE } from "@/components/painel/surface";
import { ButtonLink } from "@/components/ui/button";
import { agendaRange } from "@/lib/agenda-blocks";
import { storeTone } from "@/lib/agenda-colors";
import { longBlocks } from "@/lib/agenda-home";
import { miniDay, readAgendaView, viewRange } from "@/lib/agenda-views";
import { requireMerchant } from "@/lib/auth";
import { parseBooking, timeBookingOn } from "@/lib/booking";
import { addDays } from "@/lib/calendar-grid";
import { storeCourses } from "@/lib/courses-server";
import { slotDay } from "@/lib/preferred-slot";
import { returnsDue } from "@/lib/return-reminder";
import { sectionHref } from "@/lib/store-sections";
import { storeZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Agenda" };

export default async function AgendaPage({ searchParams }: PageProps<"/painel/agenda">) {
  const { store } = await requireMerchant();
  const booking = parseBooking(store.booking);
  if (!timeBookingOn(booking, store.openingHours)) return <Off noHours={booking.mode === "TIME"} />;

  const sp = await searchParams;
  const now = new Date();
  const tz = storeZone(store.state);
  const today = slotDay(now, 0, tz);
  const { view, day } = readAgendaView(sp, today);
  const { from, days } = viewRange(view, day);
  const [range, returns, longer, courses] = await Promise.all([agendaRange(store.id, from, days, now), returnsDue(store.id, now), longBlocks(store.id, today, addDays(today, 13)), storeCourses(store.id)]);
  const calendar = view === "dia" || view === "mes";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5">
      <AgendaView
        view={view}
        day={day}
        // o mês vai resumido: 42 dias inteiros pesariam no celular
        days={view === "dia" ? range.filter((d) => d.day === day) : view === "mes" ? [] : range}
        minis={calendar ? range.map(miniDay) : []}
        pros={booking.pros}
        now={now.toISOString()}
        tz={tz}
        storeName={store.name}
        plain={storeTone(store.brandColor)}
        startPro={booking.pros.length > 1 ? (booking.pros.find((p) => p.id === sp.quem)?.id ?? null) : null}
        returns={returns.map((r) => ({ orderId: r.orderId, name: r.name, phone: r.phone, service: r.service, ago: Math.floor((now.getTime() - r.completedAt.getTime()) / 86_400_000), text: r.text }))}
        longer={longer}
      />
      {Object.keys(courses).length > 0 && (
        <Link href="/painel/aulas#ocupado" className="group flex min-h-[56px] items-center gap-3 rounded-[20px] bg-card px-4 py-2 ring-1 ring-line transition-shadow hover:ring-ink">
          <CalendarSync className="size-5 shrink-0 text-ink" aria-hidden />
          <span className="min-w-0 flex-1 text-[14px] leading-snug text-fg-2">
            <b className="font-semibold text-ink">Aulas que se repetem</b> e regras da escola
          </span>
          <ChevronRight className="size-[18px] shrink-0 text-fg-3 group-hover:text-ink" aria-hidden />
        </Link>
      )}
    </div>
  );
}

/** Sem horário marcado não há agenda: diz o que muda e leva ao lugar de ligar */
function Off({ noHours }: { noHours: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 sm:gap-6">
      <BigHeader eyebrow="Atendimentos" title="Agenda" />
      <section className={cn(SURFACE, "grid justify-items-center gap-1 px-6 py-12 text-center")}>
        <span className="mb-3 grid size-16 place-items-center rounded-full bg-sunken text-ink [&_svg]:size-7">
          <CalendarClock strokeWidth={1.8} aria-hidden />
        </span>
        <h2 className="text-[21px] font-bold leading-tight tracking-[-0.025em] text-ink">Sua agenda anda sozinha</h2>
        <p className="max-w-[340px] text-[14.5px] leading-snug text-fg-2">
          {noHours ? "Cadastre o horário de funcionamento: é dele que saem os horários livres." : "Com o horário marcado, cada cliente escolhe uma hora livre e você vê tudo aqui."}
        </p>
        <ButtonLink href={sectionHref(noHours ? "horarios" : "servico")} variant="ink" size="lg" className="mt-5">
          {noHours ? "Cadastrar horários" : "Ligar horário marcado"}
        </ButtonLink>
      </section>
    </div>
  );
}
