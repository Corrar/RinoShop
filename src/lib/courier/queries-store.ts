import "server-only";
import { createHash } from "node:crypto";
import type { CourierProfile, Prisma } from "@prisma/client";
import { dayEnd, localDayKey } from "@/lib/dates";
import { plainText } from "@/lib/accents";
import { db } from "@/lib/db";
import { centsToInput } from "@/lib/format";
import { rateLimit } from "@/lib/rate-limit";
import { servedCityByName, servedCityBySlug } from "@/lib/served-cities";
import { siteUrl } from "@/lib/site";
import { activeStaff } from "@/lib/store-team";
import { storeZone, ZONE_UTC_HOURS } from "@/lib/store-zone";
import { MODEL_VERSION } from "./contract";
import { DOOR_BEFORE_H } from "./day";
import { pairNotice, readForm } from "./deal";
import {
  alsoServes, cameBack, CONTRACT_ROW, contractData, contractView, DEAL_VIEW, dayViews, dealView, draftContract, fail, fullStarts, isBusy, isClosed, itemViews, jobOpen, jobUntil, missingFor, nameOf, NO_CONTRACT,
  pairProblem, reviewView, safeTerms, takenPlaces, termsView, type ContractView, type DayView, type DealView, type ItemView, type ReviewView, type TermsView,
} from "./deal-view";
import { confirmedBy, network, sameWorld, storeCanHire } from "./gate";
import { photosFor } from "./photo";
import { SEALED } from "./profile";
import { courierRecord, type CourierRecord } from "./reviews";
import { listedNow } from "./away-text";
import { courierView, reais, termsSummary, whenText } from "./rules";
import { open } from "./secret";
import { jobTermsFrom, parseDealTerms, toDealTerms } from "./terms";
import type { DealTerms, ItemKey, JobTerms, Mode, Result } from "./types";

/**
 * Leituras das telas da loja (/painel/motoboys e a faixa de /equipe): uma função por tela, devolvendo objeto simples, com datas em texto ISO e
 * sem nenhum campo cifrado. Quem chama já conferiu de quem é a sessão. Nunca saem daqui: nascimento, documento e
 * referência do motoboy. WhatsApp e placa, só com contrato fechado; chave Pix, só com valor a pagar.
 * O que já foi fechado continua abrindo com a rede desligada e com a loja pausada.
 */

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/* ---------- entrada ---------- */

/** Mostrar "Motoboys" no menu? Rede ligada na cidade da loja, ou algum contrato já fechado */
export async function courierMenu(storeId: string, s: { city: string; state: string }): Promise<boolean> {
  const net = await network();
  const city = servedCityByName(s.city, s.state);
  if (net.mode === "ON" && city && net.cities.includes(city.slug)) return true;
  return (await db.courierDeal.count({ where: { storeId, acceptedAt: { not: null } } })) > 0;
}

/** NONE: ainda não pediu. ASKED: esperando o dono do Vitraa. `message`: por que não pode contratar agora; null = pode */
export type StoreEntryView = { mode: Mode; state: "NONE" | "ASKED" | "ALLOWED"; canHire: boolean; message: string | null; emailConfirmed: boolean; signerName: string };
export async function storeEntry(storeId: string, now: Date): Promise<StoreEntryView> {
  const [net, can, s] = await Promise.all([
    network(),
    storeCanHire(storeId, now),
    db.store.findUnique({ where: { id: storeId }, select: { ownerId: true, owner: { select: { name: true } }, courierEntry: { select: { allowedAt: true, signerName: true } } } }),
  ]);
  const e = s?.courierEntry;
  return {
    mode: net.mode, state: !e ? "NONE" : e.allowedAt ? "ALLOWED" : "ASKED", canHire: can.ok, message: can.ok ? null : can.message, emailConfirmed: s ? (await confirmedBy(s.ownerId)) !== null : false,
    signerName: e?.signerName ?? s?.owner.name ?? "",
  };
}

/* ---------- motoboys ---------- */

/** Cartão da seção 6. `record.reviewed` 0 = "Novo na rede" */
export type RiderCard = {
  id: string; name: string; photo: string | null; city: string; alsoServes: string[]; checkedAt: string | null; cnhExpires: string | null;
  hasBike: boolean; hasBag: boolean; dailyFrom: number | null; deliveryFrom: number | null; record: CourierRecord; items: ItemView[]; missing: ItemKey[]; missingText: string;
  /** os dias e horários que a pessoa marcou (lib/courier/week.ts); vazio = não marcou */
  week: string[];
  /** só se tem; o número, no contrato */
  mei: boolean;
  /** já trabalhou com esta loja */
  worked: boolean;
};

