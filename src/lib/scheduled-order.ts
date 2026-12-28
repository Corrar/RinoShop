import { parseHours } from "@/lib/hours";
import { isTimedSlot, minutesNow, parseSlot, slotDay, slotDays } from "@/lib/preferred-slot";
import { DEFAULT_ZONE, ZONE_UTC_HOURS, type StoreZone } from "@/lib/store-zone";
import type { StoreKind } from "@/lib/verticals";

/**
 * Pedido agendado: com a loja fechada, o cliente escolhe um dia e uma hora em que ela abre.
 * Usa o mesmo campo do horário marcado de serviço ("AAAA-MM-DD|HH:MM"), mas sem duração:
 * não ocupa agenda, só diz para quando é.
 */
const STEP = 30;
/** a loja precisa abrir e preparar: o primeiro horário vem 30 min depois de abrir (e de agora) */
const LEAD = 30;
/** quantos dias abertos a sacola oferece */
const DAYS = 3;
/** a loja é chamada para preparar 45 min antes */
export const SCHEDULE_PREP_MIN = 45;

export type ScheduleDay = { day: string; label: string; times: string[] };

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** horários de um dia, dentro do funcionamento, depois de `after` (minutos do dia) */
function timesOf(turns: [string, string][], after: number): string[] {
  const out = new Set<number>();
  for (const [a, b] of turns) {
    const start = toMin(a);
    // vira a madrugada (ou 24 horas): vai até o fim do dia; a parte depois da meia-noite confunde a data
    const end = toMin(b) <= start ? 24 * 60 : toMin(b);
    for (let m = Math.ceil((start + LEAD) / STEP) * STEP; m < end; m += STEP) if (m >= after) out.add(m);
  }
  return [...out].sort((x, y) => x - y).map(hhmm);
}

/** `sells`: os itens da sacola são vendidos nessa hora? (produto com dia ou horário próprio) */
type Sells = (at: Date) => boolean;

function openDays(openingHours: string | null | undefined, now: Date, lead: number, take: number, tz: StoreZone, sells: Sells = () => true): ScheduleDay[] {
  const hours = parseHours(openingHours);
  return slotDays(now, tz)
    .map((d, i) => ({
      ...d,
      times: timesOf(hours[String(new Date(`${d.day}T12:00:00Z`).getUTCDay())] ?? [], i === 0 ? minutesNow(now, tz) + lead : 0).filter((t) =>
        sells(slotInstant(`${d.day}|${t}`, tz)!),
      ),
    }))
    .filter((d) => d.times.length > 0)
    .slice(0, take);
}

/** Próximos dias abertos com os horários que o cliente pode escolher */
export const scheduleDays = (openingHours: string | null | undefined, now = new Date(), sells?: Sells, tz: StoreZone = DEFAULT_ZONE) => openDays(openingHours, now, LEAD, DAYS, tz, sells);

/** O servidor confere: mesmo cálculo da sacola, sem a folga (o cliente pode ter demorado a enviar). Um dia a mais: sem a folga, hoje ainda pode contar */
export function isScheduleTime(openingHours: string | null | undefined, raw: string | null | undefined, now = new Date(), sells?: Sells, tz: StoreZone = DEFAULT_ZONE): boolean {
  const s = parseSlot(raw);
  if (!s?.time) return false;
  return openDays(openingHours, now, 0, DAYS + 1, tz, sells).some((d) => d.day === s.day && d.times.includes(s.time));
}

/** Serviço tem a agenda dele; encomenda já vai com a loja fechada e tem prazo próprio */
export const canSchedule = (o: { kind: StoreKind; acceptsScheduled: boolean; hasMadeToOrder: boolean }) =>
  o.acceptsScheduled && o.kind !== "service" && !o.hasMadeToOrder;

type Slotted = { preferredSlot: string | null; slotMinutes?: number | null };

/** Pedido agendado (hora sem duração); com duração é atendimento marcado de serviço */
export const isScheduled = (o: Slotted) => isTimedSlot(o.preferredSlot) && !o.slotMinutes;

