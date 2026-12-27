"use server";

import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import * as cases from "@/lib/courier/cases";
import * as day from "@/lib/courier/day";
import * as deals from "@/lib/courier/deal";
import { busyIds } from "@/lib/courier/deal-view";
import { db } from "@/lib/db";
import { gateFail, requireCourierStore, requireDayDesk, requireDayParty, requireDealParty } from "@/lib/courier/gate";
import { askStoreEntry, confirmEmailCode, sendEmailCode } from "@/lib/courier/profile";
import { previewInvite, storeRiders, type InvitePreview, type RiderCard } from "@/lib/courier/queries-store";
import { saveReview } from "@/lib/courier/reviews";
import type { ItemKey, Result } from "@/lib/courier/types";
import { parseMoney } from "@/lib/format";
import { revalidatePath } from "@/lib/public-cache";
import { clientIp } from "@/lib/rate-limit";
import { checked, formToObject, type ActionResult, type ActionState } from "@/components/painel/action-state";

/**
 * Botões das telas da loja na rede de motoboys. Aqui só entra a sessão e a porta certa (gate.ts); a regra é do serviço.
 * - contratar: requireCourierStore (rede ligada, loja liberada);
 * - o que já foi fechado: requireDealParty e requireDayParty, com a rede ligada ou não;
 * - conferir na porta: requireDayDesk, dono ou atendente.
 */

const HOME = "/painel/motoboys";

function refresh(door = false) {
  revalidatePath(HOME, "layout");
  if (!door) return;
  // quem foi conferido entra em "Quem leva", no quadro do dono e no da equipe
  revalidatePath("/painel/pedidos");
  revalidatePath("/equipe", "layout");
}

/** Só o que a tela usa. `stale`: o que estava na tela mudou, e ela já está sendo atualizada */
function reply(r: Result<object>, data?: ActionResult["data"]): ActionResult {
  if (r.ok) return { ok: true, message: r.message, ...(data && { data }) };
  return { ok: false, message: r.message, errors: r.errors, ...(r.code === "STALE" && { data: { stale: true } }) };
}

/** o formulário da vaga, com os dias marcados numa lista */
const jobInput = (fd: FormData) => ({ ...formToObject(fd), days: fd.getAll("days").map(String) });

/** `readAgoMs`: há quanto tempo a pessoa marcou "Li o contrato". A hora sai do relógio daqui, não do celular */
type SignInput = { read: boolean; readAgoMs: number };
async function signOf(userId: string, s: SignInput, now: Date): Promise<deals.Sign> {
  const h = await headers();
  const ago = Number.isFinite(s?.readAgoMs) ? Math.max(0, s.readAgoMs) : 0;
  return { userId, read: (s?.read === true) as true, readAt: new Date(now.getTime() - ago), evidence: { ip: await clientIp(h), userAgent: h.get("user-agent") ?? "" } };
}

/* ---------- entrada na rede ---------- */

export async function askEntryAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user, store } = await requireMerchant();
  const f = formToObject(fd);
  const r = await askStoreEntry(store.id, user.id, { signerName: f.signerName, signerCpf: f.signerCpf, terms: checked(fd, "terms") });
  if (r.ok) refresh();
  return reply(r);
}

export async function sendCodeAction(): Promise<ActionResult> {
  const { user } = await requireMerchant();
  return reply(await sendEmailCode(user.id));
}

export async function confirmCodeAction(_: ActionState, fd: FormData): Promise<ActionState> {
  const { user } = await requireMerchant();
  const r = await confirmEmailCode(user.id, String(fd.get("code") ?? ""));
  if (r.ok) refresh();
  return reply(r);
}

/* ---------- vaga e convite ---------- */

export async function publishAction(idemKey: string, _: ActionState, fd: FormData): Promise<ActionState> {
  try {
    const { store } = await requireCourierStore();
    const r = await deals.publishJob(store.id, jobInput(fd), idemKey, new Date());
    if (!r.ok) return reply(r);
    refresh();
    return reply(r, { jobId: r.jobId });
  } catch (e) {
    return gateFail(e);
  }
}

