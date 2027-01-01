import type { MenuReading } from "@/lib/product-photo/client";
import { photoAddons, rowIssue } from "@/lib/product-photo/client";
import { applyEffect, openQuestions, photoDoubts, shopDoubts, type ShopAddons, type PhotoEffect, type PhotoLook, type PhotoQuestion } from "@/lib/product-photo/doubts";
import { choiceCents, groupIssue, type PhotoAddons, type PhotoGroup } from "@/lib/product-photo/groups";
import { canBeAddon, dropGroup, rowsToGroup, setGroupItems } from "@/lib/product-photo/moves";
import { spotText, type Spot } from "@/lib/product-photo/names";
import type { PhotoList, PhotoRow } from "@/lib/product-photo/rows";
import { itemsText } from "@/lib/addons";
import { MAX_MONEY_CENTS, money, parseMoney } from "@/lib/format";
import { UNIT } from "@/lib/measure";
import { normalize } from "@/lib/utils";
import type { StoreKind } from "@/lib/verticals";
import type { LinkPhotoRow } from "../link/pending";

/**
 * A lista em conferência no cadastro por foto ou PDF: itens, grupos e o que a pessoa já respondeu ou corrigiu. Regras
 * puras: cada função devolve outra lista, e o que não existe mais não muda nada.
 */
export type Work = PhotoList & {
  questions: PhotoQuestion[];
  /** perguntas respondidas: não voltam na próxima leitura */
  done: string[];
  /** marcas que só a conferência soube dizer (as outras saem de photoDoubts) */
  look: PhotoLook[];
  /** a pessoa disse "Está certo" */
  fine: string[];
  /** linhas e grupos que a pessoa corrigiu: a conferência não mexe mais */
  kept: string[];
  /** nomes que ela tirou da lista: não voltam */
  gone: string[];
  /** produtos soltos da loja que ela marcou ou desmarcou para sair */
  loose: Record<string, boolean>;
  /** grupo -> itens que a loja já tem, fora da lista, e que também recebem */
  shop: Record<string, string[]>;
  /** linha -> endereço da foto dela na página do link, para trazer depois de gravar */
  pics: Record<string, string>;
};

export const emptyWork = (): Work => ({ items: [], groups: [], questions: [], done: [], look: [], fine: [], kept: [], gone: [], loose: {}, shop: {}, pics: {} });
export const hasWork = (w: PhotoList) => w.items.length + w.groups.length > 0;

/* ------------------------------ rascunho do aparelho ------------------------------ */

/** `rows` fica à parte, como sempre foi: a lista guardada antes de existirem os grupos continua abrindo */
export type WorkDraft = { rows: PhotoRow[]; more?: Omit<Work, "items"> };
export const EMPTY_DRAFT: WorkDraft = { rows: [] };
export function toDraft(w: Work): WorkDraft {
  if (!hasWork(w)) return EMPTY_DRAFT;
  const { items, ...more } = w;
  return { rows: items, more };
}
const isRow = (r: unknown): r is PhotoRow => {
  const x = r as Record<string, unknown> | null;
  return !!x && ["key", "name", "price", "priceType", "description", "section"].every((k) => typeof x[k] === "string");
};
/**
 * O rascunho de volta à tela; null = vazio ou estragado. A lista de antes dos grupos não traz `more`: as perguntas
 * nascem aqui, senão os adicionais dela entrariam na loja como produtos.
 */
export function fromDraft(v: unknown, kind: StoreKind): Work | null {
  const d = v as Partial<WorkDraft> | null | undefined;
  if (!d || typeof d !== "object" || !Array.isArray(d.rows)) return null;
  const blank = emptyWork() as Record<string, unknown>;
  const more = Object.fromEntries(Object.entries(d.more ?? {}).filter(([k, x]) => k in blank && !!x && typeof x === "object" && Array.isArray(x) === Array.isArray(blank[k])));
  const w: Work = { ...emptyWork(), ...more, items: d.rows.filter(isRow) };
  if (!hasWork(w)) return null;
  return d.more ? w : { ...w, questions: photoDoubts(w, { kind }).questions };
}

