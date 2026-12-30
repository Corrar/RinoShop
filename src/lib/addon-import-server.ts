import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { Prisma, type Product } from "@prisma/client";
import { convertItem, type ConvertItem } from "./addon-convert";
import { addonKey, addonSuspects, asChoice, canBeChoice, looseAddons, type Suspects } from "./addon-suspects";
import { checkAddonGroup, namesText, sameName, type AddonGroupData, type ItemPlace } from "./addons";
import { AddonError, STORE_BUSY, commit, insert, link, readRows, type AddonView, type Row } from "./addons-server";
import { parseOptionGroups } from "./cart";
import { parseComboItems } from "./combo";
import { db } from "./db";
import { isTooBusy, retryLockConflict } from "./lock-retry";
import { lockProducts, lockStore, placeRows, writeImportRows, type ImportSaved } from "./product-import-save";
import { groupChange, matchGroups, noChange, updatedGroup, type CheckedPhotoAddons, type CheckedPhotoGroup, type GroupChange, type ShopGroup } from "./product-photo/groups";
import type { PhotoImportRow } from "./product-photo/rows";
import type { StoreKind } from "./verticals";
import { productEmoji } from "./visuals";

/* ==========================================================================
   Adicionais que chegam pelo cardápio: salvar a lista da foto (produtos, grupos
   e ligações juntos) e transformar em grupo o que entrou como produto. Tudo numa
   transação só, com a loja travada: ou entra inteiro, ou não muda nada.
   ========================================================================== */

type Tx = Prisma.TransactionClient;

/** A loja já tem um grupo com esse nome e outros preços: pergunte "atualizar o da loja ou criar outro?" e mande `into` */
export type GroupQuestion = { /** PhotoGroup.key; "group" ao transformar produtos */ key: string; name: string; id: string; rev: number; /** itens que usam o da loja hoje */ items: number; change: GroupChange };
export class AskGroups extends Error {
  constructor(readonly ask: GroupQuestion[]) {
    super(ask.length === 1 ? `A loja já tem “${ask[0].name}”. Escolha: atualizar o que já existe ou criar outro.` : `A loja já tem ${namesText(ask.map((a) => `“${a.name}”`))}. Escolha em cada um: atualizar o que já existe ou criar outro.`);
  }
}

/** Uma importação grande demora mais que uma gravação da página de adicionais */
async function locked<T>(storeId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await retryLockConflict(() =>
      db.$transaction(
        async (tx) => {
          await lockStore(tx, storeId);
          await lockProducts(tx, storeId);
          return fn(tx);
        },
        { timeout: 30_000, maxWait: 10_000 },
      ),
    );
  } catch (e) {
    if (isTooBusy(e)) throw new AddonError(STORE_BUSY);
    throw e;
  }
}

/* ------------------------------ tirar produto da loja ------------------------------ */

export type Stayed = { name: string; why: string };
const REWARD = "é o prêmio do cartão fidelidade";
const IN_COMBO = "faz parte de um combo";
const NO_HOME = "o grupo não entrou em nenhum item";
const NO_ROOM = "o limite do plano não deixou o grupo entrar em todos os itens";
/** gravações desfeitas antes de desistir de tirar os soltos: com o plano cheio, cada um que fica pode deixar outro item (e o grupo dele) de fora */
const REDO = 3;

/** Acabou, ou está desligado: como adicional continua sem poder ser pedido */
const soldOut = (p: Product) => !p.available || p.stock === 0;

/** O adicional só tem "acabou": quem conta quantidade precisa saber antes. Chame depois de tudo, para a pergunta ser só uma */
function askCounted(products: readonly Product[], sure: boolean) {
  const counted = products.filter((p) => p.stock);
  if (counted.length && !sure)
    throw new AddonError(`${namesText(counted.map((p) => `“${p.name}”`))} ${counted.length === 1 ? "tem" : "têm"} estoque contado. Como adicional, o app não conta a quantidade: quando acabar, você marca que acabou.`, { code: "CONFIRM" });
}

