import "server-only";
import { Prisma } from "@prisma/client";
import { after } from "next/server";
import { STORE_BUSY, STORE_TX } from "@/lib/addons-server";
import { storeCanUseAi } from "@/lib/ai-budget-server";
import { parseBuild } from "@/lib/build";
import { chargeTrade, type ChargeTrade } from "@/lib/charge-mode";
import { comboEligible, parseComboItems, saleRowSelect, soldByAmount } from "@/lib/combo";
import { db } from "@/lib/db";
import { isTooBusy } from "@/lib/lock-retry";
import { inOtherCombo, isReward } from "@/lib/product-guards";
import { cleanPriceType } from "@/lib/price-type";
import { lockStore } from "@/lib/product-import-save";
import { consultPrice, isReturn, servicePack, type Profession } from "@/lib/trade-fill";
import { withCare } from "./build";
import { ITEMS_PER_CALL, MENU_MS, SAVE_MS, askItems } from "./agent";
import { backItemCheck, itemCheckAiEnabled, takeItemCheck } from "./budget";
import { itemDigest } from "./digest";
import { checkRules } from "./rules";
import { OK, completeFix, draftOf, fixLoses, fixProduct, itemLook, lookAfter, type ItemAnswers, type ItemDraft, type ItemLook, type ItemVerdict, type ItemWrong } from "./types";

/* ==========================================================================
   O Conferente no servidor: junta regras, IA, o que já foi avaliado e o que a
   loja disse que está certo. Quem chama já conferiu a loja da sessão.
   ========================================================================== */

/** O que estas funções leem da loja (o `store` de requireMerchant serve) */
export type CheckStore = {
  id: string;
  /** dono da loja: a cota da IA é dele */
  ownerId: string;
  status: string;
  offersServices: boolean;
  category?: { slug: string } | null;
  /** o que diz a profissão de quem presta serviço */
  name?: string | null;
  trade?: string | null;
  categoryOther?: string | null;
  serviceKind?: string | null;
  sellsVehicles?: boolean | null;
  tagline?: string | null;
  description?: string | null;
  loyaltyEnabled: boolean;
  loyaltyRewardType: string;
  loyaltyRewardProductId: string | null;
};
/** A parte que diz o ramo e a profissão */
type About = Pick<CheckStore, "offersServices" | "category" | "name" | "trade" | "categoryOther" | "serviceKind" | "sellsVehicles" | "tagline" | "description">;
const aboutSelect = { offersServices: true, name: true, trade: true, categoryOther: true, serviceKind: true, sellsVehicles: true, tagline: true, description: true, category: { select: { slug: true } } } as const satisfies Prisma.StoreSelect;

const rowSelect = { ...saleRowSelect, storeId: true, imageUrl: true, serves: true, durationMin: true, itemCheck: true } as const satisfies Prisma.ProductSelect;
type Row = Prisma.ProductGetPayload<{ select: typeof rowSelect }>;

/** Com que olhos conferir: o ramo e, em serviço, a profissão */
type Eyes = { trade: ChargeTrade; pro: Pick<Profession, "pack" | "consult"> | null };
function eyesOf(store: About, rows: readonly { name: string; price: number; priceType?: string | null }[]): Eyes {
  const about = { ...store, categorySlug: store.category?.slug };
  const pack = servicePack(about);
  return { trade: chargeTrade(about), pro: pack && { pack, consult: consultPrice(rows) } };
}
/** Para um item só: os outros preços da loja só importam ao retorno */
async function eyesFor(store: About & { id: string }, name: string, tx: Prisma.TransactionClient = db): Promise<Eyes> {
  const eyes = eyesOf(store, []);
  if (!eyes.pro || !isReturn(name)) return eyes;
  return eyesOf(store, await tx.product.findMany({ where: { storeId: store.id, name: { contains: "consulta", mode: "insensitive" } }, select: { name: true, price: true, priceType: true } }));
}

/** Curso, por mês, combo e remédio com receita têm regras próprias de cobrança */
const checkable = (p: Pick<Row, "course" | "monthly" | "comboItems" | "requiresPrescription">) => p.course == null && p.monthly == null && !p.requiresPrescription && !parseComboItems(p.comboItems).length;

const readVerdict = (raw: unknown): ItemVerdict | null => {
  const v = raw as ItemVerdict | null;
  return v && typeof v === "object" && typeof v.ok === "boolean" ? v : null;
};