/* ------------------------------ mudanças ------------------------------ */

const add = (list: readonly string[], ...more: string[]) => [...new Set([...list, ...more])];
const without = (r: PhotoRow) => JSON.stringify({ ...r, groups: undefined });
/** só entrou ou saiu de um grupo: a linha não foi corrigida, quem foi é o grupo */
const relinked = (a: PhotoRow, b: PhotoRow) => String(a.groups ?? "") !== String(b.groups ?? "") && without(a) === without(b);

/** Troca a lista e anota o que a pessoa corrigiu e o que ela tirou */
export function withList(w: Work, list: PhotoList): Work {
  const rows = new Map(w.items.map((r) => [r.key, r]));
  const groups = new Map(w.groups.map((g) => [g.key, g]));
  const touched = [
    ...list.items.filter((r) => rows.get(r.key) !== r && !(rows.has(r.key) && relinked(rows.get(r.key)!, r))),
    ...list.groups.filter((g) => groups.get(g.key) !== g),
  ].map((x) => x.key);
  const left = new Set(list.items.map((r) => r.key));
  return { ...w, items: list.items, groups: list.groups, kept: add(w.kept, ...touched), gone: add(w.gone, ...w.items.filter((r) => !left.has(r.key)).map((r) => r.name)), look: w.look.filter((l) => !touched.includes(l.key)) };
}

export const editRow = (w: Work, key: string, patch: Partial<PhotoRow>): Work => ({
  // mexeu na linha: a pessoa já olhou
  ...withList(w, { groups: w.groups, items: w.items.map((r) => (r.key === key ? tidy({ ...r, ...patch, unsure: false }) : r)) }),
  kept: add(w.kept, key),
});
/** campo apagado sai da linha, em vez de ficar como undefined */
const tidy = (r: PhotoRow): PhotoRow => Object.fromEntries(Object.entries(r).filter(([k, v]) => v !== undefined && !(k === "groups" && !(v as string[]).length))) as PhotoRow;

export const editGroup = (w: Work, key: string, patch: Partial<PhotoGroup>): Work => withList(w, { items: w.items, groups: w.groups.map((g) => (g.key === key ? { ...g, ...patch } : g)) });
export const removeRow = (w: Work, key: string): Work => withList(w, { items: w.items.filter((r) => r.key !== key), groups: w.groups });
export const removeGroup = (w: Work, key: string): Work => withList(w, dropGroup(w, key));
/** a pessoa já disse, no próprio cartão, em quais itens o grupo vale: não precisa mais perguntar */
const placed = (w: Work, key: string) => add(w.done, ...w.questions.filter((q) => q.kind === "where" && q.about.group === key).map((q) => q.id));
/** "Está certo" */
export const confirm = (w: Work, key: string): Work => ({ ...withList(w, applyEffect(w, { to: "ok", rows: [key], group: key })), done: placed(w, key), fine: add(w.fine, key), kept: add(w.kept, key), look: w.look.filter((l) => l.key !== key) });

export function renameSection(w: Work, from: string, to: string): Work {
  const name = to.replace(/\s+/g, " ").trim().slice(0, 40);
  return name ? withList(w, { groups: w.groups, items: w.items.map((r) => (normalize(r.section) === normalize(from) ? { ...r, section: name } : r)) }) : w;
}

/** Em quais itens o grupo vale: os da lista e os que a loja já tem */
export const placeGroup = (w: Work, key: string, rows: readonly string[], shop: readonly string[]): Work => ({
  ...editGroup({ ...w, ...setGroupItems(w, key, rows) }, key, { unsure: false }),
  done: placed(w, key),
  shop: { ...w.shop, [key]: [...shop] },
});

