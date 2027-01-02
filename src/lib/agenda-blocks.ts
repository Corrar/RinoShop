import "server-only";
import type { Prisma } from "@prisma/client";
import { BLOCK_DAYS_AHEAD, BLOCK_NOTE_MAX, type AgendaBlock, type BoardDay } from "./agenda-board";
import { fixedBlocks, teacherPros } from "./agenda-fixed";
import { busyPros, DEFAULT_SLOT_MINUTES, openIntervals, parseBooking, toMinutes, type Busy, type Professional } from "./booking";
import { addDays, diffDays, weekdayOf, windowOf } from "./calendar-grid";
import { isPlanKind, planOfKind } from "./clients/plan-mark";
import { cartItemsText } from "./cart-reminder-rules";
import { CLASS_FORMAT } from "./class-format";
import { db } from "./db";
import { discreetSelect, discreetStore } from "./discreet-store";
import { emailEnabled } from "./email";
import { helloName } from "./first-name";
import { readOrderItems } from "./orders";
import { orderSlotText, parseSlot, slotDay, slotDays, SLOT_PERIODS, slotPassed } from "./preferred-slot";
import { periodShut } from "./service-agenda";
import { storeZone, type StoreZone } from "./store-zone";

/** A Agenda do painel: o dia com atendimentos, consultas, aulas e bloqueios. Tudo pela loja de quem está logado (storeId). */

export class AgendaError extends Error {}

export { BLOCK_DAYS_AHEAD, BLOCK_NOTE_MAX };
export const BLOCK_MAX_DAYS = 60;
export const MAX_FUTURE_BLOCKS = 100;

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
/** dia de verdade: "2026-02-30" não passa */
export const isDay = (v: unknown): v is string => typeof v === "string" && DAY_RE.test(v) && !Number.isNaN(Date.parse(`${v}T12:00:00Z`)) && new Date(`${v}T12:00:00Z`).toISOString().slice(0, 10) === v;

export type BlockInput = { day: string; endDay: string; start: number; end: number; proId: string | null; note: string };
export type AgendaBlockRow = BlockInput & { id: string };

export type AgendaItem = {
  /** visit: consulta que a loja marcou para uma ficha */
  kind: "order" | "trial" | "lesson" | "visit";
  id: string;
  /** só no atendimento: abre o pedido no painel */
  orderId: string | null;
  /** aula experimental ou do pacote: a matrícula dela */
  enrollmentId: string | null;
  /** a ficha da pessoa, quando a loja tem fichas */
  clientId: string | null;
  number: number | null;
  day: string;
  time: string;
  /** pedido por período, sem hora: "de manhã" (só em quem já estava marcado num dia que fechou) */
  part?: string;
  minutes: number;
  name: string;
  phone: string;
  /** "Manicure, Esmaltação e mais 2" ou o nome do curso */
  services: string;
  /** pelo cadastro de agora (null = sem profissional, ocupa a loja toda) */
  proId: string | null;
  proName: string | null;
  status: string;
  /** já saiu algum lembrete automático para o cliente */
  reminded: boolean;
  /** o lembrete automático tem para onde ir (aparelho com aviso ou e-mail da conta) */
  canNotify: boolean;
  /** conversa pronta para "Lembrar no WhatsApp" */
  remindText: string;
};

type Client = Prisma.TransactionClient | typeof db;
type Ctx = { storeId: string; name: string; tz: StoreZone; pros: Professional[]; now: Date; openingHours: string; /** saúde: a mensagem não diz o serviço */ discreet: boolean };

/** O nome do pacote da consulta: o que a marcou; sem saber qual foi, o que vale no dia ou o mais novo */
function planName(kind: string, plans: { id: string; name: string; startsOn: string; endsOn: string; endedAt: Date | null }[], day: string): string {
  const on = plans.filter((p) => p.startsOn <= day && day <= p.endsOn);
  return (plans.find((p) => p.id === planOfKind(kind)) ?? on.find((p) => !p.endedAt) ?? on[0] ?? plans[0])?.name ?? "Consulta";
}