async function cards(profiles: CourierProfile[], storeId: string, now: Date): Promise<Map<string, RiderCard>> {
  const ids = profiles.map((p) => p.id);
  if (!ids.length) return new Map();
  const [photos, records, worked] = await Promise.all([
    photosFor(storeId, ids, now),
    courierRecord(ids, now),
    db.courierDay.findMany({ where: { profileId: { in: ids }, doorOkAt: { not: null }, cancelledAt: null, deal: { storeId } }, distinct: ["profileId"], select: { profileId: true } }),
  ]);
  const known = new Set(worked.map((d) => d.profileId));
  return new Map(
    profiles.map((p) => [
      p.id,
      {
        id: p.id, name: nameOf(p), photo: photos.get(p.id) ?? null, city: servedCityBySlug(p.citySlug)?.name ?? "", alsoServes: alsoServes(p), checkedAt: p.checkedAt?.toISOString() ?? null,
        cnhExpires: p.cnhExpires?.toISOString().slice(0, 10) ?? null, hasBike: p.hasBike, hasBag: p.hasBag, dailyFrom: p.dailyFrom, deliveryFrom: p.deliveryFrom, record: records.get(p.id)!,
        items: itemViews(p), mei: Boolean(p.meiCnpj), week: p.week, ...missingFor(p, "ANY"), worked: known.has(p.id),
      },
    ]),
  );
}

const STORE_CITY = { id: true, ownerId: true, isTest: true, city: true, state: true } satisfies Prisma.StoreSelect;
/** pausa e folga com data acabam sozinhas: a pessoa volta para a lista nessa hora */
const inListWhere = (now: Date): Prisma.CourierProfileWhereInput => ({ available: true, AND: [{ OR: [{ awayUntil: null }, { awayUntil: { lte: now } }] }, { OR: [{ status: "APPROVED" }, { status: "PAUSED", statusUntil: { lte: now } }] }] });

/** `groups`: a ordem da tela. `message`: por que a lista não abre agora (loja sem liberação, pausada, com trava) */
export type RidersView = { city: string; message: string | null; groups: { key: "WORKED" | "CITY" | "ALSO"; riders: RiderCard[] }[] };

/**
 * Quem já trabalhou com a loja; os da cidade; os que também atendem. Dentro de cada grupo a ordem é sorteada e muda
 * todo dia: nenhum número de entregas, nota ou falta muda a posição de ninguém.
 */
export async function storeRiders(storeId: string, now: Date): Promise<RidersView> {
  const [store, can] = await Promise.all([db.store.findUnique({ where: { id: storeId }, select: STORE_CITY }), storeCanHire(storeId, now)]);
  const city = store && servedCityByName(store.city, store.state);
  if (!store || !city || !can.ok) return { city: store?.city ?? "", message: can.ok ? "A rede de motoboys ainda não abriu na sua cidade." : can.message, groups: [] };
  const rows = await db.courierProfile.findMany({
    where: {
      AND: [inListWhere(now), { OR: [{ citySlug: city.slug }, { alsoCities: { has: city.slug } }] }],
      isTest: store.isTest, userId: { not: store.ownerId }, mutes: { none: { storeId } },
      user: { active: true, staffOf: { none: { storeId, role: "ATTENDANT", ...activeStaff(now) } } },
    },
    take: 500,
  });
  const riders = rows.filter((p) => courierView(p, now).canAccept);
  const byId = await cards(riders, storeId, now);
  const today = localDayKey(now, storeZone(store.state));
  const draw = (id: string) => createHash("sha256").update(`${id}:${today}`).digest("hex");
  const sorted = riders.map((p) => ({ p, card: byId.get(p.id)!, at: draw(p.id) })).sort((a, b) => a.at.localeCompare(b.at));
  const groups: RidersView["groups"] = [
    { key: "WORKED", riders: sorted.filter((x) => x.card.worked).map((x) => x.card) },
    { key: "CITY", riders: sorted.filter((x) => !x.card.worked && x.p.citySlug === city.slug).map((x) => x.card) },
    { key: "ALSO", riders: sorted.filter((x) => !x.card.worked && x.p.citySlug !== city.slug).map((x) => x.card) },
  ];
  return { city: city.name, message: null, groups: groups.filter((g) => g.riders.length) };
}

