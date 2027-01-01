import "server-only";
import { agendaRange, RANGE_MAX_DAYS, type AgendaDay, type AgendaItem } from "@/lib/agenda-blocks";
import { dayClosed, workingPros } from "@/lib/agenda-board";
import { freeTimes, fromMinutes, parseBooking, serviceMinutes, timeBookingOn, toMinutes } from "@/lib/booking";
import { busyBlocks } from "@/lib/booking-server";
import { addDays, dayName, freeGaps } from "@/lib/calendar-grid";
import { quiet } from "@/lib/clients/server";
import { notCourseWhere } from "@/lib/courses-server";
import { db } from "@/lib/db";
import { enrollPanelUrl } from "@/lib/enrollment";
import { ACCEPTED, agendaOpens, keepsSecret, type CellValues } from "@/lib/home-kit";
import { orderPanelUrl } from "@/lib/order-details";
import { acceptingNow } from "@/lib/order-pause";
import { minutesNow } from "@/lib/preferred-slot";
import { getClientsToday } from "@/lib/queries/merchant";
import { returnsDue } from "@/lib/return-reminder";
import { siteUrl } from "@/lib/site";
import { publicStoreHref } from "@/lib/store-live";
import { sectionHref } from "@/lib/store-sections";
import { whatsappLink } from "@/lib/utils";
import { storeKindOf } from "@/lib/verticals";
import type { RowAct } from "./row-act";
import { hello, rowActs } from "./row-acts";
import { workToShow } from "./show-work";
import { NO_LEAD, type HomeCtx, type Lead } from "./types";

export type DayPerson = {
  id: string;
  /** o pedido dela; null = consulta ou aula */
  orderId: string | null;
  day: string;
  time: string;
  until: string;
  name: string;
  /** quem atende (na equipe) e o serviço (nunca na saúde nem na advocacia) */
  detail: string;
  /** a consulta (na ficha), o pedido ou a matrícula */
  href: string;
  /** Avaliar, com ficha e na hora da consulta */
  assess: string | null;
  /** a loja ainda não respondeu */
  waiting: boolean;
  /** a consulta acabou e ainda falta avaliar */
  late: boolean;
  /** o que a linha resolve aqui mesmo; sem ele (aula, Pix a conferir, peso), o toque abre a tela completa */
  act?: RowAct | null;
};
type Step = { label: string; href: string };

/** O que o bloco da agenda de hoje mostra (grupos clients e timed) */
export type DayAgendaData = {
  /** quem está sendo atendido */
  now: DayPerson[];
  /** os próximos de hoje */
  next: DayPerson[];
  /** quantos de hoje não couberam */
  more: number;
  /** já passou da hora e a loja não concluiu */
  past?: DayPerson[];
  /** os que não couberam: abrem ali mesmo */
  rest?: DayPerson[];
  /** ninguém mais hoje: o próximo compromisso ou um passo só */
  empty: { title: string; text: string | null; next: DayPerson | null; step: Step | null } | null;
  /** hora marcada ligada sem horário de funcionamento: o cliente não consegue marcar, e a tela Agenda está desligada */
  hours: Step | null;
  /** para chamar de volta; fora do ar, nada convida a falar com cliente */
  call: { count: number; href: string } | null;
  /** inícios que o cliente ainda consegue marcar hoje; `url` null = a loja não recebe pedido agora */
  free: { times: string[]; url: string | null } | null;
};

/** pessoas à vista, contando quem está agora; o resto abre em "Ver mais" */
const ROWS = 4;
/** dessas, quantas podem ser de quem já passou da hora: o próximo nunca some por causa delas */
const PAST_ROWS = 2;
/** atendidos ao mesmo tempo, na loja com equipe */
const NOW_ROWS = 3;
/** a consulta que passou da hora sem avaliação continua à mão por este tempo, ou até a próxima começar */
const LATE_MINUTES = 60;
const DONE = ["COMPLETED", "DONE", "MISSED"];
const BACK = "/painel/pacientes?filtro=voltar";
const AGENDA_BACK = "/painel/agenda#agenda-voltar";
const HOURS: Step = { label: "Informar horários", href: sectionHref("horarios") };

const endOf = (i: AgendaItem) => toMinutes(i.time) + i.minutes;
const began = (i: AgendaItem, day: string, at: number) => i.day === day && i.status !== "NEW" && toMinutes(i.time) <= at;

