import "server-only";
import { isDeepStrictEqual } from "node:util";
import { Prisma } from "@prisma/client";
import {
  MAX_ADDON_GROUPS, adoptCopy, applyLinks, canShare, checkAddonGroup, copyOf, dropCopy, findRepeats, linkCopy, looseCopy, nameTwin, newAddonId, ownGroups, ownTwin, placeOf, pricedTwin, readAddonGroup, readPlaces, rewriteCopy, saleChange, sameKey, shortGroups, unlinkCopy,
  type AddonChoice, type AddonChoiceInput, type AddonGroupData, type ItemPlace, type OwnGroup, type RepeatSet,
} from "./addons";
import { MAX_OPTION_CHOICES, MAX_OPTION_GROUPS, isOptionId, parseOptionGroups, type OptionGroup } from "./cart";
import { db } from "./db";
import { isTooBusy, retryLockConflict } from "./lock-retry";
import { optionPriceError } from "./option-check";
import { lockStore } from "./product-import-save";

/* ==========================================================================
   Grupos de adicionais da loja no banco. Toda gravação trava a loja (lockStore,
   a mesma trava do cadastro de item): a tabela e as cópias nos itens mudam
   juntas, e quem salvar em seguida já lê o que ficou. Permissão é de quem
   chama (ações do painel e da equipe).
   ========================================================================== */

/** Recusa com texto pronto para a loja ler */
export class AddonError extends Error {
  constructor(
    message: string,
    readonly extra: { /** CHANGED: mudou em outro aparelho, recarregar; CONFIRM: pergunte e mande de novo com `sure` */ code?: "CHANGED" | "CONFIRM"; /** campo com erro (checkAddonGroup) */ field?: string } = {},
  ) {
    super(message);
  }
}

type Tx = Prisma.TransactionClient;

/** O grupo como a página mostra */
export type AddonView = AddonGroupData & {
  /** mande de volta ao salvar o grupo inteiro (saveAddonGroup) */
  rev: number;
  /** itens que usam o grupo, na ordem do cardápio */
  productIds: string[];
  /** obrigatório sem escolha bastante: estes itens não podem ser pedidos agora */
  short: boolean;
  /** itens que voltaram a poder ser pedidos com esta gravação (quem tocou em "Avise-me" fica sabendo) */
  back?: string[];
};

const GONE = "Este grupo de adicionais não existe mais. Atualize a página.";
const CHANGED = "Este grupo mudou em outro aparelho. Atualize a página e tente de novo.";

/** Tempo para gravar com a loja travada: uma importação grande segura a trava por alguns segundos */
export const STORE_TX = { timeout: 20_000, maxWait: 10_000 } as const;
export const STORE_BUSY = "A loja está sendo atualizada. Tente de novo em instantes.";

/** Trava a loja e roda tudo numa transação só */
async function inStore<T>(storeId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await retryLockConflict(() =>
      db.$transaction(async (tx) => {
        await lockStore(tx, storeId);
        return fn(tx);
      }, STORE_TX),
    );
  } catch (e) {
    if (isTooBusy(e)) throw new AddonError(STORE_BUSY);
    throw e;
  }
}

const rowSelect = { id: true, name: true, min: true, max: true, choices: true, rev: true } as const;
export type Row = AddonGroupData & { rev: number };

export async function readRows(tx: Tx, storeId: string): Promise<Row[]> {
  const rows = await tx.addonGroup.findMany({ where: { storeId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }], select: rowSelect });
  return rows.flatMap((r) => {
    const g = readAddonGroup(r);
    return g ? [{ ...g, rev: r.rev }] : [];
  });
}

async function readRow(tx: Tx, storeId: string, id: unknown): Promise<Row> {
  const r = typeof id === "string" ? await tx.addonGroup.findFirst({ where: { id, storeId }, select: rowSelect }) : null;
  const g = r && readAddonGroup(r);
  if (!g) throw new AddonError(GONE);
  return { ...g, rev: r.rev };
}