/** O que vale para este item agora. `pending` = duvidoso que a IA ainda não olhou */
function stateOf(p: Row, { trade, pro }: Eyes): { draft: ItemDraft; digest: string; verdict: ItemVerdict; pending: boolean } {
  const draft = draftOf(p, trade, pro);
  const digest = itemDigest(draft);
  const saved = p.itemCheck?.digest === digest ? p.itemCheck : null;
  if (saved?.keep) return { draft, digest, verdict: OK, pending: false };
  const rules = checkRules(draft);
  if (!rules.verdict.ok || !rules.doubtful) return { draft, digest, verdict: rules.verdict, pending: false };
  const ai = saved ? readVerdict(saved.verdict) : null;
  return { draft, digest, verdict: ai && !ai.ok ? withCare(draft, ai) : (ai ?? OK), pending: !ai };
}

/* ------------------------------ IA com cota ------------------------------ */

/** Avaliações desta instância: o item conferido antes de salvar não paga de novo logo depois */
const cache = new Map<string, ItemVerdict>();
const CACHE_MAX = 500;
function remember(digest: string, v: ItemVerdict) {
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
  cache.set(digest, v);
}
/** só para testes */
export const clearCheckCache = () => cache.clear();

const aiOn = (status: string) => itemCheckAiEnabled() && storeCanUseAi(status);

/** Avalia pela IA, dentro da cota. "limit" = a cota acabou; null = não respondeu (a vez volta) */
async function askWithBudget(userId: string, status: string, drafts: ItemDraft[], ms: number): Promise<(ItemVerdict | null)[] | "limit" | null> {
  if (!(await takeItemCheck(userId, status))) return "limit";
  const got = await askItems(drafts, { ms });
  if (!got) await backItemCheck(userId, status);
  return got;
}

/* ------------------------------ antes de salvar ------------------------------ */

/** Avalia um rascunho. Em dúvida, sem cota ou com a IA fora do ar: ok, e a loja salva normal */
export async function checkDraft(store: Pick<CheckStore, "id" | "ownerId" | "status">, draft: ItemDraft, productId?: string): Promise<ItemVerdict> {
  const started = Date.now();
  const rules = checkRules(draft);
  if (rules.verdict.ok && !rules.doubtful) return OK;
  const digest = itemDigest(draft);
  const saved = productId ? await db.itemCheck.findFirst({ where: { productId, digest, product: { storeId: store.id } } }) : null;
  if (saved?.keep) return OK;
  if (!rules.verdict.ok) return rules.verdict;
  const known = readVerdict(saved?.verdict) ?? cache.get(digest);
  if (known) return known;
  if (!aiOn(store.status)) return OK;
  const got = await askWithBudget(store.ownerId, store.status, [draft], Math.max(1_000, SAVE_MS - (Date.now() - started)));
  const v = Array.isArray(got) ? got[0] : null;
  if (!v) return OK;
  remember(digest, v);
  return v;
}

/* ------------------------------ depois de salvar ------------------------------ */

/** "Está certo assim": não avisa mais enquanto o item for o mesmo. null = o item não é da loja ou já mudou */
export async function markKeep(store: About & { id: string }, productId: string, digest?: string): Promise<true | null> {
  const p = await db.product.findFirst({ where: { id: productId, storeId: store.id }, select: rowSelect });
  if (!p) return null;
  const eyes = await eyesFor(store, p.name);
  const now = itemDigest(draftOf(p, eyes.trade, eyes.pro));
  if (digest !== undefined && digest !== now) return null;
  const same = p.itemCheck?.digest === now;
  await db.itemCheck.upsert({
    where: { productId },
    create: { productId, digest: now, keep: true },
    update: { digest: now, keep: true, checkedAt: new Date(), ...(same ? {} : { verdict: Prisma.DbNull, undo: Prisma.DbNull }) },
  });
  return true;
}

/** Guarda a avaliação só se o item ainda é o que foi avaliado; não mexe no "está certo assim" nem no desfazer */
async function saveVerdict(storeId: string, eyes: Eyes, productId: string, digest: string, verdict: ItemVerdict) {
  const p = await db.product.findFirst({ where: { id: productId, storeId }, select: rowSelect });
  if (!p || itemDigest(draftOf(p, eyes.trade, eyes.pro)) !== digest) return;
  const json = verdict as unknown as Prisma.InputJsonValue;
  const same = p.itemCheck?.digest === digest;
  await db.itemCheck.upsert({
    where: { productId },
    create: { productId, digest, verdict: json },
    update: { digest, verdict: json, checkedAt: new Date(), ...(same ? {} : { keep: false, undo: Prisma.DbNull }) },
  });
}