const PROFILES_PER_HOUR = 30;
/** `muted`: a loja marcou "Não chamar mais". `invite`: por que não dá para convidar agora; null = dá */
export type RiderPage = RiderCard & { muted: boolean; invite: string | null };
/** Conta no limite de 30 perfis por hora: chamar uma vez por abertura da tela, não na atualização automática */
export async function riderCard(storeId: string, profileId: string, now: Date): Promise<Result<{ rider: RiderPage }>> {
  const gone = fail("Motoboy não encontrado.", "NOT_FOUND");
  const can = await storeCanHire(storeId, now);
  if (!can.ok) return can;
  const limit = await rateLimit(`courier-cards:${storeId}`, PROFILES_PER_HOUR, 3600);
  if (!limit.ok) return fail(`Você já abriu ${PROFILES_PER_HOUR} perfis nesta hora. Tente de novo mais tarde.`, "LIMIT");
  const [store, p] = await Promise.all([
    db.store.findUnique({ where: { id: storeId }, select: STORE_CITY }),
    db.courierProfile.findUnique({ where: { id: profileId }, include: { mutes: { where: { storeId }, select: { by: true } } } }),
  ]);
  if (!store || !p || !sameWorld(store.isTest, p.isTest)) return gone;
  const view = courierView(p, now);
  // quem não quer esta loja some para ela; quem saiu da rede ou ainda não entrou não tem perfil
  if (p.mutes.some((m) => m.by === "COURIER") || !(view.canAccept || view.key === "CNH_EXPIRED")) return gone;
  const card = (await cards([p], storeId, now)).get(p.id)!;
  const muted = p.mutes.some((m) => m.by === "STORE");
  const city = servedCityByName(store.city, store.state);
  const invite = muted
    ? `Você marcou para não chamar mais ${card.name}.`
    : !view.canAccept
      ? `A CNH de ${card.name} venceu.`
      : !listedNow(p, now)
        ? `${card.name} não está disponível agora.`
        : city && (p.citySlug === city.slug || p.alsoCities.includes(city.slug))
          ? null
          : `${card.name} não atende ${store.city}.`;
  return { ok: true, rider: { ...card, muted, invite } };
}

/* ---------- formulário ---------- */

/** Valores do formulário (jobFormSchema) sem os dias. Dinheiro como texto digitado; caixa marcada = "on" */
export type FormValues = Record<string, string>;
/** `form`: "Repetir o último" (null = primeira vez, campos vazios). `storeBike`: a moto da loja, lembrada da última vez */
export type LastForm = { form: FormValues | null; storeBike: FormValues | null };

const hhmm = (iso: string, tz: JobTerms["tz"]) => new Date(Date.parse(iso) - ZONE_UTC_HOURS[tz] * HOUR).toISOString().slice(11, 16);
/** o formulário não tem "conferido": a loja só declara */
const said = (s: string) => (s === "CHECKED" ? "DECLARED" : s);
const bikeValues = (b: NonNullable<JobTerms["storeBike"]>): FormValues => ({
  storeModel: b.model, storePlate: b.plate, storeDocOk: b.docOk, storeRedPlate: said(b.redPlate), storeInspection: said(b.inspection), storeInsurance: b.insurance,
});

export async function lastJobForm(storeId: string): Promise<LastForm> {
  const jobs = await db.courierJob.findMany({ where: { storeId }, orderBy: { createdAt: "desc" }, take: 30, select: { terms: true, slots: true } });
  const list = jobs.flatMap((j) => {
    const t = safeTerms(j.terms);
    return t ? [{ t, slots: j.slots }] : [];
  });
  const bike = list.find((x) => x.t.storeBike)?.t.storeBike;
  const storeBike = bike ? bikeValues(bike) : null;
  if (!list.length) return { form: null, storeBike };
  const { t, slots } = list[0];
  const box = (name: string, on: boolean): FormValues => (on ? { [name]: "on" } : {});
  return {
    storeBike,
    form: {
      from: hhmm(t.days[0].start, t.tz), to: hhmm(t.days[0].end, t.tz), slots: String(slots), pay: t.pay, daily: centsToInput(t.dailyCents), per: centsToInput(t.perCents), far: centsToInput(t.farCents),
      min: centsToInput(t.minCents), bike: t.bike, fuel: t.bike === "STORE" ? "COURIER" : t.fuel, fuelHelp: centsToInput(t.fuelCents), payWhen: t.payWhen, area: t.area, late: centsToInput(t.lateCents),
      cashMax: centsToInput(t.cashMaxCents), note: t.note, ...box("needsBag", t.needsBag), ...box("cardMachine", t.cardMachine), ...box("cash", t.cash), ...box("snack", t.snack), ...(t.storeBike && bikeValues(t.storeBike)),
    },
  };
}

