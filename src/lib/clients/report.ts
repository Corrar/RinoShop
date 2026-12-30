import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { localDayKey } from "@/lib/dates";
import { isOptimizable } from "@/lib/images";
import { assess } from "@/lib/nutrition/calc";
import { parseSlot } from "@/lib/preferred-slot";
import { giveBackRateLimit, rateLimit } from "@/lib/rate-limit";
import { storeZone } from "@/lib/store-zone";
import { nextVisit } from "@/lib/visits";
import { reportInputSchema, sealedSchema, type ReportInput, type Sheet } from "./report-data";
import { clientsReady, linkHash, openJson, sealJson } from "./secret";
import { BROKEN, canSend, getClient, listRecords, lockClient, NO_LINKS, quiet } from "./server";

/**
 * Relatório do paciente. O que vai no link é uma cópia congelada e cifrada; o banco só guarda o código do link.
 * A página do paciente recebe a mesma resposta para qualquer link que não vale, sem dizer o motivo.
 */
const LINK_DAYS = 7;
const DAY_SEC = 86_400;
/** datas erradas por link em toda a vida dele: são 366 possíveis */
const WRONG_MAX = 10;
const IP_MAX = 30;
const IP_WINDOW_SEC = 15 * 60;
const HISTORY = 3;
const CHART_POINTS = 12;

const GONE = "Não achei essa ficha.";

export type ReportDraft = {
  ok: true;
  /** sem recado e sem plano: quem decide os dois é ela, na tela */
  sheet: Sheet;
  /** o que ela escreveu na avaliação, para partir dali */
  conduct: string;
  plan: Sheet["plan"];
  phone: string;
  lock: string | null;
};
export type ReportRefusal = { ok: false; reason: "gone" | "broken" | "council" | "empty"; error: string };

const refuse = (reason: ReportRefusal["reason"], error: string): ReportRefusal => ({ ok: false, reason, error });

export async function reportData(storeId: string, clientId: string, now = new Date(), tx: Prisma.TransactionClient = db): Promise<ReportDraft | ReportRefusal> {
  const [store, client] = await Promise.all([
    quiet("ler a loja", () => tx.store.findUnique({ where: { id: storeId }, select: { name: true, logoUrl: true, brandColor: true, state: true, proName: true, councilId: true } })),
    getClient(storeId, clientId, tx),
  ]);
  if (!store || !client) return refuse("gone", GONE);
  if (client.broken) return refuse("broken", BROKEN);
  if (!store.proName || !store.councilId) return refuse("council", "Falta o seu nome e o seu CRN para gerar o relatório.");
  const [visits, plans, next] = await Promise.all([listRecords(storeId, clientId, "NUTRI", {}, tx), listRecords(storeId, clientId, "PLAN", {}, tx), nextVisit(storeId, clientId, now, tx)]);
  // faltando uma avaliação no meio, a diferença e a contagem sairiam erradas
  if (visits.broken) return refuse("broken", BROKEN);
  if (!visits.records.length) return refuse("empty", "Faça uma avaliação para gerar o relatório.");

  const oldFirst = visits.records.toReversed();
  const plan = plans.records[0];
  const slot = parseSlot(next?.slot);
  const today = localDayKey(now, storeZone(store.state));
  return {
    ok: true,
    sheet: {
      // imagem de outro endereço avisaria aquele site de quem abriu o relatório
      store: { name: store.name, logo: store.logoUrl && isOptimizable(store.logoUrl) ? store.logoUrl : null, color: store.brandColor },
      pro: { name: store.proName, council: store.councilId },
      patient: { name: client.name },
      number: oldFirst.length,
      history: oldFirst.slice(-HISTORY).map((r) => assess(r.data, r.day, client.data)),
      weights: oldFirst.slice(-CHART_POINTS).map((r) => ({ day: r.day, kg: r.data.weightG / 1000 })),
      note: "",
      plan: null,
      next: slot ? { day: slot.day, time: slot.time ?? null } : client.returnOn && client.returnOn >= today ? { day: client.returnOn, time: null } : null,
    },
    conduct: visits.records[0].data.conduct,
    plan: plan ? { day: plan.day, meals: plan.data.meals, notes: plan.data.notes } : null,
    phone: client.phone,
    lock: client.data.birth?.slice(5) ?? null,
  };
}

export type CreatedReport = { ok: true; id: string; token: string; expiresAt: Date } | { ok: false; error: string };

