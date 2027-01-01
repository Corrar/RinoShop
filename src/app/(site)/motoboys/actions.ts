"use server";

import { headers } from "next/headers";
import type { ActionResult, ActionState } from "@/components/painel/action-state";
import { formToObject } from "@/components/painel/action-state";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { parseMoney } from "@/lib/format";
import { revalidatePath } from "@/lib/public-cache";
import { clientIp } from "@/lib/rate-limit";
import { askReview, openCase, sendDefense, setMute } from "@/lib/courier/cases";
import { askPerson } from "@/lib/courier/check";
import * as days from "@/lib/courier/day";
import { acceptDeal, applyToJob, counterDeal, declineDeal, saveEmergency, saveSafety, undoDeal, withdrawDeal, type Sign } from "@/lib/courier/deal";
import type { ContractView } from "@/lib/courier/deal-view";
import { gateFail, requireCourier, requireCourierUser, requireDayParty, requireDealParty } from "@/lib/courier/gate";
import { confirmEmailCode, joinWaitlist, savePart, sendEmailCode, setAvailable, setAway, setPix, setWeek, submitProfile } from "@/lib/courier/profile";
import { previewApply, previewCounter } from "@/lib/courier/queries-courier";
import { saveReview } from "@/lib/courier/reviews";
import type { Result, Side, TermsSummary } from "./types";

/**
 * Botões das telas do motoboy. Cada um confere no banco quem está logado e de quem é o combinado: id de outra pessoa
 * é "não encontrado". As regras ficam nos serviços de lib/courier; aqui só se lê o que a tela mandou.
 * O que chega é do navegador e pode ser qualquer coisa, mesmo com tipo escrito.
 */

const NEXT = "/motoboys/meu";
const OUT: ActionResult = { ok: false, message: "Sua sessão expirou. Entre de novo." };
const COURIER = "COURIER" satisfies Side;

/** As telas dos dois lados leem do banco a cada visita; isto tira a cópia que o navegador guardou */
function refresh() {
  revalidatePath("/motoboys", "layout");
  revalidatePath("/m/[code]", "page");
  revalidatePath("/motoboy", "layout");
  revalidatePath("/painel/motoboys", "layout");
  revalidatePath("/equipe", "layout");
}
/** Só o que a tela usa: nada do registro do banco passa daqui */
function answer(r: Result, data?: ActionResult["data"]): ActionResult {
  if (r.ok) refresh();
  return r.ok ? { ok: true, message: r.message, ...(data ? { data } : {}) } : { ok: false, message: r.message, errors: r.errors, ...(r.code ? { data: { code: r.code } } : {}) };
}
const text = (v: unknown, max = 4_000) => (typeof v === "string" ? v.slice(0, max) : "");

/* ---------- cadastro ---------- */

export async function savePartAction(step: 1 | 2, _prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return OUT;
  if (step !== 1 && step !== 2) return { ok: false, message: "Atualize a página e tente de novo." };
  return answer(await savePart(user.id, step, { ...formToObject(fd), ...(step === 2 ? { alsoCities: fd.getAll("alsoCities").map(String) } : {}) }, new Date()));
}

export async function sendCodeAction(): Promise<ActionResult> {
  const user = await getCurrentUser();
  return user ? answer(await sendEmailCode(user.id)) : OUT;
}

export async function confirmCodeAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return user ? answer(await confirmEmailCode(user.id, text(fd.get("code"), 20))) : OUT;
}

export async function submitAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return user ? answer(await submitProfile(user.id, formToObject(fd), await clientIp(), new Date())) : OUT;
}

/** "Quero que uma pessoa confira": depois de um pedido de correção automático */
export async function askPersonAction(): Promise<ActionResult> {
  const user = await getCurrentUser();
  return user ? answer(await askPerson(user.id, new Date())) : OUT;
}

/** "Quer um aviso quando abrir?" */
export async function waitlistAction(citySlug: string): Promise<ActionResult> {
  const user = await requireUser(undefined, "/motoboys");
  return answer(await joinWaitlist(user.id, text(citySlug, 60), new Date()));
}

/* ---------- perfil ---------- */

export async function availableAction(on: boolean): Promise<ActionResult> {
  const user = await getCurrentUser();
  return user ? answer(await setAvailable(user.id, on === true)) : OUT;
}

