import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { storeZone } from "@/lib/store-zone";
import { phoneDigits } from "@/lib/utils";
import { cardDataSchema, customerOf, customersOf, seenDay, type CardData, type Clock, type Customer, type LightCard } from "./light-rules";
import { phoneKey } from "./same-person";
import { openJson, sealJson } from "./secret";
import { BROKEN, quiet, type SaveResult } from "./server";
import { MAX_CLIENTS } from "./types";

/**
 * Área Clientes. A lista nasce dos pedidos do último ano, um por telefone; a ficha curta (StoreClient com `light: true`)
 * só existe depois que a pessoa anota algo, marca a volta ou cadastra à mão. Toda função recebe a loja de quem está
 * logado e só enxerga as fichas `light`: as de pacientes são de server.ts. Nada daqui vai para IA, aviso, e-mail ou
 * registro de erro.
 */
const DAYS = 365;
/** teto de pedidos lidos para montar a lista: muito acima do que uma loja pequena faz em um ano */
const MAX_ORDERS = 5000;
/** últimos atendimentos na página da pessoa */
const SHOWN = 8;
const GONE = "Não achei essa pessoa.";

const CARD = { id: true, name: true, phone: true, returnOn: true, lastSeenOn: true, calledOn: true, createdAt: true } as const;
const ORDER = { id: true, customerName: true, customerPhone: true, channel: true, status: true, preferredSlot: true, createdAt: true, completedAt: true } as const;
type Tx = Prisma.TransactionClient;
const ends = (key: string) => ({ endsWith: key.slice(-8) });
const SEALED = { ...CARD, data: true } as const;
type Sealed = LightCard & { data: string };
const openCard = (storeId: string, c: Sealed) => openJson("light", storeId, c.id, c.data, cardDataSchema);
/** com os números antigos, que moram na cifra */
const withOld = (storeId: string, c: Sealed) => ({ ...c, was: openCard(storeId, c)?.was ?? [] });

async function clockOf(storeId: string, now: Date): Promise<Clock> {
  const s = await db.store.findUnique({ where: { id: storeId }, select: { state: true } });
  return { now, tz: storeZone(s?.state) };
}

/** Pedidos que contam para a lista. Conta apagada fica sem telefone, e sai sozinha */
const orderWhere = (storeId: string, now: Date) => ({ storeId, status: { not: "CANCELLED" }, customerPhone: { not: "" }, createdAt: { gte: new Date(now.getTime() - DAYS * 86_400_000) } }) satisfies Prisma.OrderWhereInput;

export async function listCustomers(storeId: string, now = new Date()): Promise<Customer[]> {
  return quiet("listar os clientes", async () => {
    const [clock, cards, orders] = await Promise.all([
      clockOf(storeId, now),
      db.storeClient.findMany({ where: { storeId, light: true }, select: SEALED, orderBy: { createdAt: "desc" }, take: MAX_CLIENTS }),
      db.order.findMany({ where: orderWhere(storeId, now), select: ORDER, orderBy: { createdAt: "desc" }, take: MAX_ORDERS }),
    ]);
    return customersOf(cards.map((c) => withOld(storeId, c)), orders, clock);
  });
}

/** Quantos chamar de volta hoje, para o Início. Sem ninguém com a data vencida, nem olha os pedidos */
export async function lightToCall(storeId: string, today: string): Promise<{ count: number }> {
  const due = await quiet("contar quem volta", () => db.storeClient.count({ where: { storeId, light: true, returnOn: { lte: today } } }));
  return { count: due ? (await listCustomers(storeId)).filter((c) => c.due).length : 0 };
}

/* ------------------------------ uma pessoa ------------------------------ */

/** `keys`: o número de agora e os antigos */
type Found = { card: Sealed | null; name: string; phone: string; keys: string[] };

