import { addonKey, looksLikeAddon } from "@/lib/addon-suspects";
import { MAX_OPTION_CHOICES, MAX_OPTION_GROUPS } from "@/lib/cart";
import { MAX_MONEY_CENTS, centsToInput, money, parseMoney } from "@/lib/format";
import { normalize } from "@/lib/utils";
import type { StoreKind } from "@/lib/verticals";
import { TOO_MANY_GROUPS, choiceCents, groupIssue, type PhotoGroup } from "./groups";
import { addonTakers, canBeAddon, cheapIngredients, choiceToRow, dropGroup, food, freshKey, general, middle, rowsToGroup, setGroupItems } from "./moves";
import { PHOTO_MAX_ROWS, joinTwin, type PhotoList, type PhotoRow } from "./rows";

/**
 * Dúvidas da leitura: no máximo 5 viram pergunta com resposta pronta; as outras só marcam a linha para olhar. O texto é
 * escrito aqui, nunca pela IA. Regra pura: a tela usa sozinha quando a conferência não respondeu.
 */

export const MAX_QUESTIONS = 5;

/** O que a conferência achou duvidoso, já com as chaves da lista */
export type PhotoHint =
  | { kind: "addon"; rows: string[] }
  | { kind: "addon"; group: string; choice: string }
  /** itens desta seção que a conferência passou para o grupo */
  | { kind: "addon"; group: string; choices: string[]; section: string }
  | { kind: "price"; row: string; prices: string[] }
  /** escolhas com o preço trocado; `price` = o de antes */
  | { kind: "price"; group: string; was: { choice: string; price: string }[] }
  | { kind: "where" | "required"; group: string }
  | { kind: "same"; row: string; other: string };

/** O que a resposta faz na lista (vai no rascunho do aparelho junto da pergunta) */
export type PhotoEffect =
  /** `also` = outros grupos da mesma pergunta */
  | { to: "ok"; rows?: string[]; group?: string; also?: string[] }
  | { to: "choice"; rows: string[]; name: string }
  | { to: "row"; group: string; choice: string }
  /** voltam a ser itens da seção de onde vieram */
  | { to: "rows"; group: string; choices: string[]; section: string }
  | { to: "price"; row: string; price: string }
  | { to: "choicePrices"; group: string; prices: { choice: string; price: string }[] }
  | { to: "choicePrice"; group: string; choice: string; price: string }
  /** todas as escolhas sem preço do grupo ficam sem acréscimo */
  | { to: "free"; group: string }
  | { to: "quote"; row: string; /** quando são vários, com o primeiro */ rows?: string[] }
  | { to: "items"; group: string; rows: string[]; also?: string[] }
  | { to: "rule"; group: string; min: number; max: number }
  /** `price` = qual dos dois preços fica */
  | { to: "join"; row: string; other: string; price?: string }
  /** a loja já tem como adicional: sai da lista e nada muda nela */
  | { to: "skip"; rows: string[] }
  /** um item para cada escolha do grupo (e do `other`, quando a lista veio partida em dois) */
  | { to: "split"; rows: string[]; group: string; other?: string };
export type PhotoAnswer = { label: string; effect: PhotoEffect };
export type PhotoQuestion = {
  id: string;
  kind: "addon" | "price" | "where" | "required" | "same";
  text: string;
  answers: PhotoAnswer[];
  /** mostra também um campo de preço: use typedPrice(pergunta, texto) */
  input?: "price";
  /** de quem ela fala, para levar até a linha ou o cartão do grupo */
  about: { row?: string; group?: string; choice?: string };
};
/** Linha ou grupo para a pessoa olhar */
export type PhotoLook = { key: string; why: string };

const cents = (s: string | undefined) => {
  const v = s?.trim() ? parseMoney(s) : Number.NaN;
  return Number.isFinite(v) && v > 0 && v <= MAX_MONEY_CENTS ? v : null;
};
const q = (s: string) => `“${s.trim()}”`;

const unpriced = (r: PhotoRow) => r.priceType !== "QUOTE" && cents(r.price) == null;

