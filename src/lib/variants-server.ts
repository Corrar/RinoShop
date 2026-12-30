import "server-only";
import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { isTooBusy, retryLockConflict } from "./lock-retry";
import { refreshProductPages } from "./product-availability";
import { giveBackRateLimit, rateLimit } from "./rate-limit";
import { alertBackInStockLater } from "./stock-alert";
import { MAX_VARIANT_QTY, cleanVariants, qtyOf, sameVariant, totalOf, variantText, type Variant, type VariantKey } from "./variants";

/* ==========================================================================
   Quantidade por tamanho e cor no banco. Toda mudança trava primeiro a linha
   do produto, na ordem do id (a mesma do pedido, lib/orders.ts), e refaz
   Product.stock com a soma antes de soltar: a soma nunca fica diferente.
   Peça com linhas aqui: ninguém mais escreve em Product.stock.
   ========================================================================== */

type Tx = Prisma.TransactionClient;

/** Recusa do pedido, com o texto que o cliente lê */
export class VariantError extends Error {}

/** As quantidades de cada peça. Peça que não usa quantidade por tamanho fica de fora do mapa */
export async function loadVariants(productIds: readonly string[], client: Tx = db): Promise<Map<string, Variant[]>> {
  const out = new Map<string, Variant[]>();
  if (!productIds.length) return out;
  const rows = await client.productVariant.findMany({
    where: { productId: { in: [...new Set(productIds)] } },
    orderBy: { id: "asc" },
    select: { productId: true, sizeId: true, colorId: true, qty: true },
  });
  for (const r of rows) {
    const v = { s: r.sizeId, c: r.colorId, q: r.qty };
    const list = out.get(r.productId);
    if (list) list.push(v);
    else out.set(r.productId, [v]);
  }
  return out;
}

type Locked = { id: string; name: string; options: unknown; stock: number | null; available: boolean };
/**
 * Trava as peças na ordem do id. `storeId` ausente = já conferido por quem chamou. O cancelamento, que devolve variações e
 * estoque comum em dois passos, trava todas de uma vez antes: assim não cruza com um pedido entrando
 */
export async function lockPieces(tx: Tx, ids: readonly string[], storeId?: string): Promise<Locked[]> {
  const rows = await tx.$queryRaw<(Locked & { storeId: string })[]>`
    SELECT "id", "name", "options", "stock", "available", "storeId" FROM "Product" WHERE "id" = ANY(${[...new Set(ids)]}::text[]) ORDER BY "id" COLLATE "C" FOR UPDATE`;
  return storeId === undefined ? rows : rows.filter((r) => r.storeId === storeId);
}

/** Product.stock = soma. Sem unidade sai de venda; `back` = o que tinha esgotado volta à venda */
const refreshSum = (tx: Tx, productId: string, back: boolean) => tx.$executeRaw`
  UPDATE "Product" AS p SET "stock" = v.total, "updatedAt" = now(),
    "available" = CASE WHEN v.total <= 0 THEN false WHEN ${back} AND p."stock" <= 0 THEN true ELSE p."available" END
  FROM (SELECT COALESCE(SUM("qty"), 0)::int AS total FROM "ProductVariant" WHERE "productId" = ${productId}) AS v
  WHERE p."id" = ${productId}`;

const takeOne = (tx: Tx, productId: string, key: VariantKey, qty: number) => tx.$executeRaw`
  UPDATE "ProductVariant" SET "qty" = "qty" - ${qty}, "updatedAt" = now()
  WHERE "productId" = ${productId} AND "sizeId" = ${key.s} AND "colorId" = ${key.c} AND "qty" >= ${qty}`;
const giveOne = (tx: Tx, productId: string, key: VariantKey, qty: number) => tx.$executeRaw`
  UPDATE "ProductVariant" SET "qty" = "qty" + ${qty}, "updatedAt" = now()
  WHERE "productId" = ${productId} AND "sizeId" = ${key.s} AND "colorId" = ${key.c}`;

/** `key` = variantKeyOf(options, escolhas) feito no servidor; null = a peça não tem tamanho nem cor */
export type VariantLine = { productId: string; name: string; qty: number; key: VariantKey | null };