/** "É um adicional": `left` = nomes que ficaram, porque o grupo já tem aquele nome com outro preço */
export function toGroup(w: Work, keys: readonly string[], to: { group?: string; name?: string }): { work: Work; left: string[] } {
  // a leitura pode ter ligado grupos no que era adicional: eles não impedem
  const bare: PhotoList = { groups: w.groups, items: w.items.map((r) => (keys.includes(r.key) && r.groups ? tidy({ ...r, groups: undefined }) : r)) };
  const next = rowsToGroup(bare, keys, to);
  if (next === bare) return { work: w, left: w.items.filter((r) => keys.includes(r.key)).map((r) => r.name) };
  return { work: withList(w, next), left: next.items.filter((r) => keys.includes(r.key)).map((r) => r.name) };
}
/** Preço por kg, "a partir de" ou sob consulta não cabem numa escolha */
export const couldBeAddon = (r: PhotoRow) => !!r.name.trim() && canBeAddon({ ...r, groups: undefined });

/** Depois de "São adicionais": o grupo que ganhou escolhas e em quantos itens ele vale. null = nenhum ganhou */
export function landedIn(before: PhotoList, after: Work): { group: string; text: string; items: number } | null {
  const had = new Map(before.groups.map((g) => [g.key, g.choices.length]));
  const g = after.groups.find((x) => x.choices.length > (had.get(x.key) ?? 0));
  if (!g) return null;
  const { items } = groupState(after, g);
  return { group: g.key, text: items ? `“${g.name}” vale em ${itemsText(items)}.` : `Falta dizer em quais itens “${g.name}” vale.`, items };
}

/* ------------------------------ perguntas e avisos ------------------------------ */

export function answer(w: Work, q: PhotoQuestion, effect: PhotoEffect): Work {
  const next = withList(w, applyEffect(w, effect));
  const about = [q.about.row, q.about.group, ...(effect.to === "ok" ? (effect.rows ?? []) : [])].filter((k): k is string => k != null);
  return { ...next, done: add(next.done, q.id), kept: add(next.kept, ...about), fine: add(next.fine, ...about.filter((k) => k !== q.about.group)) };
}
/** Trocou o preço na própria linha: a pergunta sobre ele não faz mais sentido */
export const pricedByHand = (w: Work, about: { row?: string; group?: string; choice?: string }): Work => ({
  ...w,
  done: add(w.done, ...w.questions.filter((q) => q.kind === "price" && q.about.row === about.row && q.about.group === about.group && q.about.choice === about.choice).map((q) => q.id)),
});
/** Dois preços na foto: a pessoa tocou no que vale */
export const pickPrice = (w: Work, key: string, price: string): Work => pricedByHand({ ...withList(w, applyEffect(w, { to: "price", row: key, price })), kept: add(w.kept, key) }, { row: key });
/** Os grupos de que a pergunta fala, para "Escolher um por um" passar por todos */
export function groupsOf(w: Pick<Work, "groups">, q: PhotoQuestion): string[] {
  const also = q.answers.flatMap(({ effect: e }) => ("also" in e ? (e.also ?? []) : []));
  return add([], ...(q.about.group ? [q.about.group] : []), ...also).filter((k) => w.groups.some((g) => g.key === k));
}
/**
 * As perguntas que vêm antes de preencher: adicional que entraria como produto é o erro que mais atrapalha a loja, e a
 * linha ou grupo que ainda impede salvar (`wrong`) pode já ter a resposta pronta numa delas.
 */
export function answerFirst(questions: readonly PhotoQuestion[], wrong: readonly string[]): PhotoQuestion[] {
  const about = (q: PhotoQuestion) => [q.about.row, q.about.group, ...q.answers.flatMap(({ effect: e }) => [...("rows" in e ? (e.rows ?? []) : []), ...(e.to === "join" ? [e.other] : [])])];
  return questions.filter((q) => q.kind === "addon" || (q.kind !== "where" && about(q).some((k) => k != null && wrong.includes(k))));
}
export const askNow = (w: Work): PhotoQuestion[] => openQuestions(w, w.questions).filter((q) => !w.done.includes(q.id));