export type InvitePreview = TermsView & { contract: ContractView; courierName: string; missing: ItemKey[]; missingText: string };
/** O contrato que a loja assina ao mandar o convite, com os dados do motoboy encobertos. Não grava nada; `missing` volta em `missingAck` */
export async function previewInvite(storeId: string, profileId: string, input: unknown, now: Date): Promise<Result<InvitePreview>> {
  const read = readForm(input);
  if (!read.ok) return read;
  const { bike } = read.form;
  if (bike === "ANY") return { ...fail("No convite, escolha de quem é a moto."), errors: { bike: ["Escolha de quem é a moto."] } };
  const can = await storeCanHire(storeId, now);
  if (!can.ok) return can;
  const [store, profile] = await Promise.all([
    db.store.findUniqueOrThrow({ where: { id: storeId }, include: { courierEntry: true } }),
    db.courierProfile.findUnique({ where: { id: profileId } }),
  ]);
  if (!profile) return fail("Motoboy não encontrado.", "NOT_FOUND");
  const made = jobTermsFrom(read.form, store, now);
  if (!made.ok) return made;
  const terms = toDealTerms(made.terms, bike);
  const problem = await pairProblem(db, { store, profile, terms, side: "STORE", now });
  if (problem) return problem;
  if (await isBusy(db, profileId, terms.days)) return fail(`${nameOf(profile)} não está mais livre nesse horário.`, "BUSY");
  const contract = draftContract(contractData({ number: 0, terms, store, entry: store.courierEntry!, profile, storeAt: null, courierAt: null, hideFrom: "STORE" }), MODEL_VERSION);
  return contract ? { ok: true, ...termsView(terms, false), contract, courierName: nameOf(profile), ...missingFor(profile, terms.bike) } : fail(NO_CONTRACT);
}

/* ---------- vagas ---------- */

export type StoreJobCard = TermsView & {
  id: string; code: string; kind: "OPEN" | "URGENT"; slots: number; createdAt: string; until: string; state: "OPEN" | "FULL" | "ENDED";
  /** propostas esperando a loja */
  candidates: number;
  /** contratos em cada dia da vaga, de `slots` */
  places: { start: string; end: string; when: string; taken: number }[];
};
/** `invites`: convites em pé: esperando o motoboy, com outro valor, ou de substituto (sem vaga) esperando a loja assinar */
export type StoreJobs = { open: StoreJobCard[]; invites: (DealView & { profileId: string | null })[]; ended: StoreJobCard[] };

const JOB = { deals: { where: { status: "PROPOSED" }, select: { waitingFor: true, expiresAt: true } } } satisfies Prisma.CourierJobInclude;
type JobRow = Prisma.CourierJobGetPayload<{ include: typeof JOB }>;
function jobCard(j: JobRow, taken: Map<string, number>, now: Date): StoreJobCard | null {
  const t = safeTerms(j.terms);
  if (!t) return null;
  return {
    ...termsView(t, false), id: j.id, code: j.code, kind: j.kind as "OPEN" | "URGENT", slots: j.slots, createdAt: j.createdAt.toISOString(), until: jobUntil(j).toISOString(),
    state: fullStarts(t.days, j.slots, taken).size === t.days.length ? "FULL" : jobOpen(j, now) ? "OPEN" : "ENDED",
    candidates: j.deals.filter((d) => d.waitingFor === "STORE" && d.expiresAt > now).length, places: t.days.map((d) => ({ ...d, when: whenText([d], t.tz), taken: taken.get(d.start) ?? 0 })),
  };
}