/** Linhas da mesma variação juntas, por peça */
function byPiece<K extends VariantKey | null>(lines: readonly { productId: string; qty: number; key: K }[]) {
  const out = new Map<string, { key: K; qty: number }[]>();
  for (const l of lines) {
    const list = out.get(l.productId) ?? [];
    const same = list.find((x) => (x.key && l.key ? sameVariant(x.key, l.key) : x.key === l.key));
    if (same) same.qty += l.qty;
    else list.push({ key: l.key, qty: l.qty });
    out.set(l.productId, list);
  }
  return out;
}

/**
 * Baixa as variações do pedido, dentro da transação dele. Devolve os ids das peças que têm quantidade por tamanho: só as
 * OUTRAS seguem para reserveStock (nestas Product.stock já saiu certo). Falta unidade ou escolha: VariantError, e a
 * transação inteira volta.
 */
export async function takeVariants(tx: Tx, storeId: string, lines: readonly VariantLine[]): Promise<Set<string>> {
  const wanted = byPiece(lines);
  if (!wanted.size) return new Set();
  // trava também as peças comuns: a loja não liga a quantidade por tamanho entre esta leitura e o reserveStock
  const pieces = await lockPieces(tx, [...wanted.keys()], storeId);
  const now = await loadVariants(pieces.map((p) => p.id), tx);
  const taken = new Set<string>();
  for (const p of pieces) {
    const variants = now.get(p.id);
    if (!variants) continue;
    const name = lines.find((l) => l.productId === p.id)!.name;
    for (const { key, qty } of wanted.get(p.id)!) {
      if (!key || !variants.some((v) => sameVariant(v, key))) throw new VariantError(`Escolha de novo o tamanho de ${name}. A loja mudou as opções.`);
      if (await takeOne(tx, p.id, key, qty)) continue;
      const left = qtyOf(variants, key);
      const label = `${name} (${variantText(p.options, key)})`;
      throw new VariantError(
        left <= 0
          ? `${label} acabou de esgotar. Tire da sacola e envie de novo.`
          : `Só ${left === 1 ? "resta 1 unidade" : `restam ${left} unidades`} de ${label}. Ajuste a quantidade na sacola.`,
      );
    }
    await refreshSum(tx, p.id, false);
    taken.add(p.id);
  }
  return taken;
}

/**
 * Pedido cancelado devolve as variações que baixou. A variação que a loja apagou não volta (a peça não tem mais aquele
 * tamanho). Devolve os ids das peças que receberam unidade, para o "Avise-me quando voltar".
 */
export async function giveBackVariants(tx: Tx, lines: readonly { productId: string; qty: number; key: VariantKey }[]): Promise<string[]> {
  const wanted = byPiece(lines.filter((l) => l.qty > 0));
  if (!wanted.size) return [];
  const back: string[] = [];
  for (const p of await lockPieces(tx, [...wanted.keys()])) {
    let hits = 0;
    for (const { key, qty } of wanted.get(p.id)!) hits += await giveOne(tx, p.id, key, qty);
    if (!hits) continue;
    await refreshSum(tx, p.id, true);
    back.push(p.id);
  }
  return back;
}

export type SetVariantsOptions = {
  /** o que a tela mostrava ao abrir: a quantidade que a pessoa não mudou fica como está no banco (um pedido pode ter baixado) */
  before?: readonly Variant[] | null;
  /** "À venda" escolhido na tela. Sem ele, só o que estava com estoque zerado volta à venda */
  available?: boolean;
};
/**
 * Grava a grade da peça e a soma em Product.stock. Chame DEPOIS de gravar `options`: só valem os tamanhos e cores que
 * estão lá (o apagado leva a quantidade junto) e a combinação que não veio fica com 0.
 * "keep" = as mesmas quantidades, só acertando com as opções novas; null = a peça deixa de ter quantidade por tamanho
 * (Product.stock fica como estava). Devolve a soma, ou null se a peça não usa quantidade por tamanho.
 */