/** Produtos que não podem sair: a mesma regra do "Excluir" do painel, e quem vem dentro de um combo */
async function stuckProducts(tx: Tx, storeId: string): Promise<Map<string, string>> {
  const s = await tx.store.findUniqueOrThrow({ where: { id: storeId }, select: { loyaltyEnabled: true, loyaltyRewardType: true, loyaltyRewardProductId: true } });
  const combos = await tx.product.findMany({ where: { storeId, NOT: { comboItems: { equals: [] } } }, select: { comboItems: true } });
  const out = new Map<string, string>(combos.flatMap((c) => parseComboItems(c.comboItems).map((i) => [i.productId, IN_COMBO] as [string, string])));
  if (s.loyaltyEnabled && s.loyaltyRewardType === "PRODUCT" && s.loyaltyRewardProductId) out.set(s.loyaltyRewardProductId, REWARD);
  return out;
}

/** O pedido antigo guarda nome, preço e escolhas dele: só perde o vínculo com o produto */
async function dropProducts(tx: Tx, storeId: string, ids: string[]) {
  if (!ids.length) return;
  await tx.product.deleteMany({ where: { storeId, id: { in: ids } } });
}

/* ------------------------------ o grupo certo ------------------------------ */

type Wanted = { into?: string; rev?: number; min: number; max: number; name: string; choices: AddonGroupData["choices"] };
type Uses = Map<string, string[]>;

/** Itens de cada grupo da loja */
async function groupUses(tx: Tx, storeId: string): Promise<Uses> {
  const uses: Uses = new Map();
  for (const p of await tx.product.findMany({ where: { storeId }, select: { id: true, options: true } }))
    for (const g of parseOptionGroups(p.options)) if (g.lib) uses.set(g.lib, [...(uses.get(g.lib) ?? []), p.id]);
  return uses;
}

/** O grupo da loja que a pessoa mandou atualizar, já com o que a lista traz */
async function intoGroup(tx: Tx, storeId: string, shop: readonly Row[], w: Wanted, sure: boolean): Promise<Row & { back?: string[] }> {
  const cur = shop.find((g) => g.id === w.into);
  if (!cur) throw new AddonError(`O grupo “${w.name}” não existe mais na loja. Confira de novo.`, { code: "CHANGED" });
  // o mesmo envio de novo, ou outro aparelho já deixou igual
  if (noChange(groupChange(cur, w))) return cur;
  if (w.rev != null && w.rev !== cur.rev) throw new AddonError(`“${cur.name}” mudou em outro aparelho. Confira de novo.`, { code: "CHANGED" });
  const next = updatedGroup(cur, w);
  const checked = checkAddonGroup(next);
  if (!checked.ok) throw new AddonError(`“${cur.name}”: ${checked.message}`);
  // o "acabou" da loja e o que chega esgotado (checkAddonGroup tira os dois)
  const off = new Set(next.choices.flatMap((c) => (c.off ? [c.id] : [])));
  return commit(tx, storeId, { id: cur.id, ...checked.value, choices: checked.value.choices.map((c) => (off.has(c.id) ? { ...c, off: true } : c)) }, { sure });
}

/** "Criar outro" pedido duas vezes (toque duplo) acha o que a primeira criou */
const sameGroup = (g: Row, w: Wanted) => {
  const c = groupChange(g, w);
  return sameName(g.name, w.name) && noChange(c) && !c.stay.length;
};

/* ------------------------------ salvar a lista da foto ------------------------------ */

export type PhotoSaved = ImportSaved & {
  /** grupos da lista que ficaram valendo, com os itens em que entraram agora */
  groups: { key: string; id: string; name: string; items: number; made: boolean }[];
  /** itens que já têm 8 grupos: o grupo não coube */
  full: { group: string; items: string[] }[];
  /** itens que já têm um grupo de mesmo nome e outro conteúdo: ficaram como estavam */
  own: { group: string; items: string[] }[];
  removed: number;
  stayed: Stayed[];
  /** itens que voltaram a poder ser pedidos (addonsChanged) */
  back: string[];
};

/**
 * Grava a lista que a loja conferiu no cadastro por foto: tira os produtos soltos marcados, cria ou atualiza produtos,
 * cria, reaproveita ou atualiza grupos e liga cada um. Repetir o envio não duplica nada. O limite do plano conta só
 * produtos. Lança AskGroups quando falta a resposta de um grupo e AddonError com o texto para a loja.
 */