export async function closeJobAction(jobId: string): Promise<ActionResult> {
  const { store } = await requireMerchant();
  const r = await deals.closeJob(store.id, jobId, new Date());
  refresh();
  return reply(r.ok ? { ok: true, message: "Vaga encerrada." } : r);
}

/** O contrato que a loja vai assinar ao convidar. Não grava nada */
export async function previewInviteAction(profileId: string, fd: FormData): Promise<{ ok: true; preview: InvitePreview } | (ActionResult & { ok: false })> {
  try {
    const { store } = await requireCourierStore();
    const r = await previewInvite(store.id, String(profileId), jobInput(fd), new Date());
    if (!r.ok) return { ...reply(r), ok: false };
    const { terms, summary, example, contract, courierName, missing, missingText } = r;
    return { ok: true, preview: { terms, summary, example, contract, courierName, missing, missingText } };
  } catch (e) {
    return gateFail(e);
  }
}

export async function sendInviteAction(i: { profileId: string; missingAck: ItemKey[]; idemKey: string } & SignInput, fd: FormData): Promise<ActionResult> {
  try {
    const { user, store } = await requireCourierStore();
    const now = new Date();
    const r = await deals.sendInvite(store.id, i.profileId, { ...jobInput(fd), missingAck: i.missingAck }, await signOf(user.id, i, now), i.idemKey, now);
    refresh();
    return r.ok ? reply({ ok: true, message: r.message ?? "Convite enviado." }, { dealId: r.dealId }) : reply(r);
  } catch (e) {
    return gateFail(e);
  }
}

/* ---------- proposta e contrato ---------- */

/** Dono da loja deste combinado; o motoboy usa as telas dele */
async function shopDeal(dealId: string) {
  const p = await requireDealParty(String(dealId), HOME);
  if (p.side !== "STORE") notFound();
  return p;
}

/** Fecha com um candidato, aceita o outro valor, confirma de novo ou assina o convite do substituto */
export async function signDealAction(i: { dealId: string; version: number; termsHash: string; missingAck: ItemKey[] } & SignInput): Promise<ActionResult> {
  const { user, deal } = await shopDeal(i.dealId);
  const now = new Date();
  const r = await deals.acceptDeal({ dealId: deal.id, side: "STORE", version: i.version, termsHash: i.termsHash, missingAck: i.missingAck }, await signOf(user.id, i, now), now);
  refresh();
  return r.ok ? reply({ ok: true, message: r.message ?? (r.closed ? "Contrato fechado." : `Convite enviado. Falta ${deal.courierName} responder.`) }, { closed: r.closed }) : reply(r);
}

async function onDeal(dealId: string, run: typeof deals.undoDeal, done: string): Promise<ActionResult> {
  const { deal } = await shopDeal(dealId);
  const r = await run(deal.id, "STORE", new Date());
  refresh(true);
  return reply(r.ok ? { ok: true, message: r.message ?? done } : r);
}
export async function undoAction(dealId: string): Promise<ActionResult> {
  return onDeal(dealId, deals.undoDeal, "Combinado desfeito.");
}
export async function withdrawAction(dealId: string): Promise<ActionResult> {
  return onDeal(dealId, deals.withdrawDeal, "Convite retirado.");
}
export async function declineAction(dealId: string): Promise<ActionResult> {
  return onDeal(dealId, deals.declineDeal, "Proposta recusada.");
}

export async function reviewAction(dealId: string, i: { asAgreed: boolean; goodWork: boolean; again: boolean }): Promise<ActionResult> {
  const { deal } = await shopDeal(dealId);
  const r = await saveReview(deal.id, "STORE", i, new Date());
  refresh();
  return reply(r.ok ? { ok: true, message: r.message ?? "Obrigado. Sua resposta foi guardada." } : r);
}