export async function setVariants(tx: Tx, productId: string, variants: readonly Variant[] | null | "keep", { before, available }: SetVariantsOptions = {}): Promise<number | null> {
  const [piece] = await lockPieces(tx, [productId]);
  if (!piece) return null;
  const now = (await loadVariants([productId], tx)).get(productId) ?? [];
  const sent = variants === "keep" ? now : variants;
  const grid = sent === null || (variants === "keep" && !now.length) ? [] : cleanVariants(sent, piece.options);
  if (!grid.length) {
    if (now.length) await tx.productVariant.deleteMany({ where: { productId } });
    return null;
  }
  const rows = grid.map((v) => {
    const cur = now.find((x) => sameVariant(x, v));
    const was = before?.find((x) => sameVariant(x, v));
    return { ...v, q: cur && was && was.q === v.q ? cur.q : v.q, cur };
  });
  const gone = now.filter((x) => !grid.some((v) => sameVariant(v, x)));
  if (gone.length) await tx.productVariant.deleteMany({ where: { productId, OR: gone.map((x) => ({ sizeId: x.s, colorId: x.c })) } });
  const fresh = rows.filter((r) => !r.cur);
  if (fresh.length) await tx.productVariant.createMany({ data: fresh.map((r) => ({ productId, sizeId: r.s, colorId: r.c, qty: r.q })) });
  const changed = rows.filter((r) => r.cur && r.cur.q !== r.q);
  if (changed.length)
    await tx.$executeRaw`
      UPDATE "ProductVariant" AS p SET "qty" = v.qty, "updatedAt" = now()
      FROM unnest(${changed.map((r) => r.s)}::text[], ${changed.map((r) => r.c)}::text[], ${changed.map((r) => r.q)}::int[]) AS v(s, c, qty)
      WHERE p."productId" = ${productId} AND p."sizeId" = v.s AND p."colorId" = v.c`;
  await refreshSum(tx, productId, true);
  const total = totalOf(rows);
  if (available !== undefined) await tx.product.update({ where: { id: productId }, data: { available: available && total > 0 } });
  return total;
}

/* ------------------------------ balcão ------------------------------ */

/** Tempo para esperar uma importação que está com a loja travada (o mesmo de STORE_TX, lib/addons-server.ts) */
const WAIT = { timeout: 20_000, maxWait: 10_000 } as const;
export type Shop = { id: string; slug: string };
/** `left` = quantas sobraram desta variação; `stock` e `variants` = a peça agora, para a tela se atualizar */
export type CounterDone = { ok: true; left: number; stock: number; variants: Variant[] };
export type CounterRefused = {
  ok: false;
  /** GONE: outro levou antes; CHOOSE: falta dizer o tamanho; NO_QTY: a peça não tem quantidade informada; BUSY: a loja está sendo gravada */
  code: "NOT_FOUND" | "CHOOSE" | "NO_QTY" | "GONE" | "INVALID" | "BUSY";
  message: string;
  stock?: number | null;
  variants?: Variant[];
};

const refuse = (code: CounterRefused["code"], message: string, now?: { stock: number | null; variants: Variant[] }): CounterRefused => ({ ok: false, code, message, ...now });
const NOT_FOUND = refuse("NOT_FOUND", "Peça não encontrada. Atualize a página.");
const BUSY = refuse("BUSY", "A loja está sendo atualizada. Tente de novo em instantes.");
const okQty = (qty: number) => Number.isInteger(qty) && qty > 0 && qty <= MAX_VARIANT_QTY;
/** o mesmo limite do campo "Quantidade" da peça */
const MAX_STOCK = 99_999;

/**
 * O que girou (PieceMove). COUNTER = vendida no balcão; RESTOCK = chegou. `id` é o da linha: o recibo do "Desfazer" aponta para
 * ela. `once` = o id veio da chave do pedido: se a linha já existe, a primeira vez chegou e nada é feito de novo
 */
export type UnitMove = { kind: "COUNTER" | "RESTOCK"; id: string; undo?: boolean; once?: boolean };
export type Moved = { result: CounterDone | CounterRefused; /** voltou à venda: avisar quem esperava */ back: boolean; /** o id que a linha ficou tendo */ row: string };
/** A linha da peça que estava fora da loja leva esta marca no id: ao desfazer, ela continua fora */
const HIDDEN = "-fora";

/**
 * Baixa ou soma unidades, dentro da transação de quem chama, e guarda (ou, no desfazer, apaga) a linha do que girou. Desfazer
 * uma reposição de que já saiu peça tira só o que ainda tem: nunca fica negativo. Não muda nada quando recusa.
 */