export async function savePhotoImport(storeId: string, rows: PhotoImportRow[], addons: CheckedPhotoAddons, maxProducts: number | null): Promise<PhotoSaved> {
  // o solto sai antes, porque dá a vaga dele no plano; se o grupo dele não ficou em nenhum item, refaz tudo sem tirar esse
  const homeless = new Map<string, string>();
  for (let redo = 1; ; redo++) {
    try {
      return await writePhoto(storeId, rows, addons, maxProducts, homeless);
    } catch (e) {
      if (!(e instanceof NoHome)) throw e;
      for (const id of e.ids) homeless.set(id, NO_HOME);
      // sem nenhum para tirar, a próxima não tem o que desfazer
      if (redo >= REDO) for (const id of addons.remove) if (!homeless.has(id)) homeless.set(id, NO_ROOM);
    }
  }
}

/** Estes sairiam da loja sem ninguém conseguir pedir como adicional. Desfaz a gravação */
class NoHome extends Error {
  constructor(readonly ids: string[]) {
    super(NO_HOME);
  }
}

function writePhoto(storeId: string, rows: PhotoImportRow[], addons: CheckedPhotoAddons, maxProducts: number | null, homeless: ReadonlyMap<string, string>): Promise<PhotoSaved> {
  return locked(storeId, async (tx) => {
    const { sure } = addons;
    const [gone, stayed] = await removeLoose(tx, storeId, rows, addons, homeless);
    // a foto não diz a duração nem o que acabou: a escolha fica com o do produto que ela substitui
    const was = new Map<string, Product>();
    // dois do mesmo ("Ovo" e "Adicional ovo"): vale o que está à venda
    for (const p of gone) if (!was.has(addonKey(p.name)) || !soldOut(p)) was.set(addonKey(p.name), p);
    const groups = addons.groups.map((g) => ({
      ...g,
      choices: g.choices.map((c) => {
        const p = was.get(addonKey(c.name));
        const minutes = p && asChoice(p).minutes;
        return { ...c, ...(minutes ? { minutes } : {}), ...(p && soldOut(p) ? { off: true as const } : {}) };
      }),
    }));
    const { ids, clash, ...saved } = await writeImportRows(tx, storeId, rows, maxProducts, { bySection: true });
    if (clash.length) throw new AddonError(`“${clash[0]}” aparece duas vezes com preços diferentes. Troque o nome de um ou tire o que não vale.`);

    const shop = await readRows(tx, storeId);
    const uses = await groupUses(tx, storeId);
    const cited = new Map(groups.map((g) => [g.key, rows.flatMap((r, i) => (r.groups?.includes(g.key) ? [ids[i]] : []))]));
    const landed = (g: CheckedPhotoGroup) => [...new Set([...cited.get(g.key)!.filter((x): x is string => x != null), ...g.items])];
    // só era de produto que não coube no plano: o grupo ficaria solto
    const live = groups.filter((g) => landed(g).length || !cited.get(g.key)!.length);

    const taken = new Set(live.map((g) => g.into));
    // o "criar outro" continua segurando o grupo da loja que ele recusou: sem isso, outro de mesmo nome perguntaria dele de novo
    const open = live.filter((g) => !g.into || g.into === "new");
    const matches = matchGroups(open.map((g) => ({ ...g, items: landed(g) })), shop.filter((g) => !taken.has(g.id)).map((g) => ({ ...g, productIds: uses.get(g.id) })));
    const ask = open.flatMap((g): GroupQuestion[] => {
      const m = matches.get(g.key)!;
      return m.to === "ask" && !g.into ? [{ key: g.key, name: g.name, id: m.id, rev: m.rev, items: uses.get(m.id)?.length ?? 0, change: m.change }] : [];
    });
    if (ask.length) throw new AskGroups(ask);

    const out: PhotoSaved = { ...saved, groups: [], full: [], own: [], removed: gone.length, stayed, back: [] };
    // como cada item estava antes de ligar: dois grupos da própria lista podem ter o mesmo nome
    const before = new Map((await tx.product.findMany({ where: { storeId, id: { in: [...new Set(live.flatMap(landed))] } }, select: { id: true, name: true, options: true } })).map((p) => [p.id, { name: p.name, options: parseOptionGroups(p.options) }]));
    /** escolhas que o cliente consegue pedir em algum item */
    const sold = new Set<string>();
    for (const g of live) {
      const m = matches.get(g.key);
      const old = g.into === "new" ? shop.find((x) => sameGroup(x, g)) : m?.to === "same" ? shop.find((x) => x.id === m.id) : undefined;
      let row: Row & { back?: string[] };
      let made = false;
      if (g.into && g.into !== "new") row = await intoGroup(tx, storeId, shop, g, sure);
      else if (old) row = old;
      else {
        row = { ...(await insert(tx, storeId, { name: g.name, min: g.min, max: g.max, choices: g.choices })), rev: 1 };
        made = true;
      }
      const own: string[] = [];
      const swap: string[] = [];
      const places = new Map<string, ItemPlace>();
      const add = landed(g).filter((id) => {
        const p = before.get(id);
        if (!p) return false;
        if (p.options.some((o) => o.lib === row.id)) return true;
        const twin = p.options.find((o) => !o.role && sameName(o.name, row.name));
        if (!twin) return true;
        if (twin.lib) {
          // "criar outro" com os preços novos: nestes itens ele entra no lugar do antigo, senão o cliente veria o nome duas vezes
          if (g.into === "new") return places.set(id, { id, at: p.options.indexOf(twin) }), true;
        } else if (noChange(groupChange(twin, g)) && !groupChange(twin, g).stay.length) return swap.push(id), true;
        own.push(p.name);
        return false;
      });
      for (const [lib, list] of byLib(places.keys(), before, row.name)) {
        const from = shop.find((x) => x.id === lib);
        if (from) await link(tx, storeId, from, [], list, { sure: true });
      }
      const r = await link(tx, storeId, row, add, [], { sure, swap, places });
      out.groups.push({ key: g.key, id: row.id, name: row.name, items: add.length - r.full.length - r.own.length, made });
      if (r.group.productIds.length) for (const c of row.choices) sold.add(addonKey(c.name));
      if (r.full.length) out.full.push({ group: row.name, items: r.full });
      if (own.length + r.own.length) out.own.push({ group: row.name, items: [...own, ...r.own] });
      out.back.push(...(row.back ?? []), ...(r.group.back ?? []));
    }
    const lost = gone.filter((p) => !sold.has(addonKey(p.name)));
    if (lost.length) throw new NoHome(lost.map((p) => p.id));
    askCounted(gone, sure);
    return out;
  });
}