/* ---------- porta: dono e atendente ---------- */

export async function doorAction(dayId: string, i: { same: boolean; vio: boolean }): Promise<ActionResult> {
  const { user, day: d } = await requireDayDesk(String(dayId), HOME);
  const r = await day.checkDoor(d.id, { userId: user.id, side: "STORE" }, { same: i?.same === true, vio: i?.vio === true }, new Date());
  refresh(true);
  return reply(r);
}

/* ---------- o dia ---------- */

/** Dono da loja deste dia. Atendente, outra loja e o próprio motoboy recebem "não encontrado" */
async function shopDay(dayId: string) {
  const p = await requireDayParty(String(dayId), HOME);
  if (p.side !== "STORE") notFound();
  return { ...p, actor: { userId: p.user.id, side: "STORE" } satisfies day.Actor };
}
async function onDay(dayId: string, run: (id: string, actor: day.Actor, now: Date) => Promise<Result<object>>, door = false): Promise<ActionResult> {
  const { day: d, actor } = await shopDay(dayId);
  const r = await run(d.id, actor, new Date());
  // recusado também atualiza: em geral é o outro lado que acabou de mexer
  refresh(door);
  return reply(r);
}

/** "Voltar o dia" e "Ele trabalhou": as duas voltas do dono (can.reopen e can.worked) */
export async function reopenDayAction(dayId: string): Promise<ActionResult> {
  return onDay(dayId, (id, actor, now) => day.checkDoor(id, actor, { same: true, vio: false }, now), true);
}
export async function endDayAction(dayId: string): Promise<ActionResult> {
  return onDay(dayId, day.endDay, true);
}
export async function noShowAction(dayId: string): Promise<ActionResult> {
  return onDay(dayId, day.markNoShow);
}

export async function noteBikeAction(dayId: string, moment: day.BikeMoment, i: { km: string; fuel: string; damage: string }): Promise<ActionResult> {
  const km = String(i.km ?? "").replace(/\D/g, "");
  return onDay(dayId, (id, actor, now) => day.noteBike(id, actor, moment === "BACK" ? "BACK" : "OUT", { km: km ? Number(km) : Number.NaN, fuel: i.fuel, damage: i.damage }, now));
}
export async function agreeBikeAction(dayId: string, moment: day.BikeMoment, seenAt: string): Promise<ActionResult> {
  return onDay(dayId, (id, actor, now) => day.agreeBike(id, actor, moment === "BACK" ? "BACK" : "OUT", now, String(seenAt)));
}

/** `extra` e `inss` são o texto digitado ("5,50"); vazio = sem extra e sem desconto */
export async function settleAction(dayId: string, i: { deliveries: number; far: number; extra: string; extraNote: string; inss: string; version: number }): Promise<ActionResult> {
  const { day: d, actor } = await shopDay(dayId);
  const extraCents = parseMoney(i.extra), inss = String(i.inss ?? "").trim() ? parseMoney(i.inss) : null;
  const bad = (field: string): ActionResult => ({ ok: false, message: "Valor inválido. Use o formato 12,50.", errors: { [field]: ["Valor inválido. Use o formato 12,50."] } });
  if (Number.isNaN(extraCents)) return bad("extra");
  if (Number.isNaN(inss)) return bad("inss");
  const r = await day.sendSettlement(d.id, actor, { deliveries: i.deliveries, far: i.far, extraCents, extraNote: i.extraNote, inssCents: inss, version: i.version }, new Date());
  refresh();
  return reply(r);
}
export async function agreeAction(dayId: string, version: number): Promise<ActionResult> {
  return onDay(dayId, (id, actor, now) => day.agreeSettlement(id, actor, { version }, now));
}
export async function paidAction(dayId: string): Promise<ActionResult> {
  return onDay(dayId, day.markPaid);
}
export async function answerUnpaidAction(dayId: string, reply: "PAID" | "DISAGREE"): Promise<ActionResult> {
  return onDay(dayId, (id, actor, now) => day.answerUnpaid(id, actor, reply, now));
}

