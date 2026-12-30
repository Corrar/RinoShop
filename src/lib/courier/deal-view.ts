import "server-only";
import type { CourierDay, CourierJob, CourierProfile, CourierReview, CourierStore, DealStatus, Prisma, Store } from "@prisma/client";
import { localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { SERVED_CITIES, servedCityBySlug } from "@/lib/served-cities";
import { activeStaff } from "@/lib/store-team";
import { storeZone, type StoreZone } from "@/lib/store-zone";
import { buildContract, DRAFT_NOTICE, isDraftModel, MODEL_VERSION, maskDoc, maskName, type ContractData, type ContractSign, type YesNo } from "./contract";
import { appCount, bikeNote, DOOR_BEFORE_H, NO_SHOW_AFTER_MIN, NO_SHOW_MARK_DAYS, openOrders, replaceAskedAt, SETTLE_SILENT_H, settlementSentAt, type BikeNote } from "./day";
import { sameWorld } from "./gate";
import { SEALED } from "./profile";
import { NO_SHOW_ANSWER_H, reviewWindow, storeRecord, type ReviewDay, type StoreRecord } from "./reviews";
import { cnhValidOn, courierView, dueAt, ITEM_LABEL, itemState, missingOf, missingText, priceExample, STATE_LABEL, termsSummary, whenText } from "./rules";
import { open } from "./secret";
import { parseDealTerms, parseJobTerms } from "./terms";
import type { DayTerm, DealTerms, Fail, FailCode, ItemKey, Items, ItemState, JobTerms, Side, Tx } from "./types";

/**
 * O que os serviços (deal.ts) e as telas (queries-courier.ts, queries-store.ts) calculam do mesmo jeito: validade,
 * lugares por dia, quem pode combinar com quem, e o contrato com os dados do outro encobertos antes de fechar.
 */

/** Nome dos campos cifrados da proposta, para seal() e open() */
export const DEAL_SEALED = { contract: "contract", evidence: "evidence" } as const;

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
export const URGENT_MS = 30 * MIN;
export const OPEN_MS = 3 * DAY;
export const INVITE_MS = DAY;
export const INVITE_TODAY_MS = 30 * MIN;
/** depois de fechar, qualquer lado desfaz sem registro */
export const UNDO_MS = 15 * MIN;

export const fail = (message: string, code: FailCode = "NOT_ALLOWED"): Fail => ({ ok: false, message, code });
export const nameOf = (p: { publicName: string }) => p.publicName.trim() || "Este motoboy";
export const itemsOf = (p: { items: Prisma.JsonValue }) => (p.items && typeof p.items === "object" && !Array.isArray(p.items) ? (p.items as Items) : {});

/* ---------- validade, sempre comparada na leitura ---------- */

/** Até quando a vaga aceita candidatos: 3 dias (30 min em "Chamar agora"), nunca depois do começo */
export const jobUntil = (j: Pick<CourierJob, "kind" | "createdAt" | "firstAt">): Date =>
  new Date(Math.min(j.firstAt.getTime(), j.createdAt.getTime() + (j.kind === "URGENT" ? URGENT_MS : OPEN_MS)));
export const jobOpen = (j: Pick<CourierJob, "kind" | "createdAt" | "firstAt" | "closedAt">, now: Date) => j.kind !== "INVITE" && !j.closedAt && jobUntil(j) > now;
/** O mesmo, como filtro do banco */
export const openJobWhere = (now: Date): Prisma.CourierJobWhereInput => ({
  closedAt: null,
  firstAt: { gt: now },
  OR: [
    { kind: "OPEN", createdAt: { gt: new Date(now.getTime() - OPEN_MS) } },
    { kind: "URGENT", createdAt: { gt: new Date(now.getTime() - URGENT_MS) } },
  ],
});

/** Até quando a proposta espera resposta. Convite para hoje: 30 min. Nunca depois do começo */
export function dealUntil(kind: CourierJob["kind"], t: JobTerms, now: Date): Date {
  const first = new Date(t.days[0].start);
  const today = localDayKey(first, t.tz) === localDayKey(now, t.tz);
  const wait = kind === "URGENT" ? URGENT_MS : kind === "OPEN" ? OPEN_MS : today ? INVITE_TODAY_MS : INVITE_MS;
  return new Date(Math.min(first.getTime(), now.getTime() + wait));
}

/* ---------- dias e lugares ---------- */

/** Termos guardados; null se não abrem (nunca deveria acontecer): a tela pula a linha em vez de cair */
export function safeTerms(json: unknown): JobTerms | null {
  try {
    return parseJobTerms(json);
  } catch {
    return null;
  }
}
export const daysOf = (terms: unknown): DayTerm[] => safeTerms(terms)?.days ?? [];
export const crosses = (a: DayTerm[], b: DayTerm[]) => a.some((x) => b.some((y) => x.start < y.end && x.end > y.start));

/** Contratos não cancelados em cada dia da vaga, com os dos substitutos: começo do dia → quantos */
export async function takenPlaces(client: Tx, jobIds: string[]): Promise<Map<string, Map<string, number>>> {
  const out = new Map(jobIds.map((id) => [id, new Map<string, number>()]));
  // o contrato do substituto não guarda a vaga: ela vem de quem ele substituiu, e assim por diante
  const jobOf = new Map<string, string>();
  let left = (await client.courierDeal.findMany({ where: { jobId: { in: jobIds }, days: { some: { cancelledAt: { not: null } } } }, select: { id: true, jobId: true } })).map((d) => [d.id, d.jobId!] as const);
  while (left.length) {
    const from = new Map(left);
    left = (await client.courierDeal.findMany({ where: { replacesId: { in: [...from.keys()] }, days: { some: {} } }, select: { id: true, replacesId: true } })).map((d) => [d.id, from.get(d.replacesId!)!] as const);
    for (const [id, job] of left) jobOf.set(id, job);
  }
  const rows = await client.courierDay.findMany({
    where: { cancelledAt: null, OR: [{ deal: { jobId: { in: jobIds } } }, { dealId: { in: [...jobOf.keys()] } }] }, select: { startsAt: true, dealId: true, deal: { select: { jobId: true } } },
  });
  for (const r of rows) {
    const job = out.get(r.deal.jobId ?? jobOf.get(r.dealId)!)!;
    const start = r.startsAt.toISOString();
    job.set(start, (job.get(start) ?? 0) + 1);
  }
  return out;
}
/** Começo dos dias da vaga que já têm todos os motoboys */
export const fullStarts = (days: DayTerm[], slots: number, taken: Map<string, number>) => new Set(days.map((d) => d.start).filter((s) => (taken.get(s) ?? 0) >= slots));

/** O motoboy já tem contrato que cruza com algum destes dias? O dia encerrado antes da hora não ocupa mais o resto dela */
export const isBusy = async (client: Tx, profileId: string, days: DayTerm[]) => (await busyIds(client, [profileId], days)).size > 0;

/** O mesmo para vários, numa consulta: quais já têm trabalho nesses horários */
export async function busyIds(client: Tx, profileIds: string[], days: DayTerm[]): Promise<Set<string>> {
  const rows = await client.courierDay.findMany({
    where: { profileId: { in: profileIds }, cancelledAt: null, endedAt: null, OR: days.map((d) => ({ startsAt: { lt: new Date(d.end) }, endsAt: { gt: new Date(d.start) } })) }, distinct: ["profileId"], select: { profileId: true },
  });
  return new Set(rows.map((r) => r.profileId!));
}

/* ---------- quem pode combinar com quem ---------- */

export type PairStore = Pick<Store, "id" | "ownerId" | "isTest">;

/**
 * Os dois podem fechar um contrato com estes termos? Curso, placa vermelha e vistoria que faltam NÃO entram aqui.
 * `side` é quem está na tela: cada um lê só o motivo que é seu, e ninguém descobre que foi bloqueado pelo outro.
 */
export async function pairProblem(client: Tx, i: { store: PairStore; profile: CourierProfile; terms: DealTerms; side: Side; now: Date }): Promise<Fail | null> {
  const { store, profile, terms, side, now } = i;
  const who = nameOf(profile);
  const tell = (toStore: string, toCourier: string, code?: FailCode) => fail(side === "STORE" ? toStore : toCourier, code);
  if (!sameWorld(store.isTest, profile.isTest)) return tell("Motoboy não encontrado.", "Vaga não encontrada.", "NOT_FOUND");
  if (profile.userId === store.ownerId) return tell("Você não pode contratar a si mesmo.", "Esta vaga é da sua própria loja.");
  if (await client.storeStaff.count({ where: { storeId: store.id, userId: profile.userId, role: "ATTENDANT", ...activeStaff(now) } }))
    return tell("Esta pessoa já é da sua equipe.", "Você já é da equipe desta loja.");
  const mutes = await client.courierMute.findMany({ where: { storeId: store.id, profileId: profile.id }, select: { by: true } });
  if (mutes.some((m) => m.by === side)) return tell(`Você marcou para não chamar mais ${who}.`, "Você marcou que não quer esta loja.");
  if (mutes.length) return tell(`${who} não está livre para este convite.`, "Esta vaga não está mais aberta.");
  const view = courierView(profile, now);
  if (!view.canAccept) return tell(`${who} não pode aceitar trabalho agora.`, view.text);
  // o último dia pode acabar depois da meia-noite: a CNH precisa valer até lá
  if (!cnhValidOn(profile.cnhExpires, new Date(Date.parse(terms.days.at(-1)!.end) - 1), terms.tz))
    return tell(`A CNH de ${who} vence antes do último dia.`, "Sua CNH vence antes do último dia. Mande a nova ou escolha outros dias.");
  if (terms.bike === "COURIER" && !(profile.hasBike && profile.bikeModel.trim() && profile.plate))
    return tell(`${who} não tem moto cadastrada. Combine com a moto da loja.`, "Esta vaga pede moto própria. Complete a moto no seu perfil.");
  return null;
}

/* ---------- contrato ---------- */

const yesNo = (v: string | null): YesNo | null => (v === "YES" || v === "NO" ? v : null);
const maskPlate = (p: string) => `${p.slice(0, 3)}****`;
const LATER = "aparece depois de fechar";

export type ContractStore = Pick<Store, "name" | "document" | "address" | "neighborhood" | "city" | "state">;
export type ContractEntry = Pick<CourierStore, "signerName" | "signerCpfSealed">;

/**
 * Dados do contrato. `hideFrom`: antes de fechar, quem lê vê encobertos o nome completo, os documentos, a placa e o
 * contato de emergência do outro. Depois de fechar os dois veem tudo, no texto que ficou guardado.
 * null = falta o CPF de um dos dois, o documento da loja ou a moto combinada: não dá para fechar.
 */
export function contractData(i: {
  number: number; terms: DealTerms; store: ContractStore; entry: ContractEntry; profile: CourierProfile; storeAt: Date | null; courierAt: Date | null; hideFrom?: Side;
}): ContractData | null {
  const { store: s, profile: p } = i;
  const signerCpf = open(i.entry.signerCpfSealed, SEALED.cpf);
  const cpf = open(p.cpfSealed, SEALED.cpf);
  const document = s.document?.replace(/\D/g, "");
  if (!signerCpf || !cpf || !document || !p.cnhExpires) return null;
  if (i.terms.bike === "COURIER" && !(p.hasBike && p.plate)) return null;
  const hideStore = i.hideFrom === "COURIER", hideCourier = i.hideFrom === "STORE";
  const signer = hideStore ? maskName(i.entry.signerName) : i.entry.signerName;
  const name = hideCourier ? maskName(p.legalName) : p.legalName;
  const emergency = open(p.emergencySealed, SEALED.emergency);
  const city = servedCityBySlug(p.citySlug);
  const sign = (n: string, at: Date | null): ContractSign => at && { name: n, at };
  return {
    number: i.number,
    terms: hideStore ? hidePlate(i.terms) : i.terms,
    store: {
      name: s.name, document: hideStore ? maskDoc(document) : document, address: addressOf(s), city: s.city, uf: s.state,
      signerName: signer, signerCpf: hideStore ? maskDoc(signerCpf) : signerCpf,
    },
    courier: {
      name, cpf: hideCourier ? maskDoc(cpf) : cpf, meiCnpj: p.meiCnpj && (hideCourier ? maskDoc(p.meiCnpj) : p.meiCnpj), city: city?.name ?? p.citySlug, uf: city?.uf ?? s.state,
      cnhExpires: p.cnhExpires.toISOString().slice(0, 10), items: itemsOf(p), bike: p.hasBike && p.plate ? { model: p.bikeModel, plate: hideCourier ? maskPlate(p.plate) : p.plate } : null,
      emergency: emergency && (hideCourier ? LATER : emergency), insurance: yesNo(p.insurance), inss: yesNo(p.inss),
    },
    storeSign: sign(signer, i.storeAt),
    courierSign: sign(name, i.courierAt),
  };
}

/** Termos sem a placa da moto da loja, para quem ainda não fechou */
export function hidePlate<T extends JobTerms>(t: T): T {
  return t.storeBike ? { ...t, storeBike: { ...t.storeBike, plate: maskPlate(t.storeBike.plate) } } : t;
}

/** Contrato na tela. `code`: só do fechado. `notice`: aviso de minuta, sempre à vista enquanto existir */
export type ContractView = { number: number | null; closed: boolean; text: string; code: string | null; modelVersion: string; notice: string | null };
export const NO_CONTRACT = "Não deu para montar o contrato. Fale com a gente.";

/** Leitura antes de existir número ou antes de fechar. Mesmo texto que vai valer, com o outro encoberto */
export function draftContract(d: ContractData | null, modelVersion: string): ContractView | null {
  if (!d) return null;
  const { text } = buildContract(d);
  // sem proposta ainda não há número: tira o "Nº 0" do cabeçalho
  return { number: d.number || null, closed: false, text: d.number ? text : text.replace(" · Nº 0\n", "\n"), code: null, modelVersion, notice: noticeOf(modelVersion) };
}
export const noticeOf = (modelVersion: string) => (isDraftModel(modelVersion) ? DRAFT_NOTICE : null);

/* ---------- proposta e contrato, do jeito que a tela usa ---------- */

/** ANSWER: falta esta pessoa responder. WAITING: falta o outro. BUSY: saiu sozinha, o horário foi ocupado */
export type DealState = "ANSWER" | "WAITING" | "EXPIRED" | "CLOSED" | "DECLINED" | "WITHDRAWN" | "BUSY" | "NOT_CHOSEN" | "CANCELLED" | "DONE";
export type TermsView = { terms: JobTerms; summary: ReturnType<typeof termsSummary>; example: string };
export type DealView = TermsView & {
  id: string; number: number; jobId: string | null; kind: CourierJob["kind"] | null; state: DealState;
  /** para acceptDeal e counterDeal: o que a pessoa viu */
  version: number; termsHash: string;
  countered: boolean; canCounter: boolean; canWithdraw: boolean;
  createdAt: string; expiresAt: string; acceptedAt: string | null; lastDayAt: string | null;
  /** até quando dá para desfazer sem registro; null = não dá mais */
  undoUntil: string | null;
  /** quem recusou, retirou ou desmarcou; null = em pé, ou acabou sozinha */
  endedBy: Side | null;
  storeName: string; courierName: string;
};

export function termsView(t: JobTerms, hide: boolean): TermsView {
  return { terms: hide ? hidePlate(t) : t, summary: termsSummary(t), example: priceExample(t) };
}

const STATES: Record<Exclude<DealStatus, "PROPOSED" | "ACCEPTED">, DealState> = { DECLINED: "DECLINED", WITHDRAWN: "WITHDRAWN", NOT_CHOSEN: "NOT_CHOSEN", CANCELLED: "CANCELLED", DONE: "DONE" };
export const DEAL_VIEW = {
  omit: { contractSealed: true },
  include: { job: { select: { kind: true } }, days: { select: { arrivedAt: true, doorOkAt: true } } },
} satisfies Prisma.CourierDealDefaultArgs;
type ViewRow = Prisma.CourierDealGetPayload<typeof DEAL_VIEW>;

/**
 * Desfeito logo depois de fechar (undoDeal, ou o último dia desmarcado dentro de UNDO_MS): ninguém trabalhou, então o
 * texto com os documentos e o contato de emergência do outro não fica guardado. Fica o código dele, as assinaturas
 * e quem desfez.
 */
export async function forgetContract(tx: Tx, deal: { id: string; storeId: string | null; profileId: string | null }, by: Side, now: Date): Promise<void> {
  await tx.courierDeal.update({ where: { id: deal.id }, data: { contractSealed: null } });
  await tx.courierEvent.create({ data: { kind: UNDONE_EVENT, dealId: deal.id, storeId: deal.storeId, profileId: deal.profileId, data: { by }, createdAt: now } });
}
export const UNDONE_EVENT = "UNDONE";

export const isClosed = (s: DealStatus) => s === "ACCEPTED" || s === "DONE";
export function dealState(d: Pick<ViewRow, "status" | "waitingFor" | "expiresAt" | "cancelledBy">, side: Side, now: Date): DealState {
  if (d.status === "ACCEPTED") return "CLOSED";
  if (d.status === "WITHDRAWN" && !d.cancelledBy) return "BUSY";
  if (d.status !== "PROPOSED") return STATES[d.status];
  return d.expiresAt <= now ? "EXPIRED" : d.waitingFor === side ? "ANSWER" : "WAITING";
}

/** null = termos que não abrem (nunca deveria acontecer): a tela pula a linha em vez de cair */
export function dealView(d: ViewRow, side: Side, now: Date): DealView | null {
  let terms: DealTerms;
  try {
    terms = parseDealTerms(d.terms);
  } catch {
    return null;
  }
  const state = dealState(d, side, now);
  const undo = d.status === "ACCEPTED" && d.acceptedAt ? new Date(d.acceptedAt.getTime() + UNDO_MS) : null;
  return {
    ...termsView(terms, side === "COURIER" && !isClosed(d.status)),
    id: d.id, number: d.number, jobId: d.jobId, kind: d.job?.kind ?? null, state, version: d.version, termsHash: d.termsHash, countered: d.countered,
    canCounter: state === "ANSWER" && side === "COURIER" && !d.countered, canWithdraw: state === "WAITING",
    createdAt: d.createdAt.toISOString(), expiresAt: d.expiresAt.toISOString(), acceptedAt: d.acceptedAt?.toISOString() ?? null, lastDayAt: d.lastDayAt?.toISOString() ?? null,
    undoUntil: undo && undo >= now && !d.days.some((x) => x.arrivedAt || x.doorOkAt) ? undo.toISOString() : null,
    endedBy: d.cancelledBy as Side | null, storeName: d.storeName, courierName: d.courierName,
  };
}

/** O dono do Vitraa corrigiu um dado do motoboy e a proposta que ele já tinha assinado voltou para ele (check.ts) */
export const AGAIN_EVENT = "SIGN_AGAIN";
/** Voltou e ainda espera por ele? A versão subiu uma vez; se ele mudar o valor, sobe outra e o motivo deixa de ser este */
export const cameBack = async (d: Pick<ViewRow, "id" | "status" | "waitingFor" | "version" | "expiresAt">, now: Date): Promise<boolean> =>
  d.status === "PROPOSED" && d.waitingFor === "COURIER" && d.version > 1 && d.expiresAt > now &&
  (await db.courierEvent.count({ where: { dealId: d.id, kind: AGAIN_EVENT, data: { path: ["version"], equals: d.version - 1 } } })) > 0;

/* ---------- pedaços iguais nas duas telas ---------- */

export const cityZone = (slug: string): StoreZone => storeZone(servedCityBySlug(slug)?.uf);
export const missingFor = (p: Pick<CourierProfile, "items" | "hasBike">, bike: JobTerms["bike"]) => {
  const items = itemsOf(p);
  const missing = missingOf(items, { hasBike: p.hasBike, bike });
  return { missing, missingText: missingText(items, missing) };
};

export type ItemView = { key: ItemKey; label: string; state: ItemState; text: string };
/** Itens na ordem da ficha. Placa, placa vermelha e vistoria só com moto própria */
export function itemViews(p: Pick<CourierProfile, "items" | "hasBike">): ItemView[] {
  const items = itemsOf(p);
  const bikeOnly: ItemKey[] = ["plate", "redPlate", "inspection"];
  return (Object.keys(ITEM_LABEL) as ItemKey[])
    .filter((k) => p.hasBike || !bikeOnly.includes(k))
    // a foto é opcional: quem não mandou não tem o que mostrar
    .filter((k) => k !== "face" || itemState(items, k) !== "UNKNOWN")
    .map((key) => {
      const state = itemState(items, key);
      return { key, label: ITEM_LABEL[key], state, text: (key === "catA" || key === "phone") && state === "DECLARED" ? "ele declarou" : STATE_LABEL[state] };
    });
}
export const alsoServes = (p: Pick<CourierProfile, "citySlug" | "alsoCities">) => SERVED_CITIES.filter((c) => c.slug !== p.citySlug && p.alsoCities.includes(c.slug)).map((c) => c.name);

/** O que o motoboy conferido vê da loja antes de aceitar (seção 3). Documento da loja, só no contrato */
export type StoreFacts = { name: string; address: string; city: string; uf: string; since: string; record: StoreRecord };
export const storeFacts = async (s: Pick<Store, "id" | "name" | "address" | "neighborhood" | "city" | "state" | "createdAt">, now: Date): Promise<StoreFacts> => ({
  name: s.name, address: addressOf(s), city: s.city, uf: s.state, since: s.createdAt.toISOString(), record: await storeRecord(s.id, now),
});
export const addressOf = (s: Pick<Store, "address" | "neighborhood">) => [s.address, s.neighborhood].map((x) => x.trim()).filter(Boolean).join(", ");

/** Modelo e placa que vão no contrato; null = vai com a moto da loja */
export const bikeIn = (t: DealTerms, p: Pick<CourierProfile, "bikeModel" | "plate">) => (t.bike === "COURIER" ? `${p.bikeModel.trim()}, ${p.plate}` : null);
const sawBike = (evidenceSealed: string): string | null => {
  const text = open(evidenceSealed, DEAL_SEALED.evidence);
  return text ? ((JSON.parse(text) as { bike?: string }).bike ?? null) : null;
};
/** Depois que a loja assinou, a moto dele mudou ou passou a faltar algo: o aceite dele não fecha, ela confere antes */
export const storeLooksAgain = (missingAck: string[], storeEvidence: string, t: DealTerms, p: CourierProfile): boolean =>
  missingFor(p, t.bike).missing.some((k) => !missingAck.includes(k)) || (sawBike(storeEvidence) ?? bikeIn(t, p)) !== bikeIn(t, p);

/** Contrato que já foi fechado, aberto como foi guardado; proposta ainda em pé, a leitura com o outro encoberto */
export const CONTRACT_ROW = {
  include: { store: { include: { courierEntry: true } }, profile: true, signatures: { select: { side: true, version: true, acceptedAt: true, evidenceSealed: true } } },
} satisfies Prisma.CourierDealDefaultArgs;
/** `closes`: o aceite do motoboy fecha na hora; falso = a loja ainda confirma */
export function contractView(d: Prisma.CourierDealGetPayload<typeof CONTRACT_ROW>, side: Side): (ContractView & { closes: boolean }) | null {
  if (d.contractSealed) {
    const text = open(d.contractSealed, DEAL_SEALED.contract);
    return text === null ? null : { number: d.number, closed: true, text, code: d.contractHash, modelVersion: d.modelVersion, notice: noticeOf(d.modelVersion), closes: false };
  }
  const entry = d.store?.courierEntry;
  if (d.status !== "PROPOSED" || !d.store || !d.profile || !entry) return null;
  // o texto montado aqui é o de hoje: assinatura feita no modelo antigo não vale nele (newModel, em deal.ts)
  const signed = (s: Side) => (d.modelVersion === MODEL_VERSION ? d.signatures.find((x) => x.side === s && x.version === d.version) : undefined);
  const terms = parseDealTerms(d.terms);
  const shop = signed("STORE");
  const draft = draftContract(
    contractData({ number: d.number, terms, store: d.store, entry, profile: d.profile, storeAt: shop?.acceptedAt ?? null, courierAt: signed("COURIER")?.acceptedAt ?? null, hideFrom: side }),
    d.modelVersion,
  );
  return draft && { ...draft, closes: shop !== undefined && !storeLooksAgain(d.missingAck, shop.evidenceSealed, terms, d.profile) };
}

/* ---------- um dia do combinado ---------- */

/**
 * BOOKED marcado · ARRIVED tocou em Cheguei · WORKING conferido na porta · SETTLE falta o acerto · PAY falta receber ·
 * DONE recebido · MISSED passou sem ninguém conferir · NO_SHOW a loja anotou que não apareceu · CANCELLED
 */
export type DayStage = "BOOKED" | "ARRIVED" | "WORKING" | "SETTLE" | "PAY" | "DONE" | "MISSED" | "NO_SHOW" | "CANCELLED";
export type DayView = {
  id: string; start: string; end: string; when: string; stage: DayStage;
  /** ainda tem algo a acontecer: o combinado fica entre os marcados */
  open: boolean;
  goingAt: string | null; arrivedAt: string | null; doorOkAt: string | null; endedAt: string | null;
  /** entregas ainda abertas com ele, enquanto o acerto não fecha */
  openOrders: number;
  /** o motoboy excluiu a conta: ninguém mais responde do outro lado */
  courierGone: boolean;
  /** só com a moto da loja, depois da porta */
  bike: { out: BikeNote | null; back: BikeNote | null } | null;
  /** contagem do app e o acerto que está na mesa. `version`: para sendSettlement e agreeSettlement. `grew`: entrou entrega depois do envio */
  settle: {
    version: number; by: Side | null; appCount: number; deliveries: number | null; far: number | null; extraCents: number | null; extraNote: string;
    totalCents: number | null; inssCents: number | null; netCents: number | null; sentAt: string | null; agreed: boolean; silent: boolean; grew: boolean;
  } | null;
  /** valor fechado. `late`: é o combinado por desmarcar em cima da hora */
  pay: { cents: number; late: boolean; dueAt: string; paidAt: string | null; receivedAt: string | null } | null;
  unpaid: { at: string; reply: "PAID" | "DISAGREE" | null } | null;
  noShow: { at: string; reply: "CAME" | "PROBLEM" | null; answerUntil: string } | null;
  cancelled: { at: string; by: Side | null; kind: string | null; reason: string } | null;
  /** ele pediu para mandar outro no lugar: a loja troca sem cobrança nem registro (replaceDay). Só antes de começar */
  replaceAsked: string | null;
  /** botões que valem agora para quem está na tela. Quem decide é o serviço (day.ts); isto só evita mostrar o que ele recusaria */
  can: Record<"going" | "askReplace" | "arrive" | "door" | "reopen" | "worked" | "bike" | "end" | "settle" | "agree" | "paid" | "received" | "unpaid" | "answerUnpaid" | "noShow" | "answerNoShow" | "cancel", boolean>;
};
type DayRow = CourierDay & { deal: { terms: Prisma.JsonValue } };

/** depois disso, o que ninguém respondeu deixa de contar como pendente */
const PENDING_MS = 30 * DAY;
const iso = (d: Date | null) => d?.toISOString() ?? null;

function stageOf(d: CourierDay, now: Date): DayStage {
  if (d.cancelledAt) return "CANCELLED";
  if (d.noShowAt) return "NO_SHOW";
  if (d.doorOkAt) return !d.endedAt ? "WORKING" : !d.agreedAt ? "SETTLE" : d.receivedAt || netOf(d) === 0 ? "DONE" : "PAY";
  return now > d.endsAt ? "MISSED" : d.arrivedAt ? "ARRIVED" : "BOOKED";
}
/** líquido fechado: acerto confirmado pelos dois, ou o valor por desmarcar em cima da hora */
const netOf = (d: CourierDay) => (d.totalCents !== null && (d.agreedAt || d.lateFeeCents !== null) ? d.totalCents - (d.inssCents ?? 0) : null);

/** A loja ainda tem conta com ele por este dia: em andamento, no acerto ou por pagar. A queixa de pagamento em pé vale de qualquer data */
export function unsettled(d: CourierDay, now: Date): boolean {
  if (d.receivedAt) return false;
  if (d.unpaidAt) return true;
  return (["WORKING", "SETTLE"].includes(stageOf(d, now)) || (netOf(d) ?? 0) > 0) && now.getTime() < d.endsAt.getTime() + PENDING_MS;
}

/** Dias na ordem em que vieram. Um termo que não abre tira o dia da lista em vez de derrubar a tela */
export async function dayViews(rows: DayRow[], side: Side, now: Date): Promise<DayView[]> {
  const settling = rows.filter((d) => stageOf(d, now) === "SETTLE");
  const ids = (list: DayRow[]) => [...new Set(list.map((d) => d.dealId))];
  const working = rows.filter((d) => stageOf(d, now) === "WORKING");
  const [sent, asked, counts, onRoad] = await Promise.all([
    settlementSentAt(ids(settling.filter((d) => d.closeVersion))),
    replaceAskedAt(db, ids(rows.filter((d) => stageOf(d, now) === "BOOKED"))),
    // o número guardado não diminui; a entrega que terminou depois do envio aparece logo
    Promise.all(settling.map(async (d) => [d.id, Math.max(d.appCount ?? 0, await appCount(db, d))] as const)).then((x) => new Map(x)),
    Promise.all([...working, ...settling].map(async (d) => [d.id, await openOrders(db, d)] as const)).then((x) => new Map(x)),
  ]);
  return rows.flatMap((d) => {
    let t: DealTerms;
    try {
      t = parseDealTerms(d.deal.terms);
    } catch {
      return [];
    }
    return [dayView(d, t, side, now, { app: counts.get(d.id) ?? d.appCount ?? 0, onRoad: onRoad.get(d.id) ?? 0, sentAt: sent.get(d.id) ?? null, askedAt: asked.get(d.id) ?? null })];
  });
}

function dayView(d: CourierDay, t: DealTerms, side: Side, now: Date, x: { app: number; onRoad: number; sentAt: Date | null; askedAt: Date | null }): DayView {
  const stage = stageOf(d, now);
  const [at, start, end] = [now.getTime(), d.startsAt.getTime(), d.endsAt.getTime()];
  const net = netOf(d);
  const due = d.dueAt ?? dueAt(d.endsAt, t.payWhen, t.tz);
  const [store, rider] = [side === "STORE", side === "COURIER"];
  const waiting = stage === "BOOKED" || stage === "ARRIVED";
  const doorTime = at >= start - DOOR_BEFORE_H * HOUR && at <= end;
  const answerUntil = d.noShowAt && new Date(d.noShowAt.getTime() + NO_SHOW_ANSWER_H * HOUR);
  const owes = net !== null && net > 0 && !d.receivedAt;
  const gone = d.profileId === null;
  const grew = stage === "SETTLE" && d.closeVersion > 0 && x.app > (d.appCount ?? 0);
  const noShowOpen = Boolean(answerUntil && !d.noShowReply && now <= answerUntil);
  // tocou em Cheguei e ninguém conferiu na porta até o fim: a loja ainda precisa dizer o que houve
  const unchecked = stage === "MISSED" && d.arrivedAt !== null;
  // se ninguém tocou em nada, ela ainda pode dizer, por alguns dias
  const markUntil = end + NO_SHOW_MARK_DAYS * DAY;
  const canTell = store && !gone && at > end && (d.arrivedAt !== null || at <= markUntil);
  return {
    id: d.id, start: d.startsAt.toISOString(), end: d.endsAt.toISOString(), when: whenText([{ start: d.startsAt.toISOString(), end: d.endsAt.toISOString() }], t.tz), stage,
    open: gone
      ? owes && !d.paidAt && at < end + PENDING_MS
      : waiting || stage === "WORKING" || noShowOpen || (stage === "MISSED" && canTell && !unchecked) || ((stage === "SETTLE" || owes || unchecked) && at < end + PENDING_MS),
    goingAt: iso(d.goingAt), arrivedAt: iso(d.arrivedAt), doorOkAt: iso(d.doorOkAt), endedAt: iso(d.endedAt), openOrders: x.onRoad, courierGone: gone,
    bike: t.bike === "STORE" && d.doorOkAt ? { out: bikeNote(d.bikeOut), back: bikeNote(d.bikeBack) } : null,
    settle:
      d.endedAt && !d.cancelledAt
        ? {
            version: d.closeVersion, by: d.closedBy, appCount: x.app, deliveries: d.deliveries, far: d.farDeliveries, extraCents: d.extraCents, extraNote: d.extraNote, totalCents: d.totalCents,
            inssCents: d.inssCents, netCents: d.totalCents === null ? null : d.totalCents - (d.inssCents ?? 0), sentAt: iso(x.sentAt), agreed: d.agreedAt !== null,
            silent: !d.agreedAt && x.sentAt !== null && at - x.sentAt.getTime() >= SETTLE_SILENT_H * HOUR, grew,
          }
        : null,
    pay: net === null ? null : { cents: net, late: d.lateFeeCents !== null, dueAt: due.toISOString(), paidAt: iso(d.paidAt), receivedAt: iso(d.receivedAt) },
    unpaid: d.unpaidAt && { at: d.unpaidAt.toISOString(), reply: d.unpaidReply as "PAID" | "DISAGREE" | null },
    noShow: d.noShowAt && { at: d.noShowAt.toISOString(), reply: d.noShowReply as "CAME" | "PROBLEM" | null, answerUntil: answerUntil!.toISOString() },
    cancelled: d.cancelledAt && { at: d.cancelledAt.toISOString(), by: d.cancelledBy, kind: d.cancelKind, reason: d.cancelReason },
    replaceAsked: stage === "BOOKED" ? iso(x.askedAt) : null,
    can: {
      going: rider && waiting && !d.goingAt,
      askReplace: rider && stage === "BOOKED" && at < start && !x.askedAt,
      arrive: rider && stage === "BOOKED" && doorTime,
      // quem foi anotado como falta e chegou depois ainda pode ser conferido
      door: store && (waiting || stage === "NO_SHOW") && doorTime,
      // os dois são checkDoor com `same`: encerrado cedo por engano, e o dia que passou sem ninguém conferir ("Ele trabalhou")
      reopen: store && !gone && d.doorOkAt !== null && d.endedAt !== null && !d.cancelledAt && !d.closeVersion && at < end,
      worked: canTell && (stage === "MISSED" || stage === "NO_SHOW"),
      bike: t.bike === "STORE" && d.doorOkAt !== null && !d.cancelledAt,
      end: stage === "WORKING",
      settle: stage === "SETTLE" && !gone,
      agree: stage === "SETTLE" && !gone && !grew && d.closeVersion > 0 && d.closedBy !== side,
      paid: store && owes && (!d.paidAt || (d.unpaidAt !== null && !d.unpaidReply)),
      received: rider && owes,
      unpaid: rider && !d.receivedAt && !d.unpaidAt && now > due && (net === null ? (d.doorOkAt !== null || d.arrivedAt !== null) && !d.cancelledAt : net > 0),
      answerUnpaid: store && d.unpaidAt !== null && !d.unpaidReply && !d.receivedAt,
      noShow: store && !gone && !d.cancelledAt && !d.doorOkAt && !d.noShowAt && at >= start + NO_SHOW_AFTER_MIN * MIN && at <= markUntil,
      answerNoShow: rider && noShowOpen,
      cancel: waiting || stage === "WORKING" || (store && unchecked),
    },
  };
}

/* ---------- avaliação ---------- */

export type ReviewAnswer = { asAgreed: boolean; goodWork: boolean; again: boolean };
/** `open`: pode responder agora (reviewWindow). `theirs`: só quando os dois responderam ou o prazo desta pessoa acabou */
export type ReviewView = { open: boolean; until: string | null; mine: ReviewAnswer | null; theirs: ReviewAnswer | null };
export function reviewView(d: { status: DealStatus; terms: Prisma.JsonValue; days: (ReviewDay & Pick<CourierDay, "cancelledAt">)[]; reviews: CourierReview[] }, side: Side, now: Date): ReviewView {
  const days = isClosed(d.status) ? d.days.filter((x) => !x.cancelledAt) : [];
  const said = (by: (s: Side) => boolean): ReviewAnswer | null => {
    const r = d.reviews.find((x) => by(x.by));
    return r ? { asAgreed: r.asAgreed, goodWork: r.goodWork, again: r.again } : null;
  };
  const mine = said((s) => s === side), theirs = said((s) => s !== side);
  if (!days.length) return { open: false, until: null, mine, theirs: mine && theirs };
  const { from, until } = reviewWindow(days, d.terms, side);
  return { open: !mine && now.getTime() >= from && now.getTime() <= until, until: new Date(until).toISOString(), mine, theirs: mine || now.getTime() > until ? theirs : null };
}
