import "server-only";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { retryLockConflict } from "@/lib/lock-retry";
import { leftBarred, LOOK, underSuspicion } from "./auto-check/state";
import { CASE_BAN } from "./cases";
import { cancelFutureDays, REPLACE_EVENT, SETTLE_EVENT } from "./day";
import { AGAIN_EVENT, UNDONE_EVENT } from "./deal-view";
import { FILE_KEEP_MS, lockProfile } from "./files";
import { DOCS_LATE } from "./notify";
import { REJECT_REASONS } from "./rules";
import type { Tx } from "./types";

/**
 * Prazos da seção 16 do desenho e saída de quem exclui a conta. Roda duas vezes por dia: primeiro de tudo em
 * /api/cron/agendados e de novo em purgeOldData (lib/retention.ts). Não avisa ninguém: quem perdeu os documentos
 * é avisado de dia, por sendDailyNotices (notify.ts).
 */

/** quantas linhas saíram, por tipo. `failed`: partes que deram erro; não seguram as outras e tentam de novo na próxima */
export type PurgeCounts = Record<string, number>;

const DAY = 86_400_000;
const DRAFT_DAYS = 30;
const NOT_APPROVED_MONTHS = 6;
const NO_CONTRACT_DAYS = 90;
const CONTRACT_MONTHS = 60;
const CASE_MONTHS = 24;
const EVENT_MONTHS = 12;
const FRAUD_MONTHS = 24;
/** CPF de quem sai no meio de um caso grave, com documento sob suspeita ou com uma exigência da lei em aberto: no máximo isto */
const CASE_BAN_DAYS = 90;
const BATCH = 500;
export const GONE_NAME = "Motoboy que saiu";

/** conta pelo calendário; 31 de agosto menos 6 meses é o último dia de fevereiro */
function addMonths(at: Date, months: number): Date {
  const d = new Date(at);
  d.setUTCMonth(d.getUTCMonth() + months);
  if (d.getUTCDate() !== at.getUTCDate()) d.setUTCDate(0);
  return d;
}

/* ---------- prazos ---------- */

/** documento, foto nova e a foto de quem nunca foi aprovado. A foto de quem já entrou na rede não vence */
const oldFiles = (before: Date): Prisma.CourierFileWhereInput => ({
  createdAt: { lt: before },
  OR: [{ kind: { not: "PHOTO" } }, { profile: { checkedAt: null } }],
});

/** Um cadastro por vez, com a linha travada: a conferência pode estar acontecendo agora */
async function dropFiles(profileId: string, before: Date, now: Date): Promise<number> {
  return retryLockConflict(() =>
    db.$transaction(async (tx) => {
      const p = await lockProfile(tx, { id: profileId });
      if (!p) return 0;
      const old = { ...oldFiles(before), profileId };
      if (!(await tx.courierFile.count({ where: old }))) return 0;
      if (p.status === "PENDING") {
        // sem os documentos não há o que conferir: sai tudo junto, e a pessoa manda de novo
        const { count } = await tx.courierFile.deleteMany({ where: { profileId } });
        await tx.courierProfile.update({ where: { id: profileId }, data: { status: "FIX", statusReason: DOCS_LATE, submittedAt: null, refSealed: null, updatedAt: now } });
        return count;
      }
      const { count } = await tx.courierFile.deleteMany({ where: old });
      const waiting = await tx.courierFile.count({ where: { profileId, kind: { not: "PHOTO" } } });
      if (p.checkedAt && p.submittedAt && !waiting)
        await tx.courierProfile.update({
          where: { id: profileId },
          data: { submittedAt: null, ...(p.status === "APPROVED" ? { statusReason: DOCS_LATE } : {}) },
        });
      return count;
    }),
  );
}

async function documents(now: Date): Promise<number> {
  const before = new Date(now.getTime() - FILE_KEEP_MS);
  const rows = await db.courierFile.findMany({ where: oldFiles(before), distinct: ["profileId"], orderBy: { profileId: "asc" }, select: { profileId: true }, take: BATCH });
  let gone = 0;
  let error: unknown = null;
  for (const { profileId } of rows) {
    try {
      gone += await dropFiles(profileId, before, now);
    } catch (e) {
      error = e;
    }
  }
  if (error) throw error;
  return gone;
}

