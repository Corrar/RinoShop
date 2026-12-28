"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ChevronLeft, UserRound } from "lucide-react";
import { MascotHero, RowLink } from "@/app/(site)/perfil/parts";
import type { DayInfo } from "@/components/agenda/month-grid";
import { useNow } from "@/components/agenda/use-store-now";
import { useWide } from "@/components/agenda/use-wide";
import { Bone, SkeletonStyles } from "@/components/site/discovery/skeleton";
import { LiveRefresh } from "@/components/site/live-refresh";
import { BackLink } from "@/components/ui/back-link";
import { buttonClass } from "@/components/ui/button";
import { GlassTabs } from "@/components/ui/glass";
import { storeTones } from "@/lib/agenda-colors";
import { PHONE_DAYS } from "@/lib/agenda-views";
import { addDays, dayName, monthStart, sameMonth, shiftMonth, weekdayOf } from "@/lib/calendar-grid";
import { byDay, MY_VIEWS, orderHref, splitAgenda, startsAt, todayFor, weekStart, zoneFor, type MyAgendaItem, type MyAgendaView } from "@/lib/my-agenda";
import { cn } from "@/lib/utils";
import { AddSheet } from "./add-sheet";
import { AgendaRow } from "./agenda-row";
import { MonthBoard, plural, TodayButton, WeekBoard } from "./boards";
import { NextCard } from "./next-card";
import { useAgenda } from "./use-agenda";

const LIST = "divide-y divide-line overflow-hidden rounded-[22px] bg-card shadow-float sm:rounded-[26px]";
/** quantos passados a lista mostra de cada vez */
const PAST_STEP = 15;

/**
 * Minha agenda: o próximo horário e, por aba, o mês, a semana em linha do tempo ou a lista, com a cor de cada loja. Sem
 * dia tocado, a lista traz tudo o que vem depois do próximo; com um dia tocado, só ele. No computador ela fica ao lado.
 */