function byLib(ids: Iterable<string>, items: ReadonlyMap<string, { options: ReturnType<typeof parseOptionGroups> }>, name: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const id of ids) {
    const lib = items.get(id)?.options.find((o) => o.lib && sameName(o.name, name))?.lib;
    if (lib) out.set(lib, [...(out.get(lib) ?? []), id]);
  }
  return out;
}

/** Só sai o que a loja marcou E que esta lista mostra mesmo como adicional; o que a lista atualiza nunca sai */
async function removeLoose(tx: Tx, storeId: string, rows: readonly PhotoImportRow[], { groups, remove }: CheckedPhotoAddons, homeless: ReadonlyMap<string, string>): Promise<[Product[], Stayed[]]> {
  if (!remove.length) return [[], []];
  const products = await tx.product.findMany({ where: { storeId }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] });
  const keep = new Set(placeRows(products, rows).flatMap(({ spot }) => spot.match?.id ?? []));
  const loose = looseAddons(products, groups, keep).filter((p) => remove.includes(p.id));
  const stuck = new Map([...homeless, ...(await stuckProducts(tx, storeId))]);
  const out = new Set(loose.flatMap((p) => (stuck.has(p.id) ? [] : [p.id])));
  const gone = products.filter((p) => out.has(p.id));
  await dropProducts(tx, storeId, gone.map((p) => p.id));
  return [gone, loose.flatMap((p) => (stuck.has(p.id) ? [{ name: p.name, why: stuck.get(p.id)! }] : []))];
}

