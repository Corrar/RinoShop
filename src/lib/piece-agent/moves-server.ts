import "server-only";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { Prisma } from "@prisma/client";
import { STORE_BUSY, STORE_TX } from "@/lib/addons-server";
import { db } from "@/lib/db";
import { MAX_MONEY_CENTS } from "@/lib/format";
import { isTooBusy, retryLockConflict } from "@/lib/lock-retry";
import { refreshProductPages } from "@/lib/product-availability";
import { lockStore } from "@/lib/product-import-save";
import { giveBackRateLimit, rateLimit } from "@/lib/rate-limit";
import { alertBackInStockLater } from "@/lib/stock-alert";
import { countsStock, isFashion, type FashionStore, type VariantKey } from "@/lib/variants";
import { loadVariants, lockPieces, moveUnits, moveUnitsIn, type Shop, type UnitMove } from "@/lib/variants-server";
import { keep, parseAgent } from "./auto";
import { cutPrice, priceLock } from "./cut";
import { dealtPieces } from "./deals";
import { CUTS, MAX_MOVES, MAX_MOVE_QTY, type Cut, type Move, type MovesDone } from "./types";

/* ==========================================================================
   Ajudante das peças: o que ele muda no banco, sempre depois do toque da
   pessoa (ou do automático que ela ligou). As travas são as do "Vendi", do
   "Repor" e do formulário: a loja primeiro, depois as peças na ordem do id.
   Quem chama confere o dono; daqui para dentro vale só o que é da `store`.
   ========================================================================== */

type Tx = Prisma.TransactionClient;
type Store = Shop & FashionStore;
type Failed = MovesDone["failed"];

/** peças num "Baixar o preço" só */
export const MAX_CUTS = 60;
/** desmarcadas na folha: ela mostra até 60 peças, e a folga é para quem mandar mais */
const MAX_SKIPPED = 500;
const UNDO_S = 60 * 60;
/** o recibo de 60 peças tem uns 5 mil caracteres; acima disto não é nosso */
const MAX_RECEIPT = 20_000;

const CANT_READ = "Não deu para ler o pedido. Atualize a página.";
const NOT_FOUND = "Peça não encontrada. Atualize a página.";
const ONLY_FASHION = "Isto é só para lojas de roupa e calçado.";
const FAILED = "Não deu certo. Tente de novo.";
const CHANGED = "Esta peça mudou depois. Ficou como está.";
const no = (message: string): MovesDone => ({ ok: false, message, done: [], failed: [], undo: null });

/** Recusa de uma mudança só, com o texto pronto: a transação dela volta, e as outras seguem */
class Refused extends Error {
  constructor(message: string, readonly busy = false) {
    super(message);
  }
}

/* ------------------------------ recibo ------------------------------ */

/** O que cada mudança fez, com o valor de antes e o de depois: desfazer só vale enquanto está como ela deixou */
type Change =
  | { t: "units"; kind: UnitMove["kind"]; id: string; key: VariantKey | null; qty: number; row: string }
  | { t: "price"; id: string; was: number; now: number; /** a promoção que saiu porque não cabia mais */ off: number | null }
  | { t: "promo"; id: string; was: number | null; now: number | null }
  | { t: "show"; id: string; now: boolean; /** a linha que guarda a volta à venda */ row?: string };