export function AgendaScreen({ own, signedIn, view: first, nowIso, site }: { own: MyAgendaItem[]; signedIn: boolean; view: MyAgendaView; nowIso: string; site: string }) {
  const router = useRouter();
  const wide = useWide();
  const now = useNow(nowIso);
  const { items, tokenOf, loading, failed, retry } = useAgenda(own, { live: true });
  const { next, upcoming, past } = splitAgenda(items, now);
  const today = todayFor(items, now);
  const tones = storeTones(items.map((i) => i.store));

  const [view, setView] = useState<MyAgendaView>(first);
  const [picked, setPicked] = useState<string | null>(null);
  const [month, setMonth] = useState<string | null>(null);
  /** primeiro dia da Semana (null = o que weekStart escolhe) */
  const [week, setWeek] = useState<string | null>(null);
  const [adding, setAdding] = useState<{ item: MyAgendaItem; open: boolean } | null>(null);
  /** null = fechada, a não ser que só haja passado */
  const [pastOpen, setPastOpen] = useState<boolean | null>(null);
  const [pastShown, setPastShown] = useState(PAST_STEP);
  const list = useRef<HTMLDivElement>(null);

  const counts = useMemo(() => {
    const days = new Map<string, MyAgendaItem[]>();
    for (const g of byDay(items)) days.set(g.day, [...g.items].sort((a, b) => startsAt(a) - startsAt(b)));
    return days;
  }, [items]);
  const dayInfo = (day: string): DayInfo | undefined => {
    const of = counts.get(day);
    return of && { label: `${plural(of.length)}: ${[...new Set(of.map((i) => i.store.name))].join(", ")}` };
  };
  const days = [...counts.keys(), today].sort();
  // até onde o calendário anda: do primeiro horário ao fim do mês depois do último
  const min = monthStart(days[0]);
  const max = addDays(shiftMonth(monthStart(days[days.length - 1]), 2), -1);
  const shownMonth = month ?? next?.day ?? today;

  function choose(v: MyAgendaView) {
    setView(v);
    // sem o mês na tela, o dia tocado nele não pode ficar escondendo o resto
    if (v !== "mes") setPicked(null);
    window.history.replaceState(null, "", v === "mes" ? "/agenda" : `/agenda?ver=${v}`);
  }
  function pick(day: string, toggle = true) {
    setPicked(toggle && day === picked ? null : day);
    // celular: o mês ocupa a tela, e a lista do dia começa embaixo dele
    requestAnimationFrame(() => list.current?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
  }

  /** o alto do dia na Semana: a lista dele. No celular ela mora embaixo do mês */
  function openDay(day: string) {
    if (!wide) {
      setMonth(day);
      choose("mes");
    }
    pick(day, false);
  }

  const add = (item: MyAgendaItem) => setAdding({ item, open: true });
  const row = (i: MyAgendaItem, dated = false) => <AgendaRow key={i.orderId} item={i} tone={tones[i.store.id]} token={tokenOf(i)} now={now} dated={dated} onAdd={add} />;
  const invite = !signedIn && (
    <div className="overflow-hidden rounded-[22px] bg-card shadow-float">
      <RowLink href="/entrar?next=%2Fagenda" icon={<UserRound />} title="Entre na sua conta" hint="Veja em qualquer aparelho" />
    </div>
  );

  if (!items.length) {
    return (
      <Frame>
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 lg:max-w-[680px]">
          {loading ? (
            <AgendaBones />
          ) : failed ? (
            <div role="alert" className="grid justify-items-center gap-3 rounded-[24px] bg-card px-5 py-8 text-center shadow-float">
              <p className="text-[15px] font-semibold text-ink">Não deu para abrir sua agenda agora.</p>
              <button type="button" onClick={retry} className={buttonClass("ink", "md")}>
                Tentar de novo
              </button>
            </div>
          ) : (
            <>
              <MascotHero title="Sua agenda está livre." text="O horário que você marcar numa loja aparece aqui." primary={{ href: "/categoria/beleza", label: "Ver beleza perto de você" }} />
              {invite}
            </>
          )}
        </div>
      </Frame>
    );
  }

  const rest = byDay(upcoming.slice(1));
  const showPast = pastOpen ?? !next;
  const ofDay = picked ? (counts.get(picked) ?? []) : [];
  const weekBoard = (large: boolean, className?: string) => (
    <WeekBoard
      byDay={counts}
      tones={tones}
      now={now}
      tz={zoneFor(items, now)}
      wide={large}
      at={week ?? weekStart(next, today, large ? 7 - weekdayOf(today) : PHONE_DAYS)}
      onAt={setWeek}
      today={today}
      min={min}
      max={max}
      onOpen={(id) => {
        const i = items.find((x) => x.orderId === id);
        if (i) router.push(orderHref(i, tokenOf(i)));
      }}
      onDay={openDay}
      className={className}
    />
  );
  return (
    <Frame
      tabs={
        <GlassTabs kind="radio" size="sm" fill label="Ver a agenda por" value={view} onSelect={(k) => choose(k as MyAgendaView)} items={MY_VIEWS.map((v) => ({ ...v }))} className="sm:w-[290px]" />
      }
    >
      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-4 sm:mt-5 sm:gap-5 lg:mt-7 lg:grid-cols-[minmax(0,1fr)_330px] lg:grid-rows-[auto_1fr] lg:items-start lg:gap-x-6">
        {/* celular: na Semana o próximo horário já é um bloco, e a linha do tempo precisa do espaço */}
        {next && <NextCard item={next} token={tokenOf(next)} now={now} onAdd={add} className={cn("lg:col-start-2 lg:row-start-1", view === "semana" && "max-lg:hidden")} />}
        {view !== "lista" && (
          <div className="min-w-0 lg:sticky lg:top-24 lg:col-start-1 lg:row-span-2 lg:row-start-1">
            {view === "mes" ? (
              <MonthBoard byDay={counts} tones={tones} now={now} value={picked} onPick={pick} view={shownMonth} onView={setMonth} today={today} min={min} max={max} dayInfo={dayInfo} action={!sameMonth(shownMonth, today) && <TodayButton onClick={() => setMonth(today)} />} />
            ) : wide === null ? (
              // o servidor não sabe o tamanho da tela: manda os dois, e só um aparece
              <>
                {weekBoard(false, "lg:hidden")}
                {weekBoard(true, "max-lg:hidden")}
              </>
            ) : (
              weekBoard(wide)
            )}
          </div>
        )}

        <div ref={list} className={cn("grid scroll-mb-28 grid-cols-[minmax(0,1fr)] gap-4 sm:gap-5", view === "lista" ? "lg:col-start-1 lg:row-span-2 lg:row-start-1" : "lg:col-start-2", view === "semana" && "max-lg:hidden")}>
          {picked ? (
            <section aria-labelledby="dia-escolhido" aria-live="polite">
              <div className="flex min-h-8 items-center justify-between gap-3 px-1">
                <Heading id="dia-escolhido">{dayName(picked, today)}</Heading>
                <button type="button" onClick={() => setPicked(null)} className="hit relative text-[13px] font-semibold text-coral-deep">
                  Ver tudo
                </button>
              </div>
              {ofDay.length ? <ul className={cn(LIST, "mt-1.5")}>{ofDay.map((i) => row(i))}</ul> : <p className="mt-1.5 rounded-[22px] bg-card px-4 py-5 text-center text-[13.5px] text-fg-2 shadow-float">Nada marcado neste dia.</p>}
            </section>
          ) : (
            <>
              {!next && <p className="rounded-[22px] bg-card px-4 py-5 text-center text-[14px] font-medium text-ink shadow-float">Nenhum horário marcado.</p>}
              {rest.map((g) => (
                <section key={g.day} aria-label={dayName(g.day, today)}>
                  <Heading>{dayName(g.day, today)}</Heading>
                  <ul className={cn(LIST, "mt-2")}>{g.items.map((i) => row(i))}</ul>
                </section>
              ))}
              {past.length > 0 && (
                <section aria-labelledby="ja-passaram">
                  <button type="button" onClick={() => setPastOpen(!showPast)} aria-expanded={showPast} className="hit-y relative flex min-h-8 items-center gap-1.5 rounded-[10px] px-1">
                    <Heading id="ja-passaram">Já passaram</Heading>
                    <span className="text-[13px] tabular-nums text-fg-2">{past.length}</span>
                    <ChevronDown aria-hidden className={cn("size-[17px] text-fg-2 transition-transform duration-300 motion-reduce:transition-none", showPast && "rotate-180")} />
                  </button>
                  {showPast && <ul className={cn(LIST, "mt-1.5")}>{past.slice(0, pastShown).map((i) => row(i, true))}</ul>}
                  {showPast && past.length > pastShown && (
                    <button type="button" onClick={() => setPastShown((n) => n + PAST_STEP)} className={buttonClass("secondary", "md", "mx-auto mt-3 flex")}>
                      Ver mais
                    </button>
                  )}
                </section>
              )}
            </>
          )}
          {invite}
        </div>
      </div>
      {adding && <AddSheet open={adding.open} onClose={() => setAdding({ ...adding, open: false })} item={adding.item} token={tokenOf(adding.item)} site={site} now={now} />}
      {/* remarcou, cancelou ou a loja confirmou: a página busca de novo. Os do aparelho já se atualizam no useAgenda. Aula não é pedido: esta consulta não a conhece */}
      <LiveRefresh orders={upcoming.filter((i) => !i.enrollmentId && !tokenOf(i)).map((i) => ({ id: i.orderId, status: i.status, scheduledAhead: false, slot: i.time && `${i.day}|${i.time}` }))} />
    </Frame>
  );
}

function Heading({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <h2 id={id} className="px-1 text-[14px] font-semibold text-ink sm:text-[15px]">
      {children}
    </h2>
  );
}

/** A moldura da tela, também do esqueleto (loading.tsx) */
export function Frame({ tabs, children }: { tabs?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[680px] px-4 pb-12 pt-3 sm:px-6 sm:pt-5 md:pt-10 lg:max-w-[1120px] lg:px-10 lg:pt-12">
      <header className="flex min-h-11 flex-wrap items-center gap-x-2.5 gap-y-3">
        <BackLink href="/pedidos" aria-label="Voltar" className="glass glass-still glass-touch -ml-1 grid size-11 shrink-0 place-items-center rounded-full text-ink lg:hidden">
          <ChevronLeft className="size-5" aria-hidden />
        </BackLink>
        <h1 className="min-w-0 flex-1 truncate text-[20px] font-bold leading-tight tracking-[-0.03em] text-ink sm:text-[28px] lg:text-[36px]">Minha agenda</h1>
        {tabs && <div className="w-full sm:w-auto">{tabs}</div>}
      </header>
      {children}
    </div>
  );
}

export function AgendaBones() {
  return (
    <div aria-busy="true" aria-label="Carregando sua agenda" className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <SkeletonStyles />
      <Bone className="h-[172px] rounded-[24px]" />
      <Bone className="h-[372px] rounded-[24px]" />
      <Bone className="h-[76px] rounded-[22px]" />
    </div>
  );
}