/** Item lido que a loja já tem como adicional: pergunta na frente, no lugar da pergunta geral, senão voltaria como produto */
export function askShop(w: Work, shop: ShopAddons): Work {
  const mine = shopDoubts(w, shop).filter((q) => !w.done.includes(q.id));
  if (!mine.length) return w;
  const rowsOf = (q: PhotoQuestion) => q.answers.flatMap(({ effect: e }) => (e.to === "skip" || e.to === "choice" ? e.rows : []));
  const known = new Set(mine.flatMap(rowsOf));
  const items = w.items.filter((r) => !known.has(r.key));
  // a pergunta geral fica só com o que a loja não tem
  const rest = w.questions.flatMap((q) => {
    const rows = q.kind === "addon" ? rowsOf(q) : [];
    if (!rows.some((k) => known.has(k))) return [q];
    const left = rows.filter((k) => !known.has(k));
    return left.length ? photoDoubts({ items, groups: w.groups }, { hints: [{ kind: "addon", rows: left }] }).questions.filter((x) => x.kind === "addon" && rowsOf(x).some((k) => left.includes(k))) : [];
  });
  return { ...w, questions: [...mine, ...rest] };
}

/** Problema que impede salvar a linha; o nome cortado na foto chega vazio */
export const rowProblem = (r: PhotoRow) => (r.name.trim() ? rowIssue(r) : "Falta o nome");
/** Itens para olhar: o que a lista mostra agora e o que só a conferência sabia */
export function rowNotes(w: Work, kind: StoreKind): Map<string, string> {
  const live = photoDoubts(w, { kind }).look;
  return new Map([...w.look, ...live].filter((l) => !w.fine.includes(l.key) && w.items.some((r) => r.key === l.key)).map((l) => [l.key, l.why]));
}

export const usersOf = (w: Pick<Work, "items" | "shop">, key: string) => ({ rows: w.items.filter((r) => r.groups?.includes(key)), shop: w.shop[key] ?? [] });
/** `issue` impede salvar; `note` só pede para olhar */
export function groupState(w: Work, g: PhotoGroup): { issue: string | null; note: string | null; items: number } {
  const u = usersOf(w, g.key);
  const items = u.rows.length + u.shop.length;
  return { issue: groupIssue(g), note: !items ? "Falta dizer em quais itens vale" : g.unsure && !w.fine.includes(g.key) ? "Confira em quais itens vale" : null, items };
}
/** Dois grupos de mesmo nome (o do quadro e o do "monte o seu") levam o item junto para dar para separar */
export function groupLabel(w: Pick<Work, "items" | "groups" | "shop">, g: PhotoGroup): string {
  if (w.groups.filter((x) => normalize(x.name) === normalize(g.name)).length < 2) return g.name;
  const u = usersOf(w, g.key);
  const n = u.rows.length + u.shop.length;
  return `${g.name} (${n === 1 && u.rows.length ? u.rows[0].name : n ? itemsText(n) : "sem item"})`;
}

/* ------------------------------ leitura e gravação ------------------------------ */

/** Junta uma leitura (que já vem com a lista de antes dentro) no que a pessoa está conferindo */
export function takeReading(w: Work, r: MenuReading, kind: StoreKind): Work {
  const list = { items: r.items, groups: r.groups };
  const live = new Set(photoDoubts(list, { kind }).look.map((l) => l.key));
  const ids = new Set(r.questions.map((q) => q.id));
  return {
    ...w,
    ...list,
    questions: [...r.questions, ...w.questions.filter((q) => !ids.has(q.id))].filter((q) => !w.done.includes(q.id)).slice(0, 5),
    look: r.look.filter((l) => !live.has(l.key) && !w.kept.includes(l.key)),
  };
}

/** Liga a linha à foto que a página mostra perto dela. `had` = como a lista estava: quem já tinha número fica com a dele, porque a conta recomeça em cada página */
export function withPics(w: Work, had: readonly PhotoRow[], photos: readonly { n: number; url: string }[]): Work {
  const url = new Map(photos.map((p) => [p.n, p.url]));
  const old = new Set(had.flatMap((r) => (r.photo != null ? [r.key] : [])));
  const fresh = w.items.flatMap((r) => (r.photo != null && !old.has(r.key) && url.has(r.photo) ? [[r.key, url.get(r.photo)!] as const] : []));
  return { ...w, pics: { ...w.pics, ...Object.fromEntries(fresh) } };
}
/** As fotos para trazer, com o nome e a seção com que cada item foi gravado */
export const photosOf = (w: Work): LinkPhotoRow[] => w.items.flatMap((r) => (w.pics[r.key] ? [{ name: r.name, section: r.section, url: w.pics[r.key] }] : []));