/** O recibo é a mudança assinada, presa à loja e a uma hora: sem a assinatura, dava para criar unidades ou trocar preços por fora */
function seal(storeId: string, body: string) {
  const secret = createHash("sha256").update(`ajudante-pecas:${process.env.AUTH_SECRET ?? ""}`).digest();
  return createHmac("sha256", secret).update(JSON.stringify([storeId, body])).digest("base64url");
}
function receipt(storeId: string, changes: Change[]): string | null {
  if (!changes.length) return null;
  const body = Buffer.from(JSON.stringify({ id: randomUUID(), until: Date.now() + UNDO_S * 1000, changes })).toString("base64url");
  const text = `${body}.${seal(storeId, body)}`;
  return text.length <= MAX_RECEIPT ? text : null;
}
function readReceipt(storeId: string, text: unknown): { id: string; changes: Change[] } | null {
  if (typeof text !== "string" || text.length > MAX_RECEIPT) return null;
  const [body, sign, ...rest] = text.split(".");
  if (!body || !sign || rest.length) return null;
  const [a, b] = [Buffer.from(sign), Buffer.from(seal(storeId, body))];
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  // assinado por nós: o formato é o que gravamos
  const { id, until, changes } = JSON.parse(Buffer.from(body, "base64url").toString()) as { id: string; until: number; changes: Change[] };
  return until > Date.now() ? { id, changes } : null;
}

/* ------------------------------ ler o que chega ------------------------------ */

const inRange = (v: unknown, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v > 0 && v <= max;
const isId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 40;

const KEY = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/**
 * O id da linha de cada mudança do pedido. Com `key` (uma por cartão, feita pela tela), ele sai da loja, da chave e da
 * própria mudança: confirmar de novo porque a resposta se perdeu encontra a linha da primeira vez. A posição não entra, e a
 * quantidade também não: o que sobrou do cartão pode vir sozinho, e um número trocado não pode somar.
 */
function rowIds(storeId: string, key: string | undefined): (m: Move) => string {
  if (!key) return () => randomUUID();
  const seen = new Map<string, number>();
  return (m) => {
    const what = JSON.stringify([m.do, m.id, "key" in m && m.key ? [m.key.s, m.key.c] : null]);
    const n = seen.get(what) ?? 0;
    seen.set(what, n + 1);
    return createHash("sha256").update(JSON.stringify([storeId, key.toLowerCase(), what, n])).digest("hex").slice(0, 32);
  };
}

/** A mudança com só o que esperamos dela; null = não dá para ler */
function readMove(raw: unknown): Move | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  if (!isId(m.id)) return null;
  const id = m.id;
  if (m.do === "sell" || m.do === "add") {
    const k = m.key as { s?: unknown; c?: unknown } | null | undefined;
    if (!inRange(m.qty, MAX_MOVE_QTY)) return null;
    if (k === null) return { do: m.do, id, key: null, qty: m.qty };
    return typeof k === "object" && typeof k.s === "string" && typeof k.c === "string" ? { do: m.do, id, key: { s: k.s, c: k.c }, qty: m.qty } : null;
  }
  if (m.do === "price") return inRange(m.price, MAX_MONEY_CENTS) ? { do: "price", id, price: m.price } : null;
  if (m.do === "promo") return m.promo === null || inRange(m.promo, MAX_MONEY_CENTS) ? { do: "promo", id, promo: m.promo } : null;
  return m.do === "show" && typeof m.on === "boolean" ? { do: "show", id, on: m.on } : null;
}

/* ------------------------------ uma mudança ------------------------------ */

const inStore = <T>(storeId: string, run: (tx: Tx) => Promise<T>): Promise<T> =>
  retryLockConflict(() =>
    db.$transaction(async (tx) => {
      await lockStore(tx, storeId);
      return run(tx);
    }, { ...STORE_TX, isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }),
  );

const pieceSelect = { id: true, section: true, price: true, promoPrice: true, priceType: true, measure: true, options: true, comboItems: true, course: true, available: true, stock: true, requiresPrescription: true } as const;
type Piece = Prisma.ProductGetPayload<{ select: typeof pieceSelect }>;
/** As peças da loja, já travadas */
async function readPieces(tx: Tx, storeId: string, ids: string[]): Promise<Map<string, Piece>> {
  await lockPieces(tx, ids, storeId);
  return new Map((await tx.product.findMany({ where: { storeId, id: { in: ids } }, select: pieceSelect })).map((p) => [p.id, p]));
}