/** Contato de referência, que o cadastro já não pede: o que ainda houver sai com os documentos. Em SQL, para não mexer em `updatedAt`, que conta os 30 dias do rascunho */
const references = (now: Date) => {
  const before = new Date(now.getTime() - FILE_KEEP_MS);
  return db.$executeRaw`
    UPDATE "CourierProfile" p SET "refSealed" = NULL
    WHERE p."refSealed" IS NOT NULL AND p."status" <> 'PENDING' AND p."updatedAt" < ${before}
      AND NOT EXISTS (SELECT 1 FROM "CourierFile" f WHERE f."profileId" = p."id" AND f."kind" <> 'PHOTO')`;
};

const drafts = async (now: Date) =>
  (await db.courierProfile.deleteMany({ where: { status: "DRAFT", updatedAt: { lt: new Date(now.getTime() - DRAFT_DAYS * DAY) }, files: { none: {} } } })).count;

/** Recusado, ou chamado para corrigir que nunca voltou. Com caso aberto, espera ele encerrar */
async function notApproved(now: Date): Promise<number> {
  const open = await db.courierCase.findMany({ where: { status: { not: "CLOSED" }, profileId: { not: null } }, select: { profileId: true } });
  const { count } = await db.courierProfile.deleteMany({
    where: { updatedAt: { lt: addMonths(now, -NOT_APPROVED_MONTHS) }, OR: [{ status: "REJECTED" }, { status: "FIX", checkedAt: null }], id: { notIn: open.map((c) => c.profileId!) } },
  });
  return count;
}

/** Aceites, dias, acertos e avaliações caem junto */
const contracts = async (now: Date) => {
  const before = addMonths(now, -CONTRACT_MONTHS);
  return (await db.courierDeal.deleteMany({ where: { acceptedAt: { not: null }, OR: [{ lastDayAt: { lt: before } }, { lastDayAt: null, acceptedAt: { lt: before } }] } })).count;
};
const proposals = async (now: Date) =>
  (await db.courierDeal.deleteMany({ where: { acceptedAt: null, createdAt: { lt: new Date(now.getTime() - NO_CONTRACT_DAYS * DAY) }, expiresAt: { lt: now } } })).count;
const jobs = async (now: Date) =>
  (await db.courierJob.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - NO_CONTRACT_DAYS * DAY) }, lastAt: { lt: now }, deals: { none: { acceptedAt: { not: null } } } } })).count;
const cases = async (now: Date) => (await db.courierCase.deleteMany({ where: { status: "CLOSED", closedAt: { lt: addMonths(now, -CASE_MONTHS) } } })).count;
/** o que prova um contrato (valores propostos, acertos enviados, pedido de troca, quem desfez, proposta que voltou por correção): fica enquanto ele existir */
const CONTRACT_EVENTS = ["DEAL_COUNTERED", SETTLE_EVENT, REPLACE_EVENT, UNDONE_EVENT, AGAIN_EVENT];
async function events(now: Date): Promise<number> {
  const before = addMonths(now, -EVENT_MONTHS);
  const { count } = await db.courierEvent.deleteMany({ where: { createdAt: { lt: before }, OR: [{ kind: { notIn: CONTRACT_EVENTS } }, { dealId: null }] } });
  return count + (await db.$executeRaw`
    DELETE FROM "CourierEvent" e WHERE e."createdAt" < ${before} AND e."dealId" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "CourierDeal" d WHERE d."id" = e."dealId")`);
}

/** Caso grave: pausou na hora, ou é de identidade, golpe ou violência */
const SERIOUS: Prisma.CourierCaseWhereInput = { target: "COURIER", OR: [{ autoPaused: true }, { kind: "IDENTITY" }, { reason: { in: ["THEFT", "FAKE_ID", "VIOLENCE"] } }] };

async function bans(now: Date): Promise<number> {
  let { count } = await db.courierBan.deleteMany({ where: { until: { lte: now } } });
  // bloqueio por caso aberto acaba junto com o caso
  for (const b of await db.courierBan.findMany({ where: { reason: { startsWith: CASE_BAN } }, take: BATCH }))
    if (!(await db.courierCase.count({ where: { ...SERIOUS, status: { not: "CLOSED" }, profileId: b.reason.slice(CASE_BAN.length) } })))
      count += (await db.courierBan.deleteMany({ where: { cpfHash: b.cpfHash, reason: b.reason } })).count;
  return count;
}