/** "Não coube em X-Tudo…": o que a loja precisa saber além de "Pronto" (importText) */
export function photoNotes(r: Pick<PhotoSaved, "removed" | "stayed" | "full" | "own">): string {
  const many = (why: string) => {
    const list = r.stayed.filter((s) => s.why === why).map((s) => `“${s.name}”`);
    return list.length && `${namesText(list)} ${list.length === 1 ? "ficou" : "ficaram"}: ${why}.`;
  };
  return [
    r.removed && `${r.removed === 1 ? "1 produto solto saiu" : `${r.removed} produtos soltos saíram`} da loja.`,
    ...r.stayed.filter((s) => s.why !== NO_HOME && s.why !== NO_ROOM).map((s) => `“${s.name}” ficou: ${s.why}.`),
    many(NO_HOME),
    many(NO_ROOM),
    ...r.full.map((f) => `“${f.group}” não coube em ${namesText(f.items)}: cada item aceita até 8 grupos.`),
    ...r.own.map((o) => `“${o.group}” não entrou em ${namesText(o.items)}: já ${o.items.length === 1 ? "tem" : "têm"} um grupo com esse nome.`),
  ].filter(Boolean).join(" ");
}

/* ------------------------------ transformar produtos em adicionais ------------------------------ */

/** Os produtos da loja que parecem adicionais (addonSuspects) e os itens que podem receber, para a página Adicionais */
export async function storeConvert(storeId: string, kind: StoreKind, category?: Parameters<typeof productEmoji>[1]): Promise<{ suspects: Suspects | null; items: ConvertItem[] }> {
  const products = await db.product.findMany({
    // curso não vira adicional nem recebe um
    where: { storeId, course: { equals: Prisma.DbNull } },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    select: { id: true, name: true, section: true, tags: true, imageUrl: true, available: true, price: true, promoPrice: true, priceType: true, measure: true, options: true, comboItems: true, durationMin: true },
  });
  const suspects = addonSuspects(products, kind);
  return { suspects, items: suspects ? products.map((p, i) => convertItem(p, i, productEmoji(p, category))) : [] };
}

export type ConvertInput = {
  name: string;
  min: number;
  max: number;
  /** produtos que viram escolha, na ordem da tela; sem nome ou preço (centavos), valem os do produto agora */
  choices: { productId: string; name?: string; price?: number }[];
  /** itens em que o grupo passa a valer */
  targets: string[];
  /** resposta da pergunta: id do grupo da loja que recebe as escolhas, ou "new" para criar outro */
  into?: string;
  rev?: number;
  sure?: boolean;
};
export type Converted = { group: AddonView; removed: number; full: string[]; own: string[]; /** para o "Desfazer"; null = não dá para desfazer com segurança */ undo: string | null };

const strings = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && x.length <= 40))] : []);
/** acima disso o "Desfazer" levaria pedidos demais no bolso */
const UNDO_ORDERS = 1000;
const UNDO_MS = 24 * 60 * 60_000;

