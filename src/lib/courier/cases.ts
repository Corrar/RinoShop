import "server-only";
import type { CourierCase, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { localDayKey } from "@/lib/dates";
import { retryLockConflict } from "@/lib/lock-retry";
import { cancelFutureDays, cutRunningDays } from "./day";
import { announce } from "./notify";
import { CASE_REASONS, dayText } from "./rules";
import type { Fail, FailCode, NetworkEvent, Result, Side, Tx } from "./types";

/**
 * Denúncia, defesa, nova análise e "não chamar mais". Motivos em CASE_REASONS (rules.ts).
 *
 * Num caso, `target` é quem foi relatado; `profileId` e `storeId` são os dois lados. Quem foi relatado só fica
 * sabendo quando tem o que responder (`defenseDue`), e lê o tipo do relato, nunca quem relatou.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** pausa automática: no máximo isto, e uma a cada 90 dias por loja ou motoboy que relata */
export const PAUSE_H = 72;
const PAUSE_EVERY_DAYS = 90;
export const DEFENSE_DAYS = 5;
export const APPEAL_DAYS = 15;
export const REPORTS_PER_DAY = 5;
const BAN_YEARS = 2;
/** até quando vale o bloqueio do CPF por golpe ou documento falso */
export function fraudUntil(now: Date): Date {
  const until = new Date(now);
  until.setUTCFullYear(until.getUTCFullYear() + BAN_YEARS);
  return until;
}
/** marca, em CourierBan.reason, do CPF de quem apagou a conta no meio de um caso grave (purge.ts): vai com o id do cadastro */
export const CASE_BAN = "CASE:";
const TEXT_MAX = 2_000;

export type CaseReason = keyof typeof CASE_REASONS;
/** só estes pausam sozinhos: outra pessoa no lugar, furto e violência */
const SERIOUS: readonly CaseReason[] = ["THEFT", "FAKE_ID", "VIOLENCE"];
/** quem sai por isto não volta com o mesmo CPF por 2 anos */
const FRAUD: readonly CaseReason[] = ["THEFT", "FAKE_ID"];
const isReason = (r: unknown): r is CaseReason => typeof r === "string" && Object.hasOwn(CASE_REASONS, r);
const reasonText = (r: string) => (isReason(r) ? CASE_REASONS[r] : CASE_REASONS.OTHER);

const fail = (message: string, code: FailCode = "NOT_ALLOWED"): Fail => ({ ok: false, message, code });
const gone = () => fail("Caso não encontrado.", "NOT_FOUND");
const clean = (s: unknown) => (typeof s === "string" ? s.trim().slice(0, TEXT_MAX) : "");
const goodId = (id: unknown): id is string => typeof id === "string" && id !== "" && id.length <= 40;

/* ---------- travas ---------- */

/** loja → perfil, a mesma ordem de quem fecha contrato e de day.ts */
async function lockPair(tx: Tx, storeId: string | null | undefined, profileId: string | null | undefined) {
  if (storeId) await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR NO KEY UPDATE`;
  if (profileId) await tx.$queryRaw`SELECT 1 FROM "CourierProfile" WHERE "id" = ${profileId} FOR NO KEY UPDATE`;
}
const run = async <T extends Result>(work: (tx: Tx, events: NetworkEvent[]) => Promise<T | Fail>): Promise<T | Fail> => {
  let events: NetworkEvent[] = [];
  const result = await retryLockConflict(() => {
    events = [];
    return db.$transaction((tx) => work(tx, events));
  });
  if (result.ok) events.forEach(announce);
  return result;
};

/* ---------- pausa ---------- */

type Target = { target: string; storeId: string | null; profileId: string | null };
const onCourier = (c: Pick<Target, "target">) => c.target === "COURIER";

/** Pausa quem está na rede agora, ou estica até `until` a pausa que acaba antes de `endsBy`. false = nada mudou */
async function pause(tx: Tx, c: Target, reason: string, until: Date, now: Date, endsBy = now): Promise<boolean> {
  if (onCourier(c)) {
    if (!c.profileId) return false;
    const { count } = await tx.courierProfile.updateMany({
      where: { id: c.profileId, OR: [{ status: "APPROVED" }, { status: "PAUSED", statusUntil: { lte: endsBy } }] },
      data: { status: "PAUSED", statusReason: reasonText(reason), statusUntil: until },
    });
    // quem está com pedido na mão perde os endereços na hora, em todas as lojas
    if (count) await cutRunningDays(tx, { profileId: c.profileId }, now);
    return count > 0;
  }
  if (!c.storeId) return false;
  const { count } = await tx.courierStore.updateMany({
    where: { storeId: c.storeId, OR: [{ pausedAt: null, pausedUntil: null }, { pausedUntil: { lte: endsBy } }] },
    data: { pausedAt: now, pausedUntil: until, pauseReason: reasonText(reason) },
  });
  return count > 0;
}

/** Tira a pausa com data. A que o dono do Vitraa pôs sem data continua */
async function unpause(tx: Tx, c: Target): Promise<void> {
  if (onCourier(c)) await tx.courierProfile.updateMany({ where: { id: c.profileId ?? "", status: "PAUSED", statusUntil: { not: null } }, data: { status: "APPROVED", statusReason: "", statusUntil: null } });
  else await tx.courierStore.updateMany({ where: { storeId: c.storeId ?? "", pausedUntil: { not: null } }, data: { pausedAt: null, pausedUntil: null, pauseReason: "" } });
}

/** O outro lado já fez o app pausar alguém nos últimos 90 dias? Conta por loja (dono e atendentes juntos) ou por motoboy */
const pausedLately = async (tx: Tx, c: Target, now: Date) => {
  const reporter: Prisma.CourierCaseWhereInput = onCourier(c) ? { target: "COURIER", storeId: c.storeId } : { target: { not: "COURIER" }, profileId: c.profileId };
  return (await tx.courierCase.count({ where: { ...reporter, autoPaused: true, createdAt: { gt: new Date(now.getTime() - PAUSE_EVERY_DAYS * DAY) } } })) > 0;
};

type NewCase = Target & { kind: "REPORT" | "IDENTITY"; dayId: string | null; openedById: string; reason: CaseReason; details: string };
/** Com a loja e o perfil já travados. `started`: há contrato entre os dois com o dia já começado */
async function record(tx: Tx, i: NewCase, started: boolean, now: Date): Promise<{ caseId: string; events: NetworkEvent[] }> {
  const autoPaused = started && SERIOUS.includes(i.reason) && !(await pausedLately(tx, i, now)) && (await pause(tx, i, i.reason, new Date(now.getTime() + PAUSE_H * HOUR), now));
  const c = await tx.courierCase.create({
    data: {
      kind: i.kind, target: i.target, storeId: i.storeId, profileId: i.profileId, dayId: i.dayId, openedById: i.openedById, reason: i.reason, details: i.details, createdAt: now,
      ...(autoPaused ? { autoPaused, status: "WAITING_DEFENSE", defenseDue: new Date(now.getTime() + DEFENSE_DAYS * DAY) } : {}),
    },
    select: { id: true },
  });
  // com pausa automática, este mesmo aviso (notify.ts) conta a quem foi pausado e a quem tem dia marcado com ele
  return { caseId: c.id, events: [{ kind: "CASE_OPEN", caseId: c.id }] };
}

/** "Não é a mesma pessoa", na porta (day.ts, com as travas já tomadas). Não gasta as 5 denúncias do dia */
export const openIdentityCase = (tx: Tx, i: { storeId: string; profileId: string; dayId: string; openedById: string }, now: Date) =>
  record(tx, { ...i, kind: "IDENTITY", target: "COURIER", reason: "FAKE_ID", details: "" }, true, now);

/* ---------- denúncia ---------- */

/** Um dia já começado entre os dois, de contrato fechado; o desmarcado antes de começar não conta */
async function startedDay(tx: Tx, storeId: string, profileId: string, now: Date, dayId?: string): Promise<string | null> {
  const days = await tx.courierDay.findMany({
    where: { ...(dayId ? { id: dayId } : {}), profileId, deal: { storeId, acceptedAt: { not: null } }, OR: [{ startsAt: { lte: now } }, { doorOkAt: { not: null } }] },
    orderBy: { startsAt: "desc" },
    select: { id: true, startsAt: true, cancelledAt: true, cancelKind: true },
  });
  return days.find((d) => !d.cancelledAt || d.cancelledAt >= d.startsAt || d.cancelKind === "NOT_SAME_PERSON")?.id ?? null;
}

/** `storeId` é a loja relatada; quando quem relata é a loja, é a loja de quem relata (vazio = a do dia, ou a única dela) */
export async function openCase(
  by: { userId: string; side: Side },
  i: { target: "COURIER" | "STORE" | "JOB"; profileId?: string; storeId?: string; dayId?: string; reason: string; details: string },
  now: Date,
): Promise<Result<{ caseId: string }>> {
  if (!isReason(i.reason)) return fail("Escolha o motivo.");
  const { reason } = i;
  if ((by.side === "STORE") !== (i.target === "COURIER") || !["COURIER", "STORE", "JOB"].includes(i.target)) return fail("Este relato não pode ser aberto por aqui.");
  const day = goodId(i.dayId) ? await db.courierDay.findUnique({ where: { id: i.dayId }, select: { id: true, profileId: true, deal: { select: { storeId: true } } } }) : null;
  if (i.dayId && !day) return fail("Dia não encontrado.", "NOT_FOUND");
  let storeId: string | undefined, profileId: string | undefined;
  if (by.side === "STORE") {
    // a loja de quem relata sai do banco, nunca do que a tela mandou
    const asked = day?.deal.storeId ?? i.storeId;
    storeId = (await db.store.findFirst({ where: { ownerId: by.userId, ...(asked ? { id: asked } : { deletedAt: null }) }, orderBy: { createdAt: "asc" }, select: { id: true } }))?.id;
    profileId = day ? (day.profileId ?? undefined) : i.profileId;
    if (!storeId || !goodId(profileId) || (i.profileId && i.profileId !== profileId) || !(await db.courierProfile.count({ where: { id: profileId } }))) return fail("Motoboy não encontrado.", "NOT_FOUND");
  } else {
    profileId = (await db.courierProfile.findUnique({ where: { userId: by.userId }, select: { id: true } }))?.id;
    storeId = day ? (day.deal.storeId ?? undefined) : i.storeId;
    if (!profileId || (day && day.profileId !== profileId) || !goodId(storeId) || (i.storeId && i.storeId !== storeId) || !(await db.store.count({ where: { id: storeId } }))) return fail("Loja não encontrada.", "NOT_FOUND");
  }
  const pair = { storeId, profileId };
  return run<{ ok: true; message: string; caseId: string }>(async (tx, events) => {
    // dois toques juntos da mesma conta esperam um pelo outro: o limite não fura
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`moto-relato:${by.userId}`}))`;
    const last = { openedById: by.userId, kind: "REPORT", createdAt: { gt: new Date(now.getTime() - DAY) } };
    if ((await tx.courierCase.count({ where: last })) >= REPORTS_PER_DAY) return fail("Você já mandou 5 relatos hoje. Se é urgente, ligue 190.", "LIMIT");
    await lockPair(tx, pair.storeId, pair.profileId);
    const started = await startedDay(tx, pair.storeId, pair.profileId, now, day?.id);
    const c = await record(tx, { ...pair, kind: "REPORT", target: i.target, dayId: day?.id ?? started, openedById: by.userId, reason, details: clean(i.details) }, started !== null, now);
    events.push(...c.events);
    return { ok: true, message: "Recebemos. Uma pessoa do Vitraa vai olhar.", caseId: c.caseId };
  });
}

