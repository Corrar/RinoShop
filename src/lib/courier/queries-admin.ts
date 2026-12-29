import "server-only";
import type { CourierCase, CourierFileKind, CourierStatus, Prisma } from "@prisma/client";
import { localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { formatDocument } from "@/lib/document";
import { servedCityBySlug } from "@/lib/served-cities";
import { getSettings } from "@/lib/settings";
import { phoneDigits } from "@/lib/utils";
import type { Why } from "./auto-check/decide";
import { approvedByAgent, BLOCKS, turnsOf, type Turn } from "./auto-check/state";
import { CASE_BAN } from "./cases";
import { isAdmin } from "./check";
import { storeUnpaidLock } from "./day";
import { checkerOn } from "./auto-check/state";
import { emailEnabled } from "@/lib/email";
import { isDraftModel, MODEL_VERSION } from "./contract";
import { DEAL_SEALED } from "./deal-view";
import { FILE_KEEP_MS, FILE_READ_MS } from "./files";
import { inNetwork } from "./photo";
import { network } from "./gate";
import { phoneCodeOf, SEALED } from "./profile";
import { courierRecord, NO_SHOW_ANSWER_H, storeRecord, type CourierRecord, type StoreRecord } from "./reviews";
import { CASE_REASONS, courierView, missingOf, missingText } from "./rules";
import { courierSecretReady, cpfHash, open } from "./secret";
import type { Fail, Items, Mode, Result, Side } from "./types";

/**
 * Leituras das telas do dono do Vitraa (/admin/motoboys): uma função por tela, devolvendo objeto simples, sem
 * nenhum campo cifrado. Quem chama já passou por requireAdmin. Abrir CPF ou contrato confere de novo e deixa
 * registro; abrir documento também (files.ts). `isTest` vai em cada linha: a tela marca o que é de teste.
 */

const DAY = 86_400_000;
const LIST_MAX = 100;
const PEOPLE_PAGE = 30;
/** denúncia grave: vai para o topo da fila mesmo quando não pausou ninguém */
const SERIOUS = ["THEFT", "FAKE_ID", "VIOLENCE"];
/** contrato fechado, mesmo que cancelado depois */
const CLOSED_DEAL = { acceptedAt: { not: null } } satisfies Prisma.CourierDealWhereInput;

const iso = (d: Date | null | undefined) => d?.toISOString() ?? null;
const dayOf = (d: Date | null) => d?.toISOString().slice(0, 10) ?? "";
const cityName = (slug: string) => servedCityBySlug(slug)?.name ?? slug;
const reasonOf = (r: string) => (Object.hasOwn(CASE_REASONS, r) ? CASE_REASONS[r as keyof typeof CASE_REASONS] : CASE_REASONS.OTHER);
const itemsOf = (p: { items: Prisma.JsonValue }) => (p.items ?? {}) as Items;
const nameOf = (p: { publicName: string; legalName: string }) => p.publicName || p.legalName || "Sem nome";

/* ---------- casos ---------- */

export type CaseRow = {
  id: string; appeal: boolean; urgent: boolean; target: "COURIER" | "STORE" | "JOB"; reason: string; openedAt: string;
  /** de quem é o caso, e o outro lado (null = conta que saiu, ou caso aberto pelo app) */
  who: string | null; other: string | null; profileId: string | null; storeId: string | null;
  /** fim da pausa que vale agora, e prazo da defesa */
  pausedUntil: string | null; defenseDue: string | null; defended: boolean; isTest: boolean;
};

const isUrgent = (c: Pick<CourierCase, "kind" | "autoPaused" | "reason">) => c.kind !== "APPEAL" && (c.autoPaused || c.kind === "IDENTITY" || SERIOUS.includes(c.reason));

async function caseRows(list: CourierCase[], now: Date): Promise<CaseRow[]> {
  const ids = (key: "profileId" | "storeId") => [...new Set(list.map((c) => c[key]).filter((id) => id !== null))];
  const [profiles, stores] = await Promise.all([
    db.courierProfile.findMany({ where: { id: { in: ids("profileId") } }, select: { id: true, publicName: true, legalName: true, isTest: true, status: true, statusUntil: true } }),
    db.store.findMany({ where: { id: { in: ids("storeId") } }, select: { id: true, name: true, isTest: true, courierEntry: { select: { pausedUntil: true } } } }),
  ]);
  return list.map((c) => {
    const p = profiles.find((x) => x.id === c.profileId), s = stores.find((x) => x.id === c.storeId);
    const courier = c.target === "COURIER";
    const until = courier ? (p?.status === "PAUSED" ? p.statusUntil : null) : (s?.courierEntry?.pausedUntil ?? null);
    const [rider, shop] = [p ? nameOf(p) : null, s?.name ?? null];
    return {
      id: c.id, appeal: c.kind === "APPEAL", urgent: isUrgent(c), target: c.target as CaseRow["target"], reason: c.kind === "APPEAL" ? "Nova análise" : reasonOf(c.reason), openedAt: c.createdAt.toISOString(),
      who: courier ? rider : shop, other: courier ? shop : rider, profileId: p?.id ?? null, storeId: s?.id ?? null,
      pausedUntil: until && until > now ? until.toISOString() : null, defenseDue: iso(c.defenseDue), defended: c.defense !== "", isTest: Boolean(p?.isTest || s?.isTest),
    };
  });
}

const openCases = (now: Date) => db.courierCase.findMany({ where: { status: { not: "CLOSED" } }, orderBy: { createdAt: "asc" }, take: 500 }).then((list) => caseRows(list, now));

/* ---------- a fila ---------- */

export type CheckRow = {
  profileId: string; name: string; city: string; sentAt: string;
  /** já está na rede e mandou uma mudança: ele não sai do ar enquanto espera */
  member: boolean;
  /** quando a faxina apaga as imagens; null = não há imagem esperando */
  goneAt: string | null; isTest: boolean;
  /** por que o agente não decidiu; null = cadastro de teste, que o agente não lê */
  why: Why | null;
};
export type StoreRow = {
  storeId: string; name: string; slug: string; city: string; signerName: string; askedAt: string; allowedAt: string | null;
  /** "" = não está pausada. `pausedUntil` null com motivo = pausa sem data */
  pauseReason: string; pausedUntil: string | null;
  /** trava por falta de pagamento, com o texto que a loja lê; "Liberar" é liftUnpaid (cases.ts) */
  lock: string | null; isTest: boolean;
};
/** Mesmo CPF em dois cadastros, ou CPF bloqueado. A pessoa só leu "Não deu para concluir. Fale com a gente." */
export type ClashRow = {
  profileId: string; name: string; at: string; banned: boolean;
  /** por que o CPF está bloqueado, já em palavras; null = não está */
  banReason: string | null;
  otherProfileId: string | null; otherName: string | null;
};
export type AdminQueue = { urgent: CaseRow[]; toCheck: CheckRow[]; reviews: CaseRow[]; reports: CaseRow[]; stores: StoreRow[]; locked: StoreRow[]; clashes: ClashRow[]; /** com o agente agora: não esperam pelo dono */ withAgent: number };

/** documentos e foto nova; a foto de quem já entrou na rede não vence */
const goneAt = (files: { kind: CourierFileKind; createdAt: Date }[], member: boolean) => {
  const at = files.filter((f) => !member || f.kind !== "PHOTO").map((f) => f.createdAt.getTime());
  return at.length ? new Date(Math.min(...at) + FILE_KEEP_MS).toISOString() : null;
};

const STORE_ENTRY = { include: { store: { select: { name: true, slug: true, city: true, isTest: true } } } } satisfies Prisma.CourierStoreDefaultArgs;
type Entry = Prisma.CourierStoreGetPayload<typeof STORE_ENTRY>;
const storeRow = (e: Entry, lock: string | null, now: Date): StoreRow => {
  const paused = (e.pausedAt || e.pausedUntil) && (!e.pausedUntil || e.pausedUntil > now);
  return {
    storeId: e.storeId, name: e.store.name, slug: e.store.slug, city: e.store.city, signerName: e.signerName, askedAt: e.askedAt.toISOString(), allowedAt: iso(e.allowedAt),
    pauseReason: paused ? e.pauseReason || "Pausada" : "", pausedUntil: paused ? iso(e.pausedUntil) : null, lock, isTest: e.store.isTest,
  };
};

/** a marca de quem saiu no meio de um caso leva o id do cadastro apagado: não aparece */
const banText = (reason: string) => (reason.startsWith(CASE_BAN) ? "Saiu no meio de um caso grave" : reason);

async function clashes(now: Date): Promise<ClashRow[]> {
  const list = await db.courierEvent.findMany({ where: { kind: "CPF_CLASH", createdAt: { gt: new Date(now.getTime() - 30 * DAY) } }, orderBy: { createdAt: "desc" }, take: LIST_MAX });
  const profiles = await db.courierProfile.findMany({ where: { id: { in: list.map((e) => e.profileId!).filter(Boolean) }, status: { in: ["DRAFT", "FIX"] } } });
  const rows: ClashRow[] = [];
  for (const p of profiles) {
    // já resolvido (o outro cadastro saiu, o bloqueio venceu) some sozinho
    const cpf = open(p.cpfSealed, SEALED.cpf);
    const hash = cpf && cpfHash(cpf);
    if (!hash) continue;
    const [other, ban] = await Promise.all([
      db.courierProfile.findFirst({ where: { cpfHash: hash, id: { not: p.id } }, select: { id: true, publicName: true, legalName: true } }),
      db.courierBan.findFirst({ where: { cpfHash: hash, until: { gt: now }, ...BLOCKS }, select: { reason: true } }),
    ]);
    if (other || ban) rows.push({ profileId: p.id, name: nameOf(p), at: list.find((e) => e.profileId === p.id)!.createdAt.toISOString(), banned: ban !== null, banReason: ban && banText(ban.reason), otherProfileId: other?.id ?? null, otherName: other ? nameOf(other) : null });
  }
  return rows;
}

const waitingWhere = { submittedAt: { not: null }, status: { in: ["PENDING", "APPROVED", "PAUSED"] as CourierStatus[] } } satisfies Prisma.CourierProfileWhereInput;
const askingWhere = { allowedAt: null, store: { deletedAt: null } } satisfies Prisma.CourierStoreWhereInput;

/** /admin/motoboys: tudo o que espera o dono do Vitraa, o mais antigo primeiro */
export async function adminQueue(now: Date): Promise<AdminQueue> {
  const [cases, waiting, asking, unpaid, clash] = await Promise.all([
    openCases(now),
    db.courierProfile.findMany({ where: waitingWhere, orderBy: { submittedAt: "asc" }, take: LIST_MAX, include: { files: { select: { kind: true, createdAt: true } } } }),
    db.courierStore.findMany({ where: askingWhere, orderBy: { askedAt: "asc" }, take: LIST_MAX, ...STORE_ENTRY }),
    db.courierStore.findMany({ where: { store: { courierDeals: { some: { days: { some: { unpaidAt: { not: null }, receivedAt: null } } } } } }, orderBy: { askedAt: "asc" }, take: LIST_MAX, ...STORE_ENTRY }),
    clashes(now),
  ]);
  const [locks, turns] = await Promise.all([Promise.all(unpaid.map((e) => storeUnpaidLock(e.storeId, now))), turnsOf(waiting, now)]);
  const soon = (c: CaseRow) => c.pausedUntil ?? "9";
  return {
    // quem está perto de voltar à rede sem decisão vem antes
    urgent: cases.filter((c) => c.urgent).sort((a, b) => soon(a).localeCompare(soon(b))),
    toCheck: waiting.flatMap((p) => {
      const turn = turns.get(p.id);
      if (turn?.by !== "PERSON") return [];
      const member = p.status !== "PENDING";
      return { why: turn.why, profileId: p.id, name: nameOf(p), city: cityName(p.citySlug), sentAt: p.submittedAt!.toISOString(), member, goneAt: goneAt(p.files, member), isTest: p.isTest };
    }),
    reviews: cases.filter((c) => !c.urgent && (c.appeal || c.defenseDue)),
    reports: cases.filter((c) => !c.urgent && !c.appeal && !c.defenseDue),
    stores: asking.map((e) => storeRow(e, null, now)),
    locked: unpaid.flatMap((e, i) => (locks[i] ? [storeRow(e, locks[i], now)] : [])),
    clashes: clash,
    withAgent: [...turns.values()].filter((t) => t.by === "AGENT").length,
  };
}

/** Número no menu do dono: só o que espera por ele, sem o mundo de teste */
export async function courierBadge(now: Date = new Date()): Promise<number> {
  const [cases, waiting, asking] = await Promise.all([
    openCases(now),
    db.courierProfile.findMany({ where: { ...waitingWhere, isTest: false }, select: { id: true, isTest: true, submittedAt: true } }).then(async (list) => [...(await turnsOf(list, now)).values()].filter((t) => t.by === "PERSON").length),
    db.courierStore.count({ where: { ...askingWhere, store: { deletedAt: null, isTest: false } } }),
  ]);
  return cases.filter((c) => !c.isTest).length + waiting + asking;
}

/* ---------- todos ---------- */

/** Lojas que já foram liberadas */
export async function adminStores(now: Date): Promise<StoreRow[]> {
  const list = await db.courierStore.findMany({ where: { allowedAt: { not: null } }, orderBy: { allowedAt: "desc" }, take: LIST_MAX, ...STORE_ENTRY });
  const locks = await Promise.all(list.map((e) => storeUnpaidLock(e.storeId, now)));
  return list.map((e, i) => storeRow(e, locks[i], now));
}

export type PersonRow = { profileId: string; name: string; legalName: string; city: string; key: string; title: string; checkedAt: string | null; waiting: boolean; isTest: boolean };

/** `q`: nome, WhatsApp ou placa. `status`: uma situação só */
export async function adminPeople(f: { q?: string; status?: CourierStatus; page?: number }, now: Date): Promise<{ rows: PersonRow[]; more: boolean }> {
  const q = (f.q ?? "").trim().slice(0, 60);
  const digits = q.replace(/\D/g, "");
  const has = (contains: string) => ({ contains, mode: "insensitive" as const });
  const page = Math.max(0, Math.trunc(f.page ?? 0) || 0);
  const list = await db.courierProfile.findMany({
    where: {
      ...(f.status ? { status: f.status } : {}),
      ...(q ? { OR: [{ publicName: has(q) }, { legalName: has(q) }, { plate: has(q.replace(/[^a-z\d]/gi, "") || q) }, ...(digits.length >= 4 ? [{ phone: { contains: digits } }] : [])] } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: page * PEOPLE_PAGE,
    take: PEOPLE_PAGE + 1,
  });
  return {
    rows: list.slice(0, PEOPLE_PAGE).map((p) => {
      const { key, title } = courierView(p, now);
      return { profileId: p.id, name: nameOf(p), legalName: p.legalName, city: cityName(p.citySlug), key, title, checkedAt: iso(p.checkedAt), waiting: p.submittedAt !== null, isTest: p.isTest };
    }),
    more: list.length > PEOPLE_PAGE,
  };
}

/* ---------- uma pessoa ---------- */

export type DealRow = { id: string; number: number; store: string; status: string; at: string; days: number; /** só com caso aberto que envolva este contrato */ canOpen: boolean };
export type AdminCourier = {
  id: string; userId: string; email: string; key: string; title: string; text: string; status: CourierStatus; statusUntil: string | null; isTest: boolean;
  /** devolver em decideProfile({ seen }): se ele mandar outra coisa enquanto o dono confere, a decisão não vale. null = nada na fila */
  sentAt: string | null; member: boolean; goneAt: string | null;
  name: string; publicName: string; birth: string; hasCpf: boolean; meiCnpj: string; phone: string; phoneOkAt: string | null;
  /** o código do papel da selfie; só enquanto está na fila */
  phoneCode: string | null;
  city: string; alsoCities: string[]; cnhExpires: string; items: Items;
  /** "Falta: … Não informou: …", como a loja lê. Nunca impede aprovar */
  missing: string;
  bike: { model: string; color: string; year: number | null; plate: string } | null; hasBag: boolean;
  invitedBy: string | null;
  /** com quem está a conferência agora; null = nada na fila */
  turn: Turn | null;
  /** quem pôs esta pessoa na rede foi o agente: dá para desfazer (undoApproval) */
  canUndo: boolean;
  /** `readable: false` = passou de 5 dias e ninguém abre mais */
  files: { kind: CourierFileKind; type: string; size: number; at: string; readable: boolean }[];
  checkedAt: string | null; createdAt: string; record: CourierRecord; deals: DealRow[]; cases: CaseRow[];
  events: { kind: string; at: string; by: string | null; data: Prisma.JsonValue }[];
};

/** Casos abertos em que este contrato entra: do dia dele, ou entre os mesmos dois lados (um lado só, quando o outro não está no caso) */
const coveringCase = (d: { profileId: string | null; storeId: string | null; days: { id: string }[] }): Prisma.CourierCaseWhereInput => {
  const side = (key: "profileId" | "storeId") => ({ OR: [{ [key]: null }, ...(d[key] ? [{ [key]: d[key] }] : [])] });
  return { status: { not: "CLOSED" }, OR: [{ dayId: { in: d.days.map((x) => x.id) } }, { AND: [side("profileId"), side("storeId"), { OR: [{ profileId: { not: null } }, { storeId: { not: null } }] }] }] };
};

async function dealRows(where: Prisma.CourierDealWhereInput): Promise<DealRow[]> {
  const deals = await db.courierDeal.findMany({
    where: { ...where, ...CLOSED_DEAL },
    orderBy: { acceptedAt: "desc" },
    take: 30,
    select: { id: true, number: true, storeName: true, status: true, acceptedAt: true, profileId: true, storeId: true, days: { select: { id: true } } },
  });
  const covered = await Promise.all(deals.map((d) => db.courierCase.count({ where: coveringCase(d) })));
  return deals.map((d, i) => ({ id: d.id, number: d.number, store: d.storeName, status: d.status, at: d.acceptedAt!.toISOString(), days: d.days.length, canOpen: covered[i] > 0 }));
}

/** /admin/motoboys/[id] */
export async function adminCourier(profileId: string, now: Date): Promise<AdminCourier | null> {
  const p = await db.courierProfile.findUnique({
    where: { id: profileId },
    include: { user: { select: { email: true } }, files: { select: { kind: true, type: true, size: true, createdAt: true }, orderBy: { kind: "asc" } } },
  });
  if (!p) return null;
  const [record, deals, cases, events, inviter, turns, byAgent] = await Promise.all([
    courierRecord([p.id], now),
    dealRows({ profileId: p.id }),
    db.courierCase.findMany({ where: { profileId: p.id }, orderBy: { createdAt: "desc" }, take: 50 }).then((list) => caseRows(list, now)),
    db.courierEvent.findMany({ where: { profileId: p.id }, orderBy: { createdAt: "desc" }, take: 50 }),
    p.invitedById ? db.store.findUnique({ where: { id: p.invitedById }, select: { name: true } }) : null,
    turnsOf([p], now),
    approvedByAgent(p.id),
  ]);
  const actors = await db.user.findMany({ where: { id: { in: [...new Set(events.map((e) => e.actorId).filter((id) => id !== null))] } }, select: { id: true, name: true } });
  const queued = p.submittedAt !== null;
  const member = p.status === "PAUSED" || inNetwork(p, now);
  const { key, title, text } = courierView(p, now);
  return {
    id: p.id, userId: p.userId, email: p.user.email, key, title, text, status: p.status, statusUntil: iso(p.statusUntil), isTest: p.isTest,
    sentAt: iso(p.submittedAt), member, goneAt: queued ? goneAt(p.files, member) : null,
    name: p.legalName, publicName: p.publicName, birth: dayOf(p.birthDate), hasCpf: p.cpfSealed !== null, meiCnpj: p.meiCnpj ? formatDocument(p.meiCnpj) : "", phone: p.phone ?? "", phoneOkAt: iso(p.phoneOkAt),
    phoneCode: queued ? phoneCodeOf(p) : null,
    city: cityName(p.citySlug), alsoCities: p.alsoCities.map(cityName), cnhExpires: dayOf(p.cnhExpires), items: itemsOf(p),
    missing: missingText(itemsOf(p), missingOf(itemsOf(p), { hasBike: p.hasBike, bike: "ANY" })),
    bike: p.hasBike ? { model: p.bikeModel, color: p.bikeColor, year: p.bikeYear, plate: p.plate ?? "" } : null, hasBag: p.hasBag,
    invitedBy: inviter?.name ?? null, turn: turns.get(p.id) ?? null, canUndo: byAgent && p.status === "APPROVED",
    files: p.files.map((f) => ({ kind: f.kind, type: f.type, size: f.size, at: f.createdAt.toISOString(), readable: f.kind === "PHOTO" || (queued && now.getTime() - f.createdAt.getTime() <= FILE_READ_MS) })),
    checkedAt: iso(p.checkedAt), createdAt: p.createdAt.toISOString(), record: record.get(p.id)!, deals, cases,
    events: events.map((e) => ({ kind: e.kind, at: e.createdAt.toISOString(), by: actors.find((u) => u.id === e.actorId)?.name ?? null, data: e.data })),
  };
}

/* ---------- um caso ---------- */

export type AdminCase = CaseRow & {
  details: string; defense: string; closed: boolean; closedAt: string | null; resolution: string;
  /** quem relatou; null = o próprio app, ou conta que saiu */
  openedBy: Side | null;
  /** o prazo da defesa já passou: "Tirar da rede" tira de verdade (antes, closeCase pausa e chama a pessoa) */
  canRemove: boolean;
  courier: { id: string; name: string; legalName: string; phone: string; key: string; title: string; record: CourierRecord } | null;
  store: { id: string; name: string; slug: string; whatsapp: string; allowed: boolean; paused: boolean; record: StoreRecord } | null;
  day: {
    id: string; dealId: string; number: number; startsAt: string; endsAt: string; arrivedAt: string | null; doorOkAt: string | null; endedAt: string | null; noShowAt: string | null; noShowReply: string | null;
    unpaidAt: string | null; unpaidReply: string | null; paidAt: string | null; receivedAt: string | null; totalCents: number | null; cancelledAt: string | null; cancelledBy: Side | null; cancelReason: string;
  } | null;
  deals: DealRow[];
  /** outros casos com a mesma pessoa ou loja relatada */
  others: CaseRow[];
};

/** Os dois lados de um caso, para o dono decidir (closeCase, cases.ts) */
export async function adminCase(caseId: string, now: Date): Promise<AdminCase | null> {
  const c = await db.courierCase.findUnique({ where: { id: caseId } });
  if (!c) return null;
  const about: Prisma.CourierCaseWhereInput = c.target === "COURIER" ? { target: "COURIER", profileId: c.profileId ?? "" } : { target: { not: "COURIER" }, storeId: c.storeId ?? "" };
  const pair = { ...(c.profileId ? { profileId: c.profileId } : {}), ...(c.storeId ? { storeId: c.storeId } : {}) };
  const [[row], p, s, day, others] = await Promise.all([
    caseRows([c], now),
    c.profileId ? db.courierProfile.findUnique({ where: { id: c.profileId } }) : null,
    c.storeId ? db.store.findUnique({ where: { id: c.storeId }, select: { id: true, name: true, slug: true, whatsapp: true, courierEntry: true } }) : null,
    c.dayId ? db.courierDay.findUnique({ where: { id: c.dayId }, include: { deal: { select: { number: true } } } }) : null,
    db.courierCase.findMany({ where: { ...about, id: { not: c.id } }, orderBy: { createdAt: "desc" }, take: 20 }).then((list) => caseRows(list, now)),
  ]);
  const [records, shop, deals] = await Promise.all([p ? courierRecord([p.id], now) : null, s ? storeRecord(s.id, now) : null, Object.keys(pair).length ? dealRows(pair) : []]);
  const e = s?.courierEntry;
  return {
    ...row, details: c.details, defense: c.defense, closed: c.status === "CLOSED", closedAt: iso(c.closedAt), resolution: c.resolution,
    openedBy: !c.openedById ? null : c.kind === "APPEAL" ? (c.target === "COURIER" ? "COURIER" : "STORE") : c.target === "COURIER" ? "STORE" : "COURIER",
    canRemove: c.kind !== "APPEAL" && c.defenseDue !== null && c.defenseDue <= now,
    courier: p ? { id: p.id, name: nameOf(p), legalName: p.legalName, phone: p.phone ?? "", ...pick(courierView(p, now)), record: records!.get(p.id)! } : null,
    store: s ? { id: s.id, name: s.name, slug: s.slug, whatsapp: s.whatsapp ?? "", allowed: Boolean(e?.allowedAt), paused: Boolean(e && (e.pausedAt || e.pausedUntil) && (!e.pausedUntil || e.pausedUntil > now)), record: shop! } : null,
    day: day
      ? {
          id: day.id, dealId: day.dealId, number: day.deal.number, startsAt: day.startsAt.toISOString(), endsAt: day.endsAt.toISOString(), arrivedAt: iso(day.arrivedAt), doorOkAt: iso(day.doorOkAt), endedAt: iso(day.endedAt),
          noShowAt: iso(day.noShowAt), noShowReply: day.noShowReply, unpaidAt: iso(day.unpaidAt), unpaidReply: day.unpaidReply, paidAt: iso(day.paidAt), receivedAt: iso(day.receivedAt), totalCents: day.totalCents,
          cancelledAt: iso(day.cancelledAt), cancelledBy: day.cancelledBy, cancelReason: day.cancelReason,
        }
      : null,
    deals, others,
  };
}
const pick = (v: { key: string; title: string }) => ({ key: v.key, title: v.title });

/* ---------- abrir CPF e contrato: sempre com registro ---------- */

const gone = (message: string): Fail => ({ ok: false, message, code: "NOT_FOUND" });

/** O CPF aparece na tela só quando o dono pede. Sem o registro, não abre */
export async function openCpf(adminId: string, profileId: string, now: Date): Promise<Result<{ cpf: string }>> {
  if (!(await isAdmin(adminId))) return gone("Cadastro não encontrado.");
  const p = await db.courierProfile.findUnique({ where: { id: profileId }, select: { id: true, cpfSealed: true } });
  const cpf = open(p?.cpfSealed, SEALED.cpf);
  if (!p || !cpf) return gone("Este cadastro não tem CPF.");
  await db.courierEvent.create({ data: { profileId: p.id, actorId: adminId, kind: "CPF_OPEN", createdAt: now } });
  return { ok: true, cpf: formatDocument(cpf) };
}

/** Contrato só com caso aberto que o envolva; sem caso, é como se não existisse */
export async function openContract(adminId: string, dealId: string, now: Date): Promise<Result<{ number: number; text: string; code: string }>> {
  const none = gone("Contrato não encontrado.");
  if (!(await isAdmin(adminId))) return none;
  const d = await db.courierDeal.findFirst({ where: { id: dealId, ...CLOSED_DEAL }, select: { id: true, number: true, profileId: true, storeId: true, contractSealed: true, contractHash: true, days: { select: { id: true } } } });
  const c = d ? await db.courierCase.findFirst({ where: coveringCase(d), select: { id: true } }) : null;
  const text = open(d?.contractSealed, DEAL_SEALED.contract);
  if (!d || !c || !text) return none;
  await db.courierEvent.create({ data: { profileId: d.profileId, storeId: d.storeId, dealId: d.id, actorId: adminId, kind: "CONTRACT_OPEN", data: { caseId: c.id }, createdAt: now } });
  return { ok: true, number: d.number, text, code: d.contractHash ?? "" };
}

/* ---------- números ---------- */

export type AdminNumbers = {
  /** quem está na rede agora, por cidade de casa */
  cities: { slug: string; name: string; people: number }[];
  /** últimos 30 dias: vagas abertas e as que tiveram contrato */
  jobs: number; filled: number;
  /** dias de trabalho começados nos últimos 30 dias, faltas que contam e queixas de "não recebi" */
  days: number; absences: number; unpaid: number;
  /** média de dias entre o envio e a decisão, nos últimos 90 dias; null = nada decidido */
  daysToCheck: number | null; decided: number;
  /** o que o agente decidiu sozinho em cada um dos últimos 7 dias, e o que ele passou para uma pessoa. O último é hoje */
  auto: { day: string; approved: number; fixes: number; person: number }[];
};

export async function adminNumbers(now: Date, isTest = false): Promise<AdminNumbers> {
  const since = new Date(now.getTime() - 30 * DAY);
  const mine: Prisma.CourierDayWhereInput = { startsAt: { gte: since, lte: now }, deal: { store: { isTest } } };
  const [people, jobs, filled, days, absences, unpaid, checks] = await Promise.all([
    db.courierProfile.findMany({ where: { isTest, checkedAt: { not: null }, status: { in: ["APPROVED", "PAUSED"] } }, select: { citySlug: true, status: true, statusReason: true, statusUntil: true, cnhExpires: true, checkedAt: true } }),
    db.courierJob.count({ where: { kind: { not: "INVITE" }, createdAt: { gte: since, lte: now }, store: { isTest } } }),
    db.courierJob.count({ where: { kind: { not: "INVITE" }, createdAt: { gte: since, lte: now }, store: { isTest }, deals: { some: CLOSED_DEAL } } }),
    db.courierDay.count({ where: { ...mine, doorOkAt: { not: null } } }),
    db.courierDay.count({ where: { ...mine, cancelledAt: null, doorOkAt: null, noShowReply: null, noShowAt: { lte: new Date(now.getTime() - NO_SHOW_ANSWER_H * 3_600_000) } } }),
    db.courierDay.count({ where: { ...mine, unpaidAt: { not: null } } }),
    db.courierEvent.findMany({ where: { kind: { in: ["CHECK", "REJECTED"] }, profileId: { not: null }, createdAt: { gte: new Date(now.getTime() - 90 * DAY), lte: now } }, select: { profileId: true, data: true } }),
  ]);
  const week = [6, 5, 4, 3, 2, 1, 0].map((n) => ({ day: localDayKey(new Date(now.getTime() - n * DAY)), approved: 0, fixes: 0, person: 0 }));
  const auto = await db.courierEvent.findMany({ where: { kind: { in: ["CHECK", "AUTO_PERSON"] }, data: { path: ["origin"], equals: "AGENT" }, profileId: { not: null }, createdAt: { gte: new Date(now.getTime() - 8 * DAY), lte: now } }, select: { profileId: true, kind: true, data: true, createdAt: true } });
  const count = new Map<string, number>();
  for (const p of people) if (courierView(p, now).canAccept) count.set(p.citySlug, (count.get(p.citySlug) ?? 0) + 1);
  const world = new Set((await db.courierProfile.findMany({ where: { isTest, id: { in: [...new Set([...checks, ...auto].map((e) => e.profileId!))] } }, select: { id: true } })).map((p) => p.id));
  const hours = checks.filter((e) => world.has(e.profileId!)).map((e) => (e.data as { waitH?: number }).waitH).filter((h) => typeof h === "number");
  for (const e of auto) {
    const row = week.find((d) => d.day === localDayKey(e.createdAt));
    if (!row || !world.has(e.profileId!)) continue;
    row[e.kind === "AUTO_PERSON" ? "person" : (e.data as { action?: string }).action === "APPROVE" ? "approved" : "fixes"]++;
  }
  return {
    auto: week,
    cities: [...count].map(([slug, n]) => ({ slug, name: cityName(slug), people: n })).sort((a, b) => b.people - a.people || a.name.localeCompare(b.name)),
    jobs, filled, days, absences, unpaid, decided: hours.length,
    daysToCheck: hours.length ? Math.round((hours.reduce((a, b) => a + b, 0) / hours.length / 24) * 10) / 10 : null,
  };
}

/* ---------- configurações ---------- */

export type NetworkSettings = {
  /** o que o dono escolheu, e o que vale agora: sem a chave ou sem o WhatsApp, a rede não liga */
  chosen: Mode; mode: Mode; missing: ("SECRET" | "PHONE")[]; cities: string[]; signupPaused: boolean;
  /** contas que pediram aviso, por cidade */
  waitlist: { slug: string; name: string; people: number }[];
  /** o que conferir antes de ligar */
  launch: { draftContract: boolean; /** sem e-mail, ninguém confirma o código do cadastro */ email: boolean; /** o agente que confere o cadastro */ checker: boolean; riders: number; storesReady: number; storesAsking: number };
};

export async function networkSettings(): Promise<NetworkSettings> {
  const real = { store: { isTest: false, deletedAt: null } };
  const [s, net, list, riders, storesReady, storesAsking] = await Promise.all([
    getSettings(), network(), db.courierEvent.findMany({ where: { kind: "WAITLIST" }, select: { data: true } }),
    db.courierProfile.count({ where: { status: "APPROVED", isTest: false } }), db.courierStore.count({ where: { ...real, allowedAt: { not: null } } }), db.courierStore.count({ where: { ...real, allowedAt: null } }),
  ]);
  const count = new Map<string, number>();
  for (const e of list) {
    const slug = (e.data as { citySlug?: string }).citySlug ?? "";
    if (servedCityBySlug(slug)) count.set(slug, (count.get(slug) ?? 0) + 1);
  }
  return {
    chosen: (["SIGNUP", "ON"] as const).find((m) => m === s.courierNetwork) ?? "OFF", mode: net.mode, cities: net.cities, signupPaused: net.signupPaused,
    missing: [...(courierSecretReady() ? [] : (["SECRET"] as const)), ...(phoneDigits(s.supportPhone) ? [] : (["PHONE"] as const))],
    waitlist: [...count].map(([slug, people]) => ({ slug, name: cityName(slug), people })).sort((a, b) => b.people - a.people),
    launch: { draftContract: isDraftModel(MODEL_VERSION), email: emailEnabled(), checker: checkerOn(), riders, storesReady, storesAsking },
  };
}
