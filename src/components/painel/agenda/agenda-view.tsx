"use client";

import { useCallback, useEffect, useMemo, useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BellRing, ChevronDown, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { MonthGrid } from "@/components/agenda/month-grid";
import { ProAvatar } from "@/components/agenda/pro-avatar";
import type { TimelineGap } from "@/components/agenda/timeline";
import { useStoreNow } from "@/components/agenda/use-store-now";
import { blockTime, unblockTime } from "@/app/painel/agenda/actions";
import { changeVisit, linkToClient, orderMissed, rescheduleVisit, saveVisit } from "@/app/painel/agenda/visit-actions";
import { buttonClass } from "@/components/ui/button";
import { GlassTabs } from "@/components/ui/glass";
import { toast } from "@/components/ui/toast";
import type { AgendaItem } from "@/lib/agenda-blocks";
import { blocksToOpen, dayClosed, itemsOf, needsRemind, workingPros, type AgendaBlock, type BoardDay } from "@/lib/agenda-board";
import { proTones, type AgendaTone } from "@/lib/agenda-colors";
import { AGENDA_VIEWS, agendaHref, agendaLimits, clashes, dayNotes, daysHave, isNote, miniItems, periodTitle, stepPeriod, suggestStart, toneFor, weekDays, type AgendaPlace, type AgendaViewId, type Look, type MiniDay } from "@/lib/agenda-views";
import { toMinutes, type Professional } from "@/lib/booking";
import { addDays, diffDays, sameMonth, weekdayOf, weekOf } from "@/lib/calendar-grid";
import { minutesNow, slotDay } from "@/lib/preferred-slot";
import { reportActionFailure } from "@/lib/safe-action";
import type { StoreZone } from "@/lib/store-zone";
import { cn } from "@/lib/utils";
import { SURFACE } from "../surface";
import { BlockSheet, type NewBlock } from "./block-sheet";
import { DayBoard, dayInfoOf, ListBoard, MonthBoard, WeekBoard } from "./boards";
import { AskSheet, BlockInfo, ConflictSheet, ItemSheet, type VisitActs } from "./event-sheets";
import { NewSheet } from "./new-sheet";
import { DaysOff, Returns, type ReturnRow } from "./side";
import { countText, isNew, useWide } from "./ui";
import { useAsked } from "./use-asked";
import { personOf, VisitSheet, type NewVisit, type People, type Person } from "./visit-sheet";
import type { NewSeed } from "./when-fields";

type Change = { add?: AgendaBlock[]; remove?: string[] };
type Ask = { title: string; blocks: AgendaBlock[] };
type Open = { kind: "item"; item: AgendaItem } | { kind: "block"; block: AgendaBlock } | { kind: "new"; seed: NewSeed; old?: AgendaBlock } | { kind: "visit"; seed: NewSeed; client: Person | null; /** remarcando esta */ old?: AgendaItem } | { kind: "period" } | { kind: "ask"; ask: Ask } | { kind: "conflict"; items: AgendaItem[]; ids: string[]; old?: AgendaBlock };

const ARROW = "grid size-11 shrink-0 place-items-center rounded-full text-ink transition-colors hover:bg-hover disabled:opacity-30 max-[339px]:w-9 [&_svg]:size-5";
/** de quanto em quanto tempo a tela aberta busca quem marcou agora */
const REFRESH_MS = 60_000;
let seq = 0;

const uniq = (list: AgendaBlock[]) => [...new Map(list.map((b) => [b.id, b])).values()];

/**
 * A agenda da loja em Dia, Semana, Mês ou Lista. O lugar (visão, dia e pessoa) mora no endereço; o que se toca muda na
 * hora e o servidor confirma. Nada é cancelado sozinho.
 */
export function AgendaView({
  view,
  day,
  days,
  minis,
  pros,
  now: nowIso,
  tz,
  storeName,
  plain,
  startPro,
  returns,
  longer,
  people,
}: AgendaPlace & {
  /** os dias inteiros da visão (no Mês, nenhum) */
  days: BoardDay[];
  /** os dias do calendário do mês, resumidos (Dia e Mês) */
  minis: MiniDay[];
  pros: Professional[];
  now: string;
  tz: StoreZone;
  storeName: string;
  /** a cor da loja sem equipe */
  plain: AgendaTone;
  startPro: string | null;
  returns: ReturnRow[];
  /** folgas de vários dias ou mais para a frente */
  longer: AgendaBlock[];
  /** a loja tem fichas de pacientes (null = não tem, e nada aqui muda) */
  people: People | null;
}) {
  const router = useRouter();
  const wide = useWide();
  const now = useStoreNow(nowIso, tz);
  const today = now.day;
  const team = pros.length > 1;

  const [pro, setPro] = useState(startPro);
  const [seenPro, setSeenPro] = useState(startPro);
  if (seenPro !== startPro) {
    // o "voltar" trouxe outro endereço
    setSeenPro(startPro);
    setPro(startPro);
  }
  const chosen = pros.find((p) => p.id === pro);

  const [moving, startMove] = useTransition();
  /** para onde a loja está indo: título, abas e calendário já mostram; o miolo espera a resposta */
  const [aim, setAim] = useOptimistic<AgendaPlace, AgendaPlace>({ view, day }, (_, to) => to);
  const [, startSave] = useTransition();
  const all = useMemo(() => uniq(days.flatMap((d) => d.blocks)), [days]);
  const [blocks, change] = useOptimistic(all, (list, c: Change) => [...list.filter((b) => !c.remove?.includes(b.id)), ...(c.add ?? [])]);
  const [open, setOpen] = useState<Open | null>(null);
  const [draft, setDraft] = useState<NewBlock | null>(null);
  const [month, setMonth] = useState(false);
  const [nudge, setNudge] = useState(0);
  const close = useCallback(() => {
    setOpen(null);
    setDraft(null);
  }, []);

  const board = useMemo(() => days.map((d) => ({ ...d, blocks: blocks.filter((b) => b.day <= d.day && d.day <= b.endDay) })), [days, blocks]);
  const here = daysHave(board, day);
  const byDay = useMemo(() => new Map(minis.map((m) => [m.day, m])), [minis]);
  const tones = useMemo(() => proTones(pros), [pros]);
  // o relógio da loja virou texto e minuto; as situações ("Agora", "Falta concluir") pedem a hora inteira
  const look: Look = useMemo(() => {
    const at = new Date(nowIso);
    const passed = diffDays(slotDay(at, 0, tz), now.day) * 1440 + now.minute - minutesNow(at, tz);
    return { now: new Date(at.getTime() + passed * 60_000), tz, tones, plain };
  }, [nowIso, tz, now.day, now.minute, tones, plain]);

  // tela aberta no balcão: quem marcou agora aparece sem recarregar
  const idle = !open && !moving;
  useEffect(() => {
    if (!idle) return;
    const load = () => document.visibilityState === "visible" && router.refresh();
    const timer = setInterval(load, REFRESH_MS);
    document.addEventListener("visibilitychange", load);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [idle, router]);

  /** `push`: o "voltar" do celular retorna ao Mês de onde se abriu o dia */
  function go(to: AgendaPlace, how: "push" | "replace" = "replace") {
    if (to.view === aim.view && to.day === aim.day) return;
    startMove(() => {
      setAim(to);
      router[how](agendaHref({ ...to, pro }, today), { scroll: false });
    });
  }
  const openDay = (to: string) => {
    setMonth(false);
    go({ view: "dia", day: to }, view === "dia" ? "replace" : "push");
  };
  const onWide = () => window.matchMedia("(min-width: 1024px)").matches;
  const stepBy = (dir: 1 | -1) => {
    const to = stepPeriod(aim.view, aim.day, dir, onWide(), today);
    if (to) go({ view: aim.view, day: to });
  };
  /** o calendário do alto do Dia andou: a semana (ou o mês) muda e o dia da semana fica */
  function browse(to: string) {
    const edge = to === (month ? `${to.slice(0, 7)}-01` : weekOf(to)[0]);
    const dir = to > aim.day ? 1 : -1;
    const same = month ? stepPeriod("mes", aim.day, dir, false, today) : addDays(weekOf(to)[0], weekdayOf(aim.day));
    const { min, max } = agendaLimits(today);
    const at = edge && same && same >= min && same <= max ? same : to;
    go({ view: aim.view, day: at });
  }
  function pickPro(k: string) {
    setPro(k || null);
    // sem ir ao servidor: o endereço guarda a escolha para quem volta do pedido
    window.history.replaceState(window.history.state, "", agendaHref({ ...aim, pro: k || null }, today));
  }

  /* ------------------------------ gravar ------------------------------ */

  async function send(b: NewBlock): Promise<{ ids: string[]; hit: AgendaItem[]; error: string | null }> {
    const res = await blockTime(b);
    return res.ok ? { ids: res.id ? [res.id] : [], hit: res.conflicts ?? [], error: null } : { ids: [], hit: [], error: res.message };
  }
  /** depois de bloquear: quem estava marcado abre a janela; sem ninguém, o aviso traz o Desfazer */
  function told(r: { ids: string[]; hit: AgendaItem[] }, message: string, old?: AgendaBlock) {
    if (r.hit.length) setOpen({ kind: "conflict", items: r.hit, ids: r.ids, old });
    else toast.success(message, { label: "Desfazer", run: () => (old ? swapBack(r.ids, old) : release(r.ids, "Desfeito.")) });
  }
  const bare = ({ day, endDay, start, end, proId, note }: AgendaBlock): NewBlock => ({ day, endDay, start, end, proId, note });
  /** desfazer a mudança de um compromisso: o antigo volta antes de o novo sair, e a hora nunca fica solta */
  function swapBack(ids: string[], old: AgendaBlock) {
    startSave(async () => {
      change({ remove: ids, add: [{ ...old, id: `novo-${++seq}` }] });
      try {
        const r = await send(bare(old));
        if (r.error) return toast.error(r.error);
        await Promise.all(ids.map((id) => unblockTime(id)));
        toast.success("Desfeito.");
      } catch (e) {
        reportActionFailure(e);
      }
    });
  }
  function block(list: NewBlock[], message: string) {
    startSave(async () => {
      change({ add: list.map((b) => ({ ...b, id: `novo-${++seq}` })) });
      try {
        const ids: string[] = [];
        const hit = new Map<string, AgendaItem>();
        for (const b of list) {
          const r = await send(b);
          if (r.error) return toast.error(r.error);
          ids.push(...r.ids);
          r.hit.forEach((i) => hit.set(i.id, i));
        }
        told({ ids, hit: [...hit.values()] }, message);
      } catch (e) {
        reportActionFailure(e);
      }
    });
  }
  function release(ids: string[], message: string, back?: AgendaBlock[]) {
    // desfazer grava de novo, e o servidor não aceita bloqueio que começa no passado
    const again = back?.filter((b) => b.day >= today) ?? [];
    startSave(async () => {
      change({ remove: ids });
      try {
        const res = await Promise.all(ids.map((id) => unblockTime(id)));
        const bad = res.find((r) => !r.ok);
        if (bad) toast.error(bad.message);
        else toast.success(message, again.length && again.length === back?.length ? { label: "Desfazer", run: () => block(again.map(bare), again.every(isNote) ? "Compromisso de volta." : "Bloqueado de novo.") } : undefined);
      } catch (e) {
        reportActionFailure(e);
      }
    });
  }
  /** quem já está nessa hora, para avisar antes de salvar (só dos dias que estão na tela) */
  function clash(b: NewBlock): string[] {
    const d = daysHave(board, b.day);
    if (!d) return [];
    const moving = open?.kind === "visit" ? open.old?.id : undefined;
    return clashes(moving ? { ...d, items: d.items.filter((i) => i.id !== moving) } : d, b, open?.kind === "new" ? open.old?.id : undefined);
  }
  /** folha que grava: devolve o erro para ela mostrar, ou fecha e avisa */
  const saveFrom = (message: (b: NewBlock) => string, old?: AgendaBlock) => async (b: NewBlock) => {
    if (old && JSON.stringify(b) === JSON.stringify(bare(old))) {
      close();
      return null;
    }
    try {
      const r = await send(b);
      if (r.error) return r.error;
      // o novo entra antes de o antigo sair: ninguém marca no meio da troca
      if (old) await unblockTime(old.id);
      close();
      told(r, message(b), old);
      return null;
    } catch (e) {
      reportActionFailure(e);
      return "Não deu certo agora. Tente de novo.";
    }
  };

  /* ----------------------------- consultas ----------------------------- */

  /** muda e avisa; `undo` põe o Desfazer no aviso */
  function visitDo(run: () => Promise<{ ok: boolean; message: string }>, undo?: () => void) {
    startSave(async () => {
      try {
        const r = await run();
        if (r.ok) toast.success(r.message, undo && { label: "Desfazer", run: undo });
        else toast.error(r.message);
      } catch (e) {
        reportActionFailure(e);
      }
    });
  }
  const whenOf = (i: AgendaItem) => ({ day: i.day, time: i.time, minutes: i.minutes, proId: i.proId });
  /** a folha de consulta: devolve o erro para ela mostrar, ou fecha e avisa */
  const saveVisitFrom = (old?: AgendaItem) => async (v: NewVisit) => {
    const { day, time, minutes, proId } = v;
    try {
      const r = old ? await rescheduleVisit(old.id, { day, time, minutes, proId }) : await saveVisit(v);
      if (!r.ok) return r.message;
      close();
      const id = r.id!;
      toast.success(r.message, {
        label: "Desfazer",
        // o dia antigo pode já ter passado: aí o servidor explica
        run: () => visitDo(() => (old ? rescheduleVisit(id, whenOf(old)) : changeVisit(id, "CANCELLED"))),
      });
      return null;
    } catch (e) {
      reportActionFailure(e);
      return "Não deu certo agora. Tente de novo.";
    }
  };

  /* ------------------------------ toques ------------------------------ */

  function onEvent(id: string) {
    const item = days.flatMap((d) => d.items).find((i) => i.id === id);
    if (item) return setOpen({ kind: "item", item });
    const b = blocks.find((x) => x.id === id);
    if (b && !isNew(b)) setOpen({ kind: "block", block: b });
  }
  const openNew = (seed: NewSeed, client: Person | null = null) => setOpen(people ? { kind: "visit", seed, client } : { kind: "new", seed });
  const onGap = (g: TimelineGap, who: string | null | undefined) => openNew({ day: g.day, start: g.start, end: g.end, proId: who });
  function addNew(client: Person | null = null) {
    const at = aim.day < today ? today : aim.day;
    const known = daysHave(board, at);
    const after = at === today ? now.minute : 0;
    const step = known?.step ?? 30;
    // sem vaga no dia (ou dia que não está na tela): a próxima meia hora de hoje, ou 9h
    const start = (known && suggestStart(known, pro, after)) ?? (at === today ? Math.min(Math.ceil(after / step) * step, 1380) : 540);
    openNew({ day: at, start, end: Math.min(start + 60, 1440), proId: team ? (pro ?? undefined) : null }, client);
  }
  // recarregar ou voltar não abre a folha outra vez. Sem as chaves do Next, o roteador também troca de endereço
  const forget = () => window.history.replaceState(null, "", agendaHref({ ...aim, pro }, today));
  useAsked(
    (id) => {
      forget();
      addNew(people?.clients.find((c) => c.id === id));
    },
    (id) => {
      forget();
      const item = days.flatMap((d) => d.items).find((i) => i.id === id);
      if (!item) return;
      if (item.kind === "visit" && item.status === "BOOKED") actsOf(item).onMove();
      else setOpen({ kind: "item", item });
    },
  );

  const closed = here ? dayClosed(here, pro) : false;
  const opens = here ? here.open.length > 0 && workingPros(here, pro).length > 0 : false;
  function toggleDay() {
    if (!here) return;
    if (!closed) return block([{ day, endDay: day, start: 0, end: 1440, proId: pro, note: "" }], chosen ? `Dia fechado para ${chosen.name}.` : "Dia fechado.");
    const out = blocksToOpen(here, pro);
    if (out.some(isNew)) return;
    const big = out.some((b) => b.day !== b.endDay || (pro !== null && b.proId === null));
    if (big) setOpen({ kind: "ask", ask: { title: "Abrir o dia?", blocks: out } });
    else release(out.map((b) => b.id), "Dia aberto.", out);
  }
  function askOrRelease(b: AgendaBlock) {
    if (b.day !== b.endDay || (pro !== null && b.proId === null)) setOpen({ kind: "block", block: b });
    else release([b.id], "Horário liberado.", [b]);
  }

  const actsOf = (i: AgendaItem): VisitActs => {
    const client = personOf(people, i);
    return {
      onMove: () => setOpen({ kind: "visit", client, old: i, seed: { day: i.day, start: toMinutes(i.time), end: toMinutes(i.time) + i.minutes, proId: i.proId } }),
      onStatus: (to) => {
        close();
        // o pedido do app só muda aqui por falta
        const set = (s: typeof to | "BOOKED") => () => (i.kind === "order" ? orderMissed(i.id, s === "MISSED") : changeVisit(i.id, s));
        visitDo(set(to), () => visitDo(set("BOOKED")));
      },
      onAgain: () => addNew(client),
      onLink: (c) => {
        const link = (clientId: string | null) => async () => {
          const r = await linkToClient(i.id, clientId);
          // a folha que está aberta passa a mostrar a ficha, ou a pergunta
          if (r.ok) setOpen((o) => (o?.kind === "item" && o.item.id === i.id ? { kind: "item", item: { ...o.item, clientId } } : o));
          return r;
        };
        visitDo(link(c?.id ?? null), () => visitDo(link(i.clientId)));
      },
    };
  };

  /* ------------------------------- tela ------------------------------- */

  const count = (w: boolean) => {
    if (view === "mes") return minis.filter((m) => sameMonth(m.day, day)).reduce((n, m) => n + miniItems(m, pro).length, 0);
    const shown = view === "semana" ? weekDays(day, w) : view === "dia" ? [day] : days.map((d) => d.day);
    return board.filter((d) => shown.includes(d.day)).reduce((n, d) => n + itemsOf(d.items, pro).length + dayNotes(d, pro).length, 0);
  };
  const hint = view === "dia" && opens && !closed && day >= today;
  const head = (w: boolean) => (
    <>
      <span aria-live="polite" className="block truncate">{periodTitle(aim.view, aim.day, today, w)}</span>
      <span className="block truncate text-[13px] font-normal leading-snug tracking-normal text-fg-2">{hint && !moving && !count(w) ? "Toque num horário" : [moving ? "Buscando…" : countText(count(w)), chosen?.name].filter(Boolean).join(" · ")}</span>
    </>
  );
  /** servidor não sabe o tamanho da tela: manda os dois, e o navegador fica com o dele */
  const both = (draw: (w: boolean) => React.ReactNode) => (
    <>
      {wide !== true && <span className="block min-w-0 lg:hidden">{draw(false)}</span>}
      {wide !== false && <span className="block min-w-0 max-lg:hidden">{draw(true)}</span>}
    </>
  );
  const title = aim.view === "semana" ? both(head) : <span className="block min-w-0">{head(false)}</span>;

  const taps = { pro, look, now, draft, onEvent, onGap, onSwipe: stepBy };
  const calendar = (collapsed: boolean) => (
    <MonthGrid
      label="Dia da agenda"
      header={false}
      value={aim.day}
      view={aim.day}
      today={today}
      {...agendaLimits(today)}
      collapsed={collapsed}
      onPick={openOrMove}
      onView={browse}
      dayInfo={dayInfoOf(byDay, pro, look)}
    />
  );
  function openOrMove(to: string) {
    setMonth(false);
    go({ view: aim.view, day: to });
  }

  const remind = here && view === "dia" ? itemsOf(here.items, pro).filter((i) => needsRemind(i, look.now, tz)).length : 0;
  const beside = view === "dia" || view === "lista";
  const aside = (
    <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-5", !beside && "lg:grid-cols-2 lg:items-start")}>
      {view === "dia" && (
        <section aria-label="Calendário" className={cn(SURFACE, "px-3 pb-3 pt-4 max-lg:hidden")}>
          <MonthGrid label="Dia da agenda" value={aim.day} view={aim.day} today={today} {...agendaLimits(today)} onPick={openOrMove} onView={(to) => go({ view: "dia", day: sameMonth(to, aim.day) ? to : (stepPeriod("mes", aim.day, to > aim.day ? 1 : -1, true, today) ?? to) })} dayInfo={dayInfoOf(byDay, pro, look)} className="[&>div:first-child]:pl-2" />
        </section>
      )}
      <DaysOff
        list={longer}
        pros={pros}
        day={view === "dia" && opens && day >= today ? { closed, text: closed ? "Abrir o dia" : chosen ? `Fechar o dia de ${chosen.name}` : "Fechar o dia", onToggle: toggleDay } : null}
        onRelease={(b) => setOpen({ kind: "ask", ask: { title: "Liberar este período?", blocks: [b] } })}
        onPeriod={() => setOpen({ kind: "period" })}
      />
      <Returns list={returns} />
    </div>
  );

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:gap-4">
        <header className="flex items-center gap-2 lg:gap-3">
          {/* no celular as abas já dizem onde se está: a linha a menos vira mais uma hora de agenda na tela */}
          <h1 className="mr-auto text-[38px] font-bold leading-[1.05] tracking-[-0.03em] text-ink max-lg:sr-only">Agenda</h1>
          <GlassTabs label="Visão da agenda" kind="radio" fill value={aim.view} onSelect={(k) => go({ view: k as AgendaViewId, day: aim.day }, "push")} items={AGENDA_VIEWS.map((v) => ({ key: v.id, label: v.label }))} className="min-w-0 flex-1 lg:w-[380px] lg:flex-none" />
          <button type="button" onClick={() => addNew()} aria-label={people ? "Nova consulta" : "Novo compromisso"} className={buttonClass("ink", "sm", "hit relative h-11! shrink-0 gap-1! text-[14px] font-semibold! max-[389px]:w-11! max-[389px]:px-0! min-[390px]:pl-3! min-[390px]:pr-4!")}>
            <Plus className="size-[18px]" aria-hidden /> <span className="max-[389px]:hidden">{people ? "Nova" : "Novo"}</span>
          </button>
        </header>
        {team && (
          <GlassTabs
            label="Profissional"
            kind="radio"
            size="sm"
            value={pro ?? ""}
            onSelect={pickPro}
            items={[
              { key: "", label: "Todas" },
              ...pros.map((p) => ({
                key: p.id,
                label: (
                  <>
                    <ProAvatar name={p.name} tone={tones[p.id]} size="sm" className="-ml-1.5" />
                    {p.name}
                  </>
                ),
              })),
            ]}
          />
        )}
      </div>

      <div className={cn("grid grid-cols-[minmax(0,1fr)] gap-5", beside && "lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-6")}>
        <section className={cn(SURFACE, "overflow-hidden")} aria-label="Agenda" aria-busy={moving}>
          <div className="flex min-h-[60px] items-center py-2 pl-4 pr-1 sm:pl-5 sm:pr-2">
            <h2 className="mr-auto min-w-0 text-[17px] font-bold leading-tight tracking-[-0.02em] text-ink max-[379px]:text-[15.5px]">
              {aim.view === "dia" ? (
                <>
                  <button type="button" onClick={() => setMonth(!month)} aria-expanded={month} className="flex min-h-11 max-w-full items-center gap-1 rounded-[10px] text-left lg:hidden">
                    {title}
                    <span className="sr-only">, {month ? "ver só a semana" : "ver o mês inteiro"}</span>
                    <ChevronDown aria-hidden className={cn("size-[18px] shrink-0 text-fg-2 transition-transform duration-300 motion-reduce:transition-none", month && "rotate-180")} />
                  </button>
                  <span className="block max-lg:hidden">{title}</span>
                </>
              ) : (
                title
              )}
            </h2>
            {aim.day !== today && (
              <button
                type="button"
                onClick={() => {
                  setNudge((n) => n + 1);
                  go({ view: aim.view, day: today });
                }}
                className="mr-0.5 h-11 min-w-11 shrink-0 rounded-full border-[1.5px] border-line-2 px-3 text-[13px] font-semibold text-ink transition-colors hover:border-ink max-[379px]:px-1.5"
              >
                Hoje
              </button>
            )}
            <button type="button" onClick={() => stepBy(-1)} disabled={aim.day <= agendaLimits(today).min} aria-label="Anterior" className={ARROW}>
              <ChevronLeft aria-hidden />
            </button>
            <button type="button" onClick={() => stepBy(1)} disabled={aim.day >= agendaLimits(today).max} aria-label="Próximo" className={ARROW}>
              <ChevronRight aria-hidden />
            </button>
          </div>
          {aim.view === "dia" && <div className="px-2 pb-2 lg:hidden">{calendar(!month)}</div>}

          <div className={cn("transition-opacity duration-200 motion-reduce:transition-none", moving && !(view === "mes" && aim.view === "mes") && "opacity-50")}>
            {view === "dia" && here && <DayBoard key={nudge} d={here} {...taps} />}
            {view === "semana" && wide !== true && <WeekBoard key={`c${nudge}`} days={board.filter((d) => weekDays(day, false).includes(d.day))} {...taps} onDay={openDay} className="lg:hidden" />}
            {view === "semana" && wide !== false && <WeekBoard key={`l${nudge}`} days={board.filter((d) => weekDays(day, true).includes(d.day))} {...taps} onDay={openDay} className="max-lg:hidden" />}
            {view === "mes" && <MonthBoard minis={byDay} day={aim.day} today={today} pro={pro} look={look} onDay={openDay} onView={(to) => go({ view: "mes", day: to })} />}
            {view === "lista" && <ListBoard days={board} pro={pro} look={look} today={today} files={people !== null} onEvent={onEvent} onRelease={askOrRelease} onDay={openDay} />}
          </div>

          {remind > 0 && (
            <button type="button" onClick={() => go({ view: "lista", day }, "push")} className="flex min-h-12 w-full items-center gap-2.5 border-t border-line px-4 py-2.5 text-left text-[13.5px] font-medium text-ink transition-colors hover:bg-hover sm:px-5">
              <BellRing className="size-4 shrink-0 text-fg-2" aria-hidden />
              <span className="min-w-0 flex-1">
                {remind} {remind === 1 ? "pessoa" : "pessoas"} para lembrar no WhatsApp
              </span>
              <ChevronRight className="size-4 shrink-0 text-fg-3" aria-hidden />
            </button>
          )}
        </section>
        {aside}
      </div>

      {open?.kind === "item" && <ItemSheet i={open.item} now={look.now} tz={tz} tone={toneFor(look, open.item.proId)} people={people} onClose={close} {...actsOf(open.item)} />}
      {open?.kind === "visit" && people && (
        <VisitSheet
          people={people}
          seed={open.seed}
          client={open.client}
          moving={Boolean(open.old)}
          clash={clash}
          today={today}
          pros={pros}
          onDraft={setDraft}
          onClose={close}
          onSave={saveVisitFrom(open.old)}
          onBlock={open.old ? undefined : (seed) => setOpen({ kind: "new", seed })}
        />
      )}
      {open?.kind === "block" && (
        <BlockInfo
          b={open.block}
          pros={pros}
          filtered={pro !== null}
          onClose={close}
          onRelease={() => {
            close();
            release([open.block.id], isNote(open.block) ? "Compromisso apagado." : "Horário liberado.", [open.block]);
          }}
          onEdit={open.block.day >= today ? () => setOpen({ kind: "new", seed: open.block, old: open.block }) : undefined}
        />
      )}
      {open?.kind === "new" && <NewSheet seed={open.seed} editing={Boolean(open.old)} clash={clash} today={today} pros={pros} onDraft={setDraft} onClose={close} onSave={saveFrom((b) => (open.old ? "Compromisso mudado." : b.note ? "Compromisso anotado." : "Horário bloqueado."), open.old)} />}
      {open?.kind === "period" && <BlockSheet day={aim.day < today ? today : aim.day} today={today} pro={pro} pros={pros} onClose={close} onSave={saveFrom(() => "Período bloqueado.")} />}
      {open?.kind === "ask" && (
        <AskSheet
          title={open.ask.title}
          blocks={open.ask.blocks}
          pros={pros}
          onClose={close}
          onYes={() => {
            close();
            release(open.ask.blocks.map((b) => b.id), "Horário liberado.", open.ask.blocks);
          }}
        />
      )}
      {open?.kind === "conflict" && (
        <ConflictSheet
          items={open.items}
          storeName={storeName}
          now={look.now}
          tz={tz}
          onClose={close}
          onUndo={() => {
            close();
            if (open.old) swapBack(open.ids, open.old);
            else release(open.ids, "Bloqueio desfeito.");
          }}
        />
      )}
    </>
  );
}