/** Quantas vezes o preço passa (ou fica abaixo) do comum da seção, e o que ele seria com a vírgula no lugar */
function oddPrice(r: PhotoRow, items: readonly PhotoRow[], meals: readonly PhotoRow[]): { far: number; guess: number | null } | null {
  const v = cents(r.price);
  if (v == null || r.measure) return null;
  const near = items.filter((x) => x !== r && !x.measure && normalize(x.section) === normalize(r.section)).flatMap((x) => cents(x.price) ?? []);
  // sozinho na seção: compara com a comida do cardápio
  const alone = near.length < 2;
  if (alone && !meals.includes(r)) return null;
  const others = alone ? meals.filter((x) => x !== r).flatMap((x) => cents(x.price) ?? []) : near;
  if (others.length < (alone ? 4 : 2)) return null;
  const mid = middle(others);
  // poucos vizinhos: só o preço bem acima de todos eles; sozinho, dez vezes o comum do cardápio
  const few = near.length < 4;
  if (few && v < (alone ? mid * 10 : Math.max(...others) * 5)) return null;
  const far = few ? Math.max(10, v / mid) : Math.max(v / mid, mid / v);
  if (far < 5) return null;
  const guess = [v / 100, v / 10, v * 10, v * 100].filter((x) => Number.isInteger(x) && x >= mid / 3 && x <= mid * 3).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0];
  return { far, guess: guess ?? null };
}