/** Item recém-salvo que deixou dúvida: a IA olha e a resposta fica guardada para a página de conferir */
export async function evaluateSaved(storeId: string, productId: string): Promise<void> {
  const p = await db.product.findFirst({ where: { id: productId, storeId }, select: { ...rowSelect, store: { select: { ...aboutSelect, id: true, ownerId: true, status: true } } } });
  if (!p || !checkable(p)) return;
  const eyes = await eyesFor(p.store, p.name);
  const s = stateOf(p, eyes);
  if (!s.pending) return;
  let v = cache.get(s.digest) ?? null;
  if (!v) {
    if (!aiOn(p.store.status)) return;
    const got = await askWithBudget(p.store.ownerId, p.store.status, [s.draft], MENU_MS);
    v = Array.isArray(got) ? got[0] : null;
  }
  if (!v) return;
  remember(s.digest, v);
  await saveVerdict(storeId, eyes, productId, s.digest, v);
}

/** Chamado por saveProduct: marca o "salvar assim mesmo" ou avalia depois da resposta. Nunca derruba nem segura o salvar */
export async function afterItemSaved(store: About & { id: string }, productId: string, keep: boolean): Promise<void> {
  try {
    if (keep) {
      await markKeep(store, productId);
      return;
    }
    const task = () => evaluateSaved(store.id, productId).catch((e) => console.error("[item-check] avaliação depois de salvar", e));
    try {
      after(task);
    } catch {
      // fora de um pedido do Next (testes, rotinas)
      void task();
    }
  } catch (e) {
    console.error("[item-check] não marcou o item", e);
  }
}

/* ------------------------------ conferir o cardápio ------------------------------ */

/** Um item para a página /painel/produtos/conferir */
export type ItemCheckView = {
  id: string;
  name: string;
  imageUrl: string | null;
  /** código do conteúdo que a loja está vendo: volta em applyItemFix e keepItem */
  digest: string;
  verdict: ItemWrong;
  before: ItemLook;
  /** com o que já se sabe; texto vazio = falta a loja responder */
  after: ItemLook;
  /** "Sai deste item: o estoque." (promoção, estoque e porções que o jeito novo não tem); null = nada sai */
  loses: string | null;
};
export type ItemChecks = {
  items: ItemCheckView[];
  /** itens que a IA ainda não olhou; 0 com a IA desligada */
  pending: number;
};

const storeRows = (storeId: string) => db.product.findMany({ where: { storeId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }], select: rowSelect });
const viewOf = (p: Row, s: ReturnType<typeof stateOf>): ItemCheckView | null =>
  s.verdict.ok ? null : { id: p.id, name: p.name, imageUrl: p.imageUrl, digest: s.digest, verdict: s.verdict, before: itemLook(s.draft), after: lookAfter(s.draft, s.verdict.fix), loses: fixLoses(p, s.verdict.fix) };

async function look(store: CheckStore) {
  const rows = await storeRows(store.id);
  const eyes = eyesOf(store, rows);
  const all = rows.filter(checkable).map((p) => ({ p, s: stateOf(p, eyes) }));
  const items = all.flatMap(({ p, s }) => viewOf(p, s) ?? []);
  return { eyes, items, waiting: aiOn(store.status) ? all.filter(({ s }) => s.pending) : [] };
}

/** O que já se sabe do cardápio, sem chamar a IA (rápido: serve para a página e para o aviso da lista) */
export async function loadItemChecks(store: CheckStore): Promise<ItemChecks> {
  const { items, waiting } = await look(store);
  return { items, pending: waiting.length };
}

export type MenuCheck = ItemChecks & {
  /** true = desta vez a IA não avaliou nada: pare de repetir e ofereça "Tentar de novo" */
  failed: boolean;
  /** true = as avaliações de agora acabaram; volta mais tarde */
  limited: boolean;
};