/** curso não tem adicional */
const noCourse = { course: { equals: Prisma.DbNull } } satisfies Prisma.ProductWhereInput;
const itemSelect = { id: true, name: true, price: true, priceType: true, options: true } as const;
type ItemRow = { id: string; name: string; price: number; priceType: string; options: unknown };
/** Itens da loja que usam o grupo */
const linkedItems = (tx: Tx, storeId: string, groupId: string) => tx.$queryRaw<ItemRow[]>`
  SELECT "id", "name", "price", "priceType", "options" FROM "Product"
  WHERE "storeId" = ${storeId} AND "options" @> ${JSON.stringify([{ lib: groupId }])}::jsonb
  ORDER BY "sortOrder", "createdAt", "id"`;

/** Regrava só as opções dos itens (o estoque pode estar baixando num pedido agora) */
async function writeOptions(tx: Tx, storeId: string, items: { id: string; options: unknown[] }[]) {
  if (!items.length) return;
  // na ordem do id, igual ao pedido e ao cancelamento (lib/orders.ts): um não trava o outro
  await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ANY(${items.map((i) => i.id)}::text[]) AND "storeId" = ${storeId} ORDER BY "id" COLLATE "C" FOR UPDATE`;
  await tx.$executeRaw`
    UPDATE "Product" AS p SET "options" = v.options::jsonb, "updatedAt" = now()
    FROM unnest(${items.map((i) => i.id)}::text[], ${items.map((i) => JSON.stringify(i.options))}::text[]) AS v(id, options)
    WHERE p."id" = v.id AND p."storeId" = ${storeId}`;
}

const json = (choices: readonly AddonChoice[]) => choices as unknown as Prisma.InputJsonValue;

/** "Pizza", "Pizza e Esfiha" ou "12 itens" */
const whichItems = (list: readonly { name: string }[]) => (list.length > 2 ? `${list.length} itens` : list.map((i) => i.name).join(" e "));

type Change = { item: ItemRow; next: unknown[] };
/**
 * O único lugar que regrava as opções dos itens ligados. Se algum item sairia de venda (obrigatório sem escolha bastante)
 * ou por R$ 0,00 (o valor estava nas escolhas do grupo), pergunta antes: code CONFIRM, e quem chama manda de novo com
 * `sure`. Devolve os itens que voltaram a poder ser pedidos.
 */
async function apply(tx: Tx, storeId: string, g: Pick<AddonGroupData, "name" | "min" | "choices">, changes: Change[], sure: boolean, blockedText?: (n: number) => string): Promise<string[]> {
  const seen = changes.map((c) => ({ ...c, ...saleChange(c.item, parseOptionGroups(c.item.options), parseOptionGroups(c.next)) }));
  if (!sure) {
    const blocked = seen.filter((c) => c.blocked).map((c) => c.item);
    const free = seen.filter((c) => c.free).map((c) => c.item);
    const left = g.choices.filter((c) => !c.off).length;
    const ask = [
      ...(blocked.length
        ? [blockedText?.(blocked.length) ?? `${whichItems(blocked)} ${blocked.length > 1 ? "não vão poder ser pedidos" : "não vai poder ser pedido"}: o cliente é obrigado a escolher ${g.min} em “${g.name}” e ${left ? `só ${left === 1 ? "sobra 1" : `sobram ${left}`}` : "acabou tudo"}.`]
        : []),
      ...(free.length ? [`${whichItems(free)} ${free.length > 1 ? "vão sair" : "vai sair"} de graça: o valor ${free.length > 1 ? "deles" : "dele"} está nas escolhas de “${g.name}”.`] : []),
    ];
    if (ask.length) throw new AddonError(ask.join(" "), { code: "CONFIRM" });
  }
  // o que já está igual não é regravado: importar a mesma lista de novo passa por todos os itens
  await writeOptions(tx, storeId, changes.filter((c) => !isDeepStrictEqual(c.item.options, c.next)).map((c) => ({ id: c.item.id, options: c.next })));
  return seen.filter((c) => c.back).map((c) => c.item.id);
}

/** Grava o grupo e reescreve a cópia de cada item ligado; devolve como a página mostra */
export async function commit(tx: Tx, storeId: string, g: AddonGroupData, { bump = true, sure = false, blockedText }: { bump?: boolean; sure?: boolean; blockedText?: (n: number) => string } = {}): Promise<AddonView> {
  const items = await linkedItems(tx, storeId, g.id);
  const back = await apply(tx, storeId, g, items.map((item) => ({ item, next: rewriteCopy(item.options, g) })), sure, blockedText);
  const row = await tx.addonGroup.update({
    where: { id: g.id },
    data: { name: g.name, min: g.min, max: g.max, choices: json(g.choices), ...(bump ? { rev: { increment: 1 } } : {}) },
    select: { rev: true },
  });
  return { ...view({ ...g, rev: row.rev }, items.map((i) => i.id)), ...(back.length ? { back } : {}) };
}

const view = (g: Row, productIds: string[]): AddonView => ({ ...g, productIds, short: shortGroups([copyOf(g)]).length > 0 });

export async function insert(tx: Tx, storeId: string, g: Omit<AddonGroupData, "id">, old?: { id: string; sortOrder: number }): Promise<AddonGroupData> {
  const all = await tx.addonGroup.aggregate({ where: { storeId }, _count: { _all: true }, _max: { sortOrder: true } });
  if (all._count._all >= MAX_ADDON_GROUPS) throw new AddonError(`São até ${MAX_ADDON_GROUPS} grupos de adicionais por loja. Apague um que não usa mais.`);
  const id = old?.id ?? newAddonId();
  await tx.addonGroup.create({ data: { id, storeId, name: g.name, min: g.min, max: g.max, choices: json(g.choices), sortOrder: old?.sortOrder ?? (all._max.sortOrder ?? -1) + 1 } });
  return { ...g, id };
}

const checkOrThrow = (raw: unknown) => {
  const c = checkAddonGroup(raw);
  if (!c.ok) throw new AddonError(c.message, { field: c.field });
  return c.value;
};

/* ------------------------------ leitura ------------------------------ */

/** Os grupos da loja, com os itens que usam cada um */
export async function listAddonGroups(storeId: string): Promise<AddonView[]> {
  return (await addonBoard(storeId)).groups;
}

export type AddonItem = { id: string; name: string; section: string; available: boolean; imageUrl: string | null; /** já tem 8 grupos: não cabe mais um */ full: boolean; /** grupos só deste item parecidos com os da loja: o que muda na loja não chega neles */ own: OwnGroup[]; /** nomes das perguntas que mudam o preço dele ("Sabor") */ priced: string[] };
export type AddonBoard = { groups: AddonView[]; /** itens na ordem do cardápio, para "em quais itens vale" */ products: AddonItem[]; /** "Juntar num só" */ repeats: RepeatSet[] };

/** Tudo da página Painel › Produtos › Adicionais */
export async function addonBoard(storeId: string): Promise<AddonBoard> {
  const [rows, products] = await Promise.all([
    readRows(db, storeId),
    db.product.findMany({
      where: { storeId, ...noCourse },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      select: { id: true, name: true, section: true, available: true, imageUrl: true, options: true },
    }),
  ]);
  const uses = new Map<string, string[]>();
  const items = products.map(({ options, ...p }) => {
    const groups = parseOptionGroups(options);
    for (const g of groups) if (g.lib) uses.set(g.lib, [...(uses.get(g.lib) ?? []), p.id]);
    return { ...p, full: groups.length >= MAX_OPTION_GROUPS, own: ownGroups(groups, rows), priced: groups.flatMap((g) => (g.role ? [g.name] : [])) };
  });
  return { groups: rows.map((g) => view(g, uses.get(g.id) ?? [])), products: items, repeats: findRepeats(products, rows) };
}

/** Itens "à venda" que ninguém consegue pedir: acabou tudo numa escolha obrigatória */
export async function countStuckItems(storeId: string): Promise<number> {
  const rows = await db.$queryRaw<{ options: unknown }[]>`
    SELECT "options" FROM "Product" WHERE "storeId" = ${storeId} AND "available" AND "options" @> '[{"choices":[{"off":true}]}]'::jsonb`;
  return rows.filter((r) => shortGroups(parseOptionGroups(r.options)).length > 0).length;
}

/* ------------------------------ o grupo ------------------------------ */

export type LinkResult = { group: AddonView; /** itens que já têm 8 grupos e ficaram de fora */ full: string[]; /** itens que já têm outro grupo com esse nome: ficaram de fora até a loja mandar trocar (`swap`) */ own: string[]; /** onde o grupo estava em cada item, para desfazer */ places: ItemPlace[] };

/** Grupo novo, já valendo nos itens dados. O mesmo envio de novo (a resposta se perdeu) acha o que já criou */
export const createAddonGroup = (storeId: string, input: unknown, productIds: unknown = []): Promise<LinkResult> => {
  const value = checkOrThrow(input);
  return inStore(storeId, async (tx) => {
    const sent = new Set(value.choices.map((c) => c.id));
    const twin = (await readRows(tx, storeId)).find((g) => g.choices.some((c) => sent.has(c.id)));
    if (twin && sameKey(twin) === sameKey(value) && twin.choices.every((c) => sent.has(c.id))) return link(tx, storeId, twin, ids(productIds), []);
    // id de escolha é de um grupo só: dois grupos com o mesmo id no mesmo item se confundiriam
    const g = await insert(tx, storeId, twin ? { ...value, choices: value.choices.map((c) => ({ ...c, id: newAddonId() })) } : value);
    return link(tx, storeId, { ...g, rev: 1 }, ids(productIds), []);
  });
};

/** Salva nome, regra e a lista inteira. `rev` = a versão que estava na tela; o "acabou" continua como está no banco */
export const saveAddonGroup = (storeId: string, id: unknown, rev: unknown, input: unknown, sure = false): Promise<AddonView> => {
  const value = checkOrThrow(input);
  return inStore(storeId, async (tx) => {
    const g = await readRow(tx, storeId, id);
    if (g.rev !== rev) throw new AddonError(CHANGED, { code: "CHANGED" });
    const off = new Set(g.choices.flatMap((c) => (c.off ? [c.id] : [])));
    return commit(tx, storeId, { id: g.id, ...value, choices: value.choices.map((c) => (off.has(c.id) ? { ...c, off: true } : c)) }, { sure });
  });
};

/** Cria ou muda um adicional só (o preço na própria linha; o que não vier fica como está). Repetir o envio com o mesmo id não duplica */
export const saveAddonChoice = (storeId: string, groupId: unknown, input: Partial<AddonChoiceInput>, sure = false): Promise<AddonView> =>
  inStore(storeId, async (tx) => {
    const g = await readRow(tx, storeId, groupId);
    const at = isOptionId(input?.id) ? g.choices.findIndex((c) => c.id === input.id) : -1;
    const given = Object.fromEntries(Object.entries(input ?? {}).filter(([, v]) => v !== undefined)) as Partial<AddonChoiceInput>;
    const next = { price: 0, ...(at >= 0 ? g.choices[at] : {}), ...given };
    if (typeof next.name !== "string" || !next.name.trim()) throw new AddonError("Dê um nome a cada adicional.", { field: `choice:${at < 0 ? g.choices.length : at}` });
    const value = checkOrThrow({ ...g, choices: at < 0 ? [...g.choices, next] : g.choices.map((c, i) => (i === at ? next : c)) });
    return commit(tx, storeId, { id: g.id, ...value, choices: value.choices.map((c, i) => (g.choices[i]?.off ? { ...c, off: true } : c)) }, { sure });
  });

/** Apaga um adicional de vez (para uma falta passageira existe o "acabou") */
export const removeAddonChoice = (storeId: string, groupId: unknown, choiceId: unknown, sure = false): Promise<AddonView> =>
  inStore(storeId, async (tx) => {
    const g = await readRow(tx, storeId, groupId);
    const choices = g.choices.filter((c) => c.id !== choiceId);
    if (!choices.length) throw new AddonError("O grupo precisa de pelo menos um adicional. Para tirar todos, apague o grupo.");
    if (choices.length < g.min) throw new AddonError(`O cliente precisa escolher ${g.min} neste grupo. Mude a regra antes de apagar.`);
    return choices.length === g.choices.length ? view(g, (await linkedItems(tx, storeId, g.id)).map((i) => i.id)) : commit(tx, storeId, { ...g, choices }, { sure });
  });

/**
 * "Acabou" e "voltou", com o estado desejado: dois toques rápidos não se anulam. Se um grupo obrigatório ficaria sem
 * escolha bastante, pergunta antes (code CONFIRM), porque os itens dele saem de venda.
 */
export const setAddonOff = (storeId: string, groupId: unknown, choiceId: unknown, off: boolean, sure = false): Promise<AddonView> =>
  inStore(storeId, async (tx) => {
    const g = await readRow(tx, storeId, groupId);
    const choice = g.choices.find((c) => c.id === choiceId);
    if (!choice) throw new AddonError("Este adicional não existe mais. Atualize a página.");
    const { off: _off, ...rest } = choice;
    void _off;
    const blockedText = (n: number) =>
      `“${g.name}” é obrigatório. Sem ${choice.name}, ${n === 1 ? "o item que usa esse grupo não pode" : `os ${n} itens que usam esse grupo não podem`} ser ${n === 1 ? "pedido" : "pedidos"} até você ligar uma escolha de novo.`;
    return commit(tx, storeId, { ...g, choices: g.choices.map((c) => (c.id === choice.id ? (off ? { ...rest, off: true } : rest) : c)) }, { bump: false, sure, blockedText });
  });

/** Uma escolha de um grupo só do item: "fazer o mesmo no X-Burguer" */
export type OwnChange = { productId: string; groupId: string; choiceId: string; off?: boolean; price?: number };

/** Muda preço ou "acabou" em grupos só de itens. Devolve quantos itens mudaram; o que não existe mais é ignorado */
export const setOwnChoices = (storeId: string, raw: unknown, sure = false): Promise<{ items: number; back: string[] }> =>
  inStore(storeId, async (tx) => {
    const list = (Array.isArray(raw) ? raw : []).filter((x): x is OwnChange => Boolean(x) && typeof x === "object" && typeof (x as OwnChange).productId === "string").slice(0, MAX_IDS);
    const rows = await tx.product.findMany({ where: { storeId, id: { in: [...new Set(list.map((x) => x.productId))] } }, select: itemSelect });
    let group: OptionGroup | undefined;
    const changes = rows.flatMap((item): Change[] => {
      const groups = parseOptionGroups(item.options);
      let changed = false;
      const next = groups.map((g) => {
        const mine = list.filter((x) => x.productId === item.id && x.groupId === g.id);
        if (!mine.length || g.lib || !canShare(g)) return g;
        const choices = g.choices.map((c) => {
          const x = mine.find((y) => y.choiceId === c.id);
          if (!x) return c;
          changed = true;
          const { off, ...rest } = c;
          return { ...rest, ...(typeof x.price === "number" ? { price: x.price } : {}), ...((typeof x.off === "boolean" ? x.off : off) ? { off: true as const } : {}) };
        });
        const wrong = optionPriceError([{ ...g, choices }]);
        if (wrong) throw new AddonError(wrong);
        return (group = { ...g, choices });
      });
      return changed ? [{ item, next }] : [];
    });
    return { items: changes.length, back: group ? await apply(tx, storeId, group, changes, sure) : [] };
  });

/* ------------------------------ em quais itens vale ------------------------------ */

const MAX_IDS = 5000;
const ids = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && x.length <= 40))].slice(0, MAX_IDS) : []);

type LinkOptions = { sure?: boolean; /** itens em que o outro grupo de mesmo nome dá lugar a este */ swap?: string[]; /** de um "Desfazer": volta para o mesmo lugar */ places?: Map<string, ItemPlace> };

export async function link(tx: Tx, storeId: string, g: Row, add: string[], remove: string[], { sure = false, swap = [], places = new Map() }: LinkOptions = {}): Promise<LinkResult> {
  const out = new Set(remove);
  const change = new Set(swap);
  const all = add.length + remove.length ? await tx.product.findMany({ where: { storeId, ...noCourse, id: { in: [...add, ...remove] } }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }], select: itemSelect }) : [];
  const [full, own, was]: [string[], string[], ItemPlace[]] = [[], [], []];
  // o "Desfazer" devolve o outro grupo da loja como ele está hoje na tabela; se foi apagado, fica a cópia só do item
  const rows = [...places.values()].some((p) => p.own?.lib) ? await readRows(tx, storeId) : [];
  const fresh = (p?: ItemPlace): ItemPlace | undefined => {
    if (!p?.own?.lib) return p;
    const { lib, ...copy } = p.own;
    const row = rows.find((r) => r.id === lib);
    return { ...p, own: row ? copyOf(row, copy) : copy };
  };
  const changes = all.flatMap((item): Change[] => {
    const place = places.get(item.id);
    const groups = parseOptionGroups(item.options);
    const now = placeOf(item.id, item.options, g, change.has(item.id));
    if (out.has(item.id)) {
      if (now) was.push(now);
      return [{ item, next: unlinkCopy(item.options, g.id, fresh(place)) }];
    }
    // ligar os dois mostraria "Adicionais" duas vezes ao cliente
    // tamanho e cor de roupa não dão lugar: a quantidade da peça é deles
    if (!place && !groups.some((x) => x.lib === g.id) && (pricedTwin(groups, g) || ownTwin(groups, g)?.axis || (!change.has(item.id) && nameTwin(groups, g)))) {
      own.push(item.name);
      return [];
    }
    const next = linkCopy(item.options, g, { swap: change.has(item.id), place });
    if (!next) full.push(item.name);
    else if (now?.own) was.push(now);
    return next ? [{ item, next }] : [];
  });
  const back = await apply(tx, storeId, g, changes, sure);
  return { group: { ...view(g, (await linkedItems(tx, storeId, g.id)).map((i) => i.id)), ...(back.length ? { back } : {}) }, full, own, places: was };
}

/** Liga e desliga itens. Vai só a diferença: marcar em dois aparelhos ao mesmo tempo soma. Item apagado ou de outra loja é ignorado */
export const setAddonItems = (storeId: string, groupId: unknown, add: unknown, remove: unknown, { sure = false, swap, places }: { sure?: boolean; swap?: unknown; places?: unknown } = {}): Promise<LinkResult> =>
  inStore(storeId, async (tx) => link(tx, storeId, await readRow(tx, storeId, groupId), ids(add), ids(remove), { sure, swap: ids(swap), places: readPlaces(places) }));

/* ------------------------------ duplicar, ordenar, apagar ------------------------------ */

/** Cópia com outro nome, sem item nenhum */
export const duplicateAddonGroup = (storeId: string, groupId: unknown): Promise<AddonView> =>
  inStore(storeId, async (tx) => {
    const g = await readRow(tx, storeId, groupId);
    const copy = await insert(tx, storeId, { name: `${g.name.slice(0, 32).trim()} (cópia)`, min: g.min, max: g.max, choices: g.choices.map((c) => ({ ...c, id: newAddonId() })) });
    return view({ ...copy, rev: 1 }, []);
  });

/** Ordem dos grupos na página e no cadastro do item. Dentro de cada item a posição não muda */
export const sortAddonGroups = (storeId: string, order: unknown): Promise<void> =>
  inStore(storeId, async (tx) => {
    const rows = await readRows(tx, storeId);
    const want = ids(order);
    const place = (id: string) => (want.includes(id) ? want.indexOf(id) : want.length);
    for (const [i, g] of [...rows].sort((a, b) => place(a.id) - place(b.id)).entries()) await tx.addonGroup.update({ where: { id: g.id }, data: { sortOrder: i } });
  });

/** O que a página guarda para desfazer a exclusão */
export type DeletedGroup = { group: AddonGroupData; sortOrder: number; places: ItemPlace[] };
export type DeleteResult = { items: number; back: string[]; undo: DeletedGroup };

/** Apaga o grupo: `remove` tira dos itens; `keep` deixa em cada item uma cópia só dele */
export const deleteAddonGroup = (storeId: string, groupId: unknown, how: "remove" | "keep", sure = false): Promise<DeleteResult> =>
  inStore(storeId, async (tx) => {
    const { rev: _rev, ...g } = await readRow(tx, storeId, groupId);
    void _rev;
    const items = await linkedItems(tx, storeId, g.id);
    const back = await apply(tx, storeId, g, items.map((item) => ({ item, next: how === "keep" ? looseCopy(item.options, g.id) : dropCopy(item.options, g.id) })), sure);
    const { sortOrder } = await tx.addonGroup.delete({ where: { id: g.id }, select: { sortOrder: true } });
    return { items: items.length, back, undo: { group: g, sortOrder, places: items.flatMap((i) => placeOf(i.id, i.options, g) ?? []) } };
  });

/** "Desfazer" da exclusão: o grupo volta com o mesmo id, o que tinha acabado e o lugar em cada item */
export const restoreAddonGroup = (storeId: string, raw: unknown): Promise<LinkResult> => {
  const d = (raw && typeof raw === "object" ? raw : {}) as Partial<DeletedGroup>;
  const value = checkOrThrow(d.group);
  return inStore(storeId, async (tx) => {
    const places = readPlaces(d.places);
    const id = isOptionId(d.group?.id) ? d.group.id : newAddonId();
    const there = await tx.addonGroup.findUnique({ where: { id }, select: { storeId: true } });
    if (there?.storeId === storeId) return link(tx, storeId, await readRow(tx, storeId, id), [], []);
    const off = new Set((d.group?.choices ?? []).flatMap((c) => (c?.off === true ? [c.id] : [])));
    const sortOrder = typeof d.sortOrder === "number" && Number.isInteger(d.sortOrder) ? Math.min(Math.max(0, d.sortOrder), MAX_IDS) : 0;
    const g = await insert(tx, storeId, { ...value, choices: value.choices.map((c) => (off.has(c.id) ? { ...c, off: true as const } : c)) }, { id: there ? newAddonId() : id, sortOrder });
    // nada a perguntar: volta ao que já era
    return link(tx, storeId, { ...g, rev: 1 }, ids([...places.keys()]), [], { sure: true, places });
  });
};

/* ------------------------------ grupo do item → grupo da loja ------------------------------ */

/** O grupo da loja para este conteúdo: o igual que já existe, ou um novo com ids próprios */
async function sharedFrom(tx: Tx, storeId: string, own: OptionGroup, asked = false): Promise<Row> {
  const key = sameKey(own);
  const same = (await readRows(tx, storeId)).find((g) => sameKey(g) === key);
  if (same) return same;
  const value = checkOrThrow(own);
  // "quantos quiser" no item continua sendo quando a loja acrescentar uma escolha
  const any = asked || (own.choices.length > 1 && value.max > value.min && value.max >= own.choices.length);
  const g = await insert(tx, storeId, { ...value, ...(any ? { max: MAX_OPTION_CHOICES } : {}), choices: value.choices.map((c, i) => ({ ...c, id: newAddonId(), ...(own.choices[i]?.off ? { off: true as const } : {}) })) });
  return { ...g, rev: 1 };
}

/** "Usar em outros itens": o grupo próprio de um item já salvo vira grupo da loja, ligado a ele */
export const shareProductGroup = (storeId: string, productId: unknown, groupId: unknown): Promise<AddonView> =>
  inStore(storeId, async (tx) => {
    const p = typeof productId === "string" ? await tx.product.findFirst({ where: { id: productId, storeId }, select: { id: true, options: true } }) : null;
    if (!p) throw new AddonError("Item não encontrado. Atualize a página.");
    const options = parseOptionGroups(p.options);
    const own = options.find((g) => g.id === groupId);
    if (!own) throw new AddonError("Este grupo não está mais no item. Atualize a página.");
    // já é da loja: tocar de novo não cria outro
    if (own.lib) return view(await readRow(tx, storeId, own.lib), (await linkedItems(tx, storeId, own.lib)).map((i) => i.id));
    if (!canShare(own)) throw new AddonError("Este grupo faz parte do preço deste item e só vale nele.");
    const g = await sharedFrom(tx, storeId, own);
    if (options.some((x) => x.lib === g.id)) throw new AddonError(`Este item já usa “${g.name}” dos adicionais da loja, igual a este. Tire um dos dois.`);
    await writeOptions(tx, storeId, [{ id: p.id, options: adoptCopy(p.options, own.id, g) }]);
    return view(g, (await linkedItems(tx, storeId, g.id)).map((i) => i.id));
  });

/** "Juntar num só": `key` é a de findRepeats, refeita aqui com o que está gravado agora */
export const mergeRepeats = (storeId: string, key: unknown): Promise<AddonView> =>
  inStore(storeId, async (tx) => {
    const products = await tx.product.findMany({ where: { storeId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }], select: { id: true, name: true, options: true } });
    const set = findRepeats(products, await readRows(tx, storeId)).find((s) => s.key === key);
    if (!set) throw new AddonError("Esses grupos mudaram. Atualize a página e confira de novo.", { code: "CHANGED" });
    const inSet = new Set(set.items.map((i) => i.id));
    const own = products.filter((p) => inSet.has(p.id)).map((p) => ({ p, group: parseOptionGroups(p.options).find((g) => !g.lib && canShare(g) && sameKey(g) === key)! }));
    const g = await sharedFrom(tx, storeId, own[0].group);
    await writeOptions(tx, storeId, own.map(({ p, group }) => ({ id: p.id, options: adoptCopy(p.options, group.id, g) })));
    return view(g, (await linkedItems(tx, storeId, g.id)).map((i) => i.id));
  });

/* ------------------------------ cadastro do item ------------------------------ */

const TOO_MANY = `São até ${MAX_OPTION_GROUPS} grupos de opções por item. Tire um.`;

/**
 * O que o cadastro do item mandou, já com o conteúdo dos grupos da loja lido da tabela (applyLinks). `sent` = o JSON
 * da tela; `current` = Product.options no banco (null = item novo). O preço errado de um grupo só do item vira `error`.
 */
export async function readItemOptions(client: Tx, storeId: string, sent: unknown[], current: unknown): Promise<{ options: OptionGroup[]; share: string[]; any: string[]; error: string | null }> {
  const wanted = [...new Set([...sent, ...parseOptionGroups(current)].flatMap((g) => ((g as { lib?: unknown } | null)?.lib ? [String((g as { lib: unknown }).lib)] : [])))].slice(0, MAX_ADDON_GROUPS);
  const rows = wanted.length ? await client.addonGroup.findMany({ where: { storeId, id: { in: wanted } }, select: rowSelect }) : [];
  const libs = new Map(rows.flatMap((r) => (readAddonGroup(r) ? [[r.id, readAddonGroup(r)!] as const] : [])));
  const { list, share, any, error } = applyLinks(sent, parseOptionGroups(current), libs);
  const options = parseOptionGroups(list);
  if (error) return { options, share, any, error };
  // grupo sem nome ou sem opção não é salvo de propósito (a tela avisa); o que passa do limite não pode sumir calado
  const filled = (list as Partial<OptionGroup>[]).filter((g) => String(g.name ?? "").trim() && g.choices?.some((c) => String(c?.name ?? "").trim()));
  return { options, share, any, error: optionPriceError(list) ?? (filled.length > MAX_OPTION_GROUPS ? TOO_MANY : null) };
}

/**
 * Segunda leitura, dentro da transação que grava o item (loja travada): o grupo pode ter mudado de preço, acabado ou
 * sido apagado depois da primeira. Também cria os grupos que a pessoa pediu para guardar (`share`).
 */
export async function finalItemOptions(tx: Tx, storeId: string, options: readonly OptionGroup[], share: readonly string[], current: unknown, any: readonly string[] = []): Promise<{ options: OptionGroup[]; error: string | null }> {
  // aqui já não há dúvida: grupo sem lib é solto de propósito
  const sent = options.map((g) => (g.role ? g : { ...g, lib: g.lib ?? null, choices: g.choices.map((c) => ({ ...c, off: c.off === true })) }));
  const read = await readItemOptions(tx, storeId, sent, current);
  if (read.error) return read;
  let list: unknown[] = read.options;
  for (const id of share) {
    const own = read.options.find((g) => g.id === id && !g.lib);
    if (!own) continue;
    if (!canShare(own)) return { options: read.options, error: `“${own.name}” faz parte do preço deste item e só vale nele.` };
    const g = await sharedFrom(tx, storeId, own, any.includes(id));
    // já ligado ao igual: guardar de novo só tira o repetido
    list = (list as OptionGroup[]).some((x) => x.lib === g.id) ? list.filter((x) => (x as OptionGroup).id !== id) : adoptCopy(list, id, g);
  }
  return { options: parseOptionGroups(list), error: null };
}