/** Apaga o que passou do prazo. Nunca lança: cada parte é separada, e os documentos vêm primeiro */
export async function purgeCourier(now: Date): Promise<PurgeCounts> {
  const out: PurgeCounts = { failed: 0 };
  const parts = { files: documents, references, drafts, notApproved, contracts, proposals, jobs, cases, events, bans };
  for (const [name, run] of Object.entries(parts)) {
    try {
      out[name] = await run(now);
    } catch (e) {
      out.failed++;
      // sem a mensagem: a do banco pode repetir a linha
      console.error("rede de motoboys: faxina", name, (e as { code?: string })?.code ?? (e instanceof Error ? e.name : "erro"));
    }
  }
  return out;
}

/* ---------- conta excluída ---------- */

/** Até quando o código do CPF fica guardado depois da saída; null = não fica. Quem foi tirado da rede por fraude já está bloqueado desde a decisão (cases.ts) */
async function banFor(tx: Tx, p: { id: string; status: string; statusReason: string }, now: Date): Promise<{ until: Date; reason: string } | null> {
  if (p.status === "REJECTED" && p.statusReason === REJECT_REASONS.FAKE) return { until: addMonths(now, FRAUD_MONTHS), reason: REJECT_REASONS.FAKE };
  const open = await tx.courierCase.count({ where: { ...SERIOUS, profileId: p.id, status: { not: "CLOSED" } } });
  const until = new Date(now.getTime() + CASE_BAN_DAYS * DAY);
  if (open) return { until, reason: `${CASE_BAN}${p.id}` };
  // apagar a conta não pode ser o jeito de recomeçar com outro arquivo antes de uma pessoa olhar
  if (await underSuspicion(p.id, tx)) return { until, reason: "Saiu com um documento sob suspeita, antes de uma pessoa conferir" };
  return (await leftBarred(p.id, tx)) ? { until, reason: LOOK } : null;
}

/**
 * Dentro de eraseAccount, antes de apagar ou anonimizar a conta. O perfil sai de propósito, também na conta de
 * lojista, que continua existindo sem dados. Contrato fechado fica cifrado até o prazo: a loja ainda precisa dele.
 * Devolve os dias desmarcados: quem chama avisa as lojas depois de gravar.
 */
export async function eraseCourier(tx: Tx, userId: string, now: Date): Promise<{ dayIds: string[]; orderIds: string[] }> {
  let out: { dayIds: string[]; orderIds: string[] } = { dayIds: [], orderIds: [] };
  const p = await lockProfile(tx, { userId });
  if (p) {
    out = await cancelFutureDays(tx, { profileId: p.id }, "COURIER", now);
    await tx.courierDeal.updateMany({ where: { profileId: p.id, status: "PROPOSED" }, data: { status: "WITHDRAWN", cancelledBy: "COURIER" } });
    await tx.courierDeal.updateMany({ where: { profileId: p.id }, data: { courierName: GONE_NAME } });
    const ban = p.cpfHash ? await banFor(tx, p, now) : null;
    if (p.cpfHash && ban) {
      const had = await tx.courierBan.findFirst({ where: { cpfHash: p.cpfHash, until: { gt: now } } });
      // a marca que só chama uma pessoa nunca entra no lugar de um bloqueio que ainda vale, e o bloqueio sempre entra no lugar dela
      const look = had?.reason === LOOK;
      if (!had || (ban.reason === LOOK ? look && had.until < ban.until : look || had.until < ban.until)) await tx.courierBan.upsert({ where: { cpfHash: p.cpfHash }, update: ban, create: { cpfHash: p.cpfHash, ...ban } });
    }
    await tx.courierProfile.delete({ where: { id: p.id }, select: { id: true } });
  }
  await tx.courierEvent.deleteMany({ where: { kind: "WAITLIST", actorId: userId } });
  await tx.courierEvent.updateMany({ where: { actorId: userId }, data: { actorId: null } });
  await tx.user.updateMany({ where: { id: userId, emailConfirmedAt: { not: null } }, data: { emailConfirmedAt: null } });
  return out;
}