/** Tudo que está marcado entre dois dias, em ordem de hora (cancelado não entra) */
async function itemsBetween(tx: Client, c: Ctx, day: string, endDay: string): Promise<AgendaItem[]> {
  // até antes do dia seguinte: o último dia entra inteiro
  const slot = { gte: day, lt: addDays(endDay, 1) };
  // em fila: dentro de uma transação as consultas dividem a mesma conexão
  const orders = await tx.order.findMany({
    where: { storeId: c.storeId, status: { not: "CANCELLED" }, preferredSlot: slot },
    select: {
      id: true,
      clientId: true,
      number: true,
      status: true,
      items: true,
      preferredSlot: true,
      slotMinutes: true,
      professionalId: true,
      professionalName: true,
      customerName: true,
      customerPhone: true,
      slotDayRemindedAt: true,
      slotHourRemindedAt: true,
      user: { select: { email: true, active: true } },
      _count: { select: { watches: true } },
    },
  });
  // do pacote e experimentais; a de dentro da turma é do professor da turma
  const lessons = await tx.courseLesson.findMany({
    where: { storeId: c.storeId, status: { not: "CANCELLED" }, slot },
    select: { id: true, status: true, slot: true, minutes: true, classId: true, professionalId: true, professionalName: true, enrollment: { select: { id: true, kind: true, status: true, courseName: true, studentName: true, customerPhone: true, class: { select: { teacher: true } } } } },
  });
  const visits = await tx.storeVisit.findMany({
    where: { storeId: c.storeId, status: { not: "CANCELLED" }, slot },
    select: { id: true, clientId: true, slot: true, minutes: true, kind: true, status: true, professionalId: true, professionalName: true, client: { select: { name: true, phone: true, plans: { orderBy: { createdAt: "desc" }, select: { id: true, name: true, startsOn: true, endsOn: true, endedAt: true } } } } },
  });

  const out: AgendaItem[] = [];
  const add = (raw: string | null, minutes: number | null, i: Omit<AgendaItem, "day" | "time" | "minutes" | "remindText">) => {
    const s = parseSlot(raw);
    if (!s || s.time === undefined) return;
    const when = orderSlotText({ preferredSlot: raw, professionalName: i.proName, tz: c.tz }, c.now).replace(" · com ", ", com ");
    const what = i.services && !c.discreet ? ` (${i.services})` : "";
    const remindText = `${helloName(i.name)} Aqui é ${c.name}. Passando para lembrar: ${i.kind === "order" ? "seu horário é" : i.kind === "visit" ? "sua consulta é" : "a aula é"} ${when}${what}. Até lá!`;
    out.push({ ...i, day: s.day, time: s.time, minutes: minutes && minutes > 0 ? minutes : DEFAULT_SLOT_MINUTES, remindText });
  };
  // tirar uma profissional e cadastrar de novo muda o id: o atendimento continua dela pelo nome
  const who = (id: string | null, name: string | null) => ({ proId: busyPros(id, name, c.pros)[0], proName: name });
  for (const o of orders)
    add(o.preferredSlot, o.slotMinutes, {
      kind: "order",
      id: o.id,
      orderId: o.id,
      enrollmentId: null,
      clientId: o.clientId,
      number: o.number,
      name: o.customerName,
      phone: o.customerPhone,
      services: cartItemsText([...new Set(readOrderItems(o.items).map((i) => i.name))]),
      ...who(o.professionalId, o.professionalName),
      status: o.status,
      reminded: Boolean(o.slotDayRemindedAt || o.slotHourRemindedAt),
      canNotify: o._count.watches > 0 || Boolean(emailEnabled() && o.user?.active && o.user.email),
    });
  for (const { enrollment: e, ...l } of lessons) {
    const teacher = l.classId === null ? null : e.class?.teacher || null;
    const trial = e.kind === "TRIAL";
    add(l.slot, l.minutes, {
      kind: trial ? "trial" : "lesson",
      id: l.id,
      orderId: null,
      enrollmentId: e.id,
      clientId: null,
      number: null,
      name: e.studentName,
      phone: e.customerPhone,
      services: e.courseName,
      ...(teacher ? { proId: teacherPros(teacher, c.pros)[0]?.id ?? null, proName: teacher } : who(l.professionalId, l.professionalName)),
      // experimental marcada só vale depois de a escola confirmar o pedido
      status: trial && l.status === "BOOKED" ? e.status : l.status,
      reminded: false,
      canNotify: false,
    });
  }
  for (const v of visits)
    add(v.slot, v.minutes, {
      kind: "visit",
      id: v.id,
      orderId: null,
      enrollmentId: null,
      clientId: v.clientId,
      number: null,
      name: v.client.name,
      phone: v.client.phone,
      services: v.kind === "FIRST" ? "Primeira consulta" : isPlanKind(v.kind) ? planName(v.kind, v.client.plans, v.slot.slice(0, 10)) : "Retorno",
      ...who(v.professionalId, v.professionalName),
      status: v.status,
      reminded: false,
      canNotify: false,
    });
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.time.localeCompare(b.time) || a.name.localeCompare(b.name));
}