export function photoDoubts(list: PhotoList, { hints: found, kind = "food" }: { /** sem isto = ninguém conferiu a lista */ hints?: readonly PhotoHint[]; kind?: StoreKind } = {}): { questions: PhotoQuestion[]; look: PhotoLook[] } {
  const { items, groups } = list;
  const hints = found ?? [];
  const eat = new Set(items.filter(food));
  const meals = [...eat].filter((r) => !r.measure && !looksLikeAddon(r, kind));
  const row = (k: string) => items.find((r) => r.key === k);
  const group = (k: string) => groups.find((g) => g.key === k);
  const all: (PhotoQuestion & { rank: number })[] = [];
  const ask = (rank: number, x: PhotoQuestion) => {
    if (!all.some((o) => o.id === x.id || (x.about.row && o.about.row === x.about.row))) all.push({ rank, ...x });
  };
  const look = new Map<string, string>();
  const mark = (key: string, why: string) => look.has(key) || look.set(key, why);

  /* adicional ou produto: uma pergunta por seção */
  const asked = new Set<string>();
  const addon = (rows: PhotoRow[]) => {
    const open = rows.filter((r) => !asked.has(r.key) && r.name.trim() && canBeAddon(r));
    if (!open.length) return;
    for (const r of open) asked.add(r.key);
    const { section, name, price } = open[0];
    const keys = open.map((r) => r.key);
    const many = open.length > 1;
    const v = cents(price);
    const whole = open.length === items.filter((r) => normalize(r.section) === normalize(section)).length;
    ask(0, {
      id: `addon:${keys[0]}`,
      kind: "addon",
      text: many ? `${whole ? "Os" : "Estes"} ${open.length} itens de ${q(section)} são adicionais ou se vendem sozinhos?` : `${q(name)}${v ? ` ${money(v)}` : ""} é adicional ou se vende sozinho?`,
      answers: [
        { label: many ? "São adicionais" : "É adicional", effect: { to: "choice", rows: keys, name: (many && whole) || looksLikeAddon({ name: "", section }, kind) ? section : "Adicionais" } },
        { label: many ? "Vendem sozinhos" : "Vende sozinho", effect: { to: "ok", rows: keys } },
      ],
      about: { row: keys[0] },
    });
  };
  const bySection = (rows: PhotoRow[]) => {
    const map = new Map<string, PhotoRow[]>();
    for (const r of rows) map.set(normalize(r.section), [...(map.get(normalize(r.section)) ?? []), r]);
    for (const x of map.values()) addon(x);
  };
  for (const h of hints) {
    if (h.kind !== "addon") continue;
    if ("choices" in h) {
      const list = group(h.group)?.choices.filter((c) => h.choices.includes(c.name)) ?? [];
      if (!list.length) continue;
      const [c] = list;
      const v = choiceCents(c.price);
      const many = list.length > 1;
      ask(0, {
        id: `addon:${h.group}:${c.name}`,
        kind: "addon",
        text: many ? `Os ${list.length} itens de ${q(h.section)} (${namesOf(list)}) são adicionais ou se vendem sozinhos?` : `${q(c.name)}${v ? ` ${money(v)}` : ""} é adicional ou se vende sozinho?`,
        answers: [{ label: many ? "São adicionais" : "É adicional", effect: { to: "ok" } }, { label: many ? "Vendem sozinhos" : "Vende sozinho", effect: { to: "rows", group: h.group, choices: list.map((x) => x.name), section: h.section } }],
        about: { group: h.group, choice: c.name },
      });
    } else if (!("rows" in h)) {
      const c = group(h.group)?.choices.find((x) => x.name === h.choice);
      const v = c && choiceCents(c.price);
      if (c)
        ask(0, {
          id: `addon:${h.group}:${c.name}`,
          kind: "addon",
          text: `${q(c.name)}${v ? ` ${money(v)}` : ""} é adicional ou se vende sozinho?`,
          answers: [{ label: "É adicional", effect: { to: "ok" } }, { label: "Vende sozinho", effect: { to: "row", group: h.group, choice: c.name } }],
          about: { group: h.group, choice: c.name },
        });
    }
  }
  // cada dúvida vem solta: as da mesma seção são uma pergunta só
  const doubted = new Set(hints.flatMap((h) => ("rows" in h ? h.rows : [])));
  bySection(items.filter((r) => doubted.has(r.key) || looksLikeAddon(r, kind)));
  const marked = new Set(asked);
  if (!found && kind === "food") bySection(cheapIngredients(items));

  /* preço */
  const names = new Map<string, number>();
  for (const r of items) names.set(normalize(r.name), (names.get(normalize(r.name)) ?? 0) + 1);
  const seen = new Set<string>();
  const hintsOf = (r: PhotoRow) => hints.flatMap((h) => (h.kind === "price" && "row" in h && h.row === r.key ? h.prices : []));
  // cardápio sem preços: uma pergunta por item não ajuda, é uma só para todos
  const bare = items.filter((r) => r.name.trim() && unpriced(r) && !r.alt && !hintsOf(r).length && !asked.has(r.key));
  const many = bare.length > 3 ? new Set(bare) : null;
  if (many)
    ask(1, {
      id: `prices:${bare[0].key}`,
      kind: "price",
      text: `${bare.length === items.length ? "Os" : "Estes"} ${bare.length} itens não têm preço na foto. São sob consulta?`,
      answers: [{ label: "Sim, sob consulta", effect: { to: "quote", row: bare[0].key, rows: bare.map((r) => r.key) } }, { label: "Vou pôr os preços", effect: { to: "ok" } }],
      about: {},
    });
  const pick = (r: PhotoRow, prices: (string | undefined)[]): PhotoAnswer[] =>
    [...new Set(prices.flatMap((p) => cents(p) ?? []))].slice(0, 3).map((v) => ({ label: money(v), effect: { to: "price", row: r.key, price: centsToInput(v) } }));
  for (const r of items) {
    // a tela já pede o nome antes de salvar
    if (!r.name.trim()) {
      mark(r.key, "Falta o nome");
      continue;
    }
    const about = { row: r.key };
    const id = `price:${r.key}`;
    const read = hintsOf(r);
    const odd = oddPrice(r, items, meals);
    if (unpriced(r)) {
      mark(r.key, "Falta o preço");
      if (!asked.has(r.key) && !many?.has(r)) ask(1, { id, kind: "price", text: `Quanto custa ${q(r.name)}?`, answers: [...pick(r, [r.alt, ...read]), { label: "Sob consulta", effect: { to: "quote", row: r.key } }], input: "price", about });
    } else if (r.alt && cents(r.alt) !== cents(r.price)) {
      mark(r.key, "Dois preços na foto");
      ask(3, { id, kind: "price", text: `${q(r.name)} aparece por ${money(cents(r.price)!)} e ${money(cents(r.alt) ?? 0)}. Qual vale?`, answers: pick(r, [r.price, r.alt]), input: "price", about });
    } else if (odd) {
      mark(r.key, "Preço bem diferente dos outros da seção");
      if (odd.far >= 10 || read.length)
        ask(2, { id, kind: "price", text: `${q(r.name)} custa mesmo ${money(cents(r.price)!)}?`, answers: [{ label: "Sim", effect: { to: "ok", rows: [r.key] } }, ...pick(r, [odd.guess ? centsToInput(odd.guess) : undefined, ...read]).filter((a) => a.effect.to === "price" && cents(a.effect.price) !== cents(r.price))], input: "price", about });
    } else if (read.length) {
      const answers = pick(r, [r.price, ...read]);
      if (answers.length > 1) ask(3, { id, kind: "price", text: `Qual é o preço de ${q(r.name)}?`, answers, input: "price", about });
    }
    if (names.get(normalize(r.name))! > 1 && seen.has(normalize(r.name))) mark(r.key, "Nome repetido");
    seen.add(normalize(r.name));
    if ((r.groups?.length ?? 0) > MAX_OPTION_GROUPS) mark(r.key, TOO_MANY_GROUPS);
    if (marked.has(r.key)) mark(r.key, "Pode ser um adicional");
    if (r.unsure) mark(r.key, "Confira a leitura");
  }

  /* preço de escolha que a conferência trocou */
  for (const h of hints) {
    if (h.kind !== "price" || !("was" in h)) continue;
    const g = group(h.group);
    const list = h.was.flatMap((w) => {
      const now = choiceCents(g?.choices.find((c) => c.name === w.choice)?.price ?? "");
      return now == null ? [] : [{ ...w, from: money(choiceCents(w.price) ?? 0), to: money(now) }];
    });
    if (!g || !list.length) continue;
    const [one] = list;
    const more = list.length > 4 ? list.length - 3 : 0;
    ask(3, {
      id: `prices:${g.key}:${one.choice}`,
      kind: "price",
      text:
        list.length === 1
          ? `${q(one.choice)} em ${q(g.name)} custa ${one.to} ou ${one.from}?`
          : `Troquei preços em ${q(g.name)}: ${andList([...list.slice(0, more ? 3 : 4).map((w) => `${w.choice} de ${w.from} para ${w.to}`), ...(more ? [`mais ${more}`] : [])])}. Estão certos?`,
      answers:
        list.length === 1
          ? [{ label: one.to, effect: { to: "ok" } }, { label: one.from, effect: { to: "choicePrice", group: g.key, choice: one.choice, price: one.price } }]
          : [{ label: "Sim", effect: { to: "ok" } }, { label: "Não, valem os de antes", effect: { to: "choicePrices", group: g.key, prices: list.map(({ choice, price }) => ({ choice, price })) } }],
      ...(list.length === 1 ? { input: "price" as const } : {}),
      about: { group: g.key, choice: one.choice },
    });
  }

  /* grupos */
  const hinted = (k: "where" | "required", g: PhotoGroup) => hints.some((h) => h.kind === k && "group" in h && h.group === g.key);
  const anyFood = { rows: [...eat], wide: general(items) };
  const drink = items.filter((r) => !eat.has(r));
  const anyDrink = { rows: drink, wide: { rows: drink, label: "Todas as bebidas" } };
  /** grupos com a mesma dúvida (nos mesmos itens, com as mesmas respostas): uma pergunta só para todos */
  const places = new Map<string, { g: PhotoGroup; answers: PhotoAnswer[] }[]>();
  for (const g of groups) {
    const users = items.filter((r) => r.groups?.includes(g.key));
    // adicional de bebida só oferece bebida
    const { rows: takes, wide } = users.length > 0 && !users.some((r) => eat.has(r)) ? anyDrink : anyFood;
    const some = users.length > 0 && !(users.length === wide.rows.length && users.every((r) => wide.rows.includes(r)));
    // as seções em que ele já está vêm primeiro
    const sections = [...new Map([...users.filter((r) => takes.includes(r)), ...takes].map((r) => [normalize(r.section), r.section.trim()])).values()];
    const issue = groupIssue(g);
    if (issue) mark(g.key, issue);
    else if (!users.length) mark(g.key, "Não está em nenhum item");
    else if (g.unsure) mark(g.key, "Confira em quais itens vale");
    if (takes.length && (hinted("where", g) || !users.length || (g.unsure && !issue))) {
      const answers: PhotoAnswer[] = [
        // já está em alguns: pode ser só neles
        ...(some ? [{ label: users.length === 1 ? `Só ${users[0].name}` : `Como está (${users.length} itens)`, effect: { to: "ok", group: g.key } } as PhotoAnswer] : []),
        { label: wide.label, effect: { to: "items", group: g.key, rows: wide.rows.map((r) => r.key) } },
        ...(sections.length > 1 ? sections.slice(0, some ? 2 : 3).map((s): PhotoAnswer => ({ label: `Só ${s}`, effect: { to: "items", group: g.key, rows: takes.filter((r) => normalize(r.section) === normalize(s)).map((r) => r.key) } })) : []),
      ];
      // com uma resposta só, e ela já valendo, não há o que perguntar
      if (answers.length > 1 || !users.length) {
        const same = JSON.stringify([users.map((r) => r.key), answers.map((x) => x.label)]);
        places.set(same, [...(places.get(same) ?? []), { g, answers }]);
      }
    }
    const split = tooManyFlavors(list, g);
    if (split)
      ask(3, {
        id: `split:${g.key}`,
        kind: "required",
        text: `${q(g.name)} tem ${split.each} opções e cabem ${MAX_OPTION_CHOICES}. Criar um item para cada?`,
        answers: [{ label: `Sim, criar ${split.each * split.effect.rows.length} itens`, effect: split.effect }, { label: "Não", effect: { to: "ok" } }],
        about: { group: g.key },
      });
    else if (hinted("required", g) && g.choices.length)
      ask(6, {
        id: `required:${g.key}`,
        kind: "required",
        text: `Escolher ${q(g.name)}${whereText(users)} é obrigatório?`,
        answers: [
          { label: "Sim", effect: { to: "rule", group: g.key, min: Math.max(1, g.min), max: g.max >= MAX_OPTION_CHOICES ? 1 : g.max } },
          { label: "Não", effect: { to: "rule", group: g.key, min: 0, max: g.max } },
        ],
        about: { group: g.key },
      });
    const open = g.choices.filter((c) => c.name.trim() && choiceCents(c.price) == null);
    if (open.length > 1)
      ask(5, {
        id: `prices:${g.key}`,
        kind: "price",
        text: `${open.length === g.choices.length ? "As" : "Estas"} ${open.length} escolhas de ${q(g.name)} não têm preço na foto. São sem acréscimo?`,
        answers: [{ label: "Sim, sem acréscimo", effect: { to: "free", group: g.key } }, { label: "Vou pôr os preços", effect: { to: "ok" } }],
        about: { group: g.key },
      });
    else if (open.length)
      ask(5, {
        id: `price:${g.key}:${open[0].name}`,
        kind: "price",
        text: `Quanto custa ${q(open[0].name)} em ${q(g.name)}?`,
        answers: [{ label: "Sem acréscimo", effect: { to: "choicePrice", group: g.key, choice: open[0].name, price: "0,00" } }],
        input: "price",
        about: { group: g.key, choice: open[0].name },
      });
  }
  for (const list of places.values()) {
    const [{ g, answers }] = list;
    const also = list.slice(1).map((x) => x.g.key);
    const names = list.map(({ g: x }) => `${q(x.name)}${groups.some((o) => o !== x && normalize(o.name) === normalize(x.name)) ? ` (${choicesOf(x)})` : ""}`);
    ask(4, {
      id: `where:${g.key}`,
      kind: "where",
      text: `${andList(names)} ${also.length ? "valem" : "vale"} para quais itens?`,
      answers: also.length ? answers.map((x) => ({ ...x, effect: { ...x.effect, also } as PhotoEffect })) : answers,
      about: { group: g.key },
    });
  }
  for (const h of hints) {
    const [a, b] = h.kind === "same" ? [row(h.row), row(h.other)] : [];
    if (!a || !b || a === b) continue;
    const [one, two] = [cents(a.price), cents(b.price)];
    const yes = (v: number): PhotoAnswer => ({ label: `Sim, por ${money(v)}`, effect: { to: "join", row: a.key, other: b.key, price: centsToInput(v) } });
    ask(5, {
      id: `same:${a.key}:${b.key}`,
      kind: "same",
      text: `${q(a.name)} e ${q(b.name)} são o mesmo item?`,
      answers: [...(one && two && one !== two ? [yes(one), yes(two)] : [{ label: "Sim, é um só", effect: { to: "join", row: a.key, other: b.key } } as PhotoAnswer]), { label: "São dois", effect: { to: "ok", rows: [a.key, b.key] } }],
      about: { row: a.key },
    });
  }

  // até duas de cada tipo primeiro; se sobrar lugar, entram as outras
  const sorted = [...all].sort((a, b) => a.rank - b.rank);
  const first = sorted.filter((x) => sorted.filter((o) => o.rank === x.rank).indexOf(x) < 2);
  const chosen = new Set([...first, ...sorted.filter((x) => !first.includes(x))].slice(0, MAX_QUESTIONS));
  return {
    questions: sorted.flatMap(({ rank: _rank, ...x }, i) => (void _rank, chosen.has(sorted[i]) ? [x] : [])),
    look: [...look].map(([key, why]) => ({ key, why })),
  };
}