/** Quanto a loja paga se desmarcar ou trocar agora. null = o dia já foi conferido: ele é encerrado, não desmarcado */
export async function cancelPreviewAction(dayId: string): Promise<Awaited<ReturnType<typeof day.cancelPreview>>> {
  const { day: d, actor } = await shopDay(dayId);
  return day.cancelPreview(d.id, actor, new Date());
}
export async function cancelAction(dayId: string, reason: string): Promise<ActionResult> {
  return onDay(dayId, (id, actor, now) => day.cancelDay(id, actor, reason, now), true);
}

export type SubstituteOption = Pick<RiderCard, "id" | "name" | "photo" | "city" | "missingText" | "worked">;
/** Quem pode ir no lugar, e o que a troca custa. Se ele pediu para mandar outro, trocar não custa nada */
export async function replaceOptionsAction(dayId: string): Promise<{ message: string | null; fee: number | null; riders: SubstituteOption[]; /** este dia já acabou: não há o que trocar */ over?: string }> {
  const { day: d, actor } = await shopDay(dayId);
  const now = new Date();
  const [asked, preview, list] = await Promise.all([day.replaceAskedAt(db, [d.dealId]), day.cancelPreview(d.id, actor, now), storeRiders(d.deal.store!.id, now)]);
  if (preview && "over" in preview) return { message: null, fee: null, riders: [], over: preview.over };
  const ownBike = (d.deal.terms as { bike?: string }).bike === "COURIER";
  const listed = list.groups.flatMap((g) => g.riders).filter((r) => r.id !== d.profileId && (r.hasBike || !ownBike));
  // quem já tem trabalho nesse horário não aparece: o convite seria recusado
  const busy = await busyIds(db, listed.map((r) => r.id), [{ start: d.startsAt.toISOString(), end: d.endsAt.toISOString() }]);
  const riders = listed.filter((r) => !busy.has(r.id));
  return { message: list.message, fee: asked.has(d.id) ? null : (preview?.feeCents ?? null), riders: riders.map(({ id, name, photo, city, missingText, worked }) => ({ id, name, photo, city, missingText, worked })) };
}
export async function replaceAction(dayId: string, profileId: string): Promise<ActionResult> {
  const { day: d, actor } = await shopDay(dayId);
  const r = await day.replaceDay(d.id, actor, profileId, new Date());
  refresh();
  return r.ok ? reply(r, { dealId: r.dealId }) : reply(r);
}

/* ---------- não chamar mais, denúncia, defesa ---------- */

export async function muteAction(profileId: string, on: boolean): Promise<ActionResult> {
  const { store } = await requireMerchant();
  const r = await cases.setMute("STORE", store.id, profileId, on === true);
  refresh();
  return reply(r);
}

export async function reportAction(on: { profileId: string; dayId: string | null }, _: ActionState, fd: FormData): Promise<ActionState> {
  const { user, store } = await requireMerchant();
  const r = await cases.openCase(
    { userId: user.id, side: "STORE" },
    { target: "COURIER", profileId: on.profileId, storeId: store.id, dayId: on.dayId ?? undefined, reason: String(fd.get("reason") ?? ""), details: String(fd.get("details") ?? "") },
    new Date(),
  );
  refresh();
  return reply(r.ok ? { ok: true, message: r.message ?? "Recebemos. Uma pessoa do Vitraa vai olhar." } : r);
}

/** O lado da loja num relato contra ela, ou o pedido para rever a decisão (`caseId` null) */
export async function defenseAction(caseId: string | null, _: ActionState, fd: FormData): Promise<ActionState> {
  const { user } = await requireMerchant();
  const text = String(fd.get("text") ?? "");
  const r = caseId ? await cases.sendDefense(caseId, user.id, text, new Date()) : await cases.askReview({ userId: user.id, side: "STORE" }, text, new Date());
  refresh();
  return reply(r);
}