export async function storeJobs(storeId: string, now: Date): Promise<StoreJobs> {
  const [jobs, invites] = await Promise.all([
    db.courierJob.findMany({ where: { storeId, kind: { not: "INVITE" } }, orderBy: { createdAt: "desc" }, take: 60, include: JOB }),
    db.courierDeal.findMany({ where: { storeId, status: "PROPOSED", expiresAt: { gt: now }, OR: [{ jobId: null }, { job: { kind: "INVITE" } }] }, orderBy: { expiresAt: "asc" }, ...DEAL_VIEW }),
  ]);
  const taken = await takenPlaces(db, jobs.map((j) => j.id));
  const list = jobs.flatMap((j) => jobCard(j, taken.get(j.id)!, now) ?? []);
  return {
    // vaga vencida com candidato que ainda espera resposta continua à vista
    open: list.filter((j) => j.state === "OPEN" || (j.state === "ENDED" && j.candidates > 0)),
    invites: invites.flatMap((d) => {
      const v = dealView(d, "STORE", now);
      return v ? [{ ...v, profileId: d.profileId }] : [];
    }),
    ended: list.filter((j) => j.state !== "OPEN" && !(j.state === "ENDED" && j.candidates > 0)).slice(0, 10),
  };
}

export type Candidate = DealView & {
  rider: RiderCard;
  /** o que falta com a moto deste combinado: volta em `missingAck` no acceptDeal */
  missing: ItemKey[]; missingText: string;
  /** "R$ 7 por entrega", quando ele propôs outro valor */
  otherValue: string | null;
  /** por que não dá para escolher agora; null = dá */
  problem: string | null;
};
export type StoreJobPage = {
  job: StoreJobCard; candidates: Candidate[]; chosen: DealView[];
  /** mensagem pronta para o grupo do WhatsApp */
  groupText: string;
  /** "Chamar agora" há 10 minutos sem ninguém */
  quiet: boolean;
  /** já tinham se candidatado e precisam aceitar de novo, porque um dado do cadastro foi corrigido */
  back: { id: string; name: string }[];
};
const QUIET_MS = 10 * MIN;

/** null = não é desta loja, ou é convite */
export async function storeJobView(storeId: string, jobId: string, now: Date): Promise<StoreJobPage | null> {
  const j = await db.courierJob.findFirst({ where: { id: jobId, storeId, kind: { not: "INVITE" } }, include: { ...JOB, store: { select: { ...STORE_CITY, name: true } } } });
  const taken = j && (await takenPlaces(db, [j.id])).get(j.id)!;
  const job = j && jobCard(j, taken!, now);
  if (!j || !job) return null;
  const rows = await db.courierDeal.findMany({ where: { jobId, status: { in: ["PROPOSED", "ACCEPTED", "DONE"] } }, orderBy: { createdAt: "asc" }, omit: DEAL_VIEW.omit, include: { ...DEAL_VIEW.include, profile: true } });
  const waiting = rows.filter((d) => d.status === "PROPOSED" && d.waitingFor === "STORE" && d.expiresAt > now);
  const byId = await cards(waiting.flatMap((d) => d.profile ?? []), storeId, now);
  const full = fullStarts(job.terms.days, j.slots, taken!);
  const candidates = await Promise.all(
    waiting.map(async ({ profile, ...d }): Promise<Candidate | null> => {
      const v = dealView(d, "STORE", now);
      if (!v || !profile) return null;
      const terms = { ...v.terms, bike: v.terms.bike as "COURIER" | "STORE" };
      const problem =
        (await pairProblem(db, { store: j.store, profile, terms, side: "STORE", now }))?.message ??
        (terms.days.some((x) => full.has(x.start)) ? "Esta vaga já foi preenchida nesse dia." : (await isBusy(db, profile.id, terms.days)) ? `${nameOf(profile)} não está mais livre nesse horário.` : null);
      return { ...v, rider: byId.get(profile.id)!, ...missingFor(profile, terms.bike), otherValue: v.countered ? otherValue(job.terms, terms) : null, problem };
    }),
  );
  return {
    job,
    // quem já trabalhou com a loja, depois a ordem de chegada (o sort não mexe em empates)
    candidates: candidates.filter((c) => c !== null).sort((a, b) => Number(b.rider.worked) - Number(a.rider.worked)),
    chosen: rows.filter((d) => isClosed(d.status)).flatMap((d) => dealView(d, "STORE", now) ?? []),
    groupText: groupText(j.store, j.code, job.terms),
    quiet: j.kind === "URGENT" && job.state === "OPEN" && !rows.length && now.getTime() - j.createdAt.getTime() >= QUIET_MS,
    // em vaga aberta quem se candidata já assina: só espera por ele a proposta que voltou
    back: rows.filter((d) => d.status === "PROPOSED" && d.waitingFor === "COURIER" && d.expiresAt > now).map((d) => ({ id: d.id, name: d.courierName })),
  };
}