/** `seen`: as fichas já avaliadas hoje */
function personOf(i: AgendaItem, ctx: HomeCtx, team: boolean, at: number, seen: Set<string>): DayPerson {
  const file = ctx.kit.people && i.clientId ? `/painel/pacientes/${i.clientId}` : null;
  return {
    id: i.id,
    orderId: i.orderId,
    day: i.day,
    time: i.time,
    until: fromMinutes(endOf(i) % 1440),
    name: i.name,
    detail: [team && i.proName && `com ${i.proName}`, !keepsSecret(ctx) && i.services].filter(Boolean).join(" · "),
    href: i.orderId ? orderPanelUrl(i.orderId) : i.enrollmentId ? enrollPanelUrl(i.enrollmentId) : (file ?? "/painel/agenda"),
    assess: file && !seen.has(i.clientId!) && began(i, ctx.today, at) ? `${file}/avaliar?${i.kind === "visit" ? "visita" : "pedido"}=${i.id}` : null,
    waiting: i.status === "NEW",
    late: i.day === ctx.today && endOf(i) <= at,
  };
}

/** A consulta que a loja marcou: tudo nela volta atrás. Remarcar é na agenda, que mostra as horas livres */
function visitAct(i: AgendaItem, ctx: HomeCtx, started: boolean): RowAct {
  const to = (text: string) => (ctx.store.status === "ACTIVE" ? whatsappLink(i.phone, text) : null);
  return { id: i.id, kind: "visit", from: i.status, seen: null, tap: started ? { to: "COMPLETED", label: "Atendi" } : null, extra: null, chat: to(hello(ctx.store, i.name)), move: { href: `/painel/agenda?dia=${i.day}&abrir=${i.id}`, out: false }, missed: started ? "visit" : null };
}

/** Ninguém atende neste dia: sem turno, folga de todo mundo ou bloqueio no dia inteiro */
const isOff = (d: AgendaDay) => !d.open.length || !workingPros(d, null).length || dayClosed(d, null);

/** A primeira hora do dia em que alguém atende. Aula que se repete é trabalho, não folga */
function opensAt(d: AgendaDay): string {
  const starts = workingPros(d, null).flatMap((who) => freeGaps(d.open, d.blocks.filter((b) => !b.fixed && (b.proId === null || b.proId === who)))[0]?.start ?? []);
  return fromMinutes(Math.min(...starts));
}

/** Inícios livres de hoje, um depois do outro: duas horas que se cruzam contariam a mesma vaga duas vezes */
async function freeToday(ctx: HomeCtx, minutes: number): Promise<string[]> {
  const { step, pros } = parseBooking(ctx.store.booking);
  const busy = await busyBlocks(db, ctx.store.id, ctx.now, ctx.tz, { days: 1 });
  let from = 0;
  return freeTimes({ day: ctx.today, openingHours: ctx.store.openingHours, step, minutes, busy, pros, pro: null, now: ctx.now, tz: ctx.tz }).filter((t) => {
    if (toMinutes(t) < from) return false;
    from = toMinutes(t) + minutes;
    return true;
  });
}

/** O tempo de cada serviço que o cliente marca sozinho, do menor para o maior */
async function serviceTimes(storeId: string): Promise<{ total: number; minutes: number[] }> {
  const list = await db.product.findMany({ where: { storeId, available: true, ...notCourseWhere }, select: { durationMin: true, measure: true } });
  return { total: list.length, minutes: list.flatMap((p) => serviceMinutes(p) ?? []).sort((a, b) => a - b) };
}