export type GroupAnswers = Parameters<typeof photoAddons>[1];
export function toAddons(w: Work, answers: GroupAnswers, extra: Pick<PhotoAddons, "remove" | "sure">): PhotoAddons {
  const all = photoAddons(w.groups, answers, extra);
  return { ...all, groups: all.groups.map((g) => (w.shop[g.key]?.length ? { ...g, items: w.shop[g.key] } : g)) };
}

/**
 * "Criar outro" vale para os grupos de mesmo nome do cardápio (o do quadro e o do "monte o seu"): sem isso a mesma
 * pergunta voltaria logo depois do toque. Devolve as respostas completas e o que ainda falta perguntar.
 */
export function pendingAsks<Q extends { key: string; name: string }>(w: Work, answers: GroupAnswers, asks: Q[]) {
  const all: Record<string, { into: string; rev?: number } | undefined> = { ...answers };
  const others = new Set(w.groups.filter((g) => answers?.[g.key]?.into === "new").map((g) => normalize(g.name)));
  const rest = asks.filter((q) => {
    const name = w.groups.find((g) => g.key === q.key)?.name ?? q.name;
    if (all[q.key] || !others.has(normalize(name))) return true;
    all[q.key] = { into: "new" };
    return false;
  });
  return { answers: all, rest };
}

/* ------------------------------ texto do preço ------------------------------ */

const cents = (s: string | undefined) => {
  const v = s?.trim() ? parseMoney(s) : Number.NaN;
  return Number.isFinite(v) && v >= 0 && v <= MAX_MONEY_CENTS ? v : null;
};
/** O preço como o cliente vai ver; `before` = o riscado da promoção. `from`: a loja já vende este "a partir de" */
export function rowPrice(r: PhotoRow, from = r.priceType === "FROM"): { text: string; before?: string } {
  if (r.priceType === "QUOTE") return { text: "Sob consulta" };
  const [v, promo] = [cents(r.price), cents(r.promo)];
  if (!v) return { text: "Sem preço" };
  const unit = r.measure ? ` ${UNIT[r.measure.unit].short}` : "";
  const text = `${from ? "a partir de " : ""}${money(promo && promo < v ? promo : v)}${unit}`;
  return promo && promo < v ? { text, before: money(v) } : { text };
}
type ShopPrice = NonNullable<Parameters<typeof spotText>[1]["match"]> & { promoPrice?: number | null };
/**
 * O que salvar vai fazer com o item que a loja já tem (a regra de quem grava é writeImportRows): `what` escreve na
 * linha, e `was` é o preço de hoje, para riscar, só quando ele muda.
 */
export function priceChange(r: PhotoRow, spot: Spot<ShopPrice>): { what: string | null; was?: string } {
  const what = spotText(r, spot);
  const cur = spot.match;
  if (!cur || cur.keeps) return { what, was: undefined };
  const say = (end: string) => what?.replace("atualiza preço e descrição", end) ?? null;
  if (r.measure || r.priceType === "QUOTE") return { what: say("atualiza só a descrição. O preço continua o de hoje"), was: undefined };
  const v = cents(r.price);
  if (!v) return { what, was: undefined };
  const promo = r.promo?.trim() ? cents(r.promo) : null;
  const same = v === cur.price && (promo == null || promo === cur.promoPrice) && (cur.priceType === "FROM" || r.priceType === cur.priceType);
  // a promoção que a foto não mostra continua: o que muda é o preço cheio
  return same ? { what: say("o preço continua igual"), was: undefined } : { what, was: promo == null && cur.priceType !== "QUOTE" ? money(cur.price) : (cur.shown ?? money(cur.price)) };
}
/** "Bacon R$ 3,00, Ovo R$ 2,00"; sem acréscimo fica só o nome */
export const choicesText = (choices: PhotoGroup["choices"]) =>
  choices
    .map((c) => {
      const v = choiceCents(c.price);
      return v ? `${c.name} ${money(v)}` : v === 0 ? c.name : `${c.name} (sem preço)`;
    })
    .join(", ");