/** Só o que ele mudou: "R$ 90 a diária + R$ 7 por entrega" */
function otherValue(job: JobTerms, t: JobTerms): string {
  return [t.dailyCents !== job.dailyCents && `${reais(t.dailyCents ?? 0)} a diária`, t.perCents !== job.perCents && `${reais(t.perCents ?? 0)} por entrega`].filter(Boolean).join(" + ");
}

/** Mensagem do grupo (seção 8.3). Sem telefone: quem quer se candidata pelo link */
export function groupText(store: { name: string; city: string }, code: string, t: JobTerms): string {
  const s = termsSummary(t);
  const bike = t.bike === "COURIER" ? "Moto própria" : t.bike === "STORE" ? "Moto da loja" : "Moto própria ou da loja";
  // com as duas opções, a gasolina por conta dele é só da moto dele
  const fuel = `gasolina ${t.bike === "ANY" ? "da moto própria " : ""}${s.fuel.replace("por conta do motoboy", "por sua conta")}`;
  return [`Vaga para motoboy em ${store.city}`, `${store.name} · ${s.when}`, s.pay, `${bike}, ${fuel}. Pagamento ${s.payWhen}.`, `Para se candidatar: ${siteUrl()}/m/${code}`].join("\n");
}

/* ---------- hoje ---------- */

export type StoreDay = DayView & { dealId: string; terms: DealTerms; profileId: string | null; courierName: string; photo: string | null; phone: string | null };
/** pending: dias que já passaram e ainda pedem acerto, pagamento ou resposta. next: os próximos dias marcados */
export type StoreToday = { today: StoreDay[]; pending: StoreDay[]; next: StoreDay[] };

export async function storeToday(storeId: string, now: Date): Promise<StoreToday> {
  const rows = await db.courierDay.findMany({
    // queixa de pagamento em pé vem de qualquer data: ela trava novos contratos, e a loja precisa achar o dia para responder
    where: { deal: { storeId }, OR: [{ startsAt: { gt: new Date(now.getTime() - 45 * DAY) } }, { unpaidAt: { not: null }, receivedAt: null }] },
    orderBy: { startsAt: "asc" },
    take: 500,
    include: { deal: { select: { id: true, terms: true, courierName: true, store: { select: { state: true } } } }, profile: { select: { phone: true } } },
  });
  const [views, photos] = await Promise.all([dayViews(rows, "STORE", now), photosFor(storeId, rows.map((d) => d.profileId), now)]);
  const byId = new Map(views.map((v) => [v.id, v]));
  const out: StoreToday = { today: [], pending: [], next: [] };
  for (const r of rows) {
    const v = byId.get(r.id);
    if (!v || !safeTerms(r.deal.terms)) continue;
    const tz = storeZone(r.deal.store?.state);
    const today = localDayKey(r.startsAt, tz) === localDayKey(now, tz);
    // "não apareceu" continua ao alcance por alguns dias, também quando ninguém tocou em nada
    const waiting = v.open || v.can.noShow || v.can.answerUnpaid ? out.pending : null;
    const list = v.cancelled ? waiting : today || v.stage === "WORKING" ? out.today : r.startsAt > now ? out.next : waiting;
    list?.push({ ...v, dealId: r.deal.id, terms: parseDealTerms(r.deal.terms), profileId: r.profileId, courierName: r.deal.courierName, photo: (r.profileId && photos.get(r.profileId)) || null, phone: r.profile?.phone ?? null });
  }
  return out;
}

export type PastDeal = { id: string; name: string; photo: string | null; when: string };
/** Combinados que já acabaram, com a cópia do contrato. `skip`: os que ainda aparecem em storeToday */
export async function pastDeals(storeId: string, skip: string[], now: Date): Promise<PastDeal[]> {
  const rows = await db.courierDeal.findMany({
    where: { storeId, status: { in: ["ACCEPTED", "DONE"] }, contractSealed: { not: null }, id: { notIn: skip } },
    orderBy: { lastDayAt: "desc" }, take: 30, select: { id: true, courierName: true, profileId: true, terms: true },
  });
  const photos = await photosFor(storeId, rows.map((d) => d.profileId), now);
  return rows.flatMap((d) => {
    const t = safeTerms(d.terms);
    return t ? [{ id: d.id, name: d.courierName, photo: (d.profileId && photos.get(d.profileId)) || null, when: termsSummary(t).when }] : [];
  });
}