/** Cria (ou completa) o grupo com esses produtos, liga nos itens e tira os produtos soltos */
export function convertToAddons(storeId: string, raw: unknown): Promise<Converted> {
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<ConvertInput>;
  const picked = new Map((Array.isArray(input.choices) ? input.choices : []).flatMap((c) => (c && typeof c.productId === "string" ? [[c.productId, c] as const] : [])));
  const targets = strings(input.targets).filter((id) => !picked.has(id));
  const sure = input.sure === true;
  return locked(storeId, async (tx) => {
    if (!picked.size) throw new AddonError("Marque pelo menos um item para transformar.");
    if (!targets.length) throw new AddonError("Escolha em quais itens estes adicionais valem.");
    const products = await tx.product.findMany({ where: { storeId, id: { in: [...picked.keys()] } } });
    const shop = await readRows(tx, storeId);
    if (products.length < picked.size) {
      // toque duplo, ou a resposta se perdeu: já está feito
      const done = !products.length && shop.find((g) => sameName(g.name, String(input.name ?? "")) && [...picked.values()].every((c) => c.name && g.choices.some((x) => addonKey(x.name) === addonKey(c.name!))));
      if (done) return { ...(await link(tx, storeId, done, [], [])), removed: 0, full: [], own: [], undo: null };
      throw new AddonError("Esses itens mudaram. Atualize a página e confira de novo.", { code: "CHANGED" });
    }
    const stuck = await stuckProducts(tx, storeId);
    const byId = new Map(products.map((p) => [p.id, p]));
    const list = [...picked.values()].map((c, i) => {
      const p = byId.get(c.productId)!;
      if (stuck.has(p.id)) throw new AddonError(`“${p.name}” ${stuck.get(p.id)}. Desmarque esse item.`, { field: `choice:${i}` });
      if (!canBeChoice(p)) throw new AddonError(`“${p.name}” tem preço ou escolhas próprias e não cabe num adicional. Desmarque esse item.`, { field: `choice:${i}` });
      const base = asChoice(p);
      return { product: p, name: typeof c.name === "string" && c.name.trim() ? c.name : base.name, price: c.price ?? base.price, ...(base.minutes ? { minutes: base.minutes } : {}) };
    });
    const checked = checkAddonGroup({ name: input.name, min: input.min, max: input.max, choices: list });
    if (!checked.ok) throw new AddonError(checked.message, { field: checked.field });
    // o que estava esgotado continua sem poder ser pedido
    const value = { ...checked.value, choices: checked.value.choices.map((c, i) => (soldOut(list[i].product) ? { ...c, off: true as const } : c)) };
    const w: Wanted = { ...value, ...(typeof input.into === "string" ? { into: input.into } : {}), ...(typeof input.rev === "number" ? { rev: input.rev } : {}) };

    if (!w.into) {
      const uses = await groupUses(tx, storeId);
      const all: ShopGroup[] = shop.map((g) => ({ ...g, productIds: uses.get(g.id) }));
      // aqui basta o nome: quem já tem "Adicionais" quase sempre quer completar o que tem
      const m = matchGroups([{ key: "group", ...value, items: targets }], all, 0).get("group")!;
      if (m.to === "ask") throw new AskGroups([{ key: "group", name: value.name, id: m.id, rev: m.rev, items: uses.get(m.id)?.length ?? 0, change: m.change }]);
      if (m.to === "same") w.into = m.id;
    }
    const before = w.into && w.into !== "new" ? shop.find((g) => g.id === w.into) : undefined;
    const row: Row & { back?: string[] } = before || (w.into && w.into !== "new") ? { ...(await intoGroup(tx, storeId, shop, w, sure)) } : { ...(await insert(tx, storeId, value)), rev: 1 };
    // juntou sem mudar nada: conta como mudança mesmo assim, para o "Desfazer" de antes não apagar o que acabou de entrar
    if (before && row.rev === before.rev) row.rev = (await tx.addonGroup.update({ where: { id: row.id }, data: { rev: { increment: 1 } }, select: { rev: true } })).rev;
    const had = new Set((await link(tx, storeId, row, [], [])).group.productIds);
    const r = await link(tx, storeId, row, targets, [], { sure });
    if (!r.group.productIds.length) throw new AddonError(r.own.length ? `${namesText(r.own)} já ${r.own.length === 1 ? "tem" : "têm"} “${row.name}”. Use outro nome para o grupo.` : "Nenhum desses itens pode receber mais um grupo. Escolha outros.");

    askCounted(products, sure);
    const undo = await undoToken(tx, storeId, products, {
      g: row.id, rev: row.rev, from: before?.rev, prev: before ? { name: before.name, min: before.min, max: before.max, choices: before.choices } : null, add: r.group.productIds.filter((id) => !had.has(id)),
    });
    await dropProducts(tx, storeId, products.map((p) => p.id));
    const back = [...(row.back ?? []), ...(r.group.back ?? [])];
    return { group: { ...r.group, ...(back.length ? { back } : {}) }, removed: products.length, full: r.full, own: r.own, undo };
  });
}

/* ------------------------------ desfazer ------------------------------ */