/** De quem é este número: de quem o usa agora ou, se ninguém, de quem já usou */
async function cardByPhone(tx: Tx, storeId: string, key: string): Promise<Sealed | null> {
  const now = (await tx.storeClient.findMany({ where: { storeId, light: true, phone: ends(key) }, select: SEALED, orderBy: { createdAt: "asc" } })).find((c) => phoneKey(c.phone) === key);
  return now ?? (await tx.storeClient.findMany({ where: { storeId, light: true }, select: SEALED, orderBy: { createdAt: "asc" } })).find((c) => openCard(storeId, c)?.was.includes(key)) ?? null;
}
const ofCard = (storeId: string, card: Sealed): Found => ({ card, name: card.name, phone: card.phone, keys: [phoneKey(card.phone) ?? [], withOld(storeId, card).was].flat() });

/** `id`: o da ficha ou o de um pedido da pessoa */
async function find(tx: Tx, storeId: string, id: string): Promise<Found | null> {
  const card = await tx.storeClient.findFirst({ where: { id, storeId, light: true }, select: SEALED });
  if (card) return ofCard(storeId, card);
  const o = await tx.order.findFirst({ where: { id, storeId, status: { not: "CANCELLED" } }, select: { customerName: true, customerPhone: true } });
  const key = o && phoneKey(o.customerPhone);
  if (!key) return null;
  const owner = await cardByPhone(tx, storeId, key);
  if (owner) return ofCard(storeId, owner);
  return { card: null, name: o.customerName.trim().replace(/\s+/g, " ").slice(0, 80) || "Sem nome", phone: phoneDigits(o.customerPhone), keys: [key] };
}

export type CustomerPage = Customer & {
  /** null = ainda não tem ficha */
  card: (Pick<CardData, "fields" | "note"> & { /** a cifra não abriu: a tela avisa e não deixa gravar por cima */ broken: boolean }) | null;
  /** do mais novo para o mais antigo. `items` vazio: a loja não mostra o serviço */
  visits: { id: string; day: string; items: string }[];
  /** centavos do que foi concluído, desde sempre. null = esta loja não mostra (saúde, advocacia) ou nada ainda */
  spent: number | null;
};

/** `services`: esta loja pode mostrar o que a pessoa fez (cardOf) */
export async function getCustomer(storeId: string, id: string, services: boolean, now = new Date()): Promise<CustomerPage | null> {
  return quiet("abrir o cliente", async () => {
    const [clock, who] = await Promise.all([clockOf(storeId, now), find(db, storeId, id)]);
    if (!who) return null;
    const { keys } = who;
    const orders = keys.length ? (await db.order.findMany({ where: { ...orderWhere(storeId, now), OR: keys.map((k) => ({ customerPhone: ends(k) })) }, select: ORDER, orderBy: { createdAt: "desc" } })).filter((o) => keys.includes(phoneKey(o.customerPhone) ?? "")) : [];
    const seen = orders.flatMap((o) => seenDay(o, clock)?.concat("|", o.id) ?? []).sort().reverse().slice(0, SHOWN);
    const names = services && seen.length ? await itemsOf(seen.map((s) => s.slice(11))) : new Map<string, string>();
    const paid = services && keys.length ? await db.order.findMany({ where: { storeId, channel: "APP", status: "COMPLETED", OR: keys.map((k) => ({ customerPhone: ends(k) })) }, select: { customerPhone: true, total: true } }) : [];
    const spent = paid.filter((o) => keys.includes(phoneKey(o.customerPhone) ?? "")).reduce((n, o) => n + o.total, 0);
    const base = who.card || orders.length ? customerOf(who.card, orders, clock) : empty(id, who);
    const data = who.card && openCard(storeId, who.card);
    return {
      ...base,
      card: who.card && { fields: data?.fields ?? {}, note: data?.note ?? "", broken: data === null },
      visits: seen.map((s) => ({ id: s.slice(11), day: s.slice(0, 10), items: names.get(s.slice(11)) ?? "" })),
      spent: spent || null,
    };
  });
}
/** o único pedido é de mais de um ano */
const empty = (id: string, { name, phone }: Found): Customer => ({ id, name, phone, last: null, times: 0, next: null, returnOn: null, calledOn: null, due: false });