/* ---------- combinado ---------- */

export type StoreDealPage = {
  deal: DealView; days: DayView[];
  /** espera por ele porque um dado do cadastro foi corrigido, e ele precisa aceitar de novo */
  again: boolean;
  /** a loja já assinou alguma versão desta proposta */
  signed: boolean;
  /** null = o motoboy saiu da rede. Telefone e placa só depois de fechar */
  courier: (RiderCard & { phone: string | null; plate: string | null; bikeModel: string }) | null;
  /** para fechar: volta em `missingAck` */
  missing: ItemKey[]; missingText: string;
  /** o que a loja viu que faltava quando fechou */
  seenMissing: ItemKey[];
  /** só com valor fechado e ainda não recebido */
  pix: { key: string; /** nome completo, para conferir no banco: a loja já o viu no contrato */ name: string; changedAt: string | null } | null;
  review: ReviewView; notice: string | null;
};
/** null = não é desta loja */
export async function storeDealView(dealId: string, storeId: string, now: Date): Promise<StoreDealPage | null> {
  const row = await db.courierDeal.findFirst({
    where: { id: dealId, storeId }, omit: DEAL_VIEW.omit, include: { job: DEAL_VIEW.include.job, days: { orderBy: { startsAt: "asc" } }, reviews: true, profile: true, signatures: { where: { side: "STORE" }, select: { id: true } } },
  });
  const deal = row && dealView(row, "STORE", now);
  if (!row || !deal) return null;
  const days = await dayViews(row.days.map((x) => ({ ...x, deal: { terms: row.terms } })), "STORE", now);
  const p = row.profile;
  const owes = days.some((d) => d.pay && d.pay.cents > 0 && !d.pay.receivedAt);
  const shared = isClosed(row.status) || owes;
  const pix = p && owes ? open(p.pixSealed, SEALED.pix) : null;
  const card = p && (await cards([p], storeId, now)).get(p.id)!;
  return {
    deal, days, again: await cameBack(row, now), signed: row.signatures.length > 0,
    courier: p && card && { ...card, phone: shared ? p.phone : null, plate: shared && deal.terms.bike === "COURIER" ? p.plate : null, bikeModel: p.bikeModel },
    ...(p ? missingFor(p, deal.terms.bike) : { missing: [], missingText: "" }), seenMissing: row.missingAck as ItemKey[],
    pix: pix && p ? { key: pix, name: p.legalName, changedAt: p.pixChangedAt?.toISOString() ?? null } : null,
    review: reviewView(row, "STORE", now), notice: p ? await pairNotice(storeId, p.id, now) : null,
  };
}

/** null = não é desta loja, ou não há contrato para mostrar */
export async function storeContract(dealId: string, storeId: string): Promise<ContractView | null> {
  const row = await db.courierDeal.findFirst({ where: { id: dealId, storeId }, ...CONTRACT_ROW });
  return row && contractView(row, "STORE");
}

/** O que o dono ainda tem com motoboys, em todas as lojas dele: a tela de excluir a conta avisa antes */
export async function storePending(ownerId: string, now: Date): Promise<{ booked: number; open: number }> {
  const deal = { store: { ownerId } };
  const [booked, open] = await Promise.all([
    db.courierDay.count({ where: { deal, cancelledAt: null, noShowAt: null, endedAt: null, endsAt: { gt: now } } }),
    db.courierDay.count({ where: { deal, noShowAt: null, receivedAt: null, OR: [{ cancelledAt: null, endedAt: { not: null } }, { lateFeeCents: { gt: 0 } }] } }),
  ]);
  return { booked, open };
}

/* ---------- porta: dono e atendente ---------- */

/** Quantos tocaram em Cheguei e ainda esperam na porta: o número do menu, da aba Hoje e da consulta de 15 s dos pedidos */
export const arrivedCount = (storeId: string, now: Date): Promise<number> =>
  db.courierDay.count({ where: { deal: { storeId }, arrivedAt: { not: null }, doorOkAt: null, noShowAt: null, cancelledAt: null, endedAt: null, endsAt: { gte: now } } });