/** Avalia mais uma parte (até 20) dos itens duvidosos. A tela repete enquanto `pending` > 0 e `failed` for false */
export async function checkMenuPart(store: CheckStore): Promise<MenuCheck> {
  const { eyes, items, waiting } = await look(store);
  const part = waiting.slice(0, ITEMS_PER_CALL);
  if (!part.length) return { items, pending: 0, failed: false, limited: false };
  const got = await askWithBudget(store.ownerId, store.status, part.map(({ s }) => s.draft), MENU_MS);
  if (!Array.isArray(got)) return { items, pending: waiting.length, failed: true, limited: got === "limit" };
  let done = 0;
  for (const [i, { p, s }] of part.entries()) {
    const v = got[i];
    if (!v) continue;
    done++;
    await saveVerdict(store.id, eyes, p.id, s.digest, v);
  }
  return { ...(await loadItemChecks(store)), failed: done === 0, limited: false };
}

/* ------------------------------ arrumar e desfazer ------------------------------ */

export type FixResult = { ok: true } | { ok: false; message: string; /** por chave de ItemAsk */ errors?: Record<string, string> };
const GONE: FixResult = { ok: false, message: "Produto não encontrado." };
const CHANGED: FixResult = { ok: false, message: "Este item mudou. Atualize a página e confira de novo." };