async function itemsOf(ids: string[]): Promise<Map<string, string>> {
  const rows = await db.order.findMany({ where: { id: { in: ids } }, select: { id: true, items: true } });
  return new Map(rows.map((o) => [o.id, (Array.isArray(o.items) ? (o.items as { name?: unknown }[]) : []).flatMap((i) => (typeof i?.name === "string" ? i.name : [])).join(", ")]));
}

/** Trava a loja e acha a pessoa; sem ficha, cria a dela. Com a loja travada, dois toques não criam duas. `refuse`: motivo para parar antes de criar */
async function withCard<T>(storeId: string, id: string, run: (tx: Tx, card: Sealed) => Promise<T>, refuse?: (tx: Tx, who: Found) => Promise<string | null>): Promise<T | { ok: false; error: string }> {
  return quiet("guardar o cliente", () =>
    db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
      // a pessoa pode estar apagando a conta agora: o pedido travado diz se o telefone ainda é dela
      await tx.$queryRaw`SELECT 1 FROM "Order" WHERE "id" = ${id} AND "storeId" = ${storeId} FOR UPDATE`;
      const who = await find(tx, storeId, id);
      if (!who) return { ok: false as const, error: GONE };
      const no = await refuse?.(tx, who);
      if (no) return { ok: false as const, error: no };
      const card = who.card ?? (await create(tx, storeId, who.name, who.phone));
      return card ? run(tx, card) : { ok: false as const, error: FULL };
    }),
  );
}
const FULL = `Você já tem ${MAX_CLIENTS} fichas, que é o limite.`;

async function create(tx: Tx, storeId: string, name: string, phone: string) {
  if ((await tx.storeClient.count({ where: { storeId, light: true } })) >= MAX_CLIENTS) return null;
  const id = randomUUID();
  return tx.storeClient.create({ data: { id, storeId, light: true, name, phone: phone.slice(0, 13), data: sealJson("light", storeId, id, cardDataSchema.parse({})) }, select: SEALED });
}

/** `fields` só com os campos desta profissão: os que ela não mostra continuam guardados */
export const saveCard = (storeId: string, id: string, input: { fields: Record<string, string>; note: string }): Promise<SaveResult> =>
  withCard(storeId, id, async (tx, card): Promise<SaveResult> => {
    const was = openCard(storeId, card);
    if (!was) return { ok: false, error: BROKEN };
    const fields = Object.fromEntries(Object.entries({ ...was.fields, ...input.fields }).filter(([, v]) => v));
    await tx.storeClient.update({ where: { id: card.id }, data: { data: sealJson("light", storeId, card.id, cardDataSchema.parse({ ...was, fields, note: input.note })) } });
    return { ok: true, id: card.id };
  });

const TAKEN = "Este número já é de outra ficha.";
/**
 * Corrige nome e WhatsApp; o pedido fica como está. Um número, uma pessoa: o de outra ficha é recusado, e o antigo
 * fica guardado na cifra quando há pedido com ele, para esse pedido não virar uma segunda pessoa na lista.
 */
export const editCustomer = (storeId: string, id: string, name: string, phone: string): Promise<SaveResult> => {
  const key = phoneKey(phone);
  if (!key) return Promise.resolve({ ok: false, error: "Informe DDD e número." });
  return withCard(
    storeId,
    id,
    async (tx, card): Promise<SaveResult> => {
      const data = openCard(storeId, card);
      if (!data) return { ok: false, error: BROKEN };
      const old = phoneKey(card.phone);
      const used = old && old !== key && (await tx.order.findMany({ where: { storeId, customerPhone: ends(old) }, select: { customerPhone: true } })).some((o) => phoneKey(o.customerPhone) === old);
      const was = [...new Set([...data.was, ...(used ? [old] : [])])].filter((k) => k !== key).slice(-10);
      await tx.storeClient.update({ where: { id: card.id }, data: { name, phone, data: sealJson("light", storeId, card.id, { ...data, was }) } });
      return { ok: true, id: card.id };
    },
    async (tx, who) => {
      const owner = await cardByPhone(tx, storeId, key);
      return owner && owner.id !== who.card?.id ? TAKEN : null;
    },
  );
};