/** A promoção que vale: a gravada que não é menor que o preço não desconta nada, e voltar a ela no desfazer não faria sentido */
const promoOf = (p: Piece) => (p.promoPrice !== null && p.promoPrice < p.price ? p.promoPrice : null);

/** `change` null = já estava assim. `back` = voltou à venda. `note` = o que a pessoa precisa saber */
type Applied = { change: Change | null; back?: boolean; note?: string };

async function moveStock(store: Store, m: Extract<Move, { do: "sell" | "add" }>, id: string): Promise<Applied> {
  if (m.do === "add") {
    // sob encomenda, combo e por medida não contam unidade (a mesma regra do Repor)
    const p = await db.product.findFirst({ where: { id: m.id, storeId: store.id } });
    if (p && !countsStock(store, p)) throw new Refused("Esta peça não conta quantidade. Abra a peça para mudar.");
  }
  const kind = m.do === "sell" ? "COUNTER" : "RESTOCK";
  const { result, back, row } = await moveUnits(store, m.id, m.key, m.qty, { kind, id, once: true });
  if (!result.ok) throw new Refused(result.message, result.code === "BUSY");
  return { change: { t: "units", kind, id: m.id, key: m.key, qty: m.qty, row }, back };
}

const setPiece = (store: Store, m: Exclude<Move, { do: "sell" | "add" }>, row: string): Promise<Applied> =>
  inStore(store.id, async (tx) => {
    const p = (await readPieces(tx, store.id, [m.id])).get(m.id);
    if (!p) throw new Refused(NOT_FOUND);
    const save = (data: Prisma.ProductUpdateInput) => tx.product.update({ where: { id: p.id }, data });
    if (m.do === "show") {
      // a mesma confirmação de novo: se já saiu da loja outra vez, não religa
      if (m.on && (await tx.pieceMove.count({ where: { id: row, storeId: store.id } }))) return { change: p.available ? { t: "show", id: p.id, now: true, row } : null };
      if (m.on === p.available) return { change: null };
      if (m.on && p.stock !== null && p.stock <= 0) throw new Refused("Ponha a quantidade antes.");
      await save({ available: m.on });
      if (m.on) await tx.pieceMove.create({ data: { id: row, storeId: store.id, productId: p.id, qty: 1, kind: "BACK" } });
      return { change: { t: "show", id: p.id, now: m.on, ...(m.on ? { row } : {}) }, back: m.on };
    }
    if (m.do === "promo") {
      if (m.promo === p.promoPrice) return { change: null };
      const why = m.promo === null ? null : promoLock(p);
      if (why) throw new Refused(why);
      if (m.promo !== null && m.promo >= p.price) throw new Refused("A promoção precisa ser menor que o preço da peça.");
      await save({ promoPrice: m.promo });
      // pôs ou tirou: é escolha da pessoa, e o automático não põe outra por cima
      await keepOut(tx, store.id, [p.id]);
      return { change: { t: "promo", id: p.id, was: promoOf(p), now: m.promo } };
    }
    const why = priceLock(p);
    if (why) throw new Refused(why);
    if (m.price === p.price) return { change: null };
    // promoção igual ou maior que o preço novo deixaria de ser desconto
    const off = p.promoPrice !== null && p.promoPrice >= m.price ? p.promoPrice : null;
    await save({ price: m.price, ...(off === null ? {} : { promoPrice: null }) });
    return { change: { t: "price", id: p.id, was: p.price, now: m.price, off }, note: off === null ? undefined : "A promoção saiu, porque não era menor que o preço novo." };
  });
/** remédio de receita não pode ter promoção (Anvisa), como no formulário */
const promoLock = (p: Piece) => priceLock(p) ?? (p.requiresPrescription ? "Esta peça não pode ter promoção." : null);