const andList = (names: readonly string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : (names[0] ?? ""));
/** "Molho verde, Bacon e mais 4" */
const namesOf = (list: readonly { name: string }[]) => {
  const names = list.map((c) => c.name.trim());
  return names.length > 3 ? `${names.slice(0, 2).join(", ")} e mais ${names.length - 2}` : andList(names);
};
const choicesOf = (g: PhotoGroup) => namesOf(g.choices);
/** " em “Suco 300 ml”", " em “Sucos”" ou " em 5 itens": de quem é o grupo */
const whereText = (users: readonly PhotoRow[]) =>
  !users.length ? "" : users.length === 1 ? ` em ${q(users[0].name)}` : users.every((r) => normalize(r.section) === normalize(users[0].section)) ? ` em ${q(users[0].section)}` : ` em ${users.length} itens`;

/**
 * Sabores demais para um grupo, com um só para escolher: num grupo não salva, e partidos em dois o cliente teria de
 * pegar um de cada. A saída é um item por sabor. null = não é o caso, ou a lista passaria do limite
 */
function tooManyFlavors({ items, groups }: PhotoList, g: PhotoGroup): { each: number; effect: Extract<PhotoEffect, { to: "split" }> } | null {
  if (g.min !== 1 || g.max !== 1) return null;
  const base = (x: PhotoGroup) => normalize(x.name).replace(/ \d+$/, "");
  const mine = new Set(g.choices.map((c) => addonKey(c.name)));
  const other = groups.slice(groups.indexOf(g) + 1).find((x) => x.min === 1 && x.max === 1 && base(x) === base(g) && !x.choices.some((c) => mine.has(addonKey(c.name))) && items.some((r) => r.groups?.includes(g.key) && r.groups.includes(x.key)));
  const each = g.choices.length + (other?.choices.length ?? 0);
  const rows = items.filter((r) => r.groups?.includes(g.key) && (!other || r.groups.includes(other.key))).map((r) => r.key);
  if (each <= MAX_OPTION_CHOICES || !rows.length || items.length + rows.length * (each - 1) > PHOTO_MAX_ROWS) return null;
  return { each, effect: { to: "split", rows, group: g.key, ...(other ? { other: other.key } : {}) } };
}