/** Marca o dia da volta. O chamado antigo não vale para a data nova */
export const setCustomerReturn = (storeId: string, id: string, returnOn: string, today: string): Promise<SaveResult> =>
  withCard(storeId, id, async (tx, card): Promise<SaveResult> => {
    await tx.storeClient.update({ where: { id: card.id }, data: { returnOn, lastSeenOn: today, calledOn: null } });
    return { ok: true, id: card.id };
  });

export const clearCustomerReturn = async (storeId: string, id: string): Promise<boolean> =>
  (await quiet("tirar a volta", () => db.storeClient.updateMany({ where: { id, storeId, light: true }, data: { returnOn: null, lastSeenOn: null, calledOn: null } }))).count > 0;

/** Foi chamado hoje: sai da fila por alguns dias. Só quem ainda tem volta marcada */
export const setCustomerCalled = async (storeId: string, id: string, today: string): Promise<boolean> =>
  (await quiet("anotar o chamado", () => db.storeClient.updateMany({ where: { id, storeId, light: true, returnOn: { not: null } }, data: { calledOn: today } }))).count > 0;

/** Cadastra à mão. Quem já está na lista com este número é devolvido como está, sem repetir */
export const addCustomer = (storeId: string, name: string, phone: string, now = new Date()): Promise<SaveResult & { known?: true }> =>
  quiet("cadastrar o cliente", () =>
    db.$transaction(async (tx): Promise<SaveResult & { known?: true }> => {
      await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${storeId} FOR UPDATE`;
      const key = phoneKey(phone);
      if (!key) return { ok: false, error: "Informe DDD e número." };
      const card = await cardByPhone(tx, storeId, key);
      if (card) return { ok: true, id: card.id, known: true };
      const orders = await tx.order.findMany({ where: { ...orderWhere(storeId, now), customerPhone: ends(key) }, select: { id: true, customerPhone: true }, orderBy: { createdAt: "desc" } });
      const order = orders.find((o) => phoneKey(o.customerPhone) === key);
      if (order) return { ok: true, id: order.id, known: true };
      const made = await create(tx, storeId, name, phone);
      return made ? { ok: true, id: made.id } : { ok: false, error: FULL };
    }),
  );

/** Apaga o que foi anotado. Quem tem pedido continua na lista, sem ficha */
export const removeCard = async (storeId: string, id: string): Promise<boolean> => (await quiet("apagar a ficha", () => db.storeClient.deleteMany({ where: { id, storeId, light: true } }))).count > 0;

/* ------------------------------ a confirmação ------------------------------ */

/** Marca nos eventos da loja: ela já confirmou que só anota o que o cliente autorizou. Store.clientsTermsAt não serve: é o aceite das fichas de pacientes, e liga a área delas */
const TERMS = "CUSTOMERS_TERMS";
export const termsOk = async (storeId: string): Promise<boolean> => (await db.storeEvent.findFirst({ where: { storeId, type: TERMS }, select: { id: true } })) !== null;
export const acceptTerms = async (storeId: string): Promise<void> => void (await db.storeEvent.create({ data: { storeId, type: TERMS } }));

/* ------------------------------ conta apagada ------------------------------ */

/** Quem apagou a conta leva as fichas curtas com o telefone dos pedidos dela, o de agora ou um antigo, nas lojas em que pediu. Chame depois de os pedidos perderem o telefone */
export async function dropCardsOf(tx: Tx, orders: readonly { storeId: string; customerPhone: string }[]): Promise<void> {
  const keys = new Set(orders.flatMap((o) => phoneKey(o.customerPhone)?.concat("@", o.storeId) ?? []));
  if (!keys.size) return;
  const rows = await tx.storeClient.findMany({
    where: { light: true, storeId: { in: [...new Set(orders.map((o) => o.storeId))] } },
    select: { ...SEALED, storeId: true },
  });
  const ids = rows.filter((c) => ofCard(c.storeId, c).keys.some((k) => keys.has(`${k}@${c.storeId}`))).map((c) => c.id);
  if (ids.length) await tx.storeClient.deleteMany({ where: { id: { in: ids } } });
}