export async function loadStore(tx: Client, storeId: string, now: Date) {
  const s = await tx.store.findUnique({ where: { id: storeId }, select: { state: true, openingHours: true, booking: true, ...discreetSelect } });
  if (!s) throw new AgendaError("Loja não encontrada.");
  const booking = parseBooking(s.booking);
  const ctx: Ctx = { storeId, name: s.name, tz: storeZone(s.state), pros: booking.pros, now, openingHours: s.openingHours, discreet: discreetStore(s) };
  return { ctx, booking, openingHours: s.openingHours };
}

/** Motivo para não gravar o bloqueio (null = pode) */
function blockError(b: BlockInput, pros: Professional[], now: Date, tz: StoreZone): string | null {
  if (!isDay(b.day) || !isDay(b.endDay)) return "Escolha o dia do bloqueio.";
  if (b.endDay < b.day) return "O último dia precisa ser igual ou depois do primeiro.";
  if (b.day < slotDay(now, 0, tz)) return "Esse dia já passou. Escolha de hoje em diante.";
  if (diffDays(b.day, b.endDay) + 1 > BLOCK_MAX_DAYS) return `Cada bloqueio vai até ${BLOCK_MAX_DAYS} dias. Para mais tempo, faça outro.`;
  if (b.endDay > slotDay(now, BLOCK_DAYS_AHEAD, tz)) return "Dá para bloquear até 1 ano à frente.";
  if (!Number.isInteger(b.start) || !Number.isInteger(b.end) || b.start < 0 || b.end > 1440) return "Confira o horário do bloqueio.";
  if (b.end <= b.start) return "O fim precisa ser depois do começo.";
  if (b.proId !== null && !pros.some((p) => p.id === b.proId)) return "Essa profissional não está mais na agenda. Atualize a página.";
  if (b.note.length > BLOCK_NOTE_MAX) return `Use até ${BLOCK_NOTE_MAX} letras na anotação.`;
  return null;
}

/** O que já está marcado por cima destes horários e ainda vai acontecer */
export async function conflictsOf(tx: Client, c: Ctx, busy: Busy[]): Promise<AgendaItem[]> {
  const days = busy.map((b) => b.day).sort();
  if (!days.length) return [];
  const timed = (await itemsBetween(tx, c, days[0], days[days.length - 1])).filter((i) => {
    const start = toMinutes(i.time);
    return (
      !["COMPLETED", "DONE", "MISSED"].includes(i.status) &&
      !slotPassed({ day: i.day, time: i.time }, c.now, c.tz) &&
      busy.some((b) => b.day === i.day && start < b.end && b.start < start + i.minutes && (b.pro === null || i.proId === null || i.proId === b.pro))
    );
  });
  return [...timed, ...(await periodsIn(tx, c, busy))];
}