/** Números: clients = coming, back, people; timed = clients, free, back. Mostrou a próxima pessoa: covers: ["next"] */
export async function loadDayAgenda(ctx: HomeCtx): Promise<Lead<DayAgendaData>> {
  if (!ctx.day) return NO_LEAD;
  const { store, now, today, tz } = ctx;
  const care = ctx.home.group === "clients";
  const booking = parseBooking(store.booking);
  const noHours = !timeBookingOn({ ...booking, mode: "TIME" }, store.openingHours);
  // com a tela Agenda desligada só dá para mostrar quem já está marcado: "para voltar" mora lá
  const off = !agendaOpens(ctx) && !care;
  const loadFree = async () => {
    const { minutes } = await serviceTimes(store.id);
    // o tempo do serviço do meio: o mais curto encheria a lista de horas em que quase nada cabe
    const usual = minutes[(minutes.length - 1) >> 1];
    return usual ? freeToday(ctx, usual) : null;
  };
  const [day, people, returns, times] = await Promise.all([
    ctx.day,
    care ? getClientsToday(store.id, tz, now, ctx.day) : null,
    care || off ? [] : returnsDue(store.id, now),
    care || noHours ? null : loadFree(),
  ]);

  const at = minutesNow(now, tz);
  const open = day.items.filter((i) => !DONE.includes(i.status));
  const going = open.filter((i) => began(i, today, at) && endOf(i) > at);
  const ids = ctx.kit.people ? open.flatMap((i) => i.clientId ?? []) : [];
  const seen = new Set(ids.length ? (await quiet("ver quem já foi avaliado", () => db.storeClient.findMany({ where: { storeId: store.id, light: false, id: { in: ids }, lastSeenOn: { gte: today } }, select: { id: true } }))).map((c) => c.id) : []);
  const owes = (i: AgendaItem) => i.kind === "visit" || Boolean(ctx.kit.people && i.clientId);
  const late = open.filter((i) => owes(i) && !seen.has(i.clientId ?? "") && began(i, today, at) && endOf(i) <= at && at < endOf(i) + LATE_MINUTES).slice(-1);
  const current = (going.length ? going : late).slice(0, NOW_ROWS);
  const coming = open.filter((i) => endOf(i) > at && !going.includes(i));

  const live = publicStoreHref(store);
  const service = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service";
  const url = live && service && acceptingNow(store, now) ? siteUrl() + live : null;
  const down = store.status !== "ACTIVE" && store.status !== "PENDING";
  const back = people ? people.back : returns.length;

  // concluir é o que conta a vinda e chama a pessoa de volta depois
  const undone = ctx.kit.people ? [] : open.filter((i) => i.orderId && i.status !== "NEW" && endOf(i) <= at);
  const room = ROWS - current.length;
  const lastRows = coming.length ? Math.min(PAST_ROWS, room - 1) : room;
  const past = lastRows ? undone.slice(-lastRows) : [];
  const upNext = coming.slice(0, room - past.length);
  const listed = new Set([...current, ...past, ...upNext]);
  const rest = [...undone, ...going, ...coming].filter((i) => !listed.has(i));

  const findEmpty = async () => {
    const closed = !noHours && isOff(day);
    const ahead = await agendaRange(store.id, addDays(today, 1), RANGE_MAX_DAYS, now);
    const next = ahead.flatMap((d) => d.items).find((i) => !DONE.includes(i.status));
    const opens = closed ? ahead.find((d) => !isOff(d)) : undefined;
    const on = opens && dayName(opens.day, today).toLowerCase();
    const step = async (): Promise<Step | null> => {
      // suspensa ou recusada: o passo é falar com o suporte, no aviso do topo
      if (next || down) return null;
      if (noHours) return HOURS;
      if (!ctx.timed) return { label: "Ligar horário marcado", href: sectionHref("servico") };
      const services = await serviceTimes(store.id);
      if (!services.minutes.length) return { label: services.total ? "Pôr o tempo dos serviços" : "Cadastrar um serviço", href: "/painel/produtos" };
      if (care) return { label: "Marcar consulta", href: "/painel/agenda?novo=1" };
      // fechado já diz quando abre; com horário livre, o convite é a linha dele
      if (closed || times?.length || !live || undone.length) return null;
      const work = await workToShow(ctx);
      return work ? { label: `Mostre ${work}`, href: "/painel/trabalhos/novo" } : { label: "Divulgar a loja", href: "/painel/divulgar" };
    };
    return {
      title: closed ? "Fechado hoje" : undone.length ? "Mais ninguém hoje" : day.items.length ? "Por hoje é só" : "Ninguém marcado hoje",
      text: opens ? `Abre ${on}${on!.includes(",") ? "," : ""} às ${opensAt(opens)}` : closed ? "Nenhum dia aberto nas próximas semanas" : null,
      next: next ?? null,
      step: await step(),
    };
  };

  const found = current.length || coming.length ? null : await findEmpty();
  const shown = [...past, ...current, ...upNext, ...rest, ...(found?.next ? [found.next] : [])];
  const acts = await rowActs(ctx, shown.flatMap((i) => i.orderId ?? []), "Atendi");
  const shape = (i: AgendaItem): DayPerson => {
    const p = personOf(i, ctx, day.pros.length > 1, at, seen);
    return { ...p, act: i.kind === "visit" ? visitAct(i, ctx, began(i, today, at)) : i.orderId ? (acts.get(i.orderId) ?? null) : null };
  };
  const next = upNext.map(shape);
  const empty = found && { ...found, next: found.next && shape(found.next) };
  const call = back && store.status === "ACTIVE" ? { count: back, href: care ? BACK : AGENDA_BACK } : null;
  const cells: CellValues = people
    ? { coming: people.visits, back: people.back, people: people.total }
    : off
      ? { clients: { value: day.items.length, href: ACCEPTED } }
      : { clients: day.items.length, back: back ? { value: back, href: AGENDA_BACK } : 0, ...(times ? { free: times.length } : {}) };
  return {
    data: {
      now: current.map(shape),
      next,
      more: rest.length,
      past: past.map(shape),
      rest: rest.map(shape),
      empty,
      hours: booking.mode === "TIME" && noHours && !down ? HOURS : null,
      call,
      free: times?.length ? { times, url } : null,
    },
    cells,
    covers: ["next"],
    pending: back > 0 || undone.length > 0 || (!going.length && late.length > 0),
    advice: Boolean(empty && !empty.next && !call && !undone.length && !people?.total),
    answers: [...next, ...(empty?.next ? [empty.next] : [])].flatMap((p) => (p.waiting && p.orderId ? [p.orderId] : [])),
  };
}