/**
 * Três faltas contestadas, de lojas diferentes, em 12 meses: o dono do Vitraa é avisado com um caso aberto pelo
 * próprio app (sem autor). Um por vez, e só outro depois de mais três. Chamada por answerNoShow, com o perfil travado.
 */
export async function contestedAbsences(tx: Tx, profileId: string, now: Date): Promise<NetworkEvent[]> {
  const last = await tx.courierCase.findFirst({ where: { profileId, openedById: null, kind: "REPORT", target: "COURIER" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  const since = new Date(Math.max(now.getTime() - 365 * DAY, last?.createdAt.getTime() ?? 0));
  const days = await tx.courierDay.findMany({ where: { profileId, noShowAt: { gt: since }, noShowReply: { not: null } }, select: { deal: { select: { storeId: true } } } });
  if (new Set(days.map((d) => d.deal.storeId)).size < 3) return [];
  const c = await tx.courierCase.create({
    data: { kind: "REPORT", target: "COURIER", profileId, reason: "OTHER", details: "Três faltas contestadas, de lojas diferentes, nos últimos 12 meses. Ouça os dois lados.", createdAt: now },
    select: { id: true },
  });
  return [{ kind: "CASE_OPEN", caseId: c.id }];
}

/* ---------- defesa e nova análise ---------- */

/** O caso, se foi contra esta pessoa e ela já pode saber dele */
async function caseAbout(caseId: string, userId: string): Promise<CourierCase | null> {
  const c = goodId(caseId) ? await db.courierCase.findUnique({ where: { id: caseId } }) : null;
  if (!c || !c.defenseDue || c.kind === "APPEAL") return null;
  const mine = onCourier(c)
    ? await db.courierProfile.count({ where: { id: c.profileId ?? "", userId } })
    : await db.store.count({ where: { id: c.storeId ?? "", ownerId: userId } });
  return mine ? c : null;
}

export async function sendDefense(caseId: string, userId: string, text: string, now: Date): Promise<Result> {
  const c = await caseAbout(caseId, userId);
  if (!c) return gone();
  const said = clean(text);
  if (said.length < 10) return fail("Conte o que aconteceu, com pelo menos 10 letras.");
  return run(async (tx) => {
    await tx.$queryRaw`SELECT 1 FROM "CourierCase" WHERE "id" = ${caseId} FOR UPDATE`;
    const now2 = await tx.courierCase.findUniqueOrThrow({ where: { id: caseId } });
    // enquanto ninguém decidiu, o que a pessoa mandar ainda é lido, mesmo depois do prazo
    if (now2.status === "CLOSED") return fail("Este caso já foi encerrado.");
    const defense = [now2.defense, said].filter(Boolean).join("\n\n").slice(0, 2 * TEXT_MAX);
    await tx.courierCase.update({ where: { id: caseId }, data: { defense, status: "OPEN" } });
    await tx.courierEvent.create({ data: { kind: "DEFENSE", profileId: c.profileId, storeId: c.storeId, actorId: userId, data: { caseId }, createdAt: now } });
    return { ok: true, message: "Recebemos o seu lado." };
  });
}

/** O que a própria pessoa lê dos casos contra ela e dos pedidos que fez. Sem nenhuma pista de quem relatou */
export type OwnCase = {
  id: string; appeal: boolean; reason: string; openedAt: string; defenseDue: string | null; canDefend: boolean;
  /** o que a pessoa já mandou: a defesa, ou o pedido de nova análise */
  said: string; closed: boolean; resolution: string;
};
export async function ownCases(by: { userId: string; side: Side }): Promise<OwnCase[]> {
  const ids =
    by.side === "COURIER"
      ? (await db.courierProfile.findMany({ where: { userId: by.userId }, select: { id: true } })).map((p) => p.id)
      : (await db.store.findMany({ where: { ownerId: by.userId }, select: { id: true } })).map((s) => s.id);
  if (!ids.length) return [];
  const list = await db.courierCase.findMany({
    where: { ...(by.side === "COURIER" ? { target: "COURIER", profileId: { in: ids } } : { target: { not: "COURIER" }, storeId: { in: ids } }), OR: [{ defenseDue: { not: null } }, { kind: "APPEAL" }] },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return list.map((c) => {
    const appeal = c.kind === "APPEAL";
    const closed = c.status === "CLOSED";
    return {
      id: c.id, appeal, reason: appeal ? "" : reasonText(c.reason), openedAt: c.createdAt.toISOString(), defenseDue: c.defenseDue?.toISOString() ?? null, canDefend: !appeal && !closed,
      said: appeal ? c.details : c.defense, closed, resolution: closed ? c.resolution : "",
    };
  });
}

/** "Peça nova análise em até 15 dias": uma por decisão, para quem não foi aprovado ou saiu da rede */
export async function askReview(by: { userId: string; side: Side }, text: string, now: Date): Promise<Result<{ caseId: string }>> {
  const said = clean(text);
  if (said.length < 10) return fail("Conte o que é novo, com pelo menos 10 letras.");
  const found =
    by.side === "COURIER"
      ? await db.courierProfile.findUnique({ where: { userId: by.userId }, select: { id: true } })
      : await db.courierStore.findFirst({ where: { store: { ownerId: by.userId }, pausedAt: { not: null }, pausedUntil: null }, select: { storeId: true } });
  const target: Target = { target: by.side, profileId: found && "id" in found ? found.id : null, storeId: found && "storeId" in found ? found.storeId : null };
  if (!found) return fail("Não há decisão para rever.");
  return run<{ ok: true; message: string; caseId: string }>(async (tx, events) => {
    await lockPair(tx, target.storeId, target.profileId);
    const decided = await decidedAt(tx, target);
    if (!decided) return fail("Não há decisão para rever.");
    if (now.getTime() > decided.getTime() + APPEAL_DAYS * DAY) return fail(`O prazo de ${APPEAL_DAYS} dias para pedir nova análise acabou.`, "EXPIRED");
    const same = onCourier(target) ? { profileId: target.profileId } : { storeId: target.storeId, target: "STORE" };
    if (await tx.courierCase.count({ where: { ...same, kind: "APPEAL", createdAt: { gte: decided } } })) return fail("Você já pediu nova análise desta decisão.");
    const c = await tx.courierCase.create({ data: { kind: "APPEAL", ...target, openedById: by.userId, reason: "OTHER", details: said, createdAt: now }, select: { id: true } });
    events.push({ kind: "CASE_OPEN", caseId: c.id });
    return { ok: true, message: "Pedido enviado. A resposta sai em até 5 dias úteis.", caseId: c.id };
  });
}

/** Quando saiu a decisão que ainda vale; null = a pessoa não foi recusada nem retirada */
async function decidedAt(tx: Tx, c: Target): Promise<Date | null> {
  if (!onCourier(c)) return (await tx.courierStore.findFirst({ where: { storeId: c.storeId!, pausedAt: { not: null }, pausedUntil: null }, select: { pausedAt: true } }))?.pausedAt ?? null;
  const p = await tx.courierProfile.findUnique({ where: { id: c.profileId! }, select: { status: true, updatedAt: true } });
  if (p?.status !== "REJECTED" && p?.status !== "REMOVED") return null;
  const e = await tx.courierEvent.findFirst({ where: { profileId: c.profileId, kind: { in: [p.status] } }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
  return e?.createdAt ?? p.updatedAt;
}

/* ---------- decisão do dono do Vitraa ---------- */

/**
 * `remove`: tira da rede, com motivo escrito e só depois dos 5 dias de defesa. Pedida antes disso, não tira: pausa
 * até o fim do prazo e chama a pessoa a contar o lado dela (`removed: false`); depois, o dono confirma.
 * `restore`: só em nova análise, devolve à rede quem tinha saído. Encerrar sem marcar nada nunca devolve ninguém.
 */
export async function closeCase(adminId: string, caseId: string, i: { resolution: string; remove: boolean; restore?: boolean }, now: Date): Promise<Result<{ removed?: boolean }>> {
  if (!(await isAdmin(adminId))) return fail("Só o dono do Vitraa decide um caso.");
  const resolution = clean(i.resolution);
  if (resolution.length < 10) return fail("Escreva o motivo da decisão, com pelo menos 10 letras.");
  const at = goodId(caseId) ? await db.courierCase.findUnique({ where: { id: caseId }, select: { storeId: true, profileId: true } }) : null;
  if (!at) return gone();
  return run<{ ok: true; message: string; removed?: boolean }>(async (tx, events) => {
    await lockPair(tx, at.storeId, at.profileId);
    await tx.$queryRaw`SELECT 1 FROM "CourierCase" WHERE "id" = ${caseId} FOR UPDATE`;
    const c = await tx.courierCase.findUnique({ where: { id: caseId } });
    if (!c) return gone();
    if (c.status === "CLOSED") return fail("Este caso já foi encerrado.");
    const appeal = c.kind === "APPEAL";
    const told: NetworkEvent[] = onCourier(c) && c.profileId ? [{ kind: "PROFILE_RESULT", profileId: c.profileId }] : [];
    const log = (kind: string) => tx.courierEvent.create({ data: { kind, profileId: onCourier(c) ? c.profileId : null, storeId: onCourier(c) ? null : c.storeId, actorId: adminId, data: { caseId }, createdAt: now } });

    if (i.remove && !appeal) {
      const due = c.defenseDue ?? new Date(now.getTime() + DEFENSE_DAYS * DAY);
      if (now < due) {
        await pause(tx, c, c.reason, due, now, due);
        await tx.courierCase.update({ where: { id: c.id }, data: { defenseDue: due, status: c.defense ? "OPEN" : "WAITING_DEFENSE" } });
        await log("DEFENSE_ASKED");
        events.push({ kind: "CASE_OPEN", caseId: c.id });
        return { ok: true, removed: false, message: `Pausado até ${dayText(localDayKey(due))}, para a pessoa contar o lado dela. Depois disso dá para tirar da rede.` };
      }
      const { dayIds } = await takeOut(tx, c, resolution, now);
      events.push(...dayIds.map((dayId): NetworkEvent => ({ kind: "DAY_CANCELLED", dayId })), ...told);
      await log("REMOVED");
    } else if (appeal && i.restore) {
      if (!(await bringBack(tx, c))) return fail("Quem não foi aprovado volta pela conferência do cadastro, não por aqui.");
      events.push(...told);
      await log("RESTORED");
    } else if (c.defenseDue) {
      // a pausa acaba junto, a não ser que outro caso aberto também esteja esperando a defesa
      const same = onCourier(c) ? { target: "COURIER", profileId: c.profileId } : { target: { not: "COURIER" }, storeId: c.storeId };
      if (!(await tx.courierCase.count({ where: { ...same, id: { not: c.id }, status: { not: "CLOSED" }, defenseDue: { not: null } } }))) await unpause(tx, c);
      await log("CASE_CLOSED");
    } else await log("CASE_CLOSED");

    await tx.courierCase.update({ where: { id: c.id }, data: { status: "CLOSED", resolution, closedAt: now } });
    events.push({ kind: "CASE_CLOSED", caseId: c.id });
    return i.remove && !appeal ? { ok: true, removed: true, message: "Fora da rede. Os dias combinados foram desmarcados." } : { ok: true, message: "Caso encerrado." };
  });
}

const isAdmin = async (userId: string) => goodId(userId) && (await db.user.count({ where: { id: userId, role: "ADMIN", active: true } })) > 0;

async function takeOut(tx: Tx, c: CourierCase, resolution: string, now: Date): Promise<{ dayIds: string[] }> {
  if (!onCourier(c)) {
    if (!c.storeId) return { dayIds: [] };
    // a loja não tem "fora da rede": pausa sem data, que só o dono do Vitraa desfaz
    await tx.courierStore.updateMany({ where: { storeId: c.storeId }, data: { pausedAt: now, pausedUntil: null, pauseReason: resolution } });
    return cancelFutureDays(tx, { storeId: c.storeId }, "ADMIN", now);
  }
  const p = c.profileId ? await tx.courierProfile.findUnique({ where: { id: c.profileId }, select: { id: true, cpfHash: true } }) : null;
  const fraud = FRAUD.includes(c.reason as CaseReason);
  const until = fraudUntil(now);
  if (!p) {
    // apagou a conta no meio do caso: o código do CPF ficou com esta marca (purge.ts), e golpe comprovado vale o prazo inteiro
    if (fraud && c.profileId) await tx.courierBan.updateMany({ where: { reason: `${CASE_BAN}${c.profileId}` }, data: { reason: reasonText(c.reason), until } });
    return { dayIds: [] };
  }
  await tx.courierProfile.update({ where: { id: p.id }, data: { status: "REMOVED", statusReason: resolution, statusUntil: null, submittedAt: null } });
  if (p.cpfHash && fraud) await tx.courierBan.upsert({ where: { cpfHash: p.cpfHash }, create: { cpfHash: p.cpfHash, reason: reasonText(c.reason), until }, update: { reason: reasonText(c.reason), until } });
  return cancelFutureDays(tx, { profileId: p.id }, "ADMIN", now);
}

/** false = não estava fora da rede */
async function bringBack(tx: Tx, c: CourierCase): Promise<boolean> {
  if (!onCourier(c)) return (await tx.courierStore.updateMany({ where: { storeId: c.storeId ?? "", pausedAt: { not: null }, pausedUntil: null }, data: { pausedAt: null, pauseReason: "" } })).count > 0;
  const p = await tx.courierProfile.findFirst({ where: { id: c.profileId ?? "", status: "REMOVED" }, select: { id: true, cpfHash: true } });
  if (!p) return false;
  await tx.courierProfile.update({ where: { id: p.id }, data: { status: "APPROVED", statusReason: "", statusUntil: null } });
  if (p.cpfHash) await tx.courierBan.deleteMany({ where: { cpfHash: p.cpfHash } });
  return true;
}

/** O dono do Vitraa libera a trava de pagamento da loja: as queixas até agora deixam de contar */
export async function liftUnpaid(adminId: string, storeId: string, now: Date): Promise<Result> {
  if (!(await isAdmin(adminId))) return fail("Só o dono do Vitraa libera uma loja.");
  if (!goodId(storeId)) return fail("Loja não encontrada.", "NOT_FOUND");
  return run(async (tx) => {
    const { count } = await tx.courierStore.updateMany({ where: { storeId }, data: { unpaidLiftedAt: now } });
    if (!count) return fail("Loja não encontrada.", "NOT_FOUND");
    await tx.courierEvent.create({ data: { kind: "UNPAID_LIFTED", storeId, actorId: adminId, createdAt: now } });
    return { ok: true, message: "Loja liberada para contratar." };
  });
}

/* ---------- não chamar mais ---------- */

/** Particular: ninguém é avisado. `by`: de quem é a escolha */
export async function setMute(by: Side, storeId: string, profileId: string, on: boolean): Promise<Result> {
  if (!goodId(storeId) || !goodId(profileId)) return fail("Não encontrado.", "NOT_FOUND");
  if (!on) {
    await db.courierMute.deleteMany({ where: { storeId, profileId, by } });
    return { ok: true, message: "Pronto. Vocês podem combinar de novo." };
  }
  const [store, profile] = await Promise.all([db.store.count({ where: { id: storeId } }), db.courierProfile.count({ where: { id: profileId } })]);
  if (!store || !profile) return fail(by === "STORE" ? "Motoboy não encontrado." : "Loja não encontrada.", "NOT_FOUND");
  await db.courierMute.createMany({ data: { storeId, profileId, by }, skipDuplicates: true });
  return { ok: true, message: "Pronto. Só você sabe disso." };
}
