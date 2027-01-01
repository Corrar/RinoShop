import "server-only";
import type { CourierProfile, Prisma } from "@prisma/client";
import { dayEnd, localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { SERVED_CITIES, servedCityByName, servedCityBySlug } from "@/lib/served-cities";
import { activeStaff } from "@/lib/store-team";
import { MODEL_VERSION } from "./contract";
import { applyTerms, pairNotice } from "./deal";
import {
  addressOf, alsoServes, cameBack, CONTRACT_ROW, contractData, contractView, crosses, DEAL_VIEW, dayViews, dealView, draftContract, fail, fullStarts, isBusy, isClosed, itemViews, jobOpen, jobUntil, missingFor,
  NO_CONTRACT, openJobWhere, pairProblem, reviewView, safeTerms, storeFacts, takenPlaces, termsView, type ContractView, type DayView, type DealView, type ItemView, type ReviewView,
  type StoreFacts, type TermsView,
} from "./deal-view";
import { network, sameWorld, storeCanHire } from "./gate";
import { inNetwork, photoUrl } from "./photo";
import type { AskView, CheckView } from "./check-view";
import { askable, asksView, changeAnswerOf, checkOf, phoneCodeOf, situationOf, withPhoneCode } from "./profile";
import { courierRecord, NO_SHOW_ANSWER_H, type CourierRecord } from "./reviews";
import { courierView, whenText } from "./rules";
import type { ItemKey, JobTerms, Result } from "./types";
import { isAway, listedNow } from "./away-text";
import { storeZone } from "@/lib/store-zone";
import { matchesWeek } from "./week";

/**
 * Leituras das telas do motoboy (/motoboys, /motoboys/meu, /motoboys/combinado, /m/<código>): uma função por tela, devolvendo objeto simples, com
 * datas em texto ISO e sem nenhum campo cifrado. Quem chama já sabe de quem é a sessão; `profileId` nunca vem da tela.
 * O que já foi fechado continua abrindo com a rede desligada.
 */

const HOUR = 3_600_000;

/* ---------- vagas ---------- */

/** `free`: ainda tem lugar. `busy`: ele já tem combinado nesse horário */
export type JobDay = { start: string; end: string; when: string; free: boolean; busy: boolean };
export type JobCard = TermsView & {
  code: string; kind: "OPEN" | "URGENT"; storeName: string; city: string; until: string; days: JobDay[];
  /** a proposta ou o contrato dele nesta vaga */
  deal: { id: string; state: DealView["state"] } | null;
  /** um dia com lugar cai nos dias e horários que ele marcou */
  fits: boolean;
};
/** `canApply` falso: só vê, e `message` diz por quê */
export type JobsView = { cities: string[]; canApply: boolean; message: string | null; jobs: JobCard[] };

const LIVE = ["PROPOSED", "ACCEPTED", "DONE"] satisfies Prisma.EnumDealStatusFilter["in"];
const JOB_STORE = { id: true, ownerId: true, name: true, address: true, neighborhood: true, city: true, state: true, isTest: true, createdAt: true, status: true, deletedAt: true } satisfies Prisma.StoreSelect;

const jobDays = (t: JobTerms, full: Set<string>, booked: { start: string; end: string }[]): JobDay[] =>
  t.days.map((d) => ({ ...d, when: whenText([d], t.tz), free: !full.has(d.start), busy: crosses([d], booked) }));
const bookedOf = async (profileId: string, now: Date) =>
  (await db.courierDay.findMany({ where: { profileId, cancelledAt: null, endedAt: null, endsAt: { gt: now } }, select: { startsAt: true, endsAt: true } })).map((d) => ({ start: d.startsAt.toISOString(), end: d.endsAt.toISOString() }));

/** Vagas abertas nas cidades dele. Quem está em conferência só vê; bloqueio de qualquer lado some da lista, sem dizer */
export async function jobsForCourier(profileId: string, now: Date): Promise<JobsView> {
  const [p, net] = await Promise.all([db.courierProfile.findUnique({ where: { id: profileId } }), network()]);
  const mine = p ? [p.citySlug, ...p.alsoCities] : [];
  const cities = SERVED_CITIES.filter((c) => mine.includes(c.slug));
  const names = cities.map((c) => c.name);
  if (!p) return { cities: [], canApply: false, message: null, jobs: [] };
  const view = courierView(p, now);
  const message = view.canAccept ? null : view.text;
  if (net.mode !== "ON" || !(view.canAccept || ["PENDING", "CNH_EXPIRED"].includes(view.key))) return { cities: names, canApply: false, message, jobs: [] };
  const open = cities.filter((c) => net.cities.includes(c.slug));
  const [rows, booked] = await Promise.all([
    db.courierJob.findMany({
      where: {
        AND: [
          openJobWhere(now),
          {
            store: {
              isTest: p.isTest, status: "ACTIVE", deletedAt: null, ownerId: { not: p.userId }, state: { in: [...new Set(open.map((c) => c.uf))] },
              courierMutes: { none: { profileId } }, staff: { none: { userId: p.userId, role: "ATTENDANT", ...activeStaff(now) } },
            },
          },
        ],
      },
      orderBy: [{ kind: "desc" }, { firstAt: "asc" }, { createdAt: "asc" }],
      take: 200,
      include: { store: { select: JOB_STORE }, deals: { where: { profileId, status: { in: LIVE } }, ...DEAL_VIEW } },
    }),
    bookedOf(profileId, now),
  ]);
  const here = rows.filter((j) => open.some((c) => c.slug === servedCityByName(j.store.city, j.store.state)?.slug));
  // loja pausada ou com trava de pagamento não fecha: a vaga dela some enquanto isso
  const storeIds = [...new Set(here.map((j) => j.storeId))];
  const can = new Map(await Promise.all(storeIds.map(async (id) => [id, (await storeCanHire(id, now)).ok] as const)));
  const taken = await takenPlaces(db, here.map((j) => j.id));
  const jobs = here.flatMap((j): JobCard[] => {
    const t = safeTerms(j.terms);
    if (!t || !can.get(j.storeId)) return [];
    const full = fullStarts(t.days, j.slots, taken.get(j.id)!);
    const deal = j.deals[0] && dealView(j.deals[0], "COURIER", now);
    if (full.size === t.days.length && !deal) return [];
    return [{ ...jobTerms(t, view.canAccept), fits: matchesWeek(p.week, t.days.filter((d) => !full.has(d.start)), t.tz), code: j.code, kind: j.kind as "OPEN" | "URGENT", storeName: j.store.name, city: j.store.city, until: jobUntil(j).toISOString(), days: jobDays(t, full, booked), deal: deal && { id: deal.id, state: deal.state } }];
  });
  // as que combinam primeiro; dentro de cada parte fica a ordem de antes
  return { cities: names, canApply: view.canAccept, message, jobs: [...jobs.filter((j) => j.fits), ...jobs.filter((j) => !j.fits)] };
}

/** A observação é texto livre da loja: só para quem pode trabalhar, e para o dono dela */
function jobTerms(t: JobTerms, note: boolean): TermsView {
  const v = termsView(t, true);
  return note ? v : { ...v, terms: { ...v.terms, note: "" } };
}

/** ENDED: encerrada, venceu ou a loja não pode fechar agora. FULL: todos os dias preenchidos */
export type JobPage = TermsView & {
  code: string; kind: "OPEN" | "URGENT"; state: "OPEN" | "FULL" | "ENDED"; storeName: string; city: string; uf: string; until: string; days: JobDay[];
  /** só para motoboy que pode aceitar trabalho */
  store: StoreFacts | null;
  /** null = sem conta ou sem cadastro de motoboy */
  me: { canApply: boolean; message: string | null; deal: { id: string; state: DealView["state"] } | null; askSafety: boolean } | null;
};

/**
 * Página do link /m/<código>. null = não existe para esta pessoa: convite, código errado, rede desligada, ou loja de
 * teste vista por quem não é de teste. Sem telefone; endereço da loja só para o motoboy conferido.
 */
export async function jobByCode(code: string, viewer: { userId: string } | null, now: Date): Promise<JobPage | null> {
  if (typeof code !== "string" || !/^[a-z\d]{4,20}$/.test(code)) return null;
  const [j, p, net] = await Promise.all([
    db.courierJob.findFirst({ where: { code, kind: { not: "INVITE" }, store: { deletedAt: null } }, include: { store: { select: JOB_STORE } } }),
    viewer ? db.courierProfile.findUnique({ where: { userId: viewer.userId } }) : null,
    network(),
  ]);
  const t = j && safeTerms(j.terms);
  if (!j || !t || net.mode === "OFF") return null;
  const owner = viewer !== null && viewer.userId === j.store.ownerId;
  if (j.store.isTest && !owner && !p?.isTest) return null;
  const [taken, booked, can] = await Promise.all([takenPlaces(db, [j.id]), p ? bookedOf(p.id, now) : [], storeCanHire(j.storeId, now)]);
  const full = fullStarts(t.days, j.slots, taken.get(j.id)!);
  const mine = p ? await db.courierDeal.findFirst({ where: { jobId: j.id, profileId: p.id, status: { in: LIVE } }, ...DEAL_VIEW }) : null;
  const deal = mine && dealView(mine, "COURIER", now);
  const problem = p ? await anyProblem(p, j.store, t, now) : null;
  const conferred = p !== null && courierView(p, now).canAccept && sameWorld(j.store.isTest, p.isTest);
  return {
    ...jobTerms(t, conferred || owner),
    code: j.code, kind: j.kind as "OPEN" | "URGENT", state: !jobOpen(j, now) || !can.ok ? "ENDED" : full.size === t.days.length ? "FULL" : "OPEN",
    storeName: j.store.name, city: j.store.city, uf: j.store.state, until: jobUntil(j).toISOString(), days: jobDays(t, full, booked),
    store: conferred ? await storeFacts(j.store, now) : null,
    me: p && { canApply: !problem, message: problem, deal: deal && { id: deal.id, state: deal.state }, askSafety: p.insurance === null },
  };
}

/** Por que ele não pode se candidatar em nenhum dia nem com nenhuma das motos; null = pode em pelo menos uma escolha */
async function anyProblem(p: CourierProfile, store: Parameters<typeof pairProblem>[1]["store"], t: JobTerms, now: Date): Promise<string | null> {
  let first: string | null = null;
  // o primeiro dia é o que a CNH alcança mais fácil: se nem ele dá, nenhum dá
  for (const bike of t.bike === "ANY" ? (["COURIER", "STORE"] as const) : [t.bike]) {
    const terms = applyTerms(t, { starts: [t.days[0].start], bike });
    const problem = terms.ok ? await pairProblem(db, { store, profile: p, terms: terms.terms, side: "COURIER", now }) : terms;
    if (!problem) return null;
    first ??= problem.message;
  }
  return first;
}

export type ApplyPreview = TermsView & { contract: ContractView; askSafety: boolean };
/** O contrato que ele vai aceitar com "Aceito e quero esta vaga", com os dados da loja encobertos. Não grava nada */
export async function previewApply(profileId: string, code: string, choices: Parameters<typeof applyTerms>[1], now: Date): Promise<Result<ApplyPreview>> {
  const gone = fail("Vaga não encontrada.", "NOT_FOUND");
  if (typeof code !== "string" || code.length > 20) return gone;
  const [j, p] = await Promise.all([
    db.courierJob.findFirst({ where: { code, kind: { not: "INVITE" } }, include: { store: { include: { courierEntry: true } } } }),
    db.courierProfile.findUnique({ where: { id: profileId } }),
  ]);
  const t = j && safeTerms(j.terms);
  if (!j || !t || !p || !j.store.courierEntry) return gone;
  const r = applyTerms(t, choices);
  if (!r.ok) return r;
  const problem = await pairProblem(db, { store: j.store, profile: p, terms: r.terms, side: "COURIER", now });
  if (problem) return problem;
  if (!jobOpen(j, now) || !(await storeCanHire(j.storeId, now)).ok) return fail("Esta vaga não está mais aberta.", "EXPIRED");
  if (fullStarts(r.terms.days, j.slots, (await takenPlaces(db, [j.id])).get(j.id)!).size) return fail("Esta vaga já foi preenchida nesse dia.", "FULL");
  if (await isBusy(db, profileId, r.terms.days)) return fail("Você já tem um combinado nesse horário.", "BUSY");
  const contract = draftContract(contractData({ number: 0, terms: r.terms, store: j.store, entry: j.store.courierEntry, profile: p, storeAt: null, courierAt: null, hideFrom: "COURIER" }), MODEL_VERSION);
  return contract ? { ok: true, ...termsView(r.terms, true), contract, askSafety: p.insurance === null } : fail(NO_CONTRACT);
}

/** O mesmo contrato da proposta que espera por ele, com o valor que ele quer propor. Não grava nada */
export async function previewCounter(profileId: string, dealId: string, other: { dailyCents?: number; perCents?: number }): Promise<Result<ApplyPreview>> {
  const row = await db.courierDeal.findFirst({ where: { id: dealId, profileId, NOT: NOT_SENT }, ...CONTRACT_ROW });
  const t = row?.status === "PROPOSED" && row.waitingFor === "COURIER" ? safeTerms(row.terms) : null;
  if (!row?.store?.courierEntry || !row.profile || !t) return fail("Este convite mudou. Atualize a página.", "STALE");
  const r = applyTerms(t, { starts: t.days.map((d) => d.start), bike: t.bike === "STORE" ? "STORE" : "COURIER", other });
  if (!r.ok) return r;
  if (!r.countered) return fail("Mude pelo menos um valor, ou aceite como está.");
  const contract = draftContract(contractData({ number: row.number, terms: r.terms, store: row.store, entry: row.store.courierEntry, profile: row.profile, storeAt: null, courierAt: null, hideFrom: "COURIER" }), MODEL_VERSION);
  return contract ? { ok: true, ...termsView(r.terms, true), contract, askSafety: row.profile.insurance === null } : fail(NO_CONTRACT);
}

/* ---------- combinados ---------- */

/** `next`: o primeiro dia que ainda pede alguma coisa. `last`: o último dia que não foi desmarcado */
export type DealRow = DealView & { next: DayView | null; last: DayView | null };
/** waiting: propostas em pé. booked: contrato com dia, acerto ou pagamento pela frente. past: o resto, do mais novo */
export type CourierDeals = { waiting: DealRow[]; booked: DealRow[]; past: DealRow[] };

/** convite de substituto que a loja ainda não assinou: para ele, não existe */
const NOT_SENT = { status: "PROPOSED", signatures: { none: {} } } satisfies Prisma.CourierDealWhereInput;
const PAST_MAX = 50;
const DEAL_LIST = { omit: DEAL_VIEW.omit, include: { ...DEAL_VIEW.include, days: { orderBy: { startsAt: "asc" } } } } satisfies Prisma.CourierDealDefaultArgs;

export async function courierDeals(profileId: string, now: Date): Promise<CourierDeals> {
  const rows = await db.courierDeal.findMany({ where: { profileId, NOT: NOT_SENT }, orderBy: { createdAt: "desc" }, take: 300, ...DEAL_LIST });
  const days = await dayViews(rows.flatMap((d) => d.days.map((x) => ({ ...x, deal: { terms: d.terms } }))), "COURIER", now);
  const byId = new Map(days.map((d) => [d.id, d]));
  const out: CourierDeals = { waiting: [], booked: [], past: [] };
  for (const row of rows) {
    const deal = dealView(row, "COURIER", now);
    if (!deal) continue;
    const views = row.days.flatMap((d) => byId.get(d.id) ?? []);
    const next = views.find((d) => d.open) ?? null;
    const last = views.findLast((d) => !d.cancelled) ?? null;
    (deal.state === "ANSWER" || deal.state === "WAITING" ? out.waiting : next ? out.booked : out.past).push({ ...deal, next, last });
  }
  out.waiting.sort((a, b) => a.expiresAt.localeCompare(b.expiresAt));
  out.booked.sort((a, b) => a.next!.start.localeCompare(b.next!.start));
  out.past = out.past.slice(0, PAST_MAX);
  return out;
}

/** Topo de /motoboys/meu no dia. `slug`: para "Ver minhas entregas", só depois da conferência na porta */
export type TodayDay = DayView & { dealId: string; storeName: string; address: string; city: string; phone: string | null; slug: string | null };
export async function courierToday(profileId: string, now: Date): Promise<TodayDay[]> {
  const rows = await db.courierDay.findMany({
    where: { profileId, cancelledAt: null, OR: [{ endsAt: { gte: now }, startsAt: { lte: new Date(now.getTime() + 30 * HOUR) } }, { doorOkAt: { not: null }, endedAt: null }] },
    orderBy: { startsAt: "asc" },
    include: { deal: { select: { id: true, terms: true, storeName: true, store: { select: { slug: true, name: true, address: true, neighborhood: true, city: true, state: true, whatsapp: true } } } } },
  });
  const views = new Map((await dayViews(rows, "COURIER", now)).map((d) => [d.id, d]));
  return rows.flatMap((r) => {
    const day = views.get(r.id);
    const tz = safeTerms(r.deal.terms)?.tz;
    if (!day || !tz || !day.open) return [];
    // hoje no relógio da loja, ou já perto da hora (o dia que começa de madrugada)
    if (r.startsAt > dayEnd(localDayKey(now, tz), tz) && r.startsAt.getTime() - now.getTime() > 3 * HOUR) return [];
    const s = r.deal.store;
    return [{ ...day, dealId: r.deal.id, storeName: s?.name ?? r.deal.storeName, address: s ? addressOf(s) : "", city: s?.city ?? "", phone: s?.whatsapp ?? null, slug: day.stage === "WORKING" ? (s?.slug ?? null) : null }];
  });
}

export type CourierDealPage = {
  deal: DealView; days: DayView[];
  /** voltou para ele aceitar de novo, porque um dado do cadastro foi corrigido */
  again: boolean;
  /** null = a loja saiu do Vitraa. Telefone só depois de fechar */
  store: (StoreFacts & { phone: string | null; slug: string }) | null;
  review: ReviewView; askSafety: boolean;
  /** aviso de emprego da dupla (8 dias em 30) */
  notice: string | null;
};
/** null = não é dele */
export async function courierDealView(dealId: string, profileId: string, now: Date): Promise<CourierDealPage | null> {
  const row = await db.courierDeal.findFirst({
    where: { id: dealId, profileId, NOT: NOT_SENT },
    omit: DEAL_VIEW.omit,
    include: { ...DEAL_LIST.include, reviews: true, store: true, profile: { select: { insurance: true } } },
  });
  const deal = row && dealView(row, "COURIER", now);
  if (!row || !deal) return null;
  const days = await dayViews(row.days.map((x) => ({ ...x, deal: { terms: row.terms } })), "COURIER", now);
  const s = row.store && !row.store.deletedAt ? row.store : null;
  // desmarcado com algo a receber: ele ainda precisa falar com a loja
  const shared = isClosed(row.status) || days.some((d) => d.pay && !d.pay.receivedAt);
  return {
    deal, days, again: await cameBack(row, now), store: s && { ...(await storeFacts(s, now)), phone: shared ? s.whatsapp : null, slug: s.slug }, review: reviewView(row, "COURIER", now), askSafety: row.profile?.insurance === null,
    notice: row.storeId ? await pairNotice(row.storeId, profileId, now) : null,
  };
}

/** null = não é dele, ou não há contrato para mostrar (recusado, vencido há tempo, texto já apagado) */
export async function courierContract(dealId: string, profileId: string): Promise<ReturnType<typeof contractView>> {
  const row = await db.courierDeal.findFirst({ where: { id: dealId, profileId, NOT: NOT_SENT }, ...CONTRACT_ROW });
  return row && contractView(row, "COURIER");
}

/* ---------- perfil ---------- */

export type AbsenceView = { dayId: string; dealId: string; storeName: string; when: string; reply: "CAME" | "PROBLEM" | null; canAnswer: boolean; answerUntil: string };
export type CourierProfilePage = {
  id: string; name: string; photo: string | null; situation: { key: string; title: string; text: string; canAccept: boolean; soon: boolean; /** correção: já mandou de novo tudo o que pedimos */ answered: boolean };
  /** os dias e horários que ele marcou; vazio = não marcou */
  week: string[];
  /** o que está em conferência agora; null = nada */
  check: CheckView | null;
  /** o que falta corrigir; o que ele já mandou de novo sai da lista */
  asks: AskView[];
  /** o código do papel, só quando falta mandar a selfie */
  selfieCode: string | null;
  /** a última resposta foi automática e ele pode pedir que uma pessoa confira */
  canAskPerson: boolean;
  /** mandou algo novo que ainda não foi conferido, sem sair do ar */
  checking: boolean;
  /** a última mudança não passou, ou os documentos venceram na fila: o texto que ele precisa ler; null = nada */
  changeAnswer: string | null;
  city: string; alsoServes: string[]; available: boolean; /** de folga até este dia ("2027-01-12"); null = não está */ awayUntil: string | null; checkedAt: string | null; cnhExpires: string | null;
  items: ItemView[]; missing: ItemKey[]; missingText: string;
  hasBike: boolean; bikeModel: string; plate: string | null; hasBag: boolean; dailyFrom: number | null; deliveryFrom: number | null;
  pixSet: boolean; pixChangedAt: string | null; record: CourierRecord; absences: AbsenceView[];
};

/** Aba Perfil. A chave Pix não volta para a tela: só se existe e quando foi trocada */
export async function courierProfileView(profileId: string, now: Date): Promise<CourierProfilePage | null> {
  const p = await db.courierProfile.findUnique({ where: { id: profileId } });
  if (!p) return null;
  const year = new Date(now.getTime() - 365 * 24 * HOUR);
  const [photo, records, changeAnswer, missed, situation, canAskPerson, check, asks] = await Promise.all([
    // a dele, ele sempre vê
    db.courierFile.count({ where: { profileId: p.id, kind: "PHOTO" } }),
    courierRecord([p.id], now),
    changeAnswerOf(p, now),
    db.courierDay.findMany({ where: { profileId, noShowAt: { gt: year }, cancelledAt: null }, orderBy: { noShowAt: "desc" }, include: { deal: { select: { storeName: true, terms: true } } } }),
    situationOf(p, now),
    askable(p),
    checkOf(p, now),
    asksView(p, now),
  ]);
  const selfie = p.status === "FIX" && asks.some((a) => a.files.includes("SELFIE"));
  return {
    id: p.id, check: check && { stage: check.stage, since: check.since, files: check.files }, asks, selfieCode: selfie ? phoneCodeOf(await withPhoneCode(p)) : null, canAskPerson, name: p.publicName, photo: photo ? photoUrl(p.id) : null, situation, checking: inNetwork(p, now) && p.submittedAt !== null, changeAnswer,
    city: servedCityBySlug(p.citySlug)?.name ?? "", alsoServes: alsoServes(p), week: p.week, available: listedNow(p, now), awayUntil: isAway(p.awayUntil, now) ? localDayKey(p.awayUntil!, storeZone(servedCityBySlug(p.citySlug)?.uf)) : null, checkedAt: p.checkedAt?.toISOString() ?? null, cnhExpires: p.cnhExpires?.toISOString().slice(0, 10) ?? null,
    items: itemViews(p), ...missingFor(p, "ANY"),
    hasBike: p.hasBike, bikeModel: p.bikeModel, plate: p.plate, hasBag: p.hasBag, dailyFrom: p.dailyFrom, deliveryFrom: p.deliveryFrom,
    pixSet: p.pixSealed !== null, pixChangedAt: p.pixChangedAt?.toISOString() ?? null, record: records.get(p.id)!,
    absences: missed.map((d) => {
      const until = new Date(d.noShowAt!.getTime() + NO_SHOW_ANSWER_H * HOUR);
      const tz = safeTerms(d.deal.terms)?.tz;
      return {
        dayId: d.id, dealId: d.dealId, storeName: d.deal.storeName, when: tz ? whenText([{ start: d.startsAt.toISOString(), end: d.endsAt.toISOString() }], tz) : "",
        reply: d.noShowReply as "CAME" | "PROBLEM" | null, canAnswer: !d.noShowReply && now <= until, answerUntil: until.toISOString(),
      };
    }),
  };
}