/** Faixa de /equipe/<loja> e do painel: quem chega hoje. Sem valor, documento, contrato ou Pix */
export type DeskDay = { dayId: string; name: string; photo: string | null; when: string; arrived: boolean; ok: boolean };
export async function deskDays(storeId: string, now: Date): Promise<DeskDay[]> {
  const rows = await db.courierDay.findMany({
    where: { deal: { storeId }, cancelledAt: null, endedAt: null, startsAt: { lte: new Date(now.getTime() + DOOR_BEFORE_H * HOUR) }, endsAt: { gte: now } },
    orderBy: { startsAt: "asc" },
    include: { deal: { select: { courierName: true, terms: true } } },
  });
  const photos = await photosFor(storeId, rows.map((d) => d.profileId), now, "ATTENDANT");
  return rows.flatMap((d) => {
    const tz = safeTerms(d.deal.terms)?.tz;
    if (!tz) return [];
    return [{ dayId: d.id, name: d.deal.courierName, photo: (d.profileId && photos.get(d.profileId)) || null, when: dayWhen(d, tz), arrived: d.arrivedAt !== null && !d.noShowAt, ok: d.doorOkAt !== null }];
  });
}
const dayWhen = (d: { startsAt: Date; endsAt: Date }, tz: JobTerms["tz"]) => whenText([{ start: d.startsAt.toISOString(), end: d.endsAt.toISOString() }], tz);

export type DoorView = {
  dayId: string; name: string; photo: string | null; when: string; phone: string | null; arrived: boolean; ok: boolean;
  /** placa do cadastro; null = vai com a moto da loja */
  plate: string | null;
  /** a conferência está aberta agora */
  canCheck: boolean;
  /** nunca foi conferido nesta loja: mostra as três perguntas da CNH */
  firstTime: boolean;
  /** já veio aqui, mas trocou a foto depois: a CNH é conferida de novo */
  newPhoto: boolean;
  /** primeiro nome na CNH, quando o apelido é outro. O resto do nome não é assunto da porta */
  cnhName: string | null;
  /** 3 primeiros dias da dupla: mostra os conselhos */
  advice: boolean;
};
/** "Tião" e "Sebastião Pereira" → "Sebastião". Mesmo primeiro nome → null */
const otherName = (shown: string, legal: string): string | null => {
  const first = legal.trim().split(/\s+/)[0] ?? "";
  return first && plainText(first) !== plainText(shown.trim().split(/\s+/)[0] ?? "") ? first : null;
};
const ADVICE_DAYS = 3;
/** Quem chama usa requireDayDesk (gate.ts). null = desmarcado, já passou de um dia ou o motoboy saiu */
export async function doorView(dayId: string, now: Date): Promise<DoorView | null> {
  const d = await db.courierDay.findUnique({ where: { id: dayId }, include: { profile: { select: { phone: true, plate: true, legalName: true } }, deal: { select: { storeId: true, courierName: true, terms: true } } } });
  const t = d && safeTerms(d.deal.terms);
  if (!d || !t || !d.profile || !d.profileId || !d.deal.storeId || d.cancelledAt) return null;
  // o atendente só alcança o dia de hoje: antes e depois, telefone e placa não são assunto da porta
  const tz = t.tz;
  const early = d.startsAt.getTime() - DOOR_BEFORE_H * HOUR > now.getTime();
  if ((early && d.startsAt > dayEnd(localDayKey(now, tz), tz)) || d.endsAt.getTime() < now.getTime() - DAY) return null;
  const here = { profileId: d.profileId, id: { not: d.id }, doorOkAt: { not: null }, deal: { storeId: d.deal.storeId } };
  const [photos, before, last, photo] = await Promise.all([
    photosFor(d.deal.storeId, [d.profileId], now, "ATTENDANT"),
    db.courierDay.count({ where: { ...here, startsAt: { lt: d.startsAt } } }),
    db.courierDay.findFirst({ where: here, orderBy: { doorOkAt: "desc" }, select: { doorOkAt: true } }),
    db.courierFile.findUnique({ where: { profileId_kind: { profileId: d.profileId, kind: "PHOTO" } }, select: { createdAt: true } }),
  ]);
  return {
    dayId: d.id, name: d.deal.courierName, photo: photos.get(d.profileId) ?? null, when: dayWhen(d, tz), phone: d.profile.phone, arrived: d.arrivedAt !== null, ok: d.doorOkAt !== null,
    plate: t.bike === "COURIER" ? d.profile.plate : null, canCheck: !d.doorOkAt && !early && now <= d.endsAt,
    firstTime: before === 0, newPhoto: before > 0 && last !== null && photo !== null && photo.createdAt > last.doorOkAt!, cnhName: otherName(d.deal.courierName, d.profile.legalName), advice: before < ADVICE_DAYS,
  };
}