/** Como as peças ficaram, para a tela se atualizar */
async function stateOf(storeId: string, ids: string[]): Promise<MovesDone["done"]> {
  const [rows, variants] = await Promise.all([db.product.findMany({ where: { storeId, id: { in: ids } }, select: { id: true, stock: true, available: true } }), loadVariants(ids)]);
  const by = new Map(rows.map((r) => [r.id, r]));
  return [...new Set(ids)].flatMap((id) => (by.has(id) ? [{ ...by.get(id)!, variants: variants.get(id) ?? [] }] : []));
}
/** As telas uma vez só, e o aviso de quem esperava a peça voltar */
function after(store: Store, back: string[]) {
  refreshProductPages(store.slug);
  if (back.length) alertBackInStockLater([...new Set(back)]);
}
const first = (failed: Failed) => failed[0]?.message;

/**
 * Faz as mudanças na ordem, cada uma na sua transação: a que falha entra em `failed` (com a posição dela) e não derruba as
 * outras. `ok` = pelo menos uma deu certo; `message` = o recado sobre as que deram, ou o motivo quando nenhuma deu.
 * `key` = a chave do cartão: repetir com a mesma não vende nem repõe de novo, e devolve o estado de agora com o recibo.
 */
export async function applyMovesTo(store: Store, raw: unknown, key?: unknown): Promise<MovesDone> {
  if (!isFashion(store)) return no(ONLY_FASHION);
  if (!Array.isArray(raw) || !raw.length) return no(CANT_READ);
  if (key !== undefined && (typeof key !== "string" || !KEY.test(key))) return no(CANT_READ);
  if (raw.length > MAX_MOVES) return no(`Faça até ${MAX_MOVES} mudanças por vez.`);
  const [changes, ids, back, notes, failed]: [Change[], string[], string[], string[], Failed] = [[], [], [], [], []];
  const rowOf = rowIds(store.id, key);
  let busy = false;
  for (const [index, sent] of raw.entries()) {
    const m = readMove(sent);
    const row = m ? rowOf(m) : "";
    if (!m || busy) {
      failed.push({ index, message: m ? STORE_BUSY : CANT_READ });
      continue;
    }
    try {
      const r = await (m.do === "sell" || m.do === "add" ? moveStock(store, m, row) : setPiece(store, m, row));
      ids.push(m.id);
      if (r.change) changes.push(r.change);
      if (r.back) back.push(m.id);
      if (r.note) notes.push(r.note);
    } catch (e) {
      // as que já foram feitas precisam do recibo: nenhum erro daqui pode subir
      if (!(e instanceof Refused) && !isTooBusy(e)) console.error("[ajudante] mudança não gravada", e);
      // a loja está travada: esperar de novo em cada uma levaria minutos
      busy = isTooBusy(e) || (e instanceof Refused && e.busy);
      failed.push({ index, message: e instanceof Refused ? e.message : busy ? STORE_BUSY : FAILED });
    }
  }
  // recusada porque outro levou antes também muda o que as telas mostram
  if (changes.length || failed.length) after(store, back);
  const message = ids.length ? [...new Set(notes)].join(" ") : first(failed);
  return { ok: ids.length > 0, ...(message ? { message } : {}), done: await stateOf(store.id, ids), failed, undo: receipt(store.id, changes) };
}

/* ------------------------------ baixar o preço ------------------------------ */

/** O automático não mexe mais nestas, só as da loja. A loja já está travada: ninguém escreve no mesmo campo ao mesmo tempo */
async function keepOut(tx: Tx, storeId: string, ids: string[]) {
  const mine = new Set((await tx.product.findMany({ where: { storeId, id: { in: ids } }, select: { id: true } })).map((p) => p.id));
  const row = mine.size ? await tx.store.findUnique({ where: { id: storeId }, select: { pieceAgent: true } }) : null;
  if (!row) return;
  const agent = parseAgent(row.pieceAgent);
  await tx.store.update({ where: { id: storeId }, data: { pieceAgent: { ...agent, kept: keep(agent.kept, ids.filter((id) => mine.has(id))) } } });
}

