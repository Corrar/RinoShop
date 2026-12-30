import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarClock, CalendarSync, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { AgendaView } from "@/components/painel/agenda/agenda-view";
import type { People } from "@/components/painel/agenda/visit-sheet";
import { BigHeader, SURFACE } from "@/components/painel/surface";
import { ButtonLink } from "@/components/ui/button";
import { agendaRange, type AgendaItem } from "@/lib/agenda-blocks";
import { storeTone } from "@/lib/agenda-colors";
import { longBlocks } from "@/lib/agenda-home";
import { miniDay, readAgendaView, viewRange } from "@/lib/agenda-views";
import { requireMerchant } from "@/lib/auth";
import { plansOpen } from "@/lib/clients/plan";
import { clientsReady } from "@/lib/clients/secret";
import { listClients } from "@/lib/clients/server";
import { parseBooking, timeBookingOn } from "@/lib/booking";
import { addDays } from "@/lib/calendar-grid";
import { storeCourses } from "@/lib/courses-server";
import { slotDay } from "@/lib/preferred-slot";
import { returnsDue } from "@/lib/return-reminder";
import { sectionHref } from "@/lib/store-sections";
import { storeZone } from "@/lib/store-zone";
import { kitOf } from "@/lib/trade-kits";
import { cn } from "@/lib/utils";
import { clientMatches } from "@/lib/visits";

export const metadata: Metadata = { title: "Agenda" };

export default async function AgendaPage({ searchParams }: PageProps<"/painel/agenda">) {
  const { store } = await requireMerchant();
  const booking = parseBooking(store.booking);
  const sp = await searchParams;
  const files = clientsReady() ? kitOf({ ...store, categorySlug: store.category.slug, timed: true }).people : null;
  if (files && !store.clientsTermsAt && sp.novo === "1") redirect("/painel/pacientes/comecar");
  const timed = timeBookingOn(booking, store.openingHours);
  // quem tem fichas marca as próprias consultas, mesmo que o cliente ainda não possa marcar sozinho
  if (!timed && !(files && store.clientsTermsAt)) return <Off noHours={booking.mode === "TIME"} />;
  const noHours = !timeBookingOn({ ...booking, mode: "TIME" }, store.openingHours);

  const now = new Date();
  const tz = storeZone(store.state);
  const today = slotDay(now, 0, tz);
  const { view, day } = readAgendaView(sp, today);
  const { from, days } = viewRange(view, day);
  const [found, returns, longer, courses] = await Promise.all([agendaRange(store.id, from, days, now), returnsDue(store.id, now), longBlocks(store.id, today, addDays(today, 13)), storeCourses(store.id)]);
  // sem horário cadastrado, todo dia pareceria fechado
  const range = noHours ? found.map((d) => ({ ...d, open: DAYTIME })) : found;
  const people = files && store.clientsTermsAt ? await peopleOf(store.id, files.one, range.flatMap((d) => d.items)) : null;
  const calendar = view === "dia" || view === "mes";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5">
      {!timed && (
        <LinkRow href={sectionHref(noHours ? "horarios" : "servico")} icon={<CalendarClock />}>
          <b className="font-semibold text-ink">{noHours ? "Cadastre seus horários" : "Ligue o horário marcado"}</b> para o cliente marcar sozinho
        </LinkRow>
      )}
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
        people={people}
      />
      {Object.keys(courses).length > 0 && (
        <LinkRow href="/painel/aulas#ocupado" icon={<CalendarSync />}>
          <b className="font-semibold text-ink">Aulas que se repetem</b> e regras da escola
        </LinkRow>
      )}
    </div>
  );
}

/** O dia de quem ainda não cadastrou os horários: das 8 às 18 */
const DAYTIME: [number, number][] = [[480, 1080]];

const LinkRow = ({ href, icon, children }: { href: string; icon: ReactNode; children: ReactNode }) => (
  <Link href={href} className="group flex min-h-[56px] items-center gap-3 rounded-[20px] bg-card px-4 py-2 ring-1 ring-line transition-shadow hover:ring-ink">
    <span className="shrink-0 text-ink [&_svg]:size-5" aria-hidden>
      {icon}
    </span>
    <span className="min-w-0 flex-1 text-[14px] leading-snug text-fg-2">{children}</span>
    <ChevronRight className="size-[18px] shrink-0 text-fg-3 group-hover:text-ink" aria-hidden />
  </Link>
);

/** As fichas na agenda: vai o nome, se já veio e se ainda tem consulta no pacote, nada de saúde */
async function peopleOf(storeId: string, one: string, items: AgendaItem[]): Promise<People> {
  const [clients, matches, plans] = await Promise.all([listClients(storeId), clientMatches(storeId, items), plansOpen(storeId)]);
  return { one, clients: clients.map((c) => ({ id: c.id, name: c.name, seen: c.lastSeenOn !== null, ...(plans.has(c.id) && { plan: plans.get(c.id) }) })), matches };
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