type Undo = { v: 1; s: string; at: number; g: string; /** versão do grupo depois desta mudança e antes dela (from; sem ele, o grupo nasceu aqui) */ rev: number; from?: number; prev: Omit<AddonGroupData, "id"> | null; /** itens que receberam o grupo agora */ add: string[]; products: Product[]; orders: [string, string][]; folio: [string, string][]; reports: [string, string][]; /** era o prêmio do cartão fidelidade, com o cartão desligado */ reward: string | null };

const undoKey = () => createHash("sha256").update(`addon-undo:${process.env.AUTH_SECRET ?? ""}`).digest();
const sign = (body: string) => createHmac("sha256", undoKey()).update(body).digest("base64url");

/** O que a tela guarda para desfazer: assinado, para voltar só o que saiu mesmo desta loja */
async function undoToken(tx: Tx, storeId: string, products: Product[], done: Pick<Undo, "g" | "rev" | "from" | "prev" | "add">): Promise<string | null> {
  const productId = { in: products.map((p) => p.id) };
  const [orders, folio, reports, store, alerts] = await Promise.all([
    tx.orderItem.findMany({ where: { productId }, select: { id: true, productId: true }, take: UNDO_ORDERS + 1 }),
    tx.portfolioItem.findMany({ where: { productId }, select: { id: true, productId: true } }),
    tx.report.findMany({ where: { productId }, select: { id: true, productId: true } }),
    tx.store.findUniqueOrThrow({ where: { id: storeId }, select: { loyaltyRewardProductId: true } }),
    tx.stockAlert.count({ where: { productId } }),
  ]);
  // "Avise-me" some junto com o produto e não voltaria
  if (orders.length > UNDO_ORDERS || alerts) return null;
  const pairs = (list: { id: string; productId: string | null }[]) => list.map((o): [string, string] => [o.id, o.productId!]);
  const reward = products.find((p) => p.id === store.loyaltyRewardProductId)?.id ?? null;
  const body = Buffer.from(JSON.stringify({ v: 1, s: storeId, at: Date.now(), ...done, products, orders: pairs(orders), folio: pairs(folio), reports: pairs(reports), reward } satisfies Undo)).toString("base64url");
  return `${body}.${sign(body)}`;
}

function readUndo(storeId: string, token: unknown): Undo {
  const [body, sig] = typeof token === "string" ? token.split(".") : [];
  const [want, got] = [Buffer.from(sign(body ?? "")), Buffer.from(sig ?? "")];
  const u = body && want.length === got.length && timingSafeEqual(want, got) ? (JSON.parse(Buffer.from(body, "base64url").toString()) as Undo) : null;
  if (!u || u.s !== storeId || Date.now() - u.at > UNDO_MS) throw new AddonError("Não dá mais para desfazer.");
  return u;
}

export type Undone = { products: number; back: string[]; /** o que não deu para desfazer, para tentar de novo */ left: string[]; /** por quê */ why: string };

/**
 * Devolve os produtos (com o mesmo id, e os pedidos antigos ligados a eles) e o grupo ao que era. De novo, não faz nada.
 * `tokens` na ordem em que aconteceram: vão do último para o primeiro numa gravação só, porque dois conjuntos podem ter
 * entrado no mesmo grupo e o segundo só deixa o primeiro voltar depois dele.
 */