export async function awayAction(day: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  return user ? answer(await setAway(user.id, text(day, 10))) : OUT;
}

export async function weekAction(week: string[]): Promise<ActionResult> {
  const user = await getCurrentUser();
  return user ? answer(await setWeek(user.id, week)) : OUT;
}

export async function pixAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  return user ? answer(await setPix(user.id, text(fd.get("pix"), 200))) : OUT;
}

/** Contato de emergência; null apaga */
export async function emergencyAction(contact: { contactName: string; contactPhone: string } | null): Promise<ActionResult> {
  const user = await getCurrentUser();
  return user ? answer(await saveEmergency(user.id, contact && { contactName: text(contact.contactName, 200), contactPhone: text(contact.contactPhone, 30) })) : OUT;
}

/** Conte o seu lado (pausa) */
export async function defenseAction(caseId: string, said: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  return user ? answer(await sendDefense(text(caseId, 40), user.id, text(said), new Date())) : OUT;
}

/** Contestar: uma nova análise por decisão */
export async function reviewDecisionAction(said: string): Promise<ActionResult> {
  const user = await getCurrentUser();
  return user ? answer(await askReview({ userId: user.id, side: COURIER }, text(said), new Date())) : OUT;
}

/* ---------- proposta e contrato ---------- */

/** O que a pessoa marcou na tela do contrato. `readAgoMs`: há quanto tempo ela abriu o texto (a hora sai do relógio daqui) */
type Read = { read: boolean; readAgoMs: number };
/** Contato de emergência, seguro e INSS: só no primeiro aceite */
type Safety = { contactName?: string; contactPhone?: string; insurance?: string; inss?: string } | null;
type Other = { dailyCents?: number; perCents?: number };
type Choices = { starts: string[]; bike?: "COURIER" | "STORE"; other?: Other };

/** Sem "Li o contrato" marcado, `read` não vira true e o serviço recusa */
async function signOf(userId: string, i: Read): Promise<Sign> {
  const h = await headers();
  const ago = Number.isFinite(i?.readAgoMs) ? Math.max(0, i.readAgoMs) : 0;
  return { userId, read: (i?.read === true) as true, readAt: new Date(Date.now() - ago), evidence: { ip: await clientIp(), userAgent: text(h.get("user-agent"), 300) } };
}
const cleanOther = (o: unknown): Other => {
  const { dailyCents, perCents } = (o && typeof o === "object" ? o : {}) as Other;
  return { ...(typeof dailyCents === "number" ? { dailyCents } : {}), ...(typeof perCents === "number" ? { perCents } : {}) };
};
const cleanChoices = (c: Choices): Choices => ({
  starts: Array.isArray(c?.starts) ? c.starts.slice(0, 30).map((s) => text(s, 40)) : [],
  ...(c?.bike === "COURIER" || c?.bike === "STORE" ? { bike: c.bike } : {}),
  other: cleanOther(c?.other),
});
/** Pode aceitar trabalho agora, com as perguntas de segurança guardadas antes do contrato */
async function ready(safety: Safety | undefined, read: Read): Promise<{ ok: true; userId: string; profileId: string; sign: Sign } | ActionResult> {
  const { user, profile } = await requireCourier();
  const sign = await signOf(user.id, read);
  if (sign.read && profile.insurance === null && safety) {
    const saved = await saveSafety(profile.id, safety);
    if (!saved.ok) return answer(saved);
  }
  return { ok: true, userId: user.id, profileId: profile.id, sign };
}

export type ContractPreview = { ok: true; contract: ContractView; summary: TermsSummary; askSafety: boolean } | { ok: false; message: string; errors?: Record<string, string[]> };

/** O contrato da vaga com as escolhas dele, antes de "Aceito e quero esta vaga" */
export async function previewJobAction(code: string, choices: Choices): Promise<ContractPreview> {
  try {
    const { profile } = await requireCourier();
    const r = await previewApply(profile.id, text(code, 30), cleanChoices(choices), new Date());
    return r.ok ? { ok: true, contract: r.contract, summary: r.summary, askSafety: r.askSafety } : { ok: false, message: r.message, errors: r.errors };
  } catch (e) {
    return gateFail(e);
  }
}