export type CutsDone = { items: { id: string; promo: number; /** a promoção que ela já tinha */ was: number | null }[]; failed: Failed };
/**
 * Põe `pct` por cento de desconto como promoção nas peças, todas de uma vez. Sozinho (o automático), não mexe na que já está
 * em promoção, dela ou do dia. Com `skipped` foi a pessoa que escolheu, na folha: a que tem promoção baixa se o preço novo for
 * menor, e nem as escolhidas nem as desmarcadas entram mais no automático.
 */
export async function applyCuts(store: Store, ids: readonly string[], pct: Cut, { skipped }: { skipped?: readonly string[] } = {}): Promise<CutsDone> {
  const list = [...new Set(ids)];
  if (!list.length || list.length > MAX_CUTS || !CUTS.includes(pct) || !isFashion(store)) return { items: [], failed: [] };
  const dealt = skipped ? () => false : await dealtPieces(store.id);
  const done = await inStore(store.id, async (tx) => {
    const pieces = await readPieces(tx, store.id, list);
    const out: CutsDone = { items: [], failed: [] };
    for (const id of list) {
      const p = pieces.get(id);
      const promo = p ? cutPrice(p.price, pct) : 0;
      const was = p ? promoOf(p) : null;
      const why = !p ? NOT_FOUND : (promoLock(p) ?? (promo >= p.price ? "O preço desta peça é baixo demais para o desconto." : was !== null && (!skipped || was <= promo) ? "Esta peça já está em promoção." : dealt(p) ? "Esta peça já está numa promoção do dia." : null));
      if (why) out.failed.push({ index: ids.indexOf(id), message: why });
      else out.items.push({ id, promo, was });
    }
    if (out.items.length)
      await tx.$executeRaw`
        UPDATE "Product" AS p SET "promoPrice" = v.promo, "updatedAt" = now()
        FROM unnest(${out.items.map((i) => i.id)}::text[], ${out.items.map((i) => i.promo)}::int[]) AS v(id, promo)
        WHERE p."id" = v.id AND p."storeId" = ${store.id}`;
    if (skipped) await keepOut(tx, store.id, [...out.items.map((i) => i.id), ...skipped]);
    return out;
  });
  if (done.items.length) after(store, []);
  return done;
}

/** Tira a promoção só de onde ela ainda é a que o ajudante pôs. Devolve os ids que voltaram ao preço normal */
export async function undoCuts(store: Shop, items: readonly { id: string; promo: number }[]): Promise<string[]> {
  if (!items.length) return [];
  const rows = await inStore(store.id, async (tx) => {
    await lockPieces(tx, items.map((i) => i.id), store.id);
    return tx.$queryRaw<{ id: string }[]>`
      UPDATE "Product" AS p SET "promoPrice" = NULL, "updatedAt" = now()
      FROM unnest(${items.map((i) => i.id)}::text[], ${items.map((i) => i.promo)}::int[]) AS v(id, promo)
      WHERE p."id" = v.id AND p."storeId" = ${store.id} AND p."promoPrice" = v.promo RETURNING p."id"`;
  });
  if (rows.length) after(store, []);
  return rows.map((r) => r.id);
}

/** O "Baixar o preço" da tela, com recibo. `skipped` = as que a pessoa desmarcou */
export async function cutPricesTo(store: Store, ids: unknown, pct: unknown, skipped: unknown = []): Promise<MovesDone> {
  if (!isFashion(store)) return no(ONLY_FASHION);
  if (!Array.isArray(ids) || !ids.length || !ids.every(isId) || !CUTS.includes(pct as Cut)) return no(CANT_READ);
  if (!Array.isArray(skipped) || skipped.length > MAX_SKIPPED || !skipped.every(isId)) return no(CANT_READ);
  if (ids.length > MAX_CUTS) return no(`Escolha até ${MAX_CUTS} peças por vez.`);
  let done: CutsDone;
  try {
    done = await applyCuts(store, ids, pct as Cut, { skipped });
  } catch (e) {
    if (isTooBusy(e)) return no(STORE_BUSY);
    throw e;
  }
  const { items, failed } = done;
  return {
    ok: items.length > 0,
    ...(items.length ? {} : { message: first(failed) }),
    done: await stateOf(store.id, items.map((i) => i.id)),
    failed,
    undo: receipt(store.id, items.map((i) => ({ t: "promo", id: i.id, was: i.was, now: i.promo }))),
  };
}

