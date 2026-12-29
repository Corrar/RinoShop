import "server-only";
import { randomInt } from "node:crypto";
import type { CourierProfile, Prisma } from "@prisma/client";
import { z } from "zod";
import { dayStart, localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { phone as phoneText } from "@/lib/format";
import { inBackground } from "@/lib/google-wallet-sync";
import { retryLockConflict } from "@/lib/lock-retry";
import { lockStore } from "@/lib/product-import-save";
import { rateLimit } from "@/lib/rate-limit";
import { phoneDigits } from "@/lib/utils";
import { buildContract, MODEL_VERSION, termsHash } from "./contract";
import {
  bikeIn, contractData, crosses, daysOf, DEAL_SEALED, dealUntil, fail, forgetContract, fullStarts, isBusy, isClosed, jobOpen, missingFor, nameOf, NO_CONTRACT, openJobWhere, pairProblem, storeLooksAgain, takenPlaces, UNDO_MS, UNDONE_EVENT,
} from "./deal-view";
import { confirmedBy, storeCanHire } from "./gate";
import { announce } from "./notify";
import { SEALED } from "./profile";
import { queueDay } from "./queue";
import { employmentNotice, MONEY_LIMITS, reais } from "./rules";
import { open, seal } from "./secret";
import { jobFormSchema, jobTermsFrom, parseDealTerms, parseJobTerms, toDealTerms } from "./terms";
import type { DealTerms, Evidence, Fail, FailCode, ItemKey, JobTerms, Result, Side, Tx } from "./types";

/**
 * Vaga, proposta e contrato. Ordem das travas, sempre: loja → vaga → perfil → proposta → dia → equipe.
 * Quem propõe aceita primeiro; quando o outro aceita a MESMA versão, o contrato está fechado.
 *
 * Toda recusa dentro da transação é um `refuse()`, que desfaz o que já tinha sido gravado nela. Os avisos só saem
 * depois que a transação valeu. Quem chama já conferiu a sessão; aqui `sign.userId` é comparado de novo com o banco.
 */

/** Aceite de quem está na tela. `read`: marcou "Li o contrato" */
export type Sign = { userId: string; read: true; readAt: Date; evidence: Evidence };

const HOUR = 3_600_000;
const LIMITS = { openJobs: 10, invitesPerDay: 5, urgentPerDay: 3, applicationsPerDay: 30, undosPerDay: 3 };
/** sem i, l, o, 0 e 1, que se confundem quando alguém dita o link */
const CODE_LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
const newCode = () => Array.from({ length: 8 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");

const STALE = "O combinado mudou. Confira de novo.";
const JOB_GONE = "Esta vaga não está mais aberta.";
const DAY_FULL = "Esta vaga já foi preenchida nesse dia.";
const NOT_FOUND = "Combinado não encontrado.";
const TEXT_CHANGED = "Você aceitou. O texto do contrato mudou depois do convite. Falta a loja ler e confirmar.";
const SHOP_LOOKS = "Você aceitou. Sua moto ou seu cadastro mudou depois do convite. Falta a loja confirmar.";

class Refusal extends Error {
  constructor(readonly fail: Fail) {
    super(fail.message);
  }
}
function refuse(message: string, code?: FailCode, errors?: Fail["errors"]): never {
  throw new Refusal({ ...fail(message, code), ...(errors && { errors }) });
}
/** segue adiante só se deu certo */
function pass<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw new Refusal(r as unknown as Fail);
  return r as Extract<T, { ok: true }>;
}

/** O banco recusou horário dobrado. A mensagem dele não é guardada nem mostrada */
const isOverlap = (e: unknown) => e instanceof Error && e.message.includes("23P01") && e.message.includes("CourierDay_no_overlap");

/** Transação com nova tentativa se o banco derrubar por trava; recusa vira resposta */
async function run<T extends object>(work: (tx: Tx) => Promise<T>, busy = "O motoboy não está mais livre nesse horário."): Promise<({ ok: true } & T) | Fail> {
  try {
    return { ok: true, ...(await retryLockConflict(() => db.$transaction(work, { maxWait: 10_000, timeout: 20_000 }))) };
  } catch (e) {
    if (e instanceof Refusal) return e.fail;
    if (isOverlap(e)) return fail(busy, "BUSY");
    throw e;
  }
}

/* ---------- travas ---------- */

const lockJob = (tx: Tx, id: string) => tx.$queryRaw`SELECT 1 FROM "CourierJob" WHERE "id" = ${id} FOR UPDATE`;
/** sempre pela mesma ordem, para dois fechamentos com candidatos em comum não se esperarem para sempre */
const lockProfiles = (tx: Tx, ids: (string | null)[]) => {
  const all = [...new Set(ids.filter((id): id is string => !!id))];
  return tx.$queryRaw`SELECT 1 FROM "CourierProfile" WHERE "id" = ANY(${all}) ORDER BY "id" FOR UPDATE`;
};
const lockDeal = (tx: Tx, id: string) => tx.$queryRaw`SELECT 1 FROM "CourierDeal" WHERE "id" = ${id} FOR UPDATE`;

/* ---------- entrada ---------- */

/** Chave do toque, com o dono dentro: a chave de uma pessoa nunca encontra a proposta de outra */
function ownKey(owner: string, idemKey: unknown): string | null {
  return typeof idemKey === "string" && /^[\w-]{8,80}$/.test(idemKey) ? `${owner}:${idemKey}` : null;
}
const BAD_KEY = fail("Não deu para enviar. Atualize a página e tente de novo.");
const goodId = (id: unknown): id is string => typeof id === "string" && id !== "" && id.length <= 40;

type ConfirmedBy = NonNullable<Awaited<ReturnType<typeof confirmedBy>>>;
/** Marcou "Li o contrato" e tem a conta confirmada? */
async function checkSign(sign: Sign, now: Date): Promise<Result<{ by: ConfirmedBy }>> {
  const read = sign?.readAt instanceof Date ? sign.readAt.getTime() : Number.NaN;
  if (sign?.read !== true || !(read <= now.getTime() + 60_000 && read > now.getTime() - 24 * HOUR)) return { ...fail("Leia o contrato e marque Li o contrato."), errors: { read: ["Marque Li o contrato."] } };
  const by = await confirmedBy(sign.userId);
  return by ? { ok: true, by } : fail("Confirme o e-mail da sua conta antes de aceitar.");
}

type Signer = { name: string; cpf: string | null };
/** `saw`: só na assinatura da loja, a moto dele que estava no texto que ela leu */
const signature = (i: { side: Side; version: number; hash: string; tz: string; sign: Sign; by: ConfirmedBy; who: Signer; now: Date; saw?: string | null }): Prisma.CourierSignatureUncheckedCreateWithoutDealInput => ({
  side: i.side, version: i.version, termsHash: i.hash, userId: i.sign.userId, confirmedBy: i.by, readAt: i.sign.readAt, acceptedAt: i.now, tz: i.tz,
  evidenceSealed: seal(JSON.stringify({ name: i.who.name, cpf: i.who.cpf, ip: String(i.sign.evidence.ip).slice(0, 64), userAgent: String(i.sign.evidence.userAgent).slice(0, 400), ...(i.saw ? { bike: i.saw } : {}) }), DEAL_SEALED.evidence),
});
const courierSigner = (p: CourierProfile): Signer => ({ name: p.legalName, cpf: open(p.cpfSealed, SEALED.cpf) });

/** Formulário da loja → termos. O erro volta por campo e nunca repete o que foi digitado */
export function readForm(input: unknown) {
  const r = jobFormSchema.safeParse(input);
  if (r.success) return { ok: true as const, form: r.data };
  const errors = z.flattenError(r.error).fieldErrors as Record<string, string[]>;
  return { ok: false as const, message: Object.values(errors)[0]?.[0] ?? "Confira os campos marcados.", errors };
}
const STORE = { include: { courierEntry: true } } satisfies Prisma.StoreDefaultArgs;

/* ---------- vaga ---------- */

/** Vaga aberta ou "Chamar agora". `input`: jobFormSchema (terms.ts) */
export async function publishJob(storeId: string, input: unknown, idemKey: string, now: Date): Promise<Result<{ jobId: string; code: string }>> {
  const key = ownKey(storeId, idemKey);
  if (!key) return BAD_KEY;
  const read = readForm(input);
  if (!read.ok) return read;
  const { form } = read;
  let created = false;
  const r = await run(async (tx) => {
    created = false;
    await lockStore(tx, storeId);
    const same = await tx.courierJob.findUnique({ where: { idemKey: key }, select: { id: true, code: true } });
    if (same) return { jobId: same.id, code: same.code };
    pass(await storeCanHire(storeId, now, tx));
    const store = await tx.store.findUniqueOrThrow({ where: { id: storeId }, select: { city: true, state: true } });
    const { terms } = pass(jobTermsFrom(form, store, now));
    if (form.kind === "URGENT") await urgentRules(tx, storeId, terms, now);
    const openNow = await tx.courierJob.findMany({ where: { storeId, ...openJobWhere(now) }, select: { id: true, slots: true, terms: true } });
    const taken = await takenPlaces(tx, openNow.map((j) => j.id));
    // vaga já preenchida em todos os dias não ocupa lugar no limite
    const waiting = openNow.filter((j) => {
      const days = daysOf(j.terms);
      return fullStarts(days, j.slots, taken.get(j.id)!).size < days.length;
    });
    if (waiting.length >= LIMITS.openJobs) refuse(`Sua loja já tem ${LIMITS.openJobs} vagas abertas. Encerre uma para publicar outra.`, "LIMIT");
    const job = await tx.courierJob.create({
      data: {
        code: newCode(), idemKey: key, storeId, kind: form.kind, terms, slots: form.slots, firstAt: new Date(terms.days[0].start), lastAt: new Date(terms.days.at(-1)!.end), createdAt: now,
      },
      select: { id: true, code: true },
    });
    created = true;
    return { jobId: job.id, code: job.code };
  });
  if (r.ok && created) announce({ kind: "JOB_OPEN", jobId: r.jobId });
  return r;
}

/** "Chamar agora": começa em até 3 h (de madrugada, 2 h) e no máximo 3 por dia, mesmo que encerradas */
async function urgentRules(tx: Tx, storeId: string, t: JobTerms, now: Date) {
  const hour = Math.floor((now.getTime() - dayStart(localDayKey(now, t.tz), t.tz).getTime()) / HOUR);
  const night = hour >= 22 || hour < 8;
  const most = night ? 2 : 3;
  if (Date.parse(t.days[0].start) > now.getTime() + most * HOUR) {
    const message = night ? "Das 22h às 8h, Chamar agora só vale se começar em até 2 horas." : "Chamar agora só vale se começar em até 3 horas. Para depois, publique uma vaga.";
    refuse(message, "NOT_ALLOWED", { from: [message] });
  }
  if ((await tx.courierJob.count({ where: { storeId, kind: "URGENT", createdAt: { gte: dayStart(localDayKey(now, t.tz), t.tz) } } })) >= LIMITS.urgentPerDay)
    refuse(`Sua loja já fez ${LIMITS.urgentPerDay} chamados hoje. Publique uma vaga ou convide alguém.`, "LIMIT");
}

/** Tira a vaga do ar. Contratos já fechados continuam */
export async function closeJob(storeId: string, jobId: string, now: Date): Promise<Result> {
  return run(async (tx) => {
    await lockStore(tx, storeId);
    if (goodId(jobId)) await lockJob(tx, jobId);
    const job = goodId(jobId) ? await tx.courierJob.findFirst({ where: { id: jobId, storeId, kind: { not: "INVITE" } }, select: { closedAt: true } }) : null;
    if (!job) refuse("Vaga não encontrada.", "NOT_FOUND");
    if (job.closedAt) return {};
    const waiting = { jobId, status: "PROPOSED" as const };
    await lockProfiles(tx, (await tx.courierDeal.findMany({ where: waiting, select: { profileId: true } })).map((d) => d.profileId));
    await tx.courierJob.update({ where: { id: jobId }, data: { closedAt: now } });
    await tx.courierDeal.updateMany({ where: waiting, data: { status: "NOT_CHOSEN" } });
    return {};
  });
}

/* ---------- propor ---------- */

/** O que a loja viu que falta tem de ser o que falta agora */
function checkAck(profile: CourierProfile, terms: DealTerms, seen: unknown): ItemKey[] {
  const { missing } = missingFor(profile, terms.bike);
  const ack = Array.isArray(seen) ? seen : [];
  if (ack.length !== missing.length || missing.some((k) => !ack.includes(k))) refuse(`A situação de ${nameOf(profile)} mudou. Confira de novo.`, "STALE");
  return missing;
}

/**
 * Convite para uma pessoa. `input`: jobFormSchema mais `missingAck` (o que a loja viu que falta, como em acceptDeal).
 * A moto precisa estar escolhida: o contrato sai sempre com uma opção só.
 */
export async function sendInvite(storeId: string, profileId: string, input: unknown, sign: Sign, idemKey: string, now: Date): Promise<Result<{ dealId: string }>> {
  const key = ownKey(storeId, idemKey);
  if (!key) return BAD_KEY;
  if (!goodId(profileId)) return fail("Motoboy não encontrado.", "NOT_FOUND");
  const read = readForm(input);
  if (!read.ok) return read;
  const { form } = read;
  if (form.bike === "ANY") return { ...fail("No convite, escolha de quem é a moto."), errors: { bike: ["Escolha de quem é a moto."] } };
  const bike = form.bike;
  const signed = await checkSign(sign, now);
  if (!signed.ok) return signed;
  let created = false;
  const r = await run(async (tx) => {
    created = false;
    await lockStore(tx, storeId);
    const same = await tx.courierDeal.findUnique({ where: { idemKey: key }, select: { id: true } });
    if (same) return { dealId: same.id };
    pass(await storeCanHire(storeId, now, tx));
    const store = await tx.store.findUniqueOrThrow({ where: { id: storeId }, ...STORE });
    if (store.ownerId !== sign.userId) refuse("Só o dono da loja contrata motoboy.");
    await lockProfiles(tx, [profileId]);
    const profile = await tx.courierProfile.findUnique({ where: { id: profileId } });
    if (!profile) refuse("Motoboy não encontrado.", "NOT_FOUND");
    const terms = toDealTerms(pass(jobTermsFrom(form, store, now)).terms, bike);
    const problem = await pairProblem(tx, { store, profile, terms, side: "STORE", now });
    if (problem) throw new Refusal(problem);
    if (await isBusy(tx, profileId, terms.days)) refuse(`${nameOf(profile)} não está mais livre nesse horário.`, "BUSY");
    const missingAck = checkAck(profile, terms, (input as { missingAck?: unknown }).missingAck);
    await inviteLimit(tx, storeId, terms, now);
    const hash = termsHash(terms);
    const entry = store.courierEntry!;
    const deal = await tx.courierDeal.create({
      data: {
        idemKey: key, waitingFor: "COURIER", terms, termsHash: hash, expiresAt: dealUntil("INVITE", terms, now), missingAck, modelVersion: MODEL_VERSION, createdAt: now,
        storeName: store.name, courierName: nameOf(profile), store: { connect: { id: storeId } }, profile: { connect: { id: profileId } },
        job: {
          create: {
            code: newCode(), idemKey: key, storeId, kind: "INVITE", terms, firstAt: new Date(terms.days[0].start), lastAt: new Date(terms.days.at(-1)!.end), createdAt: now,
          },
        },
        signatures: { create: signature({ side: "STORE", version: 1, hash, tz: terms.tz, sign, by: signed.by, who: { name: entry.signerName, cpf: open(entry.signerCpfSealed, SEALED.cpf) }, now, saw: bikeIn(terms, profile) }) },
      },
      select: { id: true },
    });
    created = true;
    return { dealId: deal.id };
  });
  if (r.ok && created) announce({ kind: "INVITED", dealId: r.dealId });
  return r;
}

/** 5 convites esperando resposta em cada dia de trabalho */
async function inviteLimit(tx: Tx, storeId: string, t: DealTerms, now: Date) {
  const waiting = await tx.courierDeal.findMany({ where: { storeId, status: "PROPOSED", waitingFor: "COURIER", expiresAt: { gt: now }, job: { kind: "INVITE" } }, select: { terms: true } });
  const key = (iso: string) => localDayKey(new Date(iso), t.tz);
  const count = new Map<string, number>();
  for (const w of waiting) for (const d of new Set(daysOf(w.terms).map((x) => key(x.start)))) count.set(d, (count.get(d) ?? 0) + 1);
  if (t.days.some((d) => (count.get(key(d.start)) ?? 0) >= LIMITS.invitesPerDay))
    refuse(`Já são ${LIMITS.invitesPerDay} convites esperando resposta para esse dia. Aguarde ou retire um.`, "LIMIT");
}

/** Outro valor: só do que a forma de pagar usa, dentro dos limites do formulário. `changed`: mudou de verdade */
function withValues<T extends JobTerms>(t: T, other: { dailyCents?: number; perCents?: number } | undefined): { terms: T; changed: boolean } {
  const next = { ...t };
  for (const [field, limit, used] of [
    ["dailyCents", MONEY_LIMITS.daily, t.pay !== "DELIVERY"],
    ["perCents", MONEY_LIMITS.per, t.pay !== "DAILY"],
  ] as const) {
    const v = other?.[field];
    if (v === undefined || v === null) continue;
    if (!used) refuse("Este combinado não usa esse valor. Atualize a página.", "NOT_ALLOWED");
    if (!Number.isInteger(v) || v < limit.min || v > limit.max) {
      const message = `O valor vai de ${reais(limit.min)} a ${reais(limit.max)}.`;
      refuse(message, "NOT_ALLOWED", { [field]: [message] });
    }
    next[field] = v;
  }
  return { terms: next, changed: next.dailyCents !== t.dailyCents || next.perCents !== t.perCents };
}

/** Escolhas do motoboy sobre a vaga → termos da proposta. Também serve para a tela mostrar o contrato antes */
export function applyTerms(job: JobTerms, i: { starts: string[]; bike?: "COURIER" | "STORE"; other?: { dailyCents?: number; perCents?: number } }): Result<{ terms: DealTerms; countered: boolean }> {
  const chosen = new Set(Array.isArray(i?.starts) ? i.starts : []);
  const days = job.days.filter((d) => chosen.has(d.start));
  if (!days.length || days.length !== chosen.size) return { ...fail("Escolha pelo menos um dia desta vaga."), errors: { starts: ["Escolha pelo menos um dia desta vaga."] } };
  const bike = job.bike === "ANY" ? i.bike : job.bike;
  if (bike !== "COURIER" && bike !== "STORE") return { ...fail("Escolha com qual moto você vai."), errors: { bike: ["Escolha com qual moto você vai."] } };
  try {
    const { terms, changed } = withValues(toDealTerms(job, bike, days), i.other);
    return { ok: true, terms, countered: changed };
  } catch (e) {
    if (e instanceof Refusal) return e.fail;
    throw e;
  }
}

/** `starts`: os dias escolhidos (DayTerm.start). `bike`: obrigatório quando a vaga aceita as duas */
export async function applyToJob(
  profileId: string,
  code: string,
  i: { starts: string[]; bike?: "COURIER" | "STORE"; other?: { dailyCents?: number; perCents?: number } },
  sign: Sign,
  idemKey: string,
  now: Date,
): Promise<Result<{ dealId: string }>> {
  const key = ownKey(profileId, idemKey);
  if (!key) return BAD_KEY;
  const signed = await checkSign(sign, now);
  if (!signed.ok) return signed;
  // convite nunca abre pelo link
  const found = typeof code === "string" && code.length <= 20 ? await db.courierJob.findFirst({ where: { code, kind: { not: "INVITE" } }, select: { id: true, storeId: true } }) : null;
  if (!found) return fail("Vaga não encontrada.", "NOT_FOUND");
  let created = false;
  const r = await run(async (tx) => {
    created = false;
    await lockStore(tx, found.storeId);
    await lockJob(tx, found.id);
    await lockProfiles(tx, [profileId]);
    const same = await tx.courierDeal.findUnique({ where: { idemKey: key }, select: { id: true } });
    if (same) return { dealId: same.id };
    const job = await tx.courierJob.findUnique({ where: { id: found.id }, include: { store: true } });
    const profile = await tx.courierProfile.findUnique({ where: { id: profileId } });
    if (!job || job.kind === "INVITE" || !profile || profile.userId !== sign.userId) refuse("Vaga não encontrada.", "NOT_FOUND");
    const { terms, countered } = pass(applyTerms(parseJobTerms(job.terms), i));
    const problem = await pairProblem(tx, { store: job.store, profile, terms, side: "COURIER", now });
    if (problem) throw new Refusal(problem);
    // o motivo da loja (pausa, pagamento) não é assunto do motoboy
    if (!jobOpen(job, now) || !(await storeCanHire(job.storeId, now, tx)).ok) refuse(JOB_GONE, "EXPIRED");
    const live = await tx.courierDeal.findFirst({ where: { jobId: job.id, profileId, status: { in: ["PROPOSED", "ACCEPTED", "DONE"] } }, select: { id: true, status: true, expiresAt: true } });
    if (live && live.status !== "PROPOSED") refuse("Você já tem um combinado nesta vaga.");
    if (live && live.expiresAt > now) refuse("Você já se candidatou a esta vaga. Para mudar, retire a proposta e mande outra.");
    if (fullStarts(terms.days, job.slots, (await takenPlaces(tx, [job.id])).get(job.id)!).size) refuse(DAY_FULL, "FULL");
    if (await isBusy(tx, profileId, terms.days)) refuse("Você já tem um combinado nesse horário.", "BUSY");
    const today = dayStart(localDayKey(now, terms.tz), terms.tz);
    if ((await tx.courierSignature.count({ where: { side: "COURIER", version: 1, acceptedAt: { gte: today }, deal: { profileId, job: { kind: { not: "INVITE" } } } } })) >= LIMITS.applicationsPerDay)
      refuse("Você já se candidatou muitas vezes hoje. Tente de novo amanhã.", "LIMIT");
    // a vencida sai para dar lugar à nova (só uma proposta viva por vaga e pessoa)
    if (live) await tx.courierDeal.update({ where: { id: live.id }, data: { status: "WITHDRAWN", cancelledBy: "COURIER" } });
    const hash = termsHash(terms);
    const deal = await tx.courierDeal.create({
      data: {
        idemKey: key, jobId: job.id, storeId: job.storeId, profileId, waitingFor: "STORE", countered, terms, termsHash: hash, expiresAt: dealUntil(job.kind, terms, now), modelVersion: MODEL_VERSION,
        createdAt: now, storeName: job.store.name, courierName: nameOf(profile),
        signatures: { create: signature({ side: "COURIER", version: 1, hash, tz: terms.tz, sign, by: signed.by, who: courierSigner(profile), now }) },
      },
      select: { id: true },
    });
    created = true;
    return { dealId: deal.id };
  });
  if (r.ok && created) announce({ kind: "APPLIED", dealId: r.dealId });
  return r;
}

/* ---------- responder ---------- */

const DEAL = { omit: { contractSealed: true }, include: { signatures: { select: { side: true, version: true, termsHash: true, acceptedAt: true, evidenceSealed: true } }, job: true, store: STORE, profile: true } } satisfies Prisma.CourierDealDefaultArgs;

/** De quem é a proposta, para saber o que travar. As contas de um contrato não mudam; só somem */
const partiesOf = (dealId: string) => (goodId(dealId) ? db.courierDeal.findUnique({ where: { id: dealId }, select: { storeId: true, jobId: true, profileId: true } }) : null);

/** Por que esta proposta não aceita mais resposta */
function overReason(d: Prisma.CourierDealGetPayload<typeof DEAL>, side: Side): never {
  if (d.status === "NOT_CHOSEN") refuse(DAY_FULL, "FULL");
  const who = side === "STORE" ? d.courierName : d.storeName;
  // saiu sozinha porque ele fechou outro contrato no mesmo horário
  if (d.status === "WITHDRAWN" && !d.cancelledBy) refuse(side === "STORE" ? `${who} não está mais livre nesse horário.` : "Você já tem um combinado nesse horário.", "BUSY");
  if (d.status === "WITHDRAWN") refuse(`${who} retirou a proposta.`, "EXPIRED");
  if (d.status === "DECLINED") refuse("Esta proposta foi recusada.", "EXPIRED");
  refuse("Este combinado foi desmarcado.", "EXPIRED");
}

/**
 * O texto do contrato mudou com a proposta em pé: ela passa para o texto novo, numa versão nova, e as assinaturas do antigo
 * deixam de valer. Quem é da vez lê e aceita, e depois o outro. Assim ninguém fica preso nem assina o que não leu.
 */
async function newModel(dealId: string, side: Side, userId: string, now: Date): Promise<Extract<Result, { ok: false }> | null> {
  const { count } = await db.courierDeal.updateMany({
    where: { id: dealId, status: "PROPOSED", waitingFor: side, modelVersion: { not: MODEL_VERSION }, expiresAt: { gt: now }, ...(side === "STORE" ? { store: { ownerId: userId } } : { profile: { userId } }) },
    data: { modelVersion: MODEL_VERSION, version: { increment: 1 } },
  });
  return count ? fail("O texto do contrato mudou. Leia de novo antes de aceitar.", "STALE") : null;
}

/** O motoboy propõe outro valor no convite, uma vez só. A versão sobe, e quem decide passa a ser a loja */
export async function counterDeal(profileId: string, dealId: string, i: { version: number; dailyCents?: number; perCents?: number }, sign: Sign, now: Date): Promise<Result> {
  const signed = await checkSign(sign, now);
  if (!signed.ok) return signed;
  if (!goodId(dealId)) return fail(NOT_FOUND, "NOT_FOUND");
  const reread = await newModel(dealId, "COURIER", sign.userId, now);
  if (reread) return reread;
  let sent = false;
  const r = await run(async (tx) => {
    sent = false;
    await lockProfiles(tx, [profileId]);
    await lockDeal(tx, dealId);
    const d = await tx.courierDeal.findFirst({ where: { id: dealId, profileId }, ...DEAL });
    if (!d?.store || !d.profile || d.profile.userId !== sign.userId) refuse(NOT_FOUND, "NOT_FOUND");
    const before = parseDealTerms(d.terms);
    // o mesmo toque outra vez
    if (d.status === "PROPOSED" && d.countered && d.version === i.version + 1 && (i.dailyCents ?? before.dailyCents) === before.dailyCents && (i.perCents ?? before.perCents) === before.perCents) return {};
    if (d.status !== "PROPOSED") overReason(d, "COURIER");
    if (d.expiresAt <= now) refuse("Este convite venceu.", "EXPIRED");
    if (d.countered) refuse("Você já propôs outro valor. Agora é com a loja.");
    if (d.version !== i.version || d.waitingFor !== "COURIER") refuse(STALE, "STALE");
    const { terms, changed } = withValues(before, i);
    if (!changed) refuse("Mude pelo menos um valor, ou aceite como está.");
    const problem = await pairProblem(tx, { store: d.store, profile: d.profile, terms, side: "COURIER", now });
    if (problem) throw new Refusal(problem);
    const hash = termsHash(terms);
    const version = d.version + 1;
    await tx.courierDeal.update({
      where: { id: d.id },
      data: {
        version, countered: true, waitingFor: "STORE", terms, termsHash: hash, expiresAt: dealUntil(d.job?.kind ?? "INVITE", terms, now),
        signatures: { create: signature({ side: "COURIER", version, hash, tz: terms.tz, sign, by: signed.by, who: courierSigner(d.profile), now }) },
      },
    });
    // os termos da versão anterior ficam no registro: a proposta só guarda os de agora
    await tx.courierEvent.create({ data: { kind: "DEAL_COUNTERED", dealId: d.id, profileId, storeId: d.storeId, actorId: sign.userId, createdAt: now, data: { version: d.version, termsHash: d.termsHash, terms: before } } });
    sent = true;
    return {};
  });
  if (r.ok && sent) announce({ kind: "COUNTERED", dealId });
  return r;
}

/**
 * Aceitar a versão que está na tela. Fecha o contrato quando os DOIS assinaram a mesma versão e os mesmos termos;
 * se o outro ainda não assinou (substituto criado pelo sistema), só passa a vez para ele (`closed: false`).
 * `missingAck`: o que a loja viu que falta. É ciência dela, nunca condição para o motoboy. Se a moto dele mudou ou
 * passou a faltar algo depois que a loja assinou, o aceite dele vale, e a loja lê de novo e confirma (`closed: false`).
 * `notice`: aviso de emprego (8 dias em 30 da mesma dupla), para mostrar depois de fechar.
 */
export async function acceptDeal(
  i: { dealId: string; side: Side; version: number; termsHash: string; missingAck?: ItemKey[] },
  sign: Sign,
  now: Date,
): Promise<Result<{ dealId: string; closed: boolean; notice: string | null }>> {
  const signed = await checkSign(sign, now);
  if (!signed.ok) return signed;
  const ids = await partiesOf(i.dealId);
  if (!ids?.storeId || !ids.profileId) return fail(NOT_FOUND, "NOT_FOUND");
  const reread = await newModel(i.dealId, i.side, sign.userId, now);
  if (reread) return reread;
  const { storeId, profileId, jobId } = ids;
  let did: "CLOSED" | "PASSED" | "CHANGED" | null = null;
  let dayIds: string[] = [];
  const r = await run(async (tx) => {
    did = null;
    await lockStore(tx, storeId);
    if (jobId) await lockJob(tx, jobId);
    const rivals = jobId ? await tx.courierDeal.findMany({ where: { jobId, status: "PROPOSED", id: { not: i.dealId } }, select: { profileId: true } }) : [];
    await lockProfiles(tx, [profileId, ...rivals.map((d) => d.profileId)]);
    await lockDeal(tx, i.dealId);
    const d = await tx.courierDeal.findUnique({ where: { id: i.dealId }, ...DEAL });
    const entry = d?.store?.courierEntry;
    if (!d?.store || !d.profile || !entry || (i.side === "STORE" ? d.store.ownerId : d.profile.userId) !== sign.userId) refuse(NOT_FOUND, "NOT_FOUND");
    const { store, profile } = d;
    const signedBy = (side: Side) => d.signatures.find((s) => s.side === side && s.version === d.version && s.termsHash === d.termsHash);
    // o mesmo toque outra vez: já está fechado, com a assinatura dele nesta versão
    if (isClosed(d.status) && i.version === d.version && signedBy(i.side)) return { dealId: d.id, closed: true };
    if (d.status !== "PROPOSED") overReason(d, i.side);
    // o mesmo toque de quem aceitou e já devolveu a vez para a loja
    if (i.side === "COURIER" && d.waitingFor === "STORE" && !d.countered && i.version === d.version - 1 && signedBy("COURIER")) return { dealId: d.id, closed: false, message: SHOP_LOOKS };
    const terms = parseDealTerms(d.terms);
    if (i.version !== d.version || i.termsHash !== d.termsHash || termsHash(terms) !== d.termsHash || d.modelVersion !== MODEL_VERSION) refuse(STALE, "STALE");
    if (d.expiresAt <= now) refuse("Esta proposta venceu.", "EXPIRED");
    if (d.waitingFor !== i.side) refuse(i.side === "STORE" ? `Falta ${d.courierName} responder.` : "Falta a loja responder.", "STALE");

    const hire = await storeCanHire(storeId, now, tx);
    if (!hire.ok) refuse(i.side === "STORE" ? hire.message : "Esta loja não pode fechar contrato agora.", "NOT_ALLOWED");
    const problem = await pairProblem(tx, { store, profile, terms, side: i.side, now });
    if (problem) throw new Refusal(problem);
    if (d.job && d.job.kind !== "INVITE") {
      const taken = await takenPlaces(tx, [d.job.id]);
      if (fullStarts(terms.days, d.job.slots, taken.get(d.job.id)!).size) refuse(DAY_FULL, "FULL");
    }
    if (await isBusy(tx, profileId, terms.days)) refuse(i.side === "STORE" ? `${d.courierName} não está mais livre nesse horário.` : "Você já tem um combinado nesse horário.", "BUSY");
    const missingAck = i.side === "STORE" ? checkAck(profile, terms, i.missingAck) : d.missingAck;

    const other = signedBy(i.side === "STORE" ? "COURIER" : "STORE");
    // a loja contrata vendo a moto e o que falta: se piorou depois da assinatura dela, ela confere antes de fechar
    const worse = i.side === "COURIER" && other !== undefined && storeLooksAgain(d.missingAck, other.evidenceSealed, terms, profile);
    const version = worse ? d.version + 1 : d.version;
    const who = i.side === "STORE" ? { name: entry.signerName, cpf: open(entry.signerCpfSealed, SEALED.cpf) } : courierSigner(profile);
    const saw = i.side === "STORE" ? bikeIn(terms, profile) : null;
    await tx.courierSignature.create({ data: { dealId: d.id, ...signature({ side: i.side, version, hash: d.termsHash, tz: terms.tz, sign, by: signed.by, who, now, saw }) } });
    if (worse) {
      await tx.courierDeal.update({ where: { id: d.id }, data: { version, waitingFor: "STORE", expiresAt: dealUntil(d.job?.kind ?? "INVITE", terms, now) } });
      did = "CHANGED";
      return { dealId: d.id, closed: false, message: SHOP_LOOKS };
    }
    if (!other) {
      await tx.courierDeal.update({ where: { id: d.id }, data: { missingAck, waitingFor: i.side === "STORE" ? "COURIER" : "STORE", expiresAt: dealUntil(d.job?.kind ?? "INVITE", terms, now) } });
      // a loja assinou a versão logo antes desta: só o texto do contrato mudou (newModel)
      const text = i.side === "COURIER" && d.signatures.some((s) => s.side === "STORE" && s.version === d.version - 1);
      did = text ? "CHANGED" : "PASSED";
      return { dealId: d.id, closed: false, ...(text && { message: TEXT_CHANGED }) };
    }

    const courierAt = i.side === "COURIER" ? now : other.acceptedAt;
    const data = contractData({ number: d.number, terms, store, entry, profile, storeAt: i.side === "STORE" ? now : other.acceptedAt, courierAt });
    if (!data) refuse(NO_CONTRACT);
    const contract = buildContract(data);
    await tx.courierDeal.update({
      where: { id: d.id },
      data: {
        status: "ACCEPTED", acceptedAt: now, missingAck, contractSealed: seal(contract.text, DEAL_SEALED.contract), contractHash: contract.hash, storeName: store.name, courierName: nameOf(profile),
        lastDayAt: new Date(terms.days.at(-1)!.end),
      },
    });
    // assinou a menos de 3 horas do começo: já disse que vai, e ninguém pergunta de novo
    const days = terms.days.map((x) => ({ dealId: d.id, profileId, startsAt: new Date(x.start), endsAt: new Date(x.end), goingAt: Date.parse(x.start) - courierAt.getTime() < 3 * HOUR ? now : null }));
    dayIds = (await tx.courierDay.createManyAndReturn({ data: days, select: { id: true } })).map((x) => x.id);
    await freeOthers(tx, d.id, profileId, terms, d.job && d.job.kind !== "INVITE" ? d.job : null);
    did = "CLOSED";
    return { dealId: d.id, closed: true };
  }, i.side === "STORE" ? undefined : "Você já tem um combinado nesse horário.");
  if (!r.ok) return r;
  if (did === "PASSED") announce({ kind: i.side === "STORE" ? "INVITED" : "APPLIED", dealId: r.dealId });
  if (did === "CHANGED") announce({ kind: "CHANGED", dealId: r.dealId });
  if (did === "CLOSED") {
    announce({ kind: "CLOSED", dealId: r.dealId });
    const ids = dayIds;
    inBackground(async () => void (await Promise.all(ids.map((id) => queueDay(id, now)))));
  }
  return { ...r, notice: r.closed ? await pairNotice(storeId, profileId, now) : null };
}

/** Depois de fechar: as outras propostas dele no mesmo horário saem sozinhas, e quem queria um dia que lotou também */
async function freeOthers(tx: Tx, dealId: string, profileId: string, terms: DealTerms, job: { id: string; slots: number } | null) {
  const mine = await tx.courierDeal.findMany({ where: { profileId, status: "PROPOSED", id: { not: dealId } }, select: { id: true, terms: true } });
  const busy = mine.filter((d) => crosses(daysOf(d.terms), terms.days)).map((d) => d.id);
  // cancelledBy fica vazio: é assim que a tela sabe que ninguém retirou
  if (busy.length) await tx.courierDeal.updateMany({ where: { id: { in: busy } }, data: { status: "WITHDRAWN" } });
  if (!job) return;
  const full = fullStarts(terms.days, job.slots, (await takenPlaces(tx, [job.id])).get(job.id)!);
  if (!full.size) return;
  const waiting = await tx.courierDeal.findMany({ where: { jobId: job.id, status: "PROPOSED" }, select: { id: true, terms: true } });
  const out = waiting.filter((d) => daysOf(d.terms).some((x) => full.has(x.start))).map((d) => d.id);
  if (out.length) await tx.courierDeal.updateMany({ where: { id: { in: out } }, data: { status: "NOT_CHOSEN" } });
}

/** Aviso de emprego desta dupla, com os dias já trabalhados e os marcados; null = nada a avisar */
export async function pairNotice(storeId: string, profileId: string, now: Date): Promise<string | null> {
  const days = await db.courierDay.findMany({
    where: { profileId, cancelledAt: null, startsAt: { gt: new Date(now.getTime() - 31 * 24 * HOUR) }, deal: { storeId } },
    select: { startsAt: true, deal: { select: { terms: true } } },
  });
  if (!days.length) return null;
  return employmentNotice(days.map((d) => d.startsAt), now, (days[0].deal.terms as { tz?: JobTerms["tz"] } | null)?.tz);
}

/** Recusar o que o outro propôs. Não custa nada e não avisa ninguém */
export const declineDeal = (dealId: string, side: Side, now: Date): Promise<Result> => endProposal(dealId, side, "DECLINED", now);
/** Retirar a própria proposta, enquanto o outro não aceitou */
export const withdrawDeal = (dealId: string, side: Side, now: Date): Promise<Result> => endProposal(dealId, side, "WITHDRAWN", now);

async function endProposal(dealId: string, side: Side, status: "DECLINED" | "WITHDRAWN", now: Date): Promise<Result> {
  const ids = await partiesOf(dealId);
  if (!ids) return fail(NOT_FOUND, "NOT_FOUND");
  return run(async (tx) => {
    await lockProfiles(tx, [ids.profileId]);
    await lockDeal(tx, dealId);
    const d = await tx.courierDeal.findUnique({ where: { id: dealId }, select: { status: true, waitingFor: true, cancelledBy: true } });
    if (!d) refuse(NOT_FOUND, "NOT_FOUND");
    if (d.status === status && d.cancelledBy === side) return {};
    if (isClosed(d.status)) refuse("Este contrato já foi fechado. Para não ir, use Desmarcar.", "STALE");
    // já tinha acabado por outro motivo: o que a pessoa queria já aconteceu
    if (d.status !== "PROPOSED") return {};
    if ((d.waitingFor === side) !== (status === "DECLINED")) refuse(STALE, "STALE");
    await tx.courierDeal.update({ where: { id: dealId }, data: { status, cancelledBy: side, updatedAt: now } });
    return {};
  });
}

/**
 * Até 15 minutos depois de fechar, sem registro no histórico, se o motoboy ainda não chegou. A loja faz isso poucas
 * vezes por dia: fechar mostra a ela os documentos dele.
 */
export async function undoDeal(dealId: string, side: Side, now: Date): Promise<Result> {
  const ids = await partiesOf(dealId);
  if (!ids) return fail(NOT_FOUND, "NOT_FOUND");
  let undone = false;
  const r = await run(async (tx) => {
    undone = false;
    await lockProfiles(tx, [ids.profileId]);
    await lockDeal(tx, dealId);
    await tx.$queryRaw`SELECT 1 FROM "CourierDay" WHERE "dealId" = ${dealId} ORDER BY "id" FOR UPDATE`;
    const d = await tx.courierDeal.findUnique({ where: { id: dealId }, select: { status: true, acceptedAt: true, days: { select: { arrivedAt: true, doorOkAt: true, cancelledAt: true } } } });
    if (!d) refuse(NOT_FOUND, "NOT_FOUND");
    if (d.status === "CANCELLED") return {};
    if (d.status !== "ACCEPTED" || !d.acceptedAt) refuse(STALE, "STALE");
    if (d.days.some((x) => x.arrivedAt || x.doorOkAt)) refuse("O motoboy já chegou. Use Desmarcar.");
    if (now.getTime() - d.acceptedAt.getTime() > UNDO_MS) refuse("Já passaram 15 minutos. Use Desmarcar.", "EXPIRED");
    if (side === "STORE" && ids.storeId) {
      const since = new Date(now.getTime() - 24 * HOUR);
      const undos = await tx.courierEvent.count({ where: { kind: UNDONE_EVENT, storeId: ids.storeId, createdAt: { gt: since }, data: { path: ["by"], equals: "STORE" } } });
      if (undos >= LIMITS.undosPerDay) refuse(`Sua loja já desfez ${LIMITS.undosPerDay} contratos nas últimas 24 horas. Use Desmarcar.`);
    }
    await tx.courierDay.updateMany({ where: { dealId, cancelledAt: null }, data: { cancelledAt: now, cancelledBy: side, cancelKind: "FREE" } });
    await tx.courierDeal.update({ where: { id: dealId }, data: { status: "CANCELLED", cancelledBy: side } });
    await forgetContract(tx, { id: dealId, storeId: ids.storeId, profileId: ids.profileId }, side, now);
    undone = true;
    return {};
  });
  if (r.ok && undone) announce({ kind: "UNDONE", dealId });
  return r;
}

/* ---------- perguntas do primeiro aceite ---------- */

const answer = z.enum(["YES", "NO", "UNKNOWN"]).optional().default("UNKNOWN");
const safetySchema = z
  .object({
    contactName: z.string().max(60, "Use até 60 letras.").optional().default("").transform((s) => s.replace(/\s+/g, " ").trim()),
    contactPhone: z.string().max(30).optional().default("").transform((s) => phoneDigits(s)),
    insurance: answer,
    inss: answer,
  })
  .refine((v) => !v.contactName || (v.contactPhone.length >= 10 && v.contactPhone.length <= 11), { path: ["contactPhone"], message: "Informe o telefone com DDD." })
  .refine((v) => !v.contactPhone || v.contactName, { path: ["contactName"], message: "Informe o nome do contato." });
const sealContact = (v: { contactName: string; contactPhone: string }) => (v.contactName ? seal(`${v.contactName}, ${phoneText(v.contactPhone)}`, SEALED.emergency) : null);

/**
 * Contato de emergência, seguro e INSS (cláusula 11), perguntados no primeiro aceite do motoboy. Tudo pode ficar
 * em branco: o contrato diz "não informou". Quem já tinha guardado o contato no Perfil não o perde por isso. Chamar ANTES de applyToJob, counterDeal ou acceptDeal.
 */
export async function saveSafety(profileId: string, input: unknown): Promise<Result> {
  const r = safetySchema.safeParse(input);
  if (!r.success) return { ok: false, message: "Confira os campos marcados.", errors: z.flattenError(r.error).fieldErrors as Record<string, string[]> };
  const { insurance, inss } = r.data;
  const emergencySealed = sealContact(r.data);
  if (!emergencySealed && (await db.courierProfile.updateMany({ where: { id: profileId, insurance: null }, data: { insurance, inss } })).count) return { ok: true };
  const { count } = await db.courierProfile.updateMany({ where: { id: profileId }, data: { emergencySealed, insurance, inss } });
  return count ? { ok: true } : fail("Cadastro não encontrado.", "NOT_FOUND");
}

/**
 * Só o contato de emergência, pelo Perfil de quem está na conta; null apaga. Vale para os próximos contratos: o fechado
 * tem o texto dele guardado. Não mexe em seguro e INSS, que o primeiro aceite ainda pergunta.
 */
export async function saveEmergency(userId: string, input: unknown): Promise<Result> {
  const r = safetySchema.safeParse(input ?? {});
  const errors = !r.success ? (z.flattenError(r.error).fieldErrors as Record<string, string[]>) : input && !r.data.contactName ? { contactName: ["Informe o nome do contato."] } : null;
  if (!r.success || errors) return { ok: false, message: "Confira os campos marcados.", errors: errors ?? {} };
  const limit = await rateLimit(`courier-emergency:${userId}`, 10, 24 * 60 * 60);
  if (!limit.ok) return fail("Você já mudou o contato várias vezes hoje. Tente de novo amanhã.", "LIMIT");
  const { count } = await db.courierProfile.updateMany({ where: { userId }, data: { emergencySealed: sealContact(r.data) } });
  return count ? { ok: true, message: input ? "Contato guardado." : "Contato apagado." } : fail("Cadastro não encontrado.", "NOT_FOUND");
}

/** O contato guardado, para a própria pessoa na janela de emergência. Quem mostra a outra pessoa é o contrato, nunca isto */
export async function myEmergencyContact(userId: string): Promise<{ name: string; phone: string } | null> {
  const p = await db.courierProfile.findUnique({ where: { userId }, select: { emergencySealed: true } });
  const text = open(p?.emergencySealed, SEALED.emergency);
  const cut = text?.lastIndexOf(", ") ?? -1;
  const phone = text && cut > 0 ? text.slice(cut + 2).replace(/\D/g, "") : "";
  return text && phone ? { name: text.slice(0, cut), phone } : null;
}