export async function applyAction(code: string, choices: Choices, read: Read, key: string, safety?: Safety): Promise<ActionResult> {
  try {
    const me = await ready(safety, read);
    if (!("sign" in me)) return me;
    const r = await applyToJob(me.profileId, text(code, 30), cleanChoices(choices), me.sign, text(key, 100), new Date());
    return answer(r, r.ok ? { dealId: r.dealId } : undefined);
  } catch (e) {
    return gateFail(e);
  }
}

/** Combinado do motoboy logado; loja que abrir isto não acha nada */
async function myDeal(dealId: string) {
  const id = text(dealId, 60);
  const p = await requireDealParty(id, `/motoboys/combinado/${encodeURIComponent(id)}`);
  return p.side === COURIER ? p : null;
}
const GONE: ActionResult = { ok: false, message: "Combinado não encontrado." };

/** O mesmo contrato do convite, com o valor que ele quer propor. Não grava nada */
export async function previewCounterAction(dealId: string, other: Other): Promise<ContractPreview> {
  try {
    const mine = await myDeal(dealId);
    if (!mine) return { ok: false, message: GONE.message! };
    const r = await previewCounter(mine.deal.profileId ?? "", mine.deal.id, cleanOther(other));
    return r.ok ? { ok: true, contract: r.contract, summary: r.summary, askSafety: r.askSafety } : { ok: false, message: r.message, errors: r.errors };
  } catch (e) {
    return gateFail(e);
  }
}

export async function counterAction(dealId: string, i: { version: number } & Other, read: Read, safety?: Safety): Promise<ActionResult> {
  try {
    const mine = await myDeal(dealId);
    if (!mine) return GONE;
    const me = await ready(safety, read);
    if (!("sign" in me)) return me;
    return answer(await counterDeal(me.profileId, mine.deal.id, { version: Number(i?.version), ...cleanOther(i) }, me.sign, new Date()));
  } catch (e) {
    return gateFail(e);
  }
}

/** `data.closed` falso: ele aceitou, e ainda falta a loja confirmar */
export async function acceptAction(dealId: string, seen: { version: number; termsHash: string }, read: Read, safety?: Safety): Promise<ActionResult> {
  try {
    const mine = await myDeal(dealId);
    if (!mine) return GONE;
    const me = await ready(safety, read);
    if (!("sign" in me)) return me;
    const r = await acceptDeal({ dealId: mine.deal.id, side: COURIER, version: Number(seen?.version), termsHash: text(seen?.termsHash, 100) }, me.sign, new Date());
    return answer(r, r.ok ? { closed: r.closed } : undefined);
  } catch (e) {
    return gateFail(e);
  }
}

async function onDeal(dealId: string, run: (id: string) => Promise<Result>): Promise<ActionResult> {
  const mine = await myDeal(dealId);
  return mine ? answer(await run(mine.deal.id)) : GONE;
}
export const declineAction = async (dealId: string) => onDeal(dealId, (id) => declineDeal(id, COURIER, new Date()));
export const withdrawAction = async (dealId: string) => onDeal(dealId, (id) => withdrawDeal(id, COURIER, new Date()));
export const undoAction = async (dealId: string) => onDeal(dealId, (id) => undoDeal(id, COURIER, new Date()));

/** Pagou o combinado? O serviço foi como combinado? Trabalharia de novo? */
export async function reviewAction(dealId: string, a: { goodWork: boolean; asAgreed: boolean; again: boolean }): Promise<ActionResult> {
  if (![a?.goodWork, a?.asAgreed, a?.again].every((v) => typeof v === "boolean")) return { ok: false, message: "Responda as três perguntas." };
  return onDeal(dealId, (id) => saveReview(id, COURIER, a, new Date()));
}

/** Tive um problema */
export async function reportAction(dealId: string, reason: string, details: string, dayId?: string): Promise<ActionResult> {
  const mine = await myDeal(dealId);
  if (!mine?.deal.storeId) return GONE;
  const day = text(dayId, 60);
  return answer(
    await openCase({ userId: mine.user.id, side: COURIER }, { target: "STORE", storeId: mine.deal.storeId, ...(day ? { dayId: day } : {}), reason: text(reason, 40), details: text(details) }, new Date()),
  );
}

