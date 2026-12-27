import "server-only";
import type { CourierDay, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { localDayKey } from "@/lib/dates";
import { retryLockConflict } from "@/lib/lock-retry";
import { StaffError } from "@/lib/staff";
import { activeStaff, STAFF_GRACE_H } from "@/lib/store-team";
import { cutAccess, endAccess, openAccess } from "./access";
import { contestedAbsences, openIdentityCase } from "./cases";
import { MODEL_VERSION, termsHash } from "./contract";
import { dealUntil, forgetContract, isBusy, nameOf, pairProblem, UNDO_MS } from "./deal-view";
import { storeCanHire } from "./gate";
import { announce } from "./notify";
import { countProblem, dayTotal, dueAt, noteProblem, reais } from "./rules";
import { LATE_CANCEL_H, NO_SHOW_ANSWER_H } from "./reviews";
import { parseDealTerms } from "./terms";
import type { DealTerms, Fail, FailCode, NetworkEvent, Result, Side, Tx } from "./types";

/**
 * O dia de trabalho: presença, porta, moto, acerto, pagamento, falta e cancelamento.
 * Quem chama já conferiu a permissão (requireDayParty ou requireDayDesk, em gate.ts); aqui `actor` diz o lado,
 * e o lado é conferido de novo no banco. Nada disto olha se a rede está ligada: o que já foi fechado é
 * trabalhado, acertado e pago com a rede desligada e com a loja pausada.
 */
export type Actor = { userId: string; side: Side };
export type BikeMoment = "OUT" | "BACK";
/** O que fica em bikeOut e bikeBack: um lado escreve, o outro confere */
export type BikeNote = { km: number; fuel: string; damage: string; by: Side; at: string; okAt: string | null };

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
/** a porta abre 2 h antes; o acesso às entregas vai até 2 h depois do fim combinado */
export const DOOR_BEFORE_H = 2;
export const ACCESS_AFTER_H = 2;
export const NO_SHOW_AFTER_MIN = 30;
/** até quando a loja pode dizer que ele não apareceu, ou que trabalhou sem ninguém tocar em nada, contado do fim do dia */
export const NO_SHOW_MARK_DAYS = 7;
/** desmarcar com esta folga, ou logo depois de fechar, não deixa registro */
const FREE_CANCEL_H = 24;


/**
 * Motivos para desmarcar. `excused`: não geram cobrança (cláusula 12b do contrato). A tela manda a chave;
 * um texto livre também serve e vale como "outro motivo".
 */
export const CANCEL_REASONS = {
  ILLNESS: { label: "Doença", excused: true },
  ACCIDENT: { label: "Acidente", excused: true },
  BREAKDOWN: { label: "Defeito na moto", excused: true },
  RAIN: { label: "Chuva forte", excused: true },
  NO_SERVICE: { label: "Não vai ter serviço", excused: false },
  OTHER: { label: "Outro motivo", excused: false },
} as const;

/* ---------- um dia de cada vez ---------- */

const DEAL = {
  omit: { contractSealed: true },
  include: {
    store: { select: { id: true, ownerId: true, status: true, deletedAt: true, courierEntry: { select: { pausedAt: true, pausedUntil: true } } } },
    profile: { select: { id: true, userId: true, status: true, statusUntil: true } },
  },
} satisfies Prisma.CourierDealDefaultArgs;
type FullDay = Prisma.CourierDayGetPayload<{ include: { deal: typeof DEAL } }>;
/** o que a mudança respondeu e o que avisar depois que ela estiver gravada */
type Extra = { ended?: boolean; dealId?: string };
type Done = { result: Result<Extra>; events?: NetworkEvent[] };

const no = (message: string, code: FailCode = "NOT_ALLOWED"): Done & { result: Fail } => ({ result: { ok: false, message, code } });
const yes = (message?: string, ...events: NetworkEvent[]): Done => ({ result: message ? { ok: true, message } : { ok: true }, events });
const missing = () => no("Dia não encontrado.", "NOT_FOUND");

/**
 * Trava na ordem combinada (loja → perfil → proposta → dia) e relê. NO KEY UPDATE para a loja e o perfil: espera
 * quem fecha contrato, mas não segura quem só grava uma linha que aponta para eles (pedido, selo).
 */
async function lockDay(tx: Tx, dayId: string, withStore: boolean, withProfile?: string): Promise<FullDay | null> {
  const at = await tx.courierDay.findUnique({ where: { id: dayId }, select: { dealId: true, profileId: true, deal: { select: { storeId: true } } } });
  if (!at) return null;
  if (withStore && at.deal.storeId) await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${at.deal.storeId} FOR NO KEY UPDATE`;
  const profiles = [at.profileId, withProfile].filter((x): x is string => Boolean(x));
  if (profiles.length) await tx.$queryRaw`SELECT 1 FROM "CourierProfile" WHERE "id" = ANY(${profiles}) ORDER BY "id" FOR NO KEY UPDATE`;
  await tx.$queryRaw`SELECT 1 FROM "CourierDeal" WHERE "id" = ${at.dealId} FOR UPDATE`;
  await tx.$queryRaw`SELECT 1 FROM "CourierDay" WHERE "id" = ${dayId} FOR UPDATE`;
  return tx.courierDay.findUnique({ where: { id: dayId }, include: { deal: DEAL } });
}

/** Uma mudança num dia: trava, relê, confere o lado e só avisa depois de gravar. `desk`: a porta, que o atendente também abre */
async function change(dayId: string, actor: Actor, run: (tx: Tx, day: FullDay) => Promise<Done>, o: { desk?: boolean; store?: boolean; profile?: string } = {}): Promise<Result<Extra>> {
  if (typeof dayId !== "string" || !dayId || dayId.length > 40) return missing().result;
  const { result, events = [] } = await retryLockConflict(() =>
    db.$transaction(async (tx) => {
      const day = await lockDay(tx, dayId, o.store ?? false, o.profile);
      if (!day) return missing();
      if (!isParty(day, actor) && !(o.desk && actor.side === "STORE" && day.deal.storeId && (await isAttendant(tx, actor.userId, day.deal.storeId)))) return missing();
      return run(tx, day);
    }),
  );
  if (result.ok) events.forEach(announce);
  return result;
}

const isParty = (day: FullDay, actor: Actor) => (actor.side === "STORE" ? day.deal.store?.ownerId : day.deal.profile?.userId) === actor.userId;
const isAttendant = async (tx: Tx, userId: string, storeId: string) => (await tx.storeStaff.count({ where: { AND: [{ storeId, userId, role: "ATTENDANT" }, activeStaff()] } })) > 0;
const set = (tx: Tx, id: string, data: Prisma.CourierDayUncheckedUpdateInput) => tx.courierDay.update({ where: { id }, data });
const paused = (p: { status: string; statusUntil: Date | null } | null, now: Date) =>
  p !== null && (p.status === "REMOVED" || (p.status === "PAUSED" && (!p.statusUntil || p.statusUntil > now)));
const storePaused = (s: FullDay["deal"]["store"], now: Date) => {
  if (!s || s.deletedAt || s.status !== "ACTIVE") return true;
  const e = s.courierEntry;
  return Boolean(e && (e.pausedAt || e.pausedUntil) && (!e.pausedUntil || e.pausedUntil > now));
};
/** "09/01", no relógio da loja */
const dayMonth = (at: Date, t: DealTerms) => localDayKey(at, t.tz).slice(5).split("-").reverse().join("/");

/* ---------- antes de começar ---------- */

export async function sayGoing(dayId: string, actor: Actor, going: boolean, now: Date): Promise<Result> {
  if (actor.side !== "COURIER") return missing().result;
  return change(dayId, actor, async (tx, day) => {
    if (!going) return cancel(tx, day, "COURIER", "Avisou que não vai conseguir", now);
    if (day.cancelledAt) return no("Este dia já foi desmarcado.");
    if (day.doorOkAt || now >= day.endsAt) return no("Este dia já começou ou já passou.");
    if (!day.goingAt) await set(tx, dayId, { goingAt: now });
    return yes("Combinado. A loja já sabe que você vai.");
  });
}

const tooEarly = (day: CourierDay, now: Date) => now.getTime() < day.startsAt.getTime() - DOOR_BEFORE_H * HOUR;

export async function arrive(dayId: string, actor: Actor, now: Date): Promise<Result> {
  if (actor.side !== "COURIER") return missing().result;
  return change(dayId, actor, async (tx, day) => {
    if (day.cancelledAt) return no("Este dia já foi desmarcado.");
    if (day.arrivedAt) return yes("A loja vai conferir se é você. Depois disso aparecem as entregas.");
    if (tooEarly(day, now)) return no(`Toque em Cheguei a partir de ${DOOR_BEFORE_H} horas antes do horário.`);
    if (now > day.endsAt) return no("O horário deste dia já acabou.");
    if (paused(day.deal.profile, now)) return no("Seu cadastro está pausado. Fale com a loja.");
    await set(tx, dayId, { arrivedAt: now });
    return yes("A loja vai conferir se é você. Depois disso aparecem as entregas.", { kind: "ARRIVED", dayId });
  });
}

/* ---------- porta ---------- */

/**
 * Dono ou atendente. `same`: "É ele mesmo"; `vio`: leu a CNH no app Vio. Duas voltas, só do dono e com `same`:
 * - dia encerrado cedo por engano (`can.reopen`): volta a valer, até o fim do horário e antes do acerto;
 * - ninguém conferiu até o fim (`can.worked`): confirma que ele trabalhou e abre o acerto. Se ele nem tocou em Cheguei, só por alguns dias.
 */
export async function checkDoor(dayId: string, actor: Actor, i: { same: boolean; vio: boolean }, now: Date): Promise<Result> {
  if (actor.side !== "STORE") return missing().result;
  try {
    return await change(
      dayId,
      actor,
      async (tx, day) => {
        const { store, profile } = day.deal;
        if (!store || !profile) return no("Este motoboy saiu da rede.");
        if (day.cancelledAt) return no("Este dia já foi desmarcado.");
        const owner = isParty(day, actor);
        const access = { storeId: store.id, userId: profile.userId, name: day.deal.courierName, until: new Date(day.endsAt.getTime() + ACCESS_AFTER_H * HOUR) };
        const checking = "O cadastro deste motoboy está em conferência.";
        if (day.doorOkAt) {
          if (!i.same) return no("Este motoboy já foi conferido hoje. Se algo está errado, encerre o dia e denuncie.");
          if (!day.endedAt) return yes();
          if (now >= day.endsAt || day.closeVersion) return no("Este dia já foi encerrado. Faça o acerto.");
          if (!owner) return no("Este dia já foi encerrado. Só o dono da loja pode voltar atrás.");
          if (paused(profile, now)) return no(checking);
          if (await isBusy(tx, profile.id, [{ start: day.startsAt.toISOString(), end: day.endsAt.toISOString() }])) return no(`${day.deal.courierName} já tem outro trabalho nesse horário.`, "BUSY");
          const { staffId } = await openAccess(tx, access);
          await set(tx, dayId, { endedAt: null, dueAt: null, staffId });
          return yes("O dia voltou. Ele já aparece em Quem leva.");
        }
        if (tooEarly(day, now)) return no(`A conferência abre ${DOOR_BEFORE_H} horas antes do horário.`);
        if (now > day.endsAt) {
          if (!i.same || !owner) return no("O horário deste dia já acabou.");
          if (!day.arrivedAt && now.getTime() > day.endsAt.getTime() + NO_SHOW_MARK_DAYS * DAY) return no(`O prazo de ${NO_SHOW_MARK_DAYS} dias para anotar acabou.`, "EXPIRED");
          // sem entrar na equipe: não há mais endereço para mostrar, só o que foi feito para acertar
          await set(tx, dayId, { doorOkAt: now, doorOkBy: actor.userId, endedAt: now, dueAt: payBy(day, parseDealTerms(day.deal.terms), now), noShowAt: null, noShowReply: null });
          return yes("Anotado que ele trabalhou. Falta o acerto.");
        }
        if (!i.same) {
          // este dia não abre endereço nenhum: acaba aqui, e o caso vai para o dono do Vitraa. O acesso de outro dia
          // desta loja (o almoço, um pedido ainda aberto) cai junto, com ou sem a pausa automática do caso
          await set(tx, dayId, { cancelledAt: now, cancelledBy: "STORE", cancelKind: "NOT_SAME_PERSON", arrivedAt: day.arrivedAt ?? now });
          await refreshDeal(tx, day.dealId);
          await cutRunningDays(tx, { storeId: store.id, profileId: profile.id }, now);
          const c = await openIdentityCase(tx, { storeId: store.id, profileId: profile.id, dayId, openedById: actor.userId }, now);
          return yes("Dia encerrado. Não entregue pedidos a esta pessoa. O Vitraa já foi avisado.", { kind: "DAY_CANCELLED", dayId }, ...c.events);
        }
        // pausa por relato grave: não abre endereço para ninguém enquanto o caso não anda
        if (paused(profile, now)) return no(`${checking} Você pode desmarcar sem registro.`);
        const { staffId } = await openAccess(tx, access);
        // apareceu depois de a loja ter marcado falta: a falta sai
        await set(tx, dayId, { doorOkAt: now, doorOkBy: actor.userId, vioRead: i.vio === true, arrivedAt: day.arrivedAt ?? now, staffId, noShowAt: null, noShowReply: null });
        return yes("Pronto. Ele já aparece em Quem leva.");
      },
      { desk: true, store: true },
    );
  } catch (e) {
    // atendente da loja não vira entregador dela (openAccess)
    if (e instanceof StaffError) return { ok: false, message: e.message, code: "NOT_ALLOWED" };
    throw e;
  }
}

/* ---------- moto da loja ---------- */

const field = (moment: BikeMoment) => (moment === "OUT" ? "bikeOut" : "bikeBack");
export const bikeNote = (json: Prisma.JsonValue): BikeNote | null => (json && typeof json === "object" && !Array.isArray(json) ? (json as unknown as BikeNote) : null);

/** Moto da loja, na saída e na volta: um lado escreve, o outro confere */
export async function noteBike(dayId: string, actor: Actor, moment: BikeMoment, i: { km: number; fuel: string; damage: string }, now: Date): Promise<Result> {
  const text = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");
  const [fuel, damage] = [text(i.fuel), text(i.damage)];
  return change(dayId, actor, async (tx, day) => {
    const problem = bikeProblem(day);
    if (problem) return no(problem);
    if (!Number.isInteger(i.km) || i.km < 0 || i.km > 999_999) return no("Confira a quilometragem.");
    if (!fuel || fuel.length > 40) return no("Diga quanto tem de gasolina, em até 40 letras.");
    if (damage.length > 300) return no("Descreva os danos em até 300 letras.");
    const out = bikeNote(day.bikeOut);
    if (moment === "BACK" && !out) return no("Anote primeiro a saída da moto.");
    if (moment === "BACK" && i.km < out!.km) return no("A quilometragem da volta não pode ser menor que a da saída.");
    if (bikeNote(day[field(moment)])?.okAt) return no("Os dois já conferiram. Não dá mais para mudar.");
    const note: BikeNote = { km: i.km, fuel, damage, by: actor.side, at: now.toISOString(), okAt: null };
    await set(tx, dayId, { [field(moment)]: note });
    return yes("Anotado. Falta o outro lado conferir.");
  });
}

/** `seenAt`: o `at` da anotação que estava na tela; se o outro lado mudou depois, a pessoa confere de novo */
export async function agreeBike(dayId: string, actor: Actor, moment: BikeMoment, now: Date, seenAt?: string): Promise<Result> {
  return change(dayId, actor, async (tx, day) => {
    const problem = bikeProblem(day);
    if (problem) return no(problem);
    const note = bikeNote(day[field(moment)]);
    if (!note) return no("Ainda não tem nada anotado para conferir.");
    if (note.by === actor.side) return no("Quem confere é o outro lado.");
    if (seenAt !== undefined && seenAt !== note.at) return no("A anotação mudou. Confira de novo.", "STALE");
    if (!note.okAt) await set(tx, dayId, { [field(moment)]: { ...note, okAt: now.toISOString() } });
    return yes("Conferido pelos dois.");
  });
}

function bikeProblem(day: FullDay): string | null {
  if (parseDealTerms(day.deal.terms).bike !== "STORE") return "A moto deste combinado é do motoboy.";
  if (day.cancelledAt) return "Este dia já foi desmarcado.";
  return day.doorOkAt ? null : "Primeiro a loja confere na porta.";
}

/* ---------- fim do dia ---------- */

/**
 * O prazo de pagamento conta do dia em que o trabalho acabou. Quem esquece de encerrar não empurra o prazo:
 * vale no máximo até o fim do acesso às entregas.
 */
const payBy = (day: CourierDay, t: DealTerms, ended: Date | null): Date => {
  const [end, last] = [day.endsAt.getTime(), day.endsAt.getTime() + ACCESS_AFTER_H * HOUR];
  return dueAt(new Date(Math.min(Math.max(ended?.getTime() ?? end, end), last)), t.payWhen, t.tz);
};

/**
 * Encerra um dia já conferido na porta. `cut`: corta na hora, sem a tolerância do pedido aberto. false = o acesso
 * continua, por outro dia em andamento
 */
async function stop(tx: Tx, day: CourierDay & { deal: { terms: Prisma.JsonValue } }, now: Date, cut: boolean): Promise<boolean> {
  if (!day.endedAt) await set(tx, day.id, { endedAt: now, dueAt: payBy(day, parseDealTerms(day.deal.terms), now) });
  if (!day.staffId) return true;
  // a linha da equipe é uma só por pessoa e loja: encerrar o dia de ontem não derruba quem já entrou hoje. Dia que
  // acabou e ninguém encerrou não está em andamento: não segura o acesso de quem trabalha depois dele
  const running = await tx.courierDay.count({
    where: {
      id: { not: day.id }, staffId: day.staffId, doorOkAt: { not: null }, endedAt: null, cancelledAt: null,
      OR: [{ endsAt: { gt: now } }, { startsAt: { gt: day.startsAt }, endsAt: { gt: new Date(now.getTime() - ACCESS_AFTER_H * HOUR) } }],
    },
  });
  if (running) return false;
  if (cut) await cutAccess(tx, day.staffId, now);
  else await endAccess(tx, day.staffId, now);
  return true;
}

export async function endDay(dayId: string, actor: Actor, now: Date): Promise<Result> {
  return change(dayId, actor, async (tx, day) => {
    if (day.cancelledAt) return no("Este dia já foi desmarcado.");
    if (!day.doorOkAt) return no("Este dia ainda não começou.");
    if (!day.endedAt) await stop(tx, day, now, false);
    return yes("Dia encerrado. Agora é o acerto.");
  });
}

/* ---------- acerto ---------- */

/** depois disso, sem resposta do outro lado, a tela mostra "Sem resposta" */
export const SETTLE_SILENT_H = 48;

/** `version`: a versão do acerto que a pessoa tinha na tela (closeVersion). `deliveries` é o total; `far`, quantas dessas foram fora */
export async function sendSettlement(
  dayId: string,
  actor: Actor,
  i: { deliveries: number; far: number; extraCents: number; extraNote: string; inssCents: number | null; version: number },
  now: Date,
): Promise<Result> {
  const extraNote = typeof i.extraNote === "string" ? i.extraNote.replace(/\s+/g, " ").trim() : "";
  return change(dayId, actor, async (tx, day) => {
    const problem = settleProblem(day);
    if (problem) return no(problem);
    if (i.version !== day.closeVersion) return no("O acerto mudou enquanto você preenchia. Confira de novo.", "STALE");
    const count = { deliveries: i.deliveries, far: i.far, extraCents: i.extraCents };
    const wrong = countProblem(count) ?? (i.extraCents > 0 && !extraNote ? "Escreva o que é o extra." : noteProblem(extraNote));
    if (wrong) return no(wrong);
    const totalCents = dayTotal(parseDealTerms(day.deal.terms), count);
    // só a loja informa o INSS: quando o motoboy corrige a conta, fica o que ela já tinha informado
    if (actor.side === "COURIER" && i.inssCents !== null && i.inssCents !== day.inssCents) return no("Só a loja informa o desconto do INSS.");
    const inss = actor.side === "STORE" ? i.inssCents : day.inssCents;
    if (actor.side === "STORE" && inss !== null && (!Number.isInteger(inss) || inss < 0 || inss > totalCents)) return no("Confira o desconto do INSS.");
    const inssCents = inss !== null && inss <= totalCents ? inss : null;
    const closeVersion = day.closeVersion + 1;
    // congelada no primeiro envio: apagar um pedido depois não diminui; a entrega que faltava ainda entra
    const counted = Math.max(day.appCount ?? 0, await appCount(tx, day));
    await set(tx, dayId, { closeVersion, closedBy: actor.side, appCount: counted, deliveries: i.deliveries, farDeliveries: i.far, extraCents: i.extraCents, extraNote, totalCents, inssCents });
    await tx.courierEvent.create({
      data: {
        kind: SETTLE_EVENT, dealId: day.dealId, storeId: day.deal.storeId, profileId: day.profileId, actorId: actor.userId, createdAt: now,
        data: { dayId, version: closeVersion, by: actor.side, ...count, totalCents, inssCents, appCount: counted },
      },
    });
    return yes(`Acerto enviado: ${reais(totalCents)}. Falta o outro lado conferir.`, { kind: "SETTLE", dayId });
  });
}

export const SETTLE_EVENT = "SETTLEMENT";

function settleProblem(day: FullDay): string | null {
  if (day.cancelledAt) return "Este dia já foi desmarcado.";
  if (!day.doorOkAt) return "Este dia não aconteceu.";
  if (!day.endedAt) return "Encerre o dia antes do acerto.";
  if (!day.profileId) return "O motoboy excluiu a conta. Não dá mais para fechar o acerto.";
  return day.agreedAt ? "O acerto já foi confirmado pelos dois." : null;
}

export async function agreeSettlement(dayId: string, actor: Actor, i: { version: number }, now: Date): Promise<Result> {
  return change(dayId, actor, async (tx, day) => {
    if (day.agreedAt && i.version === day.closeVersion) return yes("Acerto confirmado pelos dois.");
    const problem = settleProblem(day);
    if (problem) return no(problem);
    if (!day.closeVersion || day.totalCents === null) return no("Ainda não tem acerto para conferir.");
    if (i.version !== day.closeVersion) return no("O acerto mudou. Confira de novo.", "STALE");
    if (day.closedBy === actor.side) return no("Quem confere é o outro lado.");
    // a entrega que estava na rua terminou depois do envio: a conta desta versão ficou velha
    if ((await appCount(tx, day)) > (day.appCount ?? 0)) return no("Entrou mais uma entrega. Confira de novo.", "STALE");
    await set(tx, dayId, { agreedAt: now, dueAt: day.dueAt ?? payBy(day, parseDealTerms(day.deal.terms), day.endedAt) });
    await refreshDeal(tx, day.dealId);
    return yes("Acerto confirmado pelos dois.", { kind: "SETTLE", dayId });
  });
}

/** Quando a versão atual do acerto foi enviada, para a tela mostrar "Sem resposta" depois de SETTLE_SILENT_H */
export async function settlementSentAt(dealIds: string[]): Promise<Map<string, Date>> {
  if (!dealIds.length) return new Map();
  const events = await db.courierEvent.findMany({ where: { kind: SETTLE_EVENT, dealId: { in: dealIds } }, orderBy: { createdAt: "asc" }, select: { data: true, createdAt: true } });
  return new Map(events.map((e) => [(e.data as { dayId: string }).dayId, e.createdAt]));
}

/** Entregas concluídas pelo app neste dia, lidas dos pedidos */
export async function appCount(tx: Tx, day: CourierDay): Promise<number> {
  if (!day.staffId || !day.doorOkAt) return 0;
  // a mesma pessoa pode ter outro dia nesta loja logo depois: o que ela entregar lá não é deste
  const next = await tx.courierDay.findFirst({ where: { id: { not: day.id }, staffId: day.staffId, doorOkAt: { gt: day.doorOkAt } }, orderBy: { doorOkAt: "asc" }, select: { doorOkAt: true } });
  const last = day.endsAt.getTime() + (ACCESS_AFTER_H + STAFF_GRACE_H) * HOUR;
  const until = new Date(Math.min(last, next?.doorOkAt?.getTime() ?? last));
  return tx.order.count({ where: { courierId: day.staffId, status: "COMPLETED", completedAt: { gte: day.doorOkAt, lt: until } } });
}

/** Entregas que ainda estão com ele: podem entrar na conta depois do acerto, e por isso a tela avisa antes */
export async function openOrders(tx: Tx, day: CourierDay): Promise<number> {
  if (!day.staffId || !day.doorOkAt) return 0;
  // a mesma linha da equipe serve para outros dias: a entrega aberta é do último em que ele foi conferido
  if (await tx.courierDay.count({ where: { id: { not: day.id }, staffId: day.staffId, doorOkAt: { gt: day.doorOkAt } } })) return 0;
  return tx.order.count({ where: { courierId: day.staffId, status: { in: ["ACCEPTED", "READY"] } } });
}

/* ---------- pagamento ---------- */

/** Valor fechado: acerto confirmado pelos dois, ou o que a loja deve por desmarcar em cima da hora */
const owed = (day: CourierDay): number | null => (day.totalCents !== null && (day.agreedAt || day.lateFeeCents !== null) ? day.totalCents - (day.inssCents ?? 0) : null);
const NO_DEAL_YET = "Falta os dois confirmarem o acerto.";

/** "Já paguei". Com queixa aberta, é também a resposta a ela */
export async function markPaid(dayId: string, actor: Actor, now: Date): Promise<Result> {
  if (actor.side !== "STORE") return missing().result;
  return change(dayId, actor, async (tx, day) => {
    if (owed(day) === null) return no(NO_DEAL_YET);
    if (day.receivedAt) return yes("O motoboy já confirmou que recebeu.");
    if (day.paidAt && (!day.unpaidAt || day.unpaidReply)) return yes("Pagamento marcado.");
    await set(tx, dayId, { paidAt: day.paidAt ?? now, ...(day.unpaidAt && !day.unpaidReply ? { unpaidReply: "PAID" } : {}) });
    return yes("Pagamento marcado. Falta o motoboy confirmar.", { kind: "PAID", dayId });
  });
}

/** "Recebi" */
export async function markReceived(dayId: string, actor: Actor, now: Date): Promise<Result> {
  if (actor.side !== "COURIER") return missing().result;
  return change(dayId, actor, async (tx, day) => {
    if (owed(day) === null) return no(NO_DEAL_YET);
    if (day.receivedAt) return yes("Recebimento confirmado.");
    await set(tx, dayId, { receivedAt: now });
    return yes("Recebimento confirmado.", { kind: "PAID", dayId });
  });
}

/**
 * "Ainda não recebi": só depois do prazo combinado. Vale também sem acerto confirmado e para quem tocou em Cheguei e
 * a loja não conferiu, porque silêncio da loja não pode segurar a queixa
 */
export async function markUnpaid(dayId: string, actor: Actor, now: Date): Promise<Result> {
  if (actor.side !== "COURIER") return missing().result;
  return change(dayId, actor, async (tx, day) => {
    const value = owed(day);
    if (value === null && (day.cancelledAt || !(day.doorOkAt || day.arrivedAt))) return no("Este dia não tem valor a receber.");
    if (value === 0) return no("Este dia não tem valor a receber.");
    if (day.receivedAt) return no("Você já confirmou que recebeu.");
    if (day.unpaidAt) return yes("Já está anotado.");
    const t = parseDealTerms(day.deal.terms);
    const due = day.dueAt ?? payBy(day, t, day.endedAt);
    if (now <= due) return no(`O prazo combinado vai até ${dayMonth(due, t)}. Depois dele você pode avisar aqui.`);
    await set(tx, dayId, { unpaidAt: now, unpaidReply: null, dueAt: due });
    return yes(`Anotado. A loja tem ${UNPAID_ANSWER_DAYS} dias para responder.`, { kind: "UNPAID", dayId });
  });
}

export async function answerUnpaid(dayId: string, actor: Actor, reply: "PAID" | "DISAGREE", now: Date): Promise<Result> {
  if (actor.side !== "STORE") return missing().result;
  if (reply !== "PAID" && reply !== "DISAGREE") return no("Escolha uma resposta.").result;
  return change(dayId, actor, async (tx, day) => {
    if (!day.unpaidAt) return no("Não há nada para responder aqui.");
    if (day.receivedAt) return yes("O motoboy já confirmou que recebeu.");
    if (day.unpaidReply) return day.unpaidReply === reply ? yes("Resposta guardada.") : no("Você já respondeu.");
    await set(tx, dayId, { unpaidReply: reply, ...(reply === "PAID" ? { paidAt: day.paidAt ?? now } : {}) });
    return yes("Resposta guardada.", { kind: "UNPAID", dayId });
  });
}

/** a loja tem este prazo para responder a "ainda não recebi" */
export const UNPAID_ANSWER_DAYS = 3;
const UNPAID_WINDOW_DAYS = 90;

/**
 * Por que a loja não pode contratar por causa de pagamento (texto para a tela); null = pode. Conferida na
 * leitura, sem rotina. Vale a queixa que não foi resolvida (ele ainda não tocou em "Recebi") e que veio
 * depois da última liberação do dono do Vitraa. O que já está fechado continua, com ou sem trava.
 */
export async function storeUnpaidLock(storeId: string, now: Date, client?: Tx): Promise<string | null> {
  const c = client ?? db;
  const [entry, open] = await Promise.all([
    c.courierStore.findUnique({ where: { storeId }, select: { unpaidLiftedAt: true } }),
    c.courierDay.findMany({ where: { deal: { storeId }, unpaidAt: { not: null }, receivedAt: null }, select: { profileId: true, unpaidAt: true, unpaidReply: true } }),
  ]);
  const after = entry?.unpaidLiftedAt?.getTime() ?? 0;
  const mine = open.map((d) => ({ ...d, at: d.unpaidAt!.getTime() })).filter((d) => d.at > after);
  if (mine.some((d) => !d.unpaidReply && now.getTime() - d.at >= UNPAID_ANSWER_DAYS * DAY))
    return "Falta responder a um motoboy que ainda não recebeu o pagamento. Responda no combinado dele para voltar a chamar.";
  const riders = new Set(mine.filter((d) => now.getTime() - d.at < UNPAID_WINDOW_DAYS * DAY).map((d) => d.profileId));
  return riders.size >= 2 ? "Mais de um motoboy disse que não recebeu o pagamento. Fale com a gente para voltar a chamar." : null;
}

/* ---------- falta ---------- */

export async function markNoShow(dayId: string, actor: Actor, now: Date): Promise<Result> {
  if (actor.side !== "STORE") return missing().result;
  return change(dayId, actor, async (tx, day) => {
    if (day.cancelledAt) return no("Este dia já foi desmarcado.");
    if (day.doorOkAt) return no("Este motoboy foi conferido na porta neste dia.");
    if (day.noShowAt) return yes("Já está anotado.");
    if (now.getTime() < day.startsAt.getTime() + NO_SHOW_AFTER_MIN * MIN) return no(`Espere ${NO_SHOW_AFTER_MIN} minutos depois do horário.`);
    if (now.getTime() > day.endsAt.getTime() + NO_SHOW_MARK_DAYS * DAY) return no(`O prazo de ${NO_SHOW_MARK_DAYS} dias para anotar acabou.`, "EXPIRED");
    if (day.arrivedAt) {
      // ele já disse que foi, antes da loja dizer que não: nasce contestado, e quem ouve os dois é o dono do Vitraa
      await set(tx, dayId, { noShowAt: now, noShowReply: "CAME" });
      const extra = day.profileId ? await contestedAbsences(tx, day.profileId, now) : [];
      return yes("Anotado. Ele tocou em Cheguei neste dia, então a falta não aparece no perfil dele.", ...extra);
    }
    await set(tx, dayId, { noShowAt: now, noShowReply: null });
    return yes(`Anotado. Ele tem ${NO_SHOW_ANSWER_H} horas para responder.`, { kind: "NO_SHOW", dayId });
  });
}

export async function answerNoShow(dayId: string, actor: Actor, reply: "CAME" | "PROBLEM", now: Date): Promise<Result> {
  if (actor.side !== "COURIER") return missing().result;
  if (reply !== "CAME" && reply !== "PROBLEM") return no("Escolha uma resposta.").result;
  return change(dayId, actor, async (tx, day) => {
    if (!day.noShowAt) return no("Não há nada para responder aqui.");
    if (day.noShowReply) return day.noShowReply === reply ? yes("Resposta guardada.") : no("Você já respondeu.");
    if (now.getTime() > day.noShowAt.getTime() + NO_SHOW_ANSWER_H * HOUR) return no(`O prazo de ${NO_SHOW_ANSWER_H} horas para responder acabou.`, "EXPIRED");
    await set(tx, dayId, { noShowReply: reply });
    const extra = day.profileId ? await contestedAbsences(tx, day.profileId, now) : [];
    return yes("Resposta guardada. Esta falta não aparece no seu perfil.", { kind: "NO_SHOW", dayId }, ...extra);
  });
}

/* ---------- desmarcar ---------- */

type CancelKind = "FREE" | "LATE";

const justClosed = (day: FullDay, now: Date) => !day.arrivedAt && day.deal.acceptedAt !== null && now.getTime() - day.deal.acceptedAt.getTime() <= UNDO_MS;

/** Com registro ou sem, e quanto a loja deve por desmarcar em cima da hora (cláusula 12 do contrato) */
function cancelRule(day: FullDay, by: Side, excused: boolean, now: Date): { kind: CancelKind; fee: number | null } {
  const left = day.startsAt.getTime() - now.getTime();
  const { deal } = day;
  // quem tem dia marcado com alguém pausado desmarca sem registro
  const otherPaused = by === "STORE" ? paused(deal.profile, now) : storePaused(deal.store, now);
  if (left >= FREE_CANCEL_H * HOUR || justClosed(day, now) || otherPaused) return { kind: "FREE", fee: null };
  const late = parseDealTerms(deal.terms).lateCents;
  // doença ou chuva explica desmarcar o que vem pela frente, não o dia que passou com ele esperando
  const free = excused && now <= day.endsAt;
  return { kind: "LATE", fee: by === "STORE" && !free && late && (day.arrivedAt || left < LATE_CANCEL_H * HOUR) ? late : null };
}
/** O dia já passou? Quem tocou em Cheguei e não foi conferido ainda espera a loja: ela pode dizer que não teve serviço */
const overFor = (day: CourierDay, by: Side, now: Date) => now > day.endsAt && !(by === "STORE" && day.arrivedAt);

const feeData = (day: FullDay, fee: number | null): Prisma.CourierDayUncheckedUpdateInput =>
  fee ? { lateFeeCents: fee, totalCents: fee, dueAt: payBy(day, parseDealTerms(day.deal.terms), null) } : {};

async function cancel(tx: Tx, day: FullDay, by: Side, reason: string, now: Date): Promise<Done> {
  if (day.cancelledAt) return yes("Este dia já foi desmarcado.");
  if (day.endedAt) return no("Este dia já foi encerrado. Faça o acerto.");
  if (day.doorOkAt) {
    // já trabalhou: o que foi feito é devido. O dia acaba agora, o acesso é cortado e o acerto continua
    const out = await stop(tx, day, now, true);
    const access = out ? "O dia foi encerrado e o acesso às entregas acabou." : "O dia foi encerrado. O acesso às entregas continua até o fim do outro dia de vocês, que está em andamento.";
    return { result: { ok: true, ended: true, message: `${access} Falta o acerto do que já foi feito.` } };
  }
  if (overFor(day, by, now)) return no("Este dia já passou.");
  if (day.noShowAt) return no("Este dia já está anotado como falta.");
  const typed = typeof reason === "string" ? reason.replace(/\s+/g, " ").trim() : "";
  const known = Object.entries(CANCEL_REASONS).find(([key, r]) => key === typed || r.label === typed)?.[1];
  const { kind, fee } = cancelRule(day, by, known?.excused ?? false, now);
  await set(tx, day.id, { cancelledAt: now, cancelledBy: by, cancelKind: kind, cancelReason: (known?.label ?? typed).slice(0, 200), ...feeData(day, fee) });
  const over = await refreshDeal(tx, day.dealId, by);
  if (over && justClosed(day, now)) await forgetContract(tx, day.deal, by, now);
  const text = fee ? `Dia desmarcado. Pelo contrato, a loja paga ${reais(fee)} ao motoboy.` : "Dia desmarcado.";
  return yes(text, { kind: "DAY_CANCELLED", dayId: day.id });
}

/** `reason`: chave de CANCEL_REASONS ou texto livre. Dia já conferido na porta não é desmarcado: é encerrado, com o acesso cortado (`ended`) */
export async function cancelDay(dayId: string, actor: Actor, reason: string, now: Date): Promise<Result<{ ended?: boolean }>> {
  return change(dayId, actor, (tx, day) => cancel(tx, day, actor.side, reason, now));
}

/**
 * O que acontece se `actor` desmarcar agora, para a tela dizer antes do toque. A cobrança é só da loja; `feeIfExcusedCents`
 * vale para os motivos com `excused` em CANCEL_REASONS. `over`: não se desmarca mais, e por quê. null = não é dele, ou já
 * foi conferido na porta e está em andamento: cancelDay encerra o dia, e o que já foi feito é devido.
 */
export type CancelPreview = { kind: CancelKind; feeCents: number | null; feeIfExcusedCents: number | null } | { over: string };
export async function cancelPreview(dayId: string, actor: Actor, now: Date): Promise<CancelPreview | null> {
  if (typeof dayId !== "string" || !dayId || dayId.length > 40) return null;
  const day = await db.courierDay.findUnique({ where: { id: dayId }, include: { deal: DEAL } });
  if (!day || !isParty(day, actor)) return null;
  if (day.cancelledAt) return { over: "Este dia já foi desmarcado." };
  if (day.endedAt) return { over: "Este dia já foi encerrado." };
  if (day.doorOkAt) return null;
  if (day.noShowAt) return { over: "Este dia já está anotado como falta." };
  if (overFor(day, actor.side, now)) return { over: "Este dia já passou." };
  const { kind, fee } = cancelRule(day, actor.side, false, now);
  return { kind, feeCents: fee, feeIfExcusedCents: cancelRule(day, actor.side, true, now).fee };
}

/** O combinado acompanha os dias: todos desmarcados = cancelado (true); todos os que sobraram acertados = concluído */
async function refreshDeal(tx: Tx, dealId: string, by?: Side): Promise<boolean> {
  const days = await tx.courierDay.findMany({ where: { dealId }, select: { cancelledAt: true, agreedAt: true, endsAt: true } });
  const live = days.filter((d) => !d.cancelledAt);
  const data: Prisma.CourierDealUncheckedUpdateManyInput = live.length
    ? { lastDayAt: new Date(Math.max(...live.map((d) => d.endsAt.getTime()))), ...(live.every((d) => d.agreedAt) ? { status: "DONE" } : {}) }
    : { status: "CANCELLED", ...(by ? { cancelledBy: by } : {}) };
  await tx.courierDeal.updateMany({ where: { id: dealId, status: { in: ["ACCEPTED", "DONE"] } }, data });
  return !live.length;
}

export const REPLACE_EVENT = "REPLACE_ASKED";

/** "Mandar outro no meu lugar". Até a loja chamar outra pessoa (replaceDay), o dia continua dele */
export async function askReplace(dayId: string, actor: Actor, now: Date): Promise<Result> {
  if (actor.side !== "COURIER") return missing().result;
  return change(dayId, actor, async (tx, day) => {
    if (day.cancelledAt) return no("Este dia já foi desmarcado.");
    if (day.arrivedAt || day.doorOkAt || now >= day.startsAt) return no("Este dia já começou. Fale com a loja.");
    const text = "A loja já sabe. Até ela chamar outra pessoa, o dia continua seu.";
    if ((await replaceAskedAt(tx, [day.dealId])).has(dayId)) return yes(text);
    await tx.courierEvent.create({ data: { kind: REPLACE_EVENT, dealId: day.dealId, storeId: day.deal.storeId, profileId: day.profileId, actorId: actor.userId, createdAt: now, data: { dayId } } });
    return yes(text, { kind: "REPLACE_ASKED", dayId });
  });
}

/** Dias em que o motoboy pediu para mandar outro no lugar: id do dia → quando */
export async function replaceAskedAt(client: Tx, dealIds: string[]): Promise<Map<string, Date>> {
  if (!dealIds.length) return new Map();
  const events = await client.courierEvent.findMany({ where: { kind: REPLACE_EVENT, dealId: { in: dealIds } }, select: { data: true, createdAt: true } });
  return new Map(events.map((e) => [(e.data as { dayId: string }).dayId, e.createdAt]));
}

/**
 * Substituto: outra pessoa da rede no lugar do motoboy. Se ele pediu (askReplace), ou se a loja já podia desmarcar
 * sem registro, o dia sai como substituído, sem falta e sem cobrança. Sem o pedido dele, trocar em cima da hora é
 * desmarcar: vale a mesma regra, com o valor e o registro (a tela avisa antes com cancelPreview). Nasce um convite
 * com os mesmos termos, só para esse dia. Quem propõe aceita primeiro: o convite espera a loja ler e assinar
 * (acceptDeal, em deal.ts), e só então chega ao novo motoboy. Se ele recusar, o dia fica sem motoboy.
 */
export async function replaceDay(dayId: string, actor: Actor, newProfileId: string, now: Date): Promise<Result<{ dealId: string }>> {
  if (actor.side !== "STORE") return missing().result;
  const nobody = () => no("Motoboy não encontrado.", "NOT_FOUND");
  if (typeof newProfileId !== "string" || !newProfileId || newProfileId.length > 40) return nobody().result;
  const r = await change(
    dayId,
    actor,
    async (tx, day) => {
      const idemKey = `substituto:${dayId}`;
      const made = await tx.courierDeal.findUnique({ where: { idemKey }, select: { id: true, profileId: true } });
      if (made?.profileId === newProfileId) return { result: { ok: true, dealId: made.id } };
      if (day.cancelledAt) return no("Este dia já foi desmarcado. Mande um convite novo.");
      if (day.arrivedAt || day.doorOkAt || now >= day.startsAt) return no("Este dia já começou. Desmarque e chame outro motoboy.");
      if (newProfileId === day.profileId) return no("Escolha outro motoboy.");
      const storeId = day.deal.store!.id;
      const hire = await storeCanHire(storeId, now, tx);
      if (!hire.ok) return no(hire.message);
      const [store, profile] = await Promise.all([tx.store.findUniqueOrThrow({ where: { id: storeId } }), tx.courierProfile.findUnique({ where: { id: newProfileId } })]);
      if (!profile) return nobody();
      const terms: DealTerms = { ...parseDealTerms(day.deal.terms), days: [{ start: day.startsAt.toISOString(), end: day.endsAt.toISOString() }] };
      const problem = await pairProblem(tx, { store, profile, terms, side: "STORE", now });
      if (problem) return { result: problem };
      if (await isBusy(tx, profile.id, terms.days)) return no(`${nameOf(profile)} não está mais livre nesse horário.`, "BUSY");
      const asked = (await replaceAskedAt(tx, [day.dealId])).has(dayId);
      const { kind, fee } = asked ? { kind: "FREE", fee: null } : cancelRule(day, "STORE", false, now);
      await set(tx, dayId, { cancelledAt: now, cancelledBy: "STORE", cancelKind: kind === "FREE" ? "REPLACED" : kind, ...feeData(day, fee) });
      await refreshDeal(tx, day.dealId, "STORE");
      const deal = await tx.courierDeal.create({
        data: {
          idemKey, replacesId: day.dealId, storeId, profileId: profile.id, waitingFor: "STORE", terms, termsHash: termsHash(terms), expiresAt: dealUntil("INVITE", terms, now),
          modelVersion: MODEL_VERSION, storeName: store.name, courierName: nameOf(profile), createdAt: now,
        },
        select: { id: true },
      });
      const owes = fee ? `Pelo contrato, a loja paga ${reais(fee)} a ${day.deal.courierName}. ` : "";
      return { result: { ok: true, dealId: deal.id, message: `${owes}Agora leia e assine o convite para ${nameOf(profile)}.` }, events: [{ kind: "DAY_CANCELLED", dayId }] };
    },
    { store: true, profile: newProfileId },
  );
  return r as Result<{ dealId: string }>;
}

/* ---------- saída e pausa grave ---------- */

/** trava os dias escolhidos na ordem combinada (perfis → propostas → dias) e relê */
async function lockDays(tx: Tx, where: Prisma.CourierDayWhereInput): Promise<FullDay[]> {
  const found = await tx.courierDay.findMany({ where, select: { id: true, dealId: true, profileId: true } });
  if (!found.length) return [];
  const ids = (list: (string | null)[]) => [...new Set(list.filter((x): x is string => x !== null))].sort();
  await tx.$queryRaw`SELECT 1 FROM "CourierProfile" WHERE "id" = ANY(${ids(found.map((d) => d.profileId))}) ORDER BY "id" FOR NO KEY UPDATE`;
  await tx.$queryRaw`SELECT 1 FROM "CourierDeal" WHERE "id" = ANY(${ids(found.map((d) => d.dealId))}) ORDER BY "id" FOR UPDATE`;
  await tx.$queryRaw`SELECT 1 FROM "CourierDay" WHERE "id" = ANY(${ids(found.map((d) => d.id))}) ORDER BY "id" FOR UPDATE`;
  return tx.courierDay.findMany({ where: { AND: [{ id: { in: found.map((d) => d.id) } }, where] }, orderBy: { startsAt: "asc" }, include: { deal: DEAL } });
}

/** Ainda alcança endereços: conferido na porta e não encerrado, ou encerrado há pouco (tolerância do pedido aberto) */
const reaching = (now: Date): Prisma.CourierDayWhereInput => ({
  cancelledAt: null,
  doorOkAt: { not: null },
  staffId: { not: null },
  OR: [{ endedAt: null }, { endedAt: { gt: new Date(now.getTime() - STAFF_GRACE_H * HOUR) } }],
});

/** Corta na hora todo acesso aberto. Os dias em andamento acabam aqui, e o acerto deles continua */
export async function cutRunningDays(tx: Tx, who: { storeId?: string; profileId?: string }, now: Date): Promise<{ orderIds: string[] }> {
  if (!who.storeId && !who.profileId) return { orderIds: [] };
  const days = await lockDays(tx, { AND: [side(who), reaching(now)] });
  // todos encerrados antes de cortar: `stop` deixa em paz a linha que ainda tem outro dia em andamento
  for (const d of days) if (!d.endedAt) await set(tx, d.id, { endedAt: now, dueAt: payBy(d, parseDealTerms(d.deal.terms), now) });
  const orderIds: string[] = [];
  for (const staffId of new Set(days.map((d) => d.staffId!))) orderIds.push(...(await cutAccess(tx, staffId, now)).orderIds);
  return { orderIds };
}
const side = (who: { storeId?: string; profileId?: string }): Prisma.CourierDayWhereInput => ({
  ...(who.profileId ? { profileId: who.profileId } : {}),
  ...(who.storeId ? { deal: { storeId: who.storeId } } : {}),
});

/**
 * Loja que sai, conta excluída ou retirada da rede: cancela os dias que ainda não começaram e corta os acessos.
 * Dia em andamento é encerrado, não cancelado, e por isso não vem em `dayIds`. Quem chama avisa (DAY_CANCELLED)
 * depois de gravar. O tipo fica ADMIN em todos: é saída, não falta de ninguém. `by` STORE com menos de 3 h ainda
 * deve o valor combinado.
 */
export async function cancelFutureDays(
  tx: Tx,
  who: { storeId?: string; profileId?: string },
  by: Side | "ADMIN",
  now: Date,
): Promise<{ dayIds: string[]; orderIds: string[] }> {
  // sem dizer de quem, nada: um filtro vazio cancelaria os dias de todo mundo
  if (!who.storeId && !who.profileId) return { dayIds: [], orderIds: [] };
  if (who.storeId) await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${who.storeId} FOR NO KEY UPDATE`;
  const days = await lockDays(tx, { AND: [side(who), { cancelledAt: null, doorOkAt: null, noShowAt: null, endsAt: { gt: now } }] });
  const leaving: Side = by === "ADMIN" ? (who.profileId ? "COURIER" : "STORE") : by;
  for (const day of days) {
    const fee = by === "STORE" ? cancelRule(day, "STORE", false, now).fee : null;
    await set(tx, day.id, { cancelledAt: now, cancelledBy: leaving, cancelKind: "ADMIN", ...feeData(day, fee) });
  }
  for (const dealId of new Set(days.map((d) => d.dealId))) await refreshDeal(tx, dealId, leaving);
  const { orderIds } = await cutRunningDays(tx, who, now);
  return { dayIds: days.map((d) => d.id), orderIds };
}