/** Pedidos por período (sem hora) em períodos que estes horários fecham por inteiro */
async function periodsIn(tx: Client, c: Ctx, busy: Busy[]): Promise<AgendaItem[]> {
  const spans = new Map<string, [number, number][]>();
  for (const b of busy) if (b.pro === null) spans.set(b.day, [...(spans.get(b.day) ?? []), [b.start, b.end]]);
  const days = [...spans.keys()].sort();
  if (!days.length) return [];
  const orders = await tx.order.findMany({
    where: { storeId: c.storeId, status: { notIn: ["CANCELLED", "COMPLETED"] }, AND: [{ preferredSlot: { gte: days[0], lt: addDays(days[days.length - 1], 1) } }, { OR: SLOT_PERIODS.map((p) => ({ preferredSlot: { endsWith: `|${p.id}` } })) }] },
    select: { id: true, clientId: true, number: true, status: true, items: true, preferredSlot: true, customerName: true, customerPhone: true },
    orderBy: { preferredSlot: "asc" },
  });
  return orders.flatMap((o) => {
    const s = parseSlot(o.preferredSlot);
    const day = s && spans.get(s.day);
    if (!day || s.period === undefined || slotPassed(s, c.now, c.tz) || !periodShut(day, s.period, openIntervals(c.openingHours, weekdayOf(s.day)))) return [];
    const services = cartItemsText([...new Set(readOrderItems(o.items).map((i) => i.name))]);
    return [{ kind: "order", id: o.id, orderId: o.id, enrollmentId: null, clientId: o.clientId, number: o.number, day: s.day, time: "00:00", part: SLOT_PERIODS.find((p) => p.id === s.period)!.text, minutes: DEFAULT_SLOT_MINUTES, name: o.customerName, phone: o.customerPhone, services, proId: null, proName: null, status: o.status, reminded: false, canNotify: false, remindText: "" }];
  });
}

/**
 * Bloqueia o horário. O que já estava marcado dentro dele continua valendo e volta em `conflicts`, para a loja
 * falar com cada um. Com a loja travada: quem marcar junto ou respeita o bloqueio ou aparece na lista.
 * `key`: vira o id, e a segunda tentativa com ela acha o que a primeira gravou.
 */
export async function addBlock(storeId: string, raw: BlockInput, now = new Date(), key?: string): Promise<{ id: string; conflicts: AgendaItem[] }> {
  const b: BlockInput = { ...raw, proId: raw.proId || null, note: raw.note.replace(/\s+/g, " ").trim() };
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
    if (key) {
      const old = await tx.agendaBlock.findUnique({ where: { id: key }, select: { storeId: true } });
      if (old?.storeId === storeId) return { id: key, conflicts: [] };
      if (old) throw new AgendaError("Não deu certo agora. Feche e tente de novo.");
    }
    const { ctx } = await loadStore(tx, storeId, now);
    const error = blockError(b, ctx.pros, now, ctx.tz);
    if (error) throw new AgendaError(error);
    if ((await tx.agendaBlock.count({ where: { storeId, endDay: { gte: slotDay(now, 0, ctx.tz) } } })) >= MAX_FUTURE_BLOCKS)
      throw new AgendaError(`Você já tem ${MAX_FUTURE_BLOCKS} bloqueios. Tire algum antes de fazer outro.`);
    const { id } = await tx.agendaBlock.create({ data: { ...(key && { id: key }), storeId, day: b.day, endDay: b.endDay, start: b.start, end: b.end, proId: b.proId, note: b.note }, select: { id: true } });
    const days = windowOf(b.day, diffDays(b.day, b.endDay) + 1);
    const conflicts = await conflictsOf(tx, ctx, days.map((day) => ({ day, start: b.start, end: b.end, pro: b.proId })));
    return { id, conflicts };
  });
}

/** Corrige no lugar o que a loja anotou num dia só. Não mexe na profissional nem conta no limite: nada novo entra */
export async function changeBlock(storeId: string, id: string, { day, start, end, note: raw }: Pick<BlockInput, "day" | "start" | "end" | "note">, now = new Date()): Promise<void> {
  const note = raw.replace(/\s+/g, " ").trim();
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
    const { ctx } = await loadStore(tx, storeId, now);
    const error = blockError({ day, endDay: day, start, end, note, proId: null }, ctx.pros, now, ctx.tz);
    if (error) throw new AgendaError(error);
    const { count } = await tx.agendaBlock.updateMany({ where: { id, storeId }, data: { day, endDay: day, start, end, note } });
    if (!count) throw new AgendaError("Esta anotação já tinha saído.");
  });
}

/** Tira o bloqueio: o horário volta na hora. false = não é desta loja ou já tinha saído */
export async function removeBlock(storeId: string, id: string): Promise<boolean> {
  return (await db.agendaBlock.deleteMany({ where: { id, storeId } })).count > 0;
}

const blockSelect = { id: true, day: true, endDay: true, start: true, end: true, proId: true, note: true } as const;