/** O que a loja já tem, para comparar com a leitura */
export type ShopAddons = { groups: readonly { name: string; choices: readonly { name: string; /** centavos */ price: number }[] }[]; /** nomes dos produtos */ products: readonly string[] };
/** Item lido que a loja já tem como adicional pelo mesmo preço (e não como produto): entraria repetido. Uma pergunta por grupo da loja */
export function shopDoubts(list: PhotoList, shop: ShopAddons): PhotoQuestion[] {
  const sold = new Set(shop.products.map((n) => normalize(n)));
  const left = new Set(list.items.filter((r) => canBeAddon(r) && !sold.has(normalize(r.name))));
  return shop.groups.flatMap((g): PhotoQuestion[] => {
    const rows = [...left].filter((r) => g.choices.some((c) => addonKey(c.name) === addonKey(r.name) && c.price === cents(r.promo || r.price)));
    if (!rows.length) return [];
    for (const r of rows) left.delete(r);
    const keys = rows.map((r) => r.key);
    const many = rows.length > 1;
    return [{
      id: `addon:${keys[0]}`,
      kind: "addon",
      text: `${many ? `Estes ${rows.length} itens já são adicionais` : `${q(rows[0].name)} já é adicional`} em ${q(g.name)}. Deixar assim?`,
      answers: [{ label: many ? "Continuam adicionais" : "Continua adicional", effect: { to: "skip", rows: keys } }, { label: many ? "Vendem sozinhos" : "Vende sozinho", effect: { to: "ok", rows: keys } }],
      about: { row: keys[0] },
    }];
  });
}