/** Antes do dia escolhido, em todo aviso e lista: período é só preferência, a hora a loja ainda combina */
export const slotLead = (o: Slotted) => (isScheduled(o) ? "Agendado para" : isTimedSlot(o.preferredSlot) ? "Marcado para" : "Prefere");

/** Momento combinado, no relógio da cidade da loja */
export function slotInstant(raw: string | null | undefined, tz: StoreZone = DEFAULT_ZONE): Date | null {
  const s = parseSlot(raw);
  return s?.time ? new Date(`${s.day}T${s.time}:00-0${ZONE_UTC_HOURS[tz]}:00`) : null;
}

/** Pedido agendado que já está na hora de preparar */
export function scheduleDue(o: Slotted & { tz?: StoreZone }, now = new Date()): boolean {
  const at = isScheduled(o) ? slotInstant(o.preferredSlot, o.tz) : null;
  return at !== null && at.getTime() - now.getTime() <= SCHEDULE_PREP_MIN * 60_000;
}

/** Cabe previsão ao aceitar ("cerca de 30 min")? Com hora marcada ou para outro dia, vale o combinado; encomenda tem prazo em dias */
export function takesEta(o: Slotted & { leadTimeDays?: number | null; tz?: StoreZone }, now = new Date()): boolean {
  const s = parseSlot(o.preferredSlot);
  return !s || Boolean(o.leadTimeDays) || (s.time === undefined && s.day <= slotDay(now, 0, o.tz));
}

/** Cartão atrasado no quadro: esperando o aceite há 5 minutos (remarcado, desde a troca), ou aceito e passou da hora combinada: no atendimento, da hora de acabar; sem hora, da previsão */
export function orderLate(
  o: Slotted & { status: string; createdAt: string; movedAt?: string | null; acceptedAt: string | null; etaMinutes: number | null; leadTimeDays?: number | null; tz?: StoreZone },
  now = new Date(),
): boolean {
  const minutesFrom = (iso: string) => Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (o.status === "NEW") return minutesFrom(o.movedAt ?? o.createdAt) >= 5 && (!isScheduled(o) || scheduleDue(o, now));
  if (o.status !== "ACCEPTED") return false;
  const at = slotInstant(o.preferredSlot, o.tz);
  if (at) return now.getTime() > at.getTime() + (o.slotMinutes ?? 0) * 60_000;
  return Boolean(o.etaMinutes) && takesEta(o, now) && minutesFrom(o.acceptedAt ?? o.createdAt) > o.etaMinutes!;
}

/** passou tanto da hora combinada: o aviso já não ajuda */
const TOO_LATE_MS = 6 * 3600_000;

/** Hora de chamar a loja para preparar: já chegou e não ficou para trás */
export function prepCallOpen(o: Slotted & { tz?: StoreZone }, now = new Date()): boolean {
  const at = slotInstant(o.preferredSlot, o.tz);
  return at !== null && scheduleDue(o, now) && now.getTime() - at.getTime() <= TOO_LATE_MS;
}

/** Vale lembrar agora? Já é hora, a loja não aceitou em cima da hora (acabou de ver) e o horário não ficou para trás */
export function reminderOpen(o: Slotted & { tz?: StoreZone; acceptedAt: Date | null }, now = new Date()): boolean {
  return prepCallOpen(o, now) && !(o.acceptedAt && scheduleDue(o, o.acceptedAt));
}

/** Segundos até a hora de lembrar a loja; null se já chegou ou se o pedido não é agendado */
export function reminderDelay(o: Slotted & { tz?: StoreZone }, now = new Date()): number | null {
  const at = isScheduled(o) ? slotInstant(o.preferredSlot, o.tz) : null;
  if (!at) return null;
  const wait = Math.ceil((at.getTime() - SCHEDULE_PREP_MIN * 60_000 - now.getTime()) / 1000);
  return wait > 0 ? wait : null;
}