export function undoConvert(storeId: string, tokens: unknown, maxProducts: number | null): Promise<Undone> {
  const list = (Array.isArray(tokens) && tokens.length ? [...new Set(tokens)] : [tokens]).map((t) => ({ token: t as string, u: readUndo(storeId, t) }));
  return locked(storeId, async (tx) => {
    const ids = list.flatMap(({ u }) => u.products.map((p) => p.id));
    const here = new Set((await tx.product.findMany({ where: { id: { in: ids } }, select: { id: true } })).map((p) => p.id));
    const isBack = (u: Undo) => u.products.some((p) => here.has(p.id));
    const missing = list.reduce((n, { u }) => n + (isBack(u) ? 0 : u.products.length), 0);
    if (maxProducts != null && missing && (await tx.product.count({ where: { storeId } })) + missing > maxProducts) throw new AddonError(`Seu plano permite ${maxProducts} produtos: não ${missing === 1 ? "cabe mais este 1" : `cabem mais estes ${missing}`}.`);
    const out: Undone = { products: 0, back: [], left: [], why: "" };
    /** versão a que cada grupo voltou aqui: é a que o conjunto anterior deixou */
    const at = new Map<string, number | undefined>();
    const changed = new Set<string>();
    for (const { token, u } of [...list].reverse()) {
      if (!isBack(u)) {
        const cur = (await readRows(tx, storeId)).find((g) => g.id === u.g);
        if (cur && (at.has(cur.id) ? at.get(cur.id) : cur.rev) !== u.rev) {
          out.left.unshift(token);
          changed.add(cur.name);
          continue;
        }
        out.back.push(...(await undoOne(tx, storeId, u, cur)));
        at.set(u.g, u.from);
      }
      out.products += u.products.length;
    }
    if (changed.size) out.why = `${namesText([...changed].map((n) => `“${n}”`))} ${changed.size === 1 ? "mudou" : "mudaram"} depois. Para voltar atrás, cadastre os itens de novo e tire do grupo.`;
    if (!out.products) throw new AddonError(out.why);
    return out;
  });
}

async function undoOne(tx: Tx, storeId: string, u: Undo, cur: Row | undefined): Promise<string[]> {
  let back: string[] = [];
  // o que acabou depois de virar adicional não volta à venda
  const wasOff = new Set(u.prev?.choices.flatMap((c) => (c.off ? [c.id] : [])));
  const over = new Set(cur?.choices.flatMap((c) => (c.off && !wasOff.has(c.id) ? [addonKey(c.name)] : [])));
  if (cur && u.prev) {
    const off = new Set(cur.choices.flatMap((c) => (c.off ? [c.id] : [])));
    const g = await commit(tx, storeId, { id: cur.id, ...u.prev, choices: u.prev.choices.map(({ off: _off, ...c }) => (void _off, off.has(c.id) ? { ...c, off: true as const } : c)) }, { sure: true });
    const r = await link(tx, storeId, g, [], u.add, { sure: true });
    back = [...(g.back ?? []), ...(r.group.back ?? [])];
  } else if (cur) {
    const all = (await link(tx, storeId, cur, [], [])).group.productIds;
    back = (await link(tx, storeId, cur, [], all, { sure: true })).group.back ?? [];
    await tx.addonGroup.delete({ where: { id: cur.id } });
  }
  await tx.product.createMany({
    data: u.products.map(({ updatedAt: _updatedAt, ...p }) => {
      void _updatedAt;
      const json = (v: unknown) => v as Prisma.InputJsonValue;
      return { ...p, storeId, available: p.available && !over.has(addonKey(asChoice(p).name)), createdAt: new Date(p.createdAt), photos: json(p.photos ?? []), questions: json(p.questions), options: json(p.options), comboItems: json(p.comboItems), build: p.build == null ? Prisma.DbNull : json(p.build), measure: p.measure == null ? Prisma.DbNull : json(p.measure), saleHours: p.saleHours == null ? Prisma.DbNull : json(p.saleHours), course: p.course == null ? Prisma.DbNull : json(p.course), monthly: p.monthly == null ? Prisma.DbNull : json(p.monthly), };
    }),
  });
  if (u.orders.length)
    await tx.$executeRaw`
      UPDATE "OrderItem" AS i SET "productId" = v.product
      FROM unnest(${u.orders.map((o) => o[0])}::text[], ${u.orders.map((o) => o[1])}::text[]) AS v(id, product), "Order" AS o
      WHERE i."id" = v.id AND i."productId" IS NULL AND o."id" = i."orderId" AND o."storeId" = ${storeId}`;
  for (const [id, productId] of u.folio) await tx.portfolioItem.updateMany({ where: { id, productId: null }, data: { productId } });
  for (const [id, productId] of u.reports) await tx.report.updateMany({ where: { id, storeId, productId: null }, data: { productId } });
  if (u.reward) await tx.store.updateMany({ where: { id: storeId, loyaltyRewardProductId: null }, data: { loyaltyRewardProductId: u.reward } });
  return back;
}