/** o que o conserto muda no produto */
const FIELDS = ["price", "priceType", "promoPrice", "measure", "options", "questions", "serves", "leadTimeDays", "stock", "build", "durationMin"] as const;
type Fields = Pick<Row, (typeof FIELDS)[number]>;
type Undo = { before: Fields; after: Fields; check: { digest: string; verdict: Prisma.JsonValue; keep: boolean } | null };
const fieldsOf = (p: Fields): Fields => Object.fromEntries(FIELDS.map((k) => [k, p[k]])) as Fields;
const json = (v: Prisma.JsonValue) => (v === null ? Prisma.DbNull : (v as Prisma.InputJsonValue));
const toData = ({ measure, options, questions, build, ...rest }: Fields): Prisma.ProductUncheckedUpdateInput => ({
  ...rest,
  measure: json(measure),
  options: options as Prisma.InputJsonValue,
  questions: questions as Prisma.InputJsonValue,
  // o "desfazer" guardado antes deste campo existir não mexe nele
  ...(build === undefined ? {} : { build: json(build) }),
});
/** o banco guarda as chaves do JSON em outra ordem: compara o conteúdo */
const stable = (v: unknown): string =>
  JSON.stringify(v, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

async function locked(storeId: string, run: (tx: Prisma.TransactionClient) => Promise<FixResult>): Promise<FixResult> {
  try {
    return await db.$transaction(async (tx) => {
      await lockStore(tx, storeId);
      return run(tx);
    }, STORE_TX);
  } catch (e) {
    if (isTooBusy(e)) return { ok: false, message: STORE_BUSY };
    throw e;
  }
}

/** Vale como prêmio do cartão: um preço só, vendido por item (a mesma conta de toRewardProduct) */
const asReward = (p: Row) => cleanPriceType(p.priceType) === "FIXED" && !soldByAmount(p);
/** O jeito novo tiraria o item de um combo ou do cartão fidelidade sem ninguém ver? Vale para arrumar e para desfazer */
async function inUse(store: Pick<CheckStore, "id" | "loyaltyEnabled" | "loyaltyRewardType" | "loyaltyRewardProductId">, tx: Prisma.TransactionClient, now: Row, next: Row): Promise<FixResult | null> {
  if (asReward(now) && !asReward(next) && isReward(store, now.id)) return { ok: false, message: "Este produto é o prêmio do cartão fidelidade. Escolha outro prêmio antes de mudar o jeito de cobrar." };
  if (comboEligible(now) && !comboEligible(next) && (await inOtherCombo(store.id, now.id, tx))) return { ok: false, message: "Este produto faz parte de um combo. Tire ele do combo antes de mudar o jeito de cobrar." };
  return null;
}

/**
 * Aplica o conserto. O veredito é refeito aqui (regras) ou lido do banco (IA): do navegador só vêm as respostas.
 * Não muda foto, seção, destaque, nome, descrição nem adicionais.
 */
export const applyFix = (store: CheckStore, productId: string, digest: string, answers: ItemAnswers): Promise<FixResult> =>
  locked(store.id, async (tx) => {
    const p = await tx.product.findFirst({ where: { id: productId, storeId: store.id }, select: rowSelect });
    if (!p || !checkable(p)) return GONE;
    const eyes = await eyesFor(store, p.name, tx);
    const s = stateOf(p, eyes);
    if (s.digest !== digest || s.verdict.ok) return CHANGED;
    // muda o preço: quem liga é a loja, no cadastro, vendo a conta
    if (s.verdict.care) return { ok: false, message: `${s.verdict.care} Abra o cadastro do item para conferir.` };
    const done = completeFix(s.verdict.fix, s.verdict.asks, answers);
    if (!done.ok) return { ok: false, message: Object.values(done.errors)[0], errors: done.errors };
    const fixed = fixProduct(p, done.fix, eyes.trade, s.draft.care?.asks);
    if (!fixed.ok) return fixed;
    const next = { ...p, ...fixed.data } as unknown as Row;
    const stuck = await inUse(store, tx, p, next);
    if (stuck) return stuck;
    const saved = await tx.product.update({ where: { id: p.id }, data: toData(fixed.data as unknown as Fields), select: rowSelect });
    const undo: Undo = { before: fieldsOf(p), after: fieldsOf(saved), check: p.itemCheck && { digest: p.itemCheck.digest, verdict: p.itemCheck.verdict, keep: p.itemCheck.keep } };
    // a loja acabou de arrumar: a IA não precisa olhar de novo este conteúdo
    const check = { digest: itemDigest(draftOf(saved, eyes.trade, eyes.pro)), verdict: OK as Prisma.InputJsonValue, keep: false, undo: undo as unknown as Prisma.InputJsonValue, checkedAt: new Date() };
    await tx.itemCheck.upsert({ where: { productId: p.id }, create: { productId: p.id, ...check }, update: check });
    return { ok: true };
  });

/** Volta o item como era antes de "Arrumar", se ninguém mexeu nele desde então */
export const undoFix = (store: Pick<CheckStore, "id" | "loyaltyEnabled" | "loyaltyRewardType" | "loyaltyRewardProductId">, productId: string): Promise<FixResult> =>
  locked(store.id, async (tx) => {
    const p = await tx.product.findFirst({ where: { id: productId, storeId: store.id }, select: rowSelect });
    if (!p) return GONE;
    const undo = p.itemCheck?.undo as unknown as Undo | null | undefined;
    if (!undo) return { ok: false, message: "Não há o que desfazer neste item." };
    // o estoque muda sozinho com os pedidos: não conta como mudança da loja
    // e o tempo não estava no "desfazer" de antes: ali ele não conta
    const same = (f: Fields) => stable({ ...fieldsOf(f), build: parseBuild(f.build), stock: null, ...(undo.after.durationMin === undefined ? { durationMin: null } : {}) });
    if (same(p) !== same(undo.after)) return { ok: false, message: "Este item mudou depois de arrumado. Para trocar, abra o cadastro dele." };
    const stuck = await inUse(store, tx, p, { ...p, ...undo.before });
    if (stuck) return stuck;
    const { stock, ...rest } = undo.before;
    const data = toData({ ...rest, stock });
    // só devolve o estoque que o conserto tirou; o que os pedidos baixaram fica
    if (stock === undo.after.stock) delete data.stock;
    await tx.product.update({ where: { id: p.id }, data });
    if (undo.check) await tx.itemCheck.update({ where: { productId: p.id }, data: { digest: undo.check.digest, keep: undo.check.keep, verdict: undo.check.verdict ?? Prisma.DbNull, undo: Prisma.DbNull } });
    else await tx.itemCheck.delete({ where: { productId: p.id } });
    return { ok: true };
  });

/* ------------------------------ admin ------------------------------ */

/** Quantos itens parecem errados em cada loja (loja sem nenhum fica de fora do mapa). Só regras e avaliações guardadas */
export async function itemProblemCounts(storeIds: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!storeIds.length) return out;
  const [stores, rows] = await Promise.all([
    db.store.findMany({ where: { id: { in: storeIds } }, select: { ...aboutSelect, id: true } }),
    db.product.findMany({ where: { storeId: { in: storeIds } }, select: rowSelect }),
  ]);
  const mine = new Map(stores.map((s) => [s.id, [] as Row[]]));
  for (const p of rows) mine.get(p.storeId)?.push(p);
  const eyes = new Map(stores.map((s) => [s.id, eyesOf(s, mine.get(s.id)!)]));
  for (const p of rows) {
    const e = eyes.get(p.storeId);
    if (e && checkable(p) && !stateOf(p, e).verdict.ok) out.set(p.storeId, (out.get(p.storeId) ?? 0) + 1);
  }
  return out;
}
