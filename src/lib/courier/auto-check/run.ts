import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import type { CourierFileKind, CourierProfile, Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { inBackground } from "@/lib/google-wallet-sync";
import { giveBackRateLimit, rateLimit } from "@/lib/rate-limit";
import { servedCityBySlug } from "@/lib/served-cities";
import { decideByAgent, neededRows } from "../check";
import { MAX_FIXES } from "../check-view";
import { filesToRead, lockProfile, noLeak } from "../files";
import { announce } from "../notify";
import { cpfProblem, phoneCodeOf, SEALED } from "../profile";
import { COURIER_RULES } from "../rules";
import { open } from "../secret";
import type { Items } from "../types";
import { cityDay, decide, type AutoSheet, type FileKey, type Bar, type Reading, type Sign, type Typed, type Why } from "./decide";
import { fileKey, READ_BUDGET_MS, ReadError, readDocuments, worthRetry } from "./read";
import { autoFixes, MAX_TRIES, mustLook, turnOf, turnsOf } from "./state";

/**
 * Conferência automática: reserva a tentativa, manda ler (read.ts), compara (decide.ts) e decide pelo mesmo caminho
 * do dono do Vitraa (check.ts). O que não dá para decidir vira AUTO_PERSON, e uma pessoa é avisada uma vez.
 * Tudo está preso a `submittedAt`: arquivo trocado no meio, a leitura do antigo é jogada fora.
 *
 * Os registros guardam o resultado por item, o motivo e o modelo. Nunca o que foi lido.
 */

/** cabe nos 300 s da função, com folga para o banco e os avisos */
const TOTAL_BUDGET_MS = 250_000;
/** espera pelo próximo arquivo de quem já está na rede; sai do tempo total. As telas dizem "um minuto e meio" */
const GATHER_MS = 90_000;
/** por pessoa e por dia: quem troca de arquivo sem parar não gasta o limite dos outros */
const PER_PERSON = 8;
const DAY_SEC = 86_400;
const WAITING = { submittedAt: { not: null }, status: { in: ["PENDING", "APPROVED", "PAUSED"] } } satisfies Prisma.CourierProfileWhereInput;

const dailyLimit = () => {
  const n = Number(process.env.COURIER_CHECK_DAILY_LIMIT);
  return process.env.COURIER_CHECK_DAILY_LIMIT?.trim() && Number.isInteger(n) && n >= 0 ? n : 40;
};

/** NONE nada a conferir · BUSY outra tentativa está rodando · WAIT ainda é cedo para repetir · LIMIT acabou o limite do dia do site, tenta de novo sozinho · STALE ele (ou o dono) mudou algo no meio */
export type Outcome = "NONE" | "BUSY" | "WAIT" | "LIMIT" | "PERSON" | "RETRY" | "STALE" | "APPROVED" | "FIX";
type Client = Pick<Anthropic, "beta">;
type More = { first?: boolean; files?: CourierFileKind[]; sheet?: AutoSheet; signs?: { file: FileKey; signs: Sign[] }[]; text?: string; model?: string; bar?: Bar };

const note = (profileId: string, kind: string, data: Prisma.InputJsonObject, now = new Date()) => ({ data: { profileId, kind, data, createdAt: now } });

/** Passa este envio para uma pessoa, uma vez só */
async function toPerson(profileId: string, sent: string, why: Why, more: More = {}, now = new Date()): Promise<Outcome> {
  const r = await noLeak("passar para uma pessoa", () =>
    db.$transaction(async (tx) => {
      const p = await lockProfile(tx, { id: profileId });
      if (p?.submittedAt?.toISOString() !== sent) return "STALE" as const;
      const turn = await turnOf(p, now, tx);
      if (turn?.by === "PERSON" && turn.noted) return "NOTED" as const;
      await tx.courierEvent.create(note(p.id, "AUTO_PERSON", { origin: "AGENT", sent, why, ...more }, now));
      return "NEW" as const;
    }),
  );
  if (r === "STALE") return "STALE";
  if (r === "NEW") announce({ kind: "PROFILE_WAITING", profileId });
  return "PERSON";
}

type Ready = { sent: string; tries: number };
/** Reserva a tentativa com o cadastro travado: duas chamadas juntas, só uma lê */
async function reserve(profileId: string, force: boolean): Promise<Ready | Outcome | { why: Why; sent: string }> {
  return noLeak("começar a conferência automática", () =>
    db.$transaction(async (tx) => {
      const p = await lockProfile(tx, { id: profileId });
      if (!p?.submittedAt || !["PENDING", "APPROVED", "PAUSED"].includes(p.status)) return "NONE";
      const sent = p.submittedAt.toISOString();
      const turn = (await turnOf(p, new Date(), tx))!;
      if (turn.by === "PERSON") return turn.noted || !turn.why ? "PERSON" : { why: turn.why, sent };
      if (turn.running) return "BUSY";
      if ((turn.tries || turn.waited) && !force && Date.now() < turn.nextAt) return "WAIT";
      if (p.cpfHash && (await cpfProblem(tx, p.cpfHash, p.id, new Date()))) return { why: "CPF", sent };
      if (p.cpfHash && (await mustLook(p.cpfHash, new Date(), tx))) return { why: "RETURN", sent };
      await tx.courierEvent.create(note(p.id, "AUTO_START", { sent }));
      return { sent, tries: turn.tries + 1 };
    }),
  );
}

/** O que está no cadastro, para comparar. null = falta algo sem o qual não dá */
function typedOf(p: CourierProfile, kinds: CourierFileKind[], pdf: boolean, now: Date): Typed | null {
  const uf = servedCityBySlug(p.citySlug)?.uf;
  const rule = COURIER_RULES[uf as keyof typeof COURIER_RULES];
  const cpf = open(p.cpfSealed, SEALED.cpf);
  if (!rule || !cpf || !p.birthDate) return null;
  const first = p.status === "PENDING";
  return {
    name: p.legalName, cpf, birth: p.birthDate.toISOString().slice(0, 10), code: phoneCodeOf(p), plate: p.hasBike ? p.plate : null, minAge: rule.minAge, yearsA: rule.yearsA,
    today: cityDay(now, uf), first, wholeCnh: pdf, need: neededRows({ items: p.items as Items, member: !first }, kinds), sent: kinds.map(fileKey),
  };
}

/**
 * Compara a leitura com o cadastro e decide. Separada da chamada ao modelo: os dados de demonstração usam esta parte
 * com uma leitura inventada (scripts/demo-motoboys.ts). `at`: só nela, para a decisão ter a data de quando teria acontecido.
 */
export async function applyReading(profileId: string, sent: string, files: { kind: CourierFileKind; type: string }[], reading: Reading, model: string, at?: Date): Promise<Outcome> {
  const by = model.slice(0, 60);
  // o dono pode corrigir nome ou CPF no meio: aí compara de novo com o que vale agora
  for (let turn = 0; turn < 3; turn++) {
    const now = at ?? new Date();
    const p = await db.courierProfile.findUnique({ where: { id: profileId } });
    if (p?.submittedAt?.toISOString() !== sent) return "STALE";
    const typed = typedOf(p, files.map((f) => f.kind), files.some((f) => f.kind === "CNH" && f.type === "application/pdf"), now);
    if (!typed) return toPerson(profileId, sent, "RULE", { model: by }, at);
    const v = decide(reading, typed);
    // para a tela do dono mostrar só o que ele mandou
    const seen = { first: typed.first, files: files.map((f) => f.kind).sort(), sheet: v.sheet, model: by, ...(v.action !== "APPROVE" && v.bar ? { bar: v.bar } : {}) };
    if (v.action === "PERSON") return toPerson(profileId, sent, v.why, { ...seen, signs: v.signs }, at);
    if (v.action === "FIX" && (await autoFixes(profileId)) >= MAX_FIXES) return toPerson(profileId, sent, "FIXES", { ...seen, text: v.reason }, at);
    if (p.cpfHash && (await db.$transaction((tx) => cpfProblem(tx, p.cpfHash!, p.id, now)))) return toPerson(profileId, sent, "CPF", seen, at);
    const same = (x: CourierProfile) =>
      x.legalName === p.legalName && x.cpfSealed === p.cpfSealed && x.birthDate?.getTime() === p.birthDate?.getTime() && x.plate === p.plate && x.hasBike === p.hasBike && x.citySlug === p.citySlug;
    const r = await decideByAgent(
      { model: by, same },
      v.action === "APPROVE" ? { profileId, seen: sent, action: "APPROVE", sheet: v.sheet, cnhExpires: v.cnhExpires, catADeclared: v.catADeclared, earDeclared: v.earDeclared } : { profileId, seen: sent, action: "FIX", sheet: v.sheet, reason: v.reason, badFiles: v.badFiles, asks: v.asks, bar: v.bar },
      now,
    );
    if (r.ok) return v.action === "APPROVE" ? "APPROVED" : "FIX";
    // a regra comum recusou algo que a comparação deixou passar: uma pessoa olha
    if (r.code !== "STALE") return toPerson(profileId, sent, "RULE", seen, at);
  }
  return toPerson(profileId, sent, "RULE", { model: by }, at);
}

type Options = {
  client?: Client;
  budgetMs?: number;
  /** passada diária: não espera o intervalo entre tentativas, e o que falhar agora fica com uma pessoa */
  last?: boolean;
};

export async function checkCourier(profileId: string, o: Options = {}): Promise<Outcome> {
  const deadline = Date.now() + (o.budgetMs ?? TOTAL_BUDGET_MS);
  for (let again = false; ; again = true) {
    const r = await reserve(profileId, again || o.last === true);
    if (typeof r === "string") return r;
    if ("why" in r) return toPerson(profileId, r.sent, r.why);
    const { sent, tries } = r;
    if (!(await rateLimit(`courier-check:${profileId}`, PER_PERSON, DAY_SEC)).ok) return toPerson(profileId, sent, "LIMIT");
    // o do site não é culpa dele: espera com o agente (state.ts diz até quando) e a cota dele volta
    if (!(await rateLimit("courier-check:day", dailyLimit(), DAY_SEC)).ok) {
      await giveBackRateLimit(`courier-check:${profileId}`);
      await db.courierEvent.create(note(profileId, "AUTO_WAIT", { sent }));
      return "LIMIT";
    }
    const p = await db.courierProfile.findUnique({ where: { id: profileId }, select: { status: true } });
    const files = await filesToRead(profileId, p?.status === "PENDING", new Date());
    if (!files?.length) return toPerson(profileId, sent, "RULE");
    try {
      const { reading, model } = await readDocuments(files, o.client, Math.min(READ_BUDGET_MS, deadline - Date.now()));
      return await applyReading(profileId, sent, files, reading, model);
    } catch (e) {
      // só a falha de leitura é tratada aqui; a do banco sobe já sem valores (noLeak)
      if (!(e instanceof ReadError)) throw e;
      await db.courierEvent.create(note(profileId, "AUTO_FAIL", { sent, code: e.code }));
      if (!worthRetry(e.code)) return toPerson(profileId, sent, e.code === "SETUP" ? "FAILED" : "STRANGE");
      if (tries >= MAX_TRIES || o.last) return toPerson(profileId, sent, "FAILED");
      // uma repetição na hora, se couber; a outra fica para quando ele abrir a tela ou para o cron
      if (again || deadline - Date.now() < READ_BUDGET_MS) return "RETRY";
    }
  }
}

/**
 * Quem já está na rede manda um arquivo por vez, e cada um é um envio: espera um pouco para ler a frente e o verso
 * juntos. Chegou outro no meio, quem lê é a espera dele. O primeiro cadastro vem num envio só e não espera.
 */
export async function checkSent(profileId: string, o: Pick<Options, "client"> & { waitMs?: number } = {}): Promise<Outcome> {
  const sentNow = () => db.courierProfile.findUnique({ where: { id: profileId }, select: { status: true, isTest: true, submittedAt: true } });
  const p = await sentNow();
  if (!p?.submittedAt) return "NONE";
  if (p.status === "PENDING" || p.isTest) return checkCourier(profileId, { client: o.client });
  const waitMs = o.waitMs ?? GATHER_MS;
  await new Promise((done) => setTimeout(done, waitMs));
  if ((await sentNow())?.submittedAt?.getTime() !== p.submittedAt.getTime()) return "STALE";
  return checkCourier(profileId, { client: o.client, budgetMs: TOTAL_BUDGET_MS - waitMs });
}

/**
 * Passada diária (api/cron/verificacao): retoma o que se perdeu ou falhou e avisa sobre o que já é de uma pessoa e
 * ninguém soube. Uma por vez; o que não couber no tempo fica para a próxima, e o dono vê na fila de todo jeito.
 */
export async function resumeCourierChecks(o: { client?: Client; budgetMs?: number } = {}): Promise<{ done: number; failed: number; left: number }> {
  const deadline = Date.now() + (o.budgetMs ?? TOTAL_BUDGET_MS);
  const list = await db.courierProfile.findMany({ where: { ...WAITING, isTest: false }, orderBy: { submittedAt: "asc" }, take: 200, select: { id: true, isTest: true, submittedAt: true } });
  const turns = await turnsOf(list, new Date());
  const due = list.filter((p) => {
    const t = turns.get(p.id)!;
    return t.by === "PERSON" ? !t.noted : !t.running;
  });
  const out = { done: 0, failed: 0, left: 0 };
  for (const p of due) {
    if (turns.get(p.id)!.by === "AGENT" && deadline - Date.now() < READ_BUDGET_MS) {
      out.left++;
      continue;
    }
    try {
      await checkCourier(p.id, { client: o.client, budgetMs: deadline - Date.now(), last: true });
      out.done++;
    } catch (e) {
      out.failed++;
      console.error("rede de motoboys: conferência automática", e instanceof Error ? e.message : "erro");
    }
  }
  return out;
}

/** Ele abriu a tela e a conferência se perdeu ou falhou: tenta de novo depois da resposta. Nunca lança */
export async function wakeCheck(p: { id: string; isTest: boolean; submittedAt: Date | null } | null): Promise<void> {
  try {
    const turn = p && (await turnOf(p, new Date()));
    if (!p || !turn || turn.by === "PERSON" || turn.running || Date.now() < turn.nextAt) return;
    inBackground(() => checkCourier(p.id).then(() => {}, (e) => console.error("rede de motoboys: conferência automática", e instanceof Error ? e.message : "erro")));
  } catch {
    // a tela dele não depende disto
  }
}