export async function moveUnitsIn(tx: Tx, store: Shop, productId: string, key: VariantKey | null, qty: number, { kind, id, undo = false, once = false }: UnitMove): Promise<Moved> {
  const no = (result: CounterRefused): Moved => ({ result, back: false, row: id });
  if (typeof productId !== "string" || !okQty(qty) || (key && (typeof key.s !== "string" || typeof key.c !== "string"))) return no(refuse("INVALID", "Não deu para ler a quantidade. Atualize a página."));
  // a linha guardada aponta para a loja: a trava dela vem antes da peça, na ordem do pedido e do Repor, senão um trava o outro
  await tx.$queryRaw`SELECT 1 FROM "Store" WHERE "id" = ${store.id} FOR KEY SHARE`;
  const [piece] = await lockPieces(tx, [productId], store.id);
  if (!piece) return no(NOT_FOUND);
  const read = async () => (await loadVariants([productId], tx)).get(productId) ?? [];
  const variants = await read();
  const now = { stock: piece.stock, variants };
  if (once) {
    // com a peça travada: das duas que chegam juntas, a segunda já vê a linha da primeira
    const done = await tx.pieceMove.findFirst({ where: { id: { in: [id, id + HIDDEN] }, storeId: store.id, productId } });
    if (done && done.qty !== qty) return no(refuse("INVALID", `A mudança em ${piece.name} já foi salva com outra quantidade. Confira a peça.`, now));
    if (done) return { result: { ok: true, left: key ? qtyOf(variants, key) : (piece.stock ?? 0), stock: piece.stock ?? 0, variants }, back: false, row: done.id };
  }
  const sell = (kind === "COUNTER") !== undo;
  if (variants.length) {
    if (!key || !variants.some((v) => sameVariant(v, key))) return no(refuse("CHOOSE", key ? "Este tamanho não existe mais na peça. Escolha outro." : "Escolha o tamanho.", now));
  } else {
    // tamanho único: só Product.stock
    if (piece.stock === null) return no(refuse("NO_QTY", sell || undo ? "Informe a quantidade desta peça para usar o Vendi." : "Esta peça ainda não tem quantidade. Use o Repor para informar.", now));
    if (key) return no(refuse("CHOOSE", "Esta peça não tem mais quantidade por tamanho. Atualize a página.", now));
  }
  const has = key ? qtyOf(variants, key) : piece.stock!;
  const what = key ? `${piece.name} (${variantText(piece.options, key)})` : piece.name;
  const n = undo && kind === "RESTOCK" ? Math.min(qty, Math.max(0, has)) : qty;
  if (sell && has < n) return no(refuse("GONE", has > 0 ? `Só ${has === 1 ? "resta 1 unidade" : `restam ${has} unidades`} de ${what}.` : `${what} acabou: outro pedido levou antes.`, now));
  if (!sell && !undo && has + n > (key ? MAX_VARIANT_QTY : MAX_STOCK)) return no(refuse("INVALID", `${what} passaria do limite de ${key ? MAX_VARIANT_QTY : MAX_STOCK} unidades.`, now));
  // desfazer a venda da última só volta à venda se ela estava
  const on = !sell && !(undo && id.endsWith(HIDDEN));
  if (n && key) {
    await (sell ? takeOne(tx, productId, key, n) : giveOne(tx, productId, key, n));
    await refreshSum(tx, productId, on);
  } else if (n)
    await (sell
      ? tx.$executeRaw`UPDATE "Product" SET "stock" = "stock" - ${n}, "available" = "available" AND ("stock" - ${n}) > 0, "updatedAt" = now() WHERE "id" = ${productId}`
      : tx.$executeRaw`UPDATE "Product" SET "available" = CASE WHEN ${on} AND "stock" <= 0 THEN true ELSE "available" END, "stock" = "stock" + ${n}, "updatedAt" = now() WHERE "id" = ${productId}`);
  const row = undo || piece.available ? id : id + HIDDEN;
  if (undo) await tx.pieceMove.deleteMany({ where: { id, storeId: store.id, productId } });
  else await tx.pieceMove.create({ data: { id: row, storeId: store.id, productId, sizeId: key?.s ?? "", colorId: key?.c ?? "", qty, kind } });
  const after = variants.length ? await read() : [];
  const stock = variants.length ? totalOf(after) : piece.stock! + (sell ? -n : n);
  return { result: { ok: true, left: key ? qtyOf(after, key) : stock, stock, variants: after }, back: on && (piece.stock ?? 0) <= 0, row };
}