/** O código do link só existe nesta resposta. O link anterior da pessoa para de valer */
export async function createReport(storeId: string, clientId: string, input: ReportInput, now = new Date()): Promise<CreatedReport> {
  const parsed = reportInputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { note, withPlan } = parsed.data;
  const id = randomUUID();
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + LINK_DAYS * DAY_SEC * 1000);
  return quiet("gerar o relatório", () =>
    db.$transaction(async (tx): Promise<CreatedReport> => {
      // com a ficha travada, dois toques juntos não deixam dois links valendo, e a avaliação anulada agora não entra
      if (!(await lockClient(tx, storeId, clientId))) return { ok: false, error: GONE };
      if (!(await canSend(tx, storeId))) return { ok: false, error: NO_LINKS };
      const draft = await reportData(storeId, clientId, now, tx);
      if (!draft.ok) return { ok: false, error: draft.error };
      // parse e não o objeto cru: o que não está no esquema da folha não é gravado
      const frozen = sealedSchema.parse({ v: 1, sheet: { ...draft.sheet, note, plan: withPlan ? draft.plan : null }, lock: draft.lock });
      await tx.clientReport.updateMany({ where: { storeId, clientId, tokenHash: { not: null } }, data: { tokenHash: null } });
      await tx.clientReport.create({ data: { id, storeId, clientId, data: sealJson("report", storeId, id, frozen), tokenHash: linkHash(token), expiresAt, createdAt: now } });
      return { ok: true, id, token, expiresAt };
    }),
  );
}

export async function cancelReport(storeId: string, clientId: string, id: string): Promise<boolean> {
  return (await quiet("cancelar o link", () => db.clientReport.updateMany({ where: { id, storeId, clientId, tokenHash: { not: null } }, data: { tokenHash: null } }))).count > 0;
}

export type ReportStatus = { id: string; createdAt: Date; expiresAt: Date | null; openedAt: Date | null; live: boolean };

export async function latestReport(storeId: string, clientId: string, now = new Date()): Promise<ReportStatus | null> {
  const r = await quiet("ver o último relatório", () =>
    db.clientReport.findFirst({ where: { storeId, clientId }, orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, expiresAt: true, openedAt: true, tokenHash: true } }),
  );
  if (!r) return null;
  const { tokenHash, ...rest } = r;
  return { ...rest, live: tokenHash !== null && r.expiresAt !== null && r.expiresAt > now };
}

/* ------------------------------ página do paciente ------------------------------ */

async function findLink(id: string, token: string, now: Date) {
  if (!clientsReady() || !/^[\w-]{43}$/.test(token) || !/^[\w-]{1,64}$/.test(id)) return null;
  const row = await quiet("abrir o link", () => db.clientReport.findFirst({ where: { id, tokenHash: linkHash(token), expiresAt: { gt: now }, client: { store: { deletedAt: null } } }, select: { id: true, storeId: true, data: true } }));
  const frozen = row && openJson("report", row.storeId, row.id, row.data, sealedSchema);
  return frozen ? { id: row.id, ...frozen } : null;
}

/** O link vale? Pede o nascimento? Não conta como aberto: a prévia do WhatsApp também passa por aqui */
export async function peekReport(id: string, token: string, now = new Date()): Promise<{ asksBirth: boolean } | null> {
  const link = await findLink(id, token, now);
  return link && { asksBirth: link.lock !== null };
}

export type OpenedReport = { state: "ok"; sheet: Sheet } | { state: "gone" | "wrong" | "wait" };

export async function openReport(id: string, token: string, birth: { day: number; month: number } | null, ip: string, now = new Date()): Promise<OpenedReport> {
  if (!(await rateLimit(`report-ip:${ip}`, IP_MAX, IP_WINDOW_SEC)).ok) return { state: "wait" };
  const link = await findLink(id, token, now);
  if (!link) return { state: "gone" };
  if (link.lock !== null) {
    // conta antes de conferir: tentativas juntas não passam do limite. Só conta quem tem o link
    const key = `report:${link.id}`;
    if (!(await rateLimit(key, WRONG_MAX, LINK_DAYS * DAY_SEC)).ok) return { state: "wait" };
    const said = birth && [birth.month, birth.day].map((v) => String(v).padStart(2, "0")).join("-");
    if (said !== link.lock) return { state: "wrong" };
    // devolve só a certa: as erradas somam em toda a vida do link
    await giveBackRateLimit(key);
  }
  await quiet("marcar como aberto", () => db.clientReport.updateMany({ where: { id: link.id, openedAt: null }, data: { openedAt: now } }));
  return { state: "ok", sheet: link.sheet };
}