const calm = (r: PhotoRow): PhotoRow => ({ ...r, unsure: false });

/** A lista com a resposta aplicada. O que não existe mais não muda nada */
export function applyEffect(list: PhotoList, e: PhotoEffect): PhotoList {
  const onRow = (key: string, fn: (r: PhotoRow) => PhotoRow, base = list): PhotoList => (base.items.some((r) => r.key === key) ? { ...base, items: base.items.map((r) => (r.key === key ? fn(r) : r)) } : base);
  const onGroup = (key: string, fn: (g: PhotoGroup) => PhotoGroup, base = list): PhotoList => ({ ...base, groups: base.groups.map((g) => (g.key === key ? fn(g) : g)) });
  switch (e.to) {
    case "ok":
      return { items: list.items.map((r) => (e.rows?.includes(r.key) ? calm(r) : r)), groups: list.groups.map((g) => (g.key === e.group || e.also?.includes(g.key) ? { ...g, unsure: false } : g)) };
    case "choice": {
      const to = addonTakers(list.items, e.rows);
      const next = rowsToGroup(list, e.rows, { name: e.name, items: to.map((r) => r.key) });
      // o app escolheu os itens; em mais de uma seção, a loja confere no cartão do grupo
      const guess = new Set(to.map((r) => normalize(r.section))).size > 1;
      return { ...next, groups: next.groups.map((g) => (guess && !list.groups.some((o) => o.key === g.key) ? { ...g, unsure: true } : g)) };
    }
    case "skip":
      return list.items.some((r) => e.rows.includes(r.key)) ? { ...list, items: list.items.filter((r) => !e.rows.includes(r.key)) } : list;
    case "split":
      return splitRows(list, e);
    case "row": {
      const at = list.groups.find((g) => g.key === e.group)?.choices.findIndex((c) => c.name === e.choice) ?? -1;
      return choiceToRow(list, e.group, at);
    }
    case "rows":
      return e.choices.reduce((l, name) => choiceToRow(l, e.group, l.groups.find((g) => g.key === e.group)?.choices.findIndex((c) => c.name === name) ?? -1, e.section), list);
    case "price":
      return onRow(e.row, ({ alt: _alt, ...r }) => (void _alt, calm({ ...r, price: e.price, priceType: r.priceType === "QUOTE" ? "FIXED" : r.priceType })));
    case "quote":
      return (e.rows ?? [e.row]).reduce((l, key) => onRow(key, ({ alt: _alt, promo: _promo, ...r }) => (void _alt, void _promo, calm({ ...r, price: "", priceType: "QUOTE" })), l), list);
    case "free":
      return onGroup(e.group, (g) => ({ ...g, choices: g.choices.map((c) => (choiceCents(c.price) == null ? { ...c, price: "0,00" } : c)) }));
    case "choicePrice":
      return onGroup(e.group, (g) => ({ ...g, choices: g.choices.map((c) => (c.name === e.choice ? { ...c, price: e.price } : c)) }));
    case "choicePrices":
      return onGroup(e.group, (g) => ({ ...g, choices: g.choices.map((c) => ({ ...c, price: e.prices.find((p) => p.choice === c.name)?.price ?? c.price })) }));
    case "items":
      return [e.group, ...(e.also ?? [])].filter((k) => list.groups.some((g) => g.key === k)).reduce((l, k) => onGroup(k, (g) => ({ ...g, unsure: false }), setGroupItems(l, k, e.rows)), list);
    case "rule":
      return onGroup(e.group, (g) => ({ ...g, min: e.min, max: e.max, unsure: false }));
    case "join": {
      const [keep, gone] = [list.items.find((r) => r.key === e.row), list.items.find((r) => r.key === e.other)];
      if (!keep || !gone) return list;
      const bare = ({ alt: _alt, ...r }: PhotoRow): PhotoRow => (void _alt, r);
      // a pessoa disse que é um só e por quanto: não sobra dúvida
      const { price, promo, ...rest } = bare(joinTwin(bare(keep), bare(gone)) ?? keep);
      const from = e.price && cents(gone.price) === cents(e.price) ? gone : { price, promo };
      const one = calm({ ...rest, price: from.price, ...(from.promo ? { promo: from.promo } : {}) });
      return { ...list, items: list.items.filter((r) => r !== gone).map((r) => (r === keep ? one : r)) };
    }
  }
}