/** O mesmo, numa transação própria. Não atualiza as telas nem avisa ninguém: quem chama faz isso uma vez no fim */
export async function moveUnits(store: Shop, productId: string, key: VariantKey | null, qty: number, move: UnitMove): Promise<Moved> {
  try {
    return await retryLockConflict(() => db.$transaction((tx) => moveUnitsIn(tx, store, productId, key, qty, move), WAIT));
  } catch (e) {
    if (isTooBusy(e)) return { result: BUSY, back: false, row: move.id };
    throw e;
  }
}

/** O "Desfazer" vale por uma hora, e uma vez por venda: tocar duas vezes não cria uma peça que não existe */
const UNDO_S = 60 * 60;
/**
 * O recibo da venda: "id.validade.assinatura". Assina a loja, a peça, o tamanho e a quantidade: sem ele, quem chamasse o
 * "Desfazer" por fora criaria unidades que ninguém vendeu
 */
function saleSeal(store: Shop, productId: string, key: VariantKey | null, qty: number, id: string, until: string) {
  const secret = createHash("sha256").update(`balcao:${process.env.AUTH_SECRET ?? ""}`).digest();
  return createHmac("sha256", secret).update(JSON.stringify([store.id, productId, key && [key.s, key.c], qty, id, until])).digest("base64url");
}
function newSale(id: string, ...of: [Shop, string, VariantKey | null, number]): string {
  const until = String(Date.now() + UNDO_S * 1000);
  return `${id}.${until}.${saleSeal(...of, id, until)}`;
}
/** O id da venda, ou null se o recibo não é desta venda ou venceu */
function saleId(sale: unknown, ...of: [Shop, string, VariantKey | null, number]): string | null {
  const [id, until, seal, ...rest] = typeof sale === "string" ? sale.split(".") : [];
  if (!id || !until || !seal || rest.length) return null;
  const [a, b] = [Buffer.from(seal), Buffer.from(saleSeal(...of, id, until))];
  return a.length === b.length && timingSafeEqual(a, b) && Number(until) > Date.now() ? id : null;
}

/**
 * "Vendi": baixa a peça vendida no balcão, com a mesma trava do pedido. Não cria pedido. `key` null = peça de tamanho
 * único (só Product.stock). `sale`, com o id da linha guardada, identifica esta venda para o "Desfazer". Quem chama confere o dono ou a equipe.
 */
export async function sellAtCounter(store: Shop, productId: string, key: VariantKey | null, qty = 1): Promise<(CounterDone & { sale: string }) | CounterRefused> {
  const { result, row } = await moveUnits(store, productId, key, qty, { kind: "COUNTER", id: randomUUID() });
  // recusado porque outro levou: as outras telas também precisam do número novo
  if (result.ok || result.code === "GONE") refreshProductPages(store.slug);
  return result.ok ? { ...result, sale: newSale(row, store, productId, key, qty) } : result;
}

export async function undoCounterSale(store: Shop, productId: string, key: VariantKey | null, sale: string, qty = 1): Promise<CounterDone | CounterRefused> {
  const id = saleId(sale, store, productId, key, qty);
  if (!id) return refuse("INVALID", "Não deu para desfazer. Confira a quantidade da peça.");
  const once = `balcao-desfeito:${store.id}:${id}`;
  if (!(await rateLimit(once, 1, UNDO_S)).ok) {
    const p = await db.product.findFirst({ where: { id: productId, storeId: store.id }, select: { stock: true } });
    if (!p) return NOT_FOUND;
    const variants = (await loadVariants([productId])).get(productId) ?? [];
    return { ok: true, left: key ? qtyOf(variants, key) : (p.stock ?? 0), stock: p.stock ?? 0, variants };
  }
  let move: Moved;
  try {
    move = await moveUnits(store, productId, key, qty, { kind: "COUNTER", id, undo: true });
  } catch (e) {
    await giveBackRateLimit(once);
    throw e;
  }
  if (!move.result.ok) await giveBackRateLimit(once);
  else {
    refreshProductPages(store.slug);
    if (move.back) alertBackInStockLater([productId]);
  }
  return move.result;
}