/** o mês inteiro na tela, com as pontas dos vizinhos: 6 semanas */
export const RANGE_MAX_DAYS = 42;

/**
 * Os `days` dias a partir de `from` (qualquer dia, também passado), com as mesmas consultas de um dia só:
 * Dia 1, Semana 3 ou 7, Lista 14, Mês até 42. Dia inválido vira hoje.
 */
export async function agendaRange(storeId: string, from: string, days: number, now = new Date()): Promise<BoardDay[]> {
  const { ctx, booking, openingHours } = await loadStore(db, storeId, now);
  const first = isDay(from) ? from : slotDay(now, 0, ctx.tz);
  const list = windowOf(first, Math.min(Math.max(Math.trunc(days) || 1, 1), RANGE_MAX_DAYS));
  const last = list[list.length - 1];
  const [items, own, weekly, classes] = await Promise.all([
    itemsBetween(db, ctx, first, last),
    db.agendaBlock.findMany({ where: { storeId, day: { lte: last }, endDay: { gte: first } }, orderBy: [{ start: "asc" }, { createdAt: "asc" }], select: blockSelect }),
    db.agendaWeekly.findMany({ where: { storeId }, select: { id: true, days: true, start: true, end: true, proId: true, startsOn: true, endsOn: true, note: true } }),
    db.courseClass.findMany({ where: { storeId, ...CLASS_FORMAT }, select: { id: true, name: true, days: true, start: true, end: true, teacher: true, startsOn: true, productId: true, product: { select: { name: true } } } }),
  ]);
  const blocks: AgendaBlock[] = [...own, ...fixedBlocks(weekly, classes.map((c) => ({ ...c, course: c.product.name })), ctx.pros, list)];
  return list.map((day) => ({
    day,
    /** turnos do dia, em minutos (vazio = fechada) */
    open: openIntervals(openingHours, weekdayOf(day)),
    step: booking.step,
    pros: booking.pros,
    /** atendimentos, aulas experimentais e aulas do pacote, em ordem de hora (`kind` diz qual) */
    items: items.filter((i) => i.day === day),
    blocks: blocks.filter((b) => b.day <= day && day <= b.endDay),
  }));
}

/** Um dia da agenda. Dia inválido vira hoje */
export const agendaDay = async (storeId: string, day: string, now = new Date()): Promise<BoardDay> => (await agendaRange(storeId, day, 1, now))[0];
export type AgendaDay = Awaited<ReturnType<typeof agendaDay>>;

/** O turno inteiro está dentro dos bloqueios? */
function covered([a, b]: [number, number], blocks: { start: number; end: number }[]): boolean {
  let at = a;
  for (const x of [...blocks].sort((p, q) => p.start - q.start)) if (x.start <= at && x.end > at) at = x.end;
  return at >= b;
}

/** Os próximos 14 dias: quantos marcados, dia fechado e dia todo bloqueado (o bloqueio de umas horas não conta) */
export async function agendaWeek(storeId: string, now = new Date()): Promise<{ day: string; label: string; count: number; closed: boolean; blocked: boolean }[]> {
  const { ctx, openingHours } = await loadStore(db, storeId, now);
  const days = slotDays(now, ctx.tz);
  const [first, last] = [days[0].day, days[days.length - 1].day];
  const [items, blocks] = await Promise.all([
    itemsBetween(db, ctx, first, last),
    db.agendaBlock.findMany({ where: { storeId, day: { lte: last }, endDay: { gte: first } }, select: blockSelect }),
  ]);
  return days.map(({ day, label }) => {
    const open = openIntervals(openingHours, weekdayOf(day));
    const working = ctx.pros.filter((p) => p.days.includes(weekdayOf(day)));
    const closed = open.length === 0 || (ctx.pros.length > 0 && working.length === 0);
    const here = blocks.filter((b) => b.day <= day && day <= b.endDay);
    // com profissionais, só está bloqueado quando nenhuma das que trabalham no dia sobra
    const whos = ctx.pros.length ? working.map((p) => p.id) : [null];
    const blocked = !closed && whos.every((id) => open.every((turn) => covered(turn, here.filter((b) => b.proId === null || b.proId === id))));
    return { day, label, count: items.filter((i) => i.day === day).length, closed, blocked };
  });
}