/** Cada escolha vira um item, com o preço somado e os outros grupos do item */
function splitRows(list: PhotoList, e: Extract<PhotoEffect, { to: "split" }>): PhotoList {
  const from = [e.group, ...(e.other ? [e.other] : [])];
  const choices = from.flatMap((k) => list.groups.find((g) => g.key === k)?.choices ?? []);
  if (!choices.length) return list;
  const used: PhotoList = { items: [...list.items], groups: list.groups };
  const items = list.items.flatMap((r) => {
    if (!e.rows.includes(r.key)) return [r];
    const { groups, promo, ...rest } = r;
    const own = groups?.filter((k) => !from.includes(k));
    return choices.map((c): PhotoRow => {
      const more = choiceCents(c.price) ?? 0;
      const sum = (s: string) => (cents(s) == null ? "" : centsToInput(cents(s)! + more));
      const made: PhotoRow = { ...rest, key: freshKey(used, "n"), name: `${r.name} ${c.name}`.slice(0, 80).trim(), price: sum(r.price), ...(promo ? { promo: sum(promo) } : {}), ...(own?.length ? { groups: own } : {}) };
      used.items.push(made);
      return made;
    });
  });
  return from.reduce((l, k) => (l.items.some((r) => r.groups?.includes(k)) ? l : dropGroup(l, k)), { items, groups: list.groups });
}