/** Não quero esta loja: só ele fica sabendo */
export async function muteAction(dealId: string, on: boolean): Promise<ActionResult> {
  const mine = await myDeal(dealId);
  if (!mine?.deal.storeId || !mine.deal.profileId) return GONE;
  return answer(await setMute(COURIER, mine.deal.storeId, mine.deal.profileId, on === true));
}

/** Denunciar a vaga, da página do link */
export async function reportJobAction(code: string, reason: string, details: string): Promise<ActionResult> {
  const { user, profile } = await requireCourierUser(NEXT);
  const job = profile && (await db.courierJob.findFirst({ where: { code: text(code, 30), kind: { not: "INVITE" } }, select: { storeId: true } }));
  if (!job) return { ok: false, message: "Vaga não encontrada." };
  return answer(await openCase({ userId: user.id, side: COURIER }, { target: "JOB", storeId: job.storeId, reason: text(reason, 40), details: text(details) }, new Date()));
}

/* ---------- o dia ---------- */

async function onDay(dayId: string, run: (id: string, actor: days.Actor, now: Date) => Promise<Result>): Promise<ActionResult> {
  const { user, side, day } = await requireDayParty(text(dayId, 60), NEXT);
  if (side !== COURIER) return { ok: false, message: "Dia não encontrado." };
  return answer(await run(day.id, { userId: user.id, side }, new Date()));
}
const moment = (m: unknown): days.BikeMoment => (m === "BACK" ? "BACK" : "OUT");
/** "12" → 12; qualquer outra coisa vira NaN, e o serviço recusa */
const whole = (v: unknown) => (/^\d{1,6}$/.test(text(v, 20).trim()) ? Number(v) : Number.NaN);

export const goingAction = async (dayId: string, going: boolean) => onDay(dayId, (id, me, now) => days.sayGoing(id, me, going === true, now));
export const askReplaceAction = async (dayId: string) => onDay(dayId, days.askReplace);
export const arriveAction = async (dayId: string) => onDay(dayId, days.arrive);
export const endDayAction = async (dayId: string) => onDay(dayId, days.endDay);
export const receivedAction = async (dayId: string) => onDay(dayId, days.markReceived);
export const unpaidAction = async (dayId: string) => onDay(dayId, days.markUnpaid);
export const noShowAction = async (dayId: string, reply: "CAME" | "PROBLEM") => onDay(dayId, (id, me, now) => days.answerNoShow(id, me, reply, now));
export const agreeBikeAction = async (dayId: string, when: days.BikeMoment, seenAt: string) => onDay(dayId, (id, me, now) => days.agreeBike(id, me, moment(when), now, text(seenAt, 40)));
export const agreeSettlementAction = async (dayId: string, version: number) => onDay(dayId, (id, me, now) => days.agreeSettlement(id, me, { version: Number(version) }, now));
export const cancelDayAction = async (dayId: string, reason: string) => onDay(dayId, (id, me, now) => days.cancelDay(id, me, text(reason, 200), now));

export async function noteBikeAction(dayId: string, when: days.BikeMoment, _prev: ActionState, fd: FormData): Promise<ActionState> {
  return onDay(dayId, (id, me, now) => days.noteBike(id, me, moment(when), { km: whole(fd.get("km")), fuel: text(fd.get("fuel")), damage: text(fd.get("damage")) }, now));
}

export async function settleAction(dayId: string, version: number, _prev: ActionState, fd: FormData): Promise<ActionState> {
  return onDay(dayId, (id, me, now) =>
    days.sendSettlement(
      id, me,
      { deliveries: whole(fd.get("deliveries")), far: whole(fd.get("far") || "0"), extraCents: parseMoney(text(fd.get("extra"), 20)), extraNote: text(fd.get("extraNote")), inssCents: null, version: Number(version) },
      now,
    ),
  );
}

/** Antes de Desmarcar: fica registro? null = o dia já começou, e desmarcar encerra */
export async function cancelPreviewAction(dayId: string): Promise<{ kind: "FREE" | "LATE" } | { over: string } | null> {
  const { user, side, day } = await requireDayParty(text(dayId, 60), NEXT);
  const r = side === COURIER ? await days.cancelPreview(day.id, { userId: user.id, side }, new Date()) : null;
  return r && ("over" in r ? r : { kind: r.kind });
}