/* ------------------------------ desfazer ------------------------------ */

/** Volta uma mudança, com a loja e a peça já travadas. Devolve por que não deu, ou null */
async function revert(tx: Tx, store: Store, c: Change, back: string[]): Promise<string | null> {
  if (c.t === "units") {
    // a linha guardada é a prova de que ainda não foi desfeita
    if (!(await tx.pieceMove.count({ where: { id: c.row, storeId: store.id, productId: c.id } }))) return CHANGED;
    const r = await moveUnitsIn(tx, store, c.id, c.key, c.qty, { kind: c.kind, id: c.row, undo: true });
    if (r.back) back.push(c.id);
    return r.result.ok ? null : r.result.message;
  }
  const p = await tx.product.findFirst({ where: { id: c.id, storeId: store.id }, select: pieceSelect });
  if (!p) return NOT_FOUND;
  const save = (data: Prisma.ProductUpdateInput) => tx.product.update({ where: { id: p.id }, data }).then(() => null);
  if (c.t === "show") {
    // já está como antes da mudança
    if (p.available !== c.now) return null;
    if (!c.now && p.stock !== null && p.stock <= 0) return "Ponha a quantidade antes.";
    if (!c.now) back.push(c.id);
    if (c.row) await tx.pieceMove.deleteMany({ where: { id: c.row, storeId: store.id, productId: c.id } });
    return save({ available: !c.now });
  }
  if (c.t === "promo") {
    if (p.promoPrice !== c.now || (c.was !== null && c.was >= p.price)) return CHANGED;
    return save({ promoPrice: c.was });
  }
  const promo = c.off !== null && p.promoPrice === null ? c.off : p.promoPrice;
  if (p.price !== c.now || (promo !== null && promo >= c.was && promo !== c.off)) return CHANGED;
  return save({ price: c.was, promoPrice: promo });
}

/**
 * Desfaz o recibo inteiro, uma vez só, da última mudança para a primeira. O que mudou depois fica como está e entra em
 * `failed` (com a posição no recibo). Tocar de novo só devolve como as peças estão.
 */
export async function undoMovesOf(store: Store, undo: unknown): Promise<MovesDone> {
  const paper = readReceipt(store.id, undo);
  if (!paper) return no("Não deu para desfazer. O prazo é de 1 hora.");
  const ids = paper.changes.map((c) => c.id);
  const once = `ajudante-desfeito:${store.id}:${paper.id}`;
  if (!(await rateLimit(once, 1, UNDO_S)).ok) return { ok: true, done: await stateOf(store.id, ids), failed: [], undo: null };
  let done: { failed: Failed; back: string[] };
  try {
    done = await inStore(store.id, async (tx) => {
      await lockPieces(tx, ids, store.id);
      const [failed, back]: [Failed, string[]] = [[], []];
      for (let index = paper.changes.length - 1; index >= 0; index--) {
        const message = await revert(tx, store, paper.changes[index], back);
        if (message) failed.unshift({ index, message });
      }
      return { failed, back };
    });
  } catch (e) {
    await giveBackRateLimit(once);
    if (isTooBusy(e)) return no(STORE_BUSY);
    throw e;
  }
  after(store, done.back);
  const ok = done.failed.length < paper.changes.length;
  const kept = new Set(done.failed.map((f) => f.index));
  return { ok, ...(ok ? {} : { message: first(done.failed) }), done: await stateOf(store.id, ids.filter((_, i) => !kept.has(i))), failed: done.failed, undo: null };
}