/** Efeito do preço digitado numa pergunta com `input`; null = preço que não vale */
export function typedPrice(x: Pick<PhotoQuestion, "about">, text: string): PhotoEffect | null {
  const { row, group, choice } = x.about;
  if (row) {
    const v = cents(text);
    return v == null ? null : { to: "price", row, price: centsToInput(v) };
  }
  const v = choiceCents(text);
  return v == null || !group || choice == null ? null : { to: "choicePrice", group, choice, price: centsToInput(v) };
}

/** As perguntas que ainda fazem sentido depois do que a pessoa mudou na lista */
export function openQuestions(list: PhotoList, questions: readonly PhotoQuestion[]): PhotoQuestion[] {
  const row = (k: string | undefined) => k == null || list.items.some((r) => r.key === k);
  return questions.filter(({ about, answers }) => {
    const g = about.group == null ? undefined : list.groups.find((x) => x.key === about.group);
    const pair = answers.flatMap((a) => (a.effect.to === "split" && a.effect.other ? [a.effect.other] : []));
    if (!pair.every((k) => list.groups.some((x) => x.key === k))) return false;
    if (!row(about.row) || (about.group != null && !g) || (about.choice != null && !g?.choices.some((c) => c.name === about.choice))) return false;
    // já não falta preço em nenhum
    const [first] = answers;
    if (first?.effect.to === "free" && !g?.choices.some((c) => choiceCents(c.price) == null)) return false;
    const all = first?.effect.to === "quote" ? first.effect.rows : null;
    if (all && !list.items.some((r) => all.includes(r.key) && unpriced(r))) return false;
    return answers.every((a) => a.effect.to !== "join" || row(a.effect.other));
  });
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
/** "42 itens em 6 seções, 3 grupos de adicionais" */
export function photoSummary(list: PhotoList): string {
  const sections = new Set(list.items.map((r) => normalize(r.section))).size;
  return [
    list.items.length && `${count(list.items.length, "item", "itens")} em ${count(sections, "seção", "seções")}`,
    list.groups.length && count(list.groups.length, "grupo de adicionais", "grupos de adicionais"),
  ].filter(Boolean).join(", ");
}
