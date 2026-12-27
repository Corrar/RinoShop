import { z } from "zod";
import { addonKey, looksLikeAddon } from "@/lib/addon-suspects";
import { MAX_OPTION_CHOICES } from "@/lib/cart";
import { centsToInput, MAX_MONEY_CENTS, parseMoney } from "@/lib/format";
import { isDrink } from "@/lib/home-shelves";
import { amountText, isUnit } from "@/lib/measure";
import { normalize } from "@/lib/utils";
import type { PhotoHint } from "./doubts";
import { choiceCents, contentKey, PHOTO_MAX_GROUPS, readGroup, type PhotoChoice, type PhotoGroup } from "./groups";
import { canBeAddon, rowAsChoice } from "./moves";
import { DEFAULT_SECTION, withSection } from "./names";
import { cleanLead, cleanRow, cleanServes, joinTwin, PHOTO_MAX_ROWS, readMinimum, type PhotoList, type PhotoRow } from "./rows";

/**
 * Correções da conferência aplicadas no rascunho. Regra pura: não confia em nada do que a IA mandou. O que está
 * estragado é ignorado um a um; se o conjunto apagaria boa parte do cardápio, vale o rascunho e vira dúvida. Nada que
 * tem preço some e nenhum preço muda sem a loja ver: o que a IA quer tirar fica marcado, e o segundo preço vira pergunta.
 */

/* ------------------------------ o rascunho como a IA lê ------------------------------ */

/** Ids curtos na ordem da lista: p1 (item), g1 (grupo), g1.2 (escolha), s1 (seção) */
function sectionsOf(items: readonly PhotoRow[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const r of items) if (!out.has(normalize(r.section))) out.set(normalize(r.section), `s${out.size + 1}`);
  return out;
}

/** Uma linha JSON por coisa: o texto da loja fica preso entre aspas, sem parecer instrução */
export function draftText(list: PhotoList): string {
  const sections = sectionsOf(list.items);
  const gid = new Map(list.groups.map((g, i) => [g.key, `g${i + 1}`]));
  const named = new Set<string>();
  return [
    "Seções [id, nome]:",
    ...list.items.flatMap((r) => {
      const id = sections.get(normalize(r.section))!;
      return named.has(id) ? [] : (named.add(id), [JSON.stringify([id, r.section])]);
    }),
    "Itens [id, seção, nome, preço, descrição, grupos, outros]:",
    ...list.items.map((r, i) => {
      const more = {
        ...(r.priceType !== "FIXED" ? { type: r.priceType } : {}), ...(r.promo ? { promo: r.promo } : {}), ...(r.serves ? { serves: r.serves } : {}), ...(r.measure ? { unit: r.measure.unit, ...(r.measure.min ? { minimum: amountText(r.measure.unit, r.measure.min) } : {}) } : {}),
        ...(r.leadDays ? { leadDays: r.leadDays } : {}), ...(r.alt ? { otherPrice: r.alt } : {}), ...(r.unsure ? { unsure: true } : {}),
      };
      return JSON.stringify([`p${i + 1}`, sections.get(normalize(r.section)), r.name, r.price, r.description, (r.groups ?? []).flatMap((k) => gid.get(k) ?? []).join(" "), ...(Object.keys(more).length ? [more] : [])]);
    }),
    "Grupos [id, nome, mínimo, máximo (0 = quantos quiser), escolhas [nome, preço]]:",
    ...list.groups.map((g, i) => JSON.stringify([`g${i + 1}`, g.name, g.min, g.max >= MAX_OPTION_CHOICES ? 0 : g.max, g.choices.map((c) => [c.name, c.price]), ...(g.unsure ? [{ unsure: true }] : [])])),
  ].join("\n");
}

/* ------------------------------ as correções ------------------------------ */

const ids = z.array(z.string());
const shape = {
  change: z.object({ id: z.string(), field: z.string(), value: z.string() }),
  remove: z.object({ id: z.string(), same: z.string() }),
  toChoice: z.object({ group: z.string(), items: ids }),
  toProduct: z.object({ id: z.string(), section: z.string() }),
  newGroups: z.object({ id: z.string(), name: z.string(), min: z.number(), max: z.number(), choices: z.array(z.object({ name: z.string(), price: z.string() })), unsure: z.boolean() }),
  addChoices: z.object({ group: z.string(), name: z.string(), price: z.string() }),
  addProducts: z.looseObject({ after: z.string() }),
  link: z.object({ group: z.string(), items: ids, on: z.boolean() }),
  sectionOrder: z.string(),
  move: z.object({ id: z.string(), after: z.string() }),
  doubts: z.object({ id: z.string(), kind: z.string(), options: z.array(z.string()) }),
};
type Shape = typeof shape;

/** cada item da resposta é conferido sozinho: um estragado não derruba os outros */
function read<K extends keyof Shape>(raw: unknown, key: K): z.infer<Shape[K]>[] {
  const list = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>)[key] : null;
  return (Array.isArray(list) ? list.slice(0, 1000) : []).flatMap((x) => {
    const p = shape[key].safeParse(x);
    return p.success ? [p.data as z.infer<Shape[K]>] : [];
  });
}

const money = (s: string) => {
  const v = s.trim() ? parseMoney(s) : Number.NaN;
  return Number.isFinite(v) && v > 0 && v <= MAX_MONEY_CENTS ? centsToInput(v) : "";
};
const tidy = (s: string, max: number) => s.replace(/\s+/g, " ").trim().slice(0, max).trim();
const middle = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
const centsOf = (r: PhotoRow) => (r.price ? parseMoney(r.price) : 0);

/** Um campo do item; null = valor que não serve */
function patchRow(r: PhotoRow, field: string, value: string): PhotoRow | null {
  switch (field) {
    case "name":
      return tidy(value, 80).length >= 2 ? { ...r, name: tidy(value, 80) } : null;
    case "price": {
      const price = money(value);
      // com dois preços lidos, quem escolhe é a loja: o que não ficou continua na pergunta
      return price && price !== r.price ? { ...r, price, priceType: r.priceType === "QUOTE" ? "FIXED" : r.priceType, ...(r.alt === price && r.price ? { alt: r.price } : {}) } : null;
    }
    case "type":
      // com preço lido, "sob consulta" apagaria o que a foto mostra
      return value === "FIXED" || value === "FROM" || (value === "QUOTE" && !r.price) ? { ...r, priceType: value } : null;
    case "description":
      return { ...r, description: value.trim().slice(0, 400) };
    case "section":
      return tidy(value, 40) ? { ...r, section: tidy(value, 40) } : null;
    case "promo":
      return money(value) && r.price && parseMoney(value) < centsOf(r) ? { ...r, promo: money(value) } : null;
    case "serves":
    case "leadDays": {
      const v = (field === "serves" ? cleanServes : cleanLead)(Number(value.trim() || NaN));
      return v ? { ...r, [field]: v } : null;
    }
    case "unit":
      return isUnit(value) ? { ...r, measure: { unit: value } } : null;
    case "minimum": {
      const min = r.measure && readMinimum(r.measure.unit, value);
      return min ? { ...r, measure: { unit: r.measure!.unit, min } } : null;
    }
    // conferido na foto: a dúvida da primeira leitura acabou, menos a de qual dos dois preços vale
    case "sure":
      return r.alt ? null : { ...r, unsure: false };
    default:
      return null;
  }
}

const words = (s: string) => normalize(s).split(" ").filter((w) => w.length > 1 && !/^(de|da|do|com|em)$/.test(w));
/** o nome sem a seção que a leitura juntou: "X-Bacon (Mais pedidos)" -> "X-Bacon" */
const bareName = (r: PhotoRow) => addonKey(r.name.endsWith(` (${r.section})`) ? r.name.slice(0, -r.section.length - 3) : r.name);

type Row = { r: PhotoRow; /** id da seção no rascunho */ sec: string; gone?: "lost" | "joined" | "moved"; /** grupo para onde foi, ou o item com que se juntou */ into?: string; fresh?: boolean };
type Group = { g: PhotoGroup; /** posição na leitura -> escolha */ choices: { id: string; c: PhotoChoice }[]; gone?: boolean; fresh?: boolean };

export type FixedList = PhotoList & {
  /** quantas correções entraram */
  fixed: number;
  /** a conferência tiraria coisa demais: ficou o rascunho */
  guarded: boolean;
  hints: PhotoHint[];
};

/** `kept` = chaves de linhas e grupos que a pessoa já corrigiu na tela: a IA não mexe neles (só liga grupo) */
export function applyFixes(list: PhotoList, raw: unknown, { kept = [], noSection = DEFAULT_SECTION }: { kept?: readonly string[]; noSection?: string } = {}): FixedList {
  const mine = new Set(kept);
  const sections = sectionsOf(list.items);
  const rows = new Map<string, Row>(list.items.map((r, i) => [`p${i + 1}`, { r: { ...r }, sec: sections.get(normalize(r.section))! }]));
  const groups = new Map<string, Group>(list.groups.map((g, i) => [`g${i + 1}`, { g: { ...g }, choices: g.choices.map((c, n) => ({ id: `g${i + 1}.${n + 1}`, c: { ...c } })) }]));
  const start = rows.size;
  const allChoices = list.groups.reduce((n, g) => n + g.choices.length, 0);
  const hints: PhotoHint[] = [];
  let fixed = 0;

  const rowAt = (id: string) => {
    const x = rows.get(id);
    return x && !x.gone && !mine.has(x.r.key) ? x : undefined;
  };
  const groupAt = (id: string) => {
    const x = groups.get(id);
    return x && !x.gone && !mine.has(x.g.key) ? x : undefined;
  };
  const choiceAt = (id: string) => {
    const g = groupAt(id.split(".")[0]);
    const at = g?.choices.findIndex((c) => c.id === id) ?? -1;
    return g && at >= 0 ? { g, at } : undefined;
  };
  /** "s2" vale por todos os itens dela */
  const expand = (list: readonly string[]) => [...new Set(list.flatMap((id) => (id.startsWith("s") ? [...rows].filter(([, x]) => x.sec === id).map(([k]) => k) : [id])))];
  const used = new Set([...list.items, ...list.groups].map((x) => x.key));
  const newKey = (prefix: string) => {
    let n = 0;
    while (used.has(`${prefix}${n}`)) n++;
    used.add(`${prefix}${n}`);
    return `${prefix}${n}`;
  };

  const titles = new Map([...rows.values()].reverse().map((x) => [x.sec, x.r.section]));
  /** a IA às vezes manda o id ("s2") onde vai o nome da seção; id que não existe = sem seção */
  const sectionName = (v: string) => {
    const id = v.trim();
    return /^s\d+$/.test(id) ? (titles.get(id) ?? "") : v;
  };

  /* mudar */
  const priced = new Map<Row, PhotoRow>();
  const renamed = new Map<Row, string>();
  const emptied = new Map<Row, string>();
  const pricedChoices: { g: Group; id: string; before: string }[] = [];
  const changes = read(raw, "change");
  const ofSection = (c: { id: string }) => c.id.startsWith("s");
  // as seções primeiro: o item que muda de seção vai para o nome novo
  for (const { id, field, value: sent } of [...changes.filter(ofSection), ...changes.filter((c) => !ofSection(c))]) {
    const value = field === "section" || id.startsWith("s") ? sectionName(sent) : sent;
    if (id.startsWith("s")) {
      const inside = [...rows.values()].filter((x) => x.sec === id);
      const name = tidy(value, 40);
      if (field !== "name" || !name || !inside.length || inside.some((x) => mine.has(x.r.key)) || inside.every((x) => x.r.section === name)) continue;
      for (const x of inside) x.r = { ...x.r, section: name };
      titles.set(id, name);
      fixed++;
    } else if (id.startsWith("p")) {
      const x = rowAt(id);
      const next = x && patchRow(x.r, field, value);
      if (!x || !next || JSON.stringify(next) === JSON.stringify(x.r)) continue;
      if ((field === "price" || field === "promo") && (x.r.price || x.r.priceType === "QUOTE") && !priced.has(x)) priced.set(x, x.r);
      if (field === "name" && x.r.name && !renamed.has(x)) renamed.set(x, x.r.name);
      if (field === "description" && x.r.description && !next.description && !emptied.has(x)) emptied.set(x, x.r.description);
      x.r = next;
      if (field !== "sure") fixed++;
    } else if (id.includes(".")) {
      const at = choiceAt(id);
      if (!at) continue;
      const { c } = at.g.choices[at.at];
      const cents = field === "price" ? choiceCents(value) : null;
      const next = field === "name" && tidy(value, 60) ? { ...c, name: tidy(value, 60) } : cents != null ? { ...c, price: centsToInput(cents) } : c;
      if (next.name === c.name && next.price === c.price) continue;
      if (next.price !== c.price && choiceCents(c.price)) {
        // de cobrado para grátis: vale o preço que a foto mostrou
        if (!cents) continue;
        pricedChoices.push({ g: at.g, id, before: c.price });
      }
      at.g.choices[at.at] = { id, c: next };
      fixed++;
    } else {
      const x = groupAt(id);
      const n = Number(value.trim() || NaN);
      if (!x) continue;
      if (field === "sure") {
        x.g = { ...x.g, unsure: false };
        continue;
      }
      const next = { ...x.g };
      if (field === "name" && tidy(value, 40)) next.name = tidy(value, 40);
      if (field === "min" && Number.isInteger(n) && n >= 0 && n <= x.choices.length) next.min = n;
      if (field === "max" && Number.isInteger(n) && n >= 0) next.max = Math.min(n || MAX_OPTION_CHOICES, MAX_OPTION_CHOICES);
      if (next.max < next.min) next.max = next.min;
      if (next.name === x.g.name && next.min === x.g.min && next.max === x.g.max) continue;
      x.g = next;
      fixed++;
    }
  }

  /* grupos novos e escolhas que faltaram */
  for (const n of read(raw, "newGroups")) {
    if (groups.has(n.id) || !/^n\w{0,6}$/.test(n.id) || !tidy(n.name, 40)) continue;
    groups.set(n.id, { fresh: true, g: { key: "", name: tidy(n.name, 40), min: n.min, max: n.max, choices: [], unsure: n.unsure }, choices: n.choices.filter((c) => c.name.trim()).map((c, i) => ({ id: `${n.id}.${i + 1}`, c })) });
  }
  for (const a of read(raw, "addChoices")) {
    const x = groupAt(a.group);
    const name = tidy(a.name, 60);
    const cents = choiceCents(a.price);
    if (!x || !name || x.choices.some((c) => addonKey(c.c.name) === addonKey(name))) continue;
    x.choices.push({ id: "", c: { name, price: cents == null ? "" : centsToInput(cents) } });
    fixed++;
  }

  /* adicional que entrou como produto */
  const wanted: Row[] = [];
  const doubtful: string[] = [];
  /** o grupo já tem a escolha por outro preço: fica como item, a não ser que caiba em outro grupo do pedido */
  const clashed = new Set<Row>();
  for (const { group, items } of read(raw, "toChoice")) {
    const g = groupAt(group);
    if (!g) continue;
    for (const id of expand(items)) {
      const moved = rows.get(id);
      const x = moved?.gone === "moved" ? moved : rowAt(id);
      if (!x || x.fresh || (wanted.includes(x) && !x.gone)) continue;
      const c = rowAsChoice(x.r);
      const twin = g.choices.find((o) => addonKey(o.c.name) === addonKey(c.name));
      // pedido também em outro grupo: a escolha vai para os dois (se este já a tem, vale o preço dele)
      if (x.gone) {
        if (!twin) g.choices.push({ id: "", c });
        continue;
      }
      if (canBeAddon(x.r) && !isDrink(x.r) && !x.r.alt && twin && c.price && twin.c.price && choiceCents(c.price) !== choiceCents(twin.c.price)) {
        clashed.add(x);
        continue;
      }
      wanted.push(x);
      if (!canBeAddon(x.r) || isDrink(x.r) || x.r.alt) {
        doubtful.push(x.r.key);
        continue;
      }
      if (!twin) g.choices.push({ id: "", c });
      else if (!twin.c.price) twin.c = { ...twin.c, price: c.price };
      x.gone = "moved";
      x.into = group;
      fixed++;
    }
  }

  for (const x of clashed)
    if (!x.gone && !wanted.includes(x)) {
      wanted.push(x);
      doubtful.push(x.r.key);
    }

  /* produto de verdade que estava como adicional, e item que ficou de fora */
  /** depois de qual linha entra; "" = no fim da seção */
  const places: { x: Row; after: string }[] = [];
  const add = (row: Omit<PhotoRow, "key" | "groups">, after: string, own: string[] = []): boolean => {
    const living = [...rows.values()].filter((x) => !x.gone);
    if (living.length >= PHOTO_MAX_ROWS) return false;
    const same = living.filter((x) => row.name && normalize(x.r.name) === normalize(row.name));
    if (same.some((x) => normalize(x.r.section) === normalize(row.section))) return false;
    const name = same.length ? withSection(row.name, row.section) : row.name;
    if (name && living.some((x) => normalize(x.r.name) === normalize(name))) return false;
    const x: Row = { r: { key: newKey("c"), ...row, name, ...(own.length ? { groups: own } : {}) }, sec: "", fresh: true };
    rows.set(`+${rows.size}`, x);
    places.push({ x, after });
    fixed++;
    return true;
  };
  let lostChoices = 0;
  for (const { id, section } of read(raw, "toProduct")) {
    const g = groupAt(id.split(".")[0]);
    if (!g || g.fresh) continue;
    for (const c of id.includes(".") ? g.choices.filter((x) => x.id === id) : [...g.choices]) {
      const free = choiceCents(c.c.price) === 0;
      if (add({ name: c.c.name, price: free ? "" : c.c.price, priceType: "FIXED", description: "", section: tidy(sectionName(section), 40) || g.g.name, unsure: free || !c.c.price }, "")) g.choices = g.choices.filter((x) => x !== c);
    }
  }
  /** id de grupo que o item novo cita, resolvido no fim */
  const cites = new Map<Row, string[]>();
  for (const { after, ...p } of read(raw, "addProducts")) {
    const x = cleanRow({ ...p, section: typeof p.section === "string" ? sectionName(p.section) : p.section }, noSection);
    if (x && add(x.row, after)) cites.set(places.at(-1)!.x, x.ids);
  }

  /* tirar e juntar */
  let [lost, joined] = [0, 0];
  /** ia sair, mas fica na lista para a loja ver */
  const stays = new Set<Row>();
  const same: { row: string; other: string }[] = [];
  /** a linha com que esta se juntou, se ela saiu por ser repetida */
  const settled = (x: Row | undefined): Row | undefined => (x?.gone === "joined" ? settled(rows.get(x.into!)) : x);
  for (const { id, same: to } of read(raw, "remove")) {
    if (id === to) continue;
    if (id.startsWith("p")) {
      const x = rowAt(id);
      const keep = settled(rows.get(to));
      if (!x || x.fresh || stays.has(x)) continue;
      if (keep && keep !== x && !keep.gone) {
        const kept = words(keep.r.name);
        const twin = normalize(keep.r.name) === normalize(x.r.name) || bareName(keep.r) === bareName(x.r) || (x.r.price === keep.r.price && words(x.r.name).every((w) => kept.includes(w)));
        // preço que a pessoa já acertou não muda
        const one = twin && !(mine.has(keep.r.key) && x.r.price && x.r.price !== keep.r.price) ? joinTwin(keep.r, x.r) : null;
        // nomes diferentes, ou um terceiro preço: só a loja sabe se é o mesmo
        if (!one) {
          same.push({ row: keep.r.key, other: x.r.key });
          continue;
        }
        keep.r = one;
        x.gone = "joined";
        x.into = [...rows].find(([, y]) => y === keep)![0];
        joined++;
      } else {
        lost++;
        // com preço (ou preço que não deu para ler) é produto: fica, marcado
        if (x.r.price || x.r.unsure || x.r.priceType === "QUOTE") {
          stays.add(x);
          continue;
        }
        x.gone = "lost";
      }
      fixed++;
    } else if (id.includes(".")) {
      const at = choiceAt(id);
      if (!at || at.g.fresh) continue;
      const { c: out } = at.g.choices[at.at];
      // só sai a repetida igual ou a que não tem preço; com dois preços a tela pede para a loja escolher
      const twin = at.g.choices.some((o, i) => i !== at.at && normalize(o.c.name) === normalize(out.name) && o.c.price === out.price);
      if (!twin) lostChoices++;
      if (!twin && out.price) continue;
      at.g.choices.splice(at.at, 1);
      fixed++;
    } else {
      // grupo só sai quando outro fica no lugar
      const [x, keep] = [groupAt(id), groups.get(to)];
      if (!x || x.fresh || !keep || keep.gone || keep === x) continue;
      const names = new Map(keep.choices.map((c) => [addonKey(c.c.name), c]));
      // a mesma escolha com outro preço: ficam os dois grupos, para a loja ver
      if (x.choices.some(({ c }) => c.price && names.get(addonKey(c.name))?.c.price && choiceCents(names.get(addonKey(c.name))!.c.price) !== choiceCents(c.price))) continue;
      for (const { c } of x.choices) {
        const k = names.get(addonKey(c.name));
        if (k && !k.c.price) k.c = { ...k.c, price: c.price };
      }
      lostChoices += x.choices.filter((c) => !names.has(addonKey(c.c.name))).length;
      x.gone = true;
      for (const y of rows.values()) if (y.r.groups?.includes(x.g.key)) (cites.get(y) ?? cites.set(y, []).get(y)!).push(to);
      fixed++;
    }
  }

  /* ligar e desligar grupo */
  const off = new Map<Row, Set<string>>();
  for (const { group, items, on } of read(raw, "link")) {
    const g = groups.get(group);
    if (!g || g.gone) continue;
    let did = false;
    for (const id of expand(items)) {
      const x = rows.get(id);
      if (!x || x.gone) continue;
      const has = x.r.groups?.includes(g.g.key) || cites.get(x)?.includes(group);
      if (on && !has) {
        (cites.get(x) ?? cites.set(x, []).get(x)!).push(group);
        did = true;
      } else if (!on && x.r.groups?.includes(g.g.key) && !mine.has(x.r.key)) {
        (off.get(x) ?? off.set(x, new Set()).get(x)!).add(g.g.key);
        did = true;
      }
    }
    if (did) fixed++;
  }
  const usesGroup = (x: Row, id: string) => (x.r.groups?.includes(groups.get(id)!.g.key) && !off.get(x)?.has(groups.get(id)!.g.key)) || cites.get(x)?.includes(id);

  /* grupo desligado de todos (ou de mais da metade) dos itens */
  for (const [id, g] of groups) {
    if (g.gone || g.fresh) continue;
    const had = [...rows.values()].filter((x) => x.r.groups?.includes(g.g.key));
    const cut = had.filter((x) => off.get(x)?.has(g.g.key));
    if (!cut.length) continue;
    // sem nenhum item e sem outro grupo no lugar: continua como estava
    if (![...rows.values()].some((x) => !x.gone && usesGroup(x, id))) {
      for (const x of cut) if (!cites.get(x)?.length) off.get(x)!.delete(g.g.key);
    } else if (cut.length > had.length / 2 && !list.groups.find((o) => o.key === g.g.key)?.unsure) g.g.unsure = true;
  }

  /* adicional sem nenhum item para receber sumiria do cardápio: continua como estava, e a loja responde */
  for (const [id, g] of groups) {
    const back = [...rows.values()].filter((x) => x.gone === "moved" && x.into === id);
    if (!back.length || [...rows.values()].some((x) => !x.gone && usesGroup(x, id))) continue;
    for (const x of back) {
      x.gone = undefined;
      g.choices = g.choices.filter((c) => c.id || addonKey(c.c.name) !== addonKey(x.r.name));
      doubtful.push(x.r.key);
      fixed--;
    }
  }

  /* guarda-corpo */
  const stay = [...rows.values()].filter((x) => !x.gone && !x.fresh && !wanted.includes(x));
  const usual = middle(stay.map((x) => centsOf(x.r)).filter(Boolean));
  // sem nome nem seção de adicional, e com preço de prato
  const odd = wanted.filter((x) => !looksLikeAddon(x.r) && centsOf(x.r) > usual / 2);
  const strange = [...renamed].filter(([x, name]) => !words(name).some((w) => words(x.r.name).includes(w)));
  const third = (n: number) => n > Math.max(2, start / 3);
  const tooMuch =
    lost > Math.max(2, Math.floor(start * 0.2)) ||
    joined > start / 2 ||
    lostChoices > Math.max(2, Math.floor(allChoices * 0.2)) ||
    (start > 0 && !stay.length && wanted.length + lost + joined > 0) ||
    // cada conta pode passar sozinha e, somada, levar o cardápio
    third(lost + odd.length) ||
    lost + joined + odd.length > Math.max(3, start / 2) ||
    third(strange.length);
  if (tooMuch) {
    const out = new Set([...rows.values()].filter((x) => x.gone || stays.has(x)).map((x) => x.r.key));
    const asked = wanted.filter((x) => canBeAddon(x.r) && !isDrink(x.r)).map((x) => x.r.key);
    return {
      items: list.items.map((r) => (out.has(r.key) || asked.includes(r.key) ? { ...r, unsure: true } : { ...r })),
      groups: list.groups.map((g) => ({ ...g })),
      fixed: 0,
      guarded: true,
      hints: asked.length ? [{ kind: "addon", rows: asked }] : [],
    };
  }
  // trocar o preço de quase tudo é sinal de linha lida torta: fica o de antes, com o outro para a loja escolher
  const mess = priced.size > Math.max(5, start / 2);
  for (const [x, { price, promo }] of priced) {
    if (x.r.price === price && x.r.promo === promo) continue;
    // preço trocado aparece marcado na lista
    if (!mess || !price) x.r = { ...x.r, unsure: true };
    else {
      const { promo: _promo, ...rest } = x.r;
      void _promo;
      x.r = { ...rest, price, ...(promo ? { promo } : {}), ...(x.r.price !== price ? { alt: x.r.price } : {}), unsure: true };
      fixed--;
    }
  }
  const messy = pricedChoices.length > Math.max(5, allChoices / 2);
  if (messy)
    for (const { g, id, before } of pricedChoices) {
      g.choices = g.choices.map((o) => (o.id === id ? { ...o, c: { ...o.c, price: before } } : o));
      fixed--;
    }
  // descrição só some quando o que ela dizia virou grupo do item
  for (const [x, before] of emptied)
    if (!x.r.description && (!cites.get(x)?.length || third(emptied.size))) {
      x.r = { ...x.r, description: before };
      fixed--;
    }
  // o nome novo já é de outro item da seção: os dois virariam um ao salvar
  for (const [x, before] of renamed)
    if (!x.gone && [...rows.values()].some((o) => o !== x && !o.gone && normalize(o.r.name) === normalize(x.r.name) && normalize(o.r.section) === normalize(x.r.section))) {
      x.r = { ...x.r, name: before, unsure: true };
      fixed--;
    }
  for (const x of stays) if (!x.gone) x.r = { ...x.r, unsure: true };

  /* grupos prontos: limpos, sem vazio nem repetido */
  const made: PhotoGroup[] = [];
  const known = new Map<string, string>();
  /** id da IA -> chaves na lista */
  const to = new Map<string, string[]>();
  for (const [id, x] of groups) {
    // cartão que a pessoa ainda está preenchendo não some
    if (x.gone || (!x.choices.length && !mine.has(x.g.key))) continue;
    if (!x.fresh) {
      made.push({ ...x.g, choices: x.choices.map((c) => c.c) });
      known.set(contentKey(made.at(-1)!), x.g.key);
      to.set(id, [x.g.key]);
      continue;
    }
    // grupo novo que nenhum item usa e que ninguém pediu para mudar de lugar: fica, marcado para a loja ligar
    const parts = readGroup({ id, ...x.g, choices: x.choices.map((c) => c.c) });
    to.set(id, parts.flatMap((g) => {
      const twin = known.get(contentKey(g));
      if (twin) return [twin];
      if (made.length >= PHOTO_MAX_GROUPS) return [];
      const key = newKey("d");
      made.push({ key, ...g });
      known.set(contentKey(g), key);
      return [key];
    }));
    fixed++;
  }
  const alive = new Set(made.map((g) => g.key));

  /* ordem */
  let order = [...rows.values()].filter((x) => !x.gone && !x.fresh);
  const put = (x: Row, at: number) => (order = [...order.slice(0, at), x, ...order.slice(at)]);
  /** o último que entrou depois de cada linha: o próximo vai atrás dele */
  const tail = new Map<string, Row>();
  for (const { x, after } of places) {
    const last = tail.get(after);
    const near = last && normalize(last.r.section) === normalize(x.r.section) ? last : rows.get(after);
    tail.set(after, x);
    const at = near ? order.indexOf(near) : -1;
    const same = at >= 0 && normalize(near!.r.section) === normalize(x.r.section) ? at : order.findLastIndex((o) => normalize(o.r.section) === normalize(x.r.section));
    put(x, same < 0 ? order.length : same + 1);
  }
  for (const { id, after } of read(raw, "move")) {
    const [x, near] = [rows.get(id), rows.get(after)];
    if (!x || x.gone || x === near || (after && (!near || near.gone))) continue;
    if (near && normalize(near.r.section) !== normalize(x.r.section)) continue;
    const before = order.indexOf(x);
    order = order.filter((o) => o !== x);
    const first = order.findIndex((o) => normalize(o.r.section) === normalize(x.r.section));
    put(x, near ? order.indexOf(near) + 1 : first < 0 ? before : first);
    if (order.indexOf(x) !== before) fixed++;
  }
  const wish = [...new Set(read(raw, "sectionOrder"))].flatMap((id) => [...rows.values()].find((x) => x.sec === id)?.r.section ?? []);
  if (wish.length) {
    const seq = [...new Set([...wish, ...order.map((x) => x.r.section)].map(normalize))];
    const next = [...order].sort((a, b) => seq.indexOf(normalize(a.r.section)) - seq.indexOf(normalize(b.r.section)));
    if (next.some((x, i) => x !== order[i])) fixed++;
    order = next;
  }

  const items = order.map((x): PhotoRow => {
    const { groups: own = [], ...rest } = x.r;
    const all = [...new Set([...own.filter((k) => !off.get(x)?.has(k)), ...(cites.get(x) ?? []).flatMap((id) => to.get(id) ?? [])])].filter((k) => alive.has(k));
    // citava um grupo que não ficou
    const missing = own.length > 0 && !all.length && !off.get(x)?.size;
    return { ...rest, ...(missing ? { unsure: true } : {}), ...(all.length ? { groups: all } : {}) };
  });
  const users = new Set(items.flatMap((r) => r.groups ?? []));
  for (const g of made) if (!users.has(g.key) && !list.groups.some((o) => o.key === g.key)) g.unsure = true;

  /* dúvidas */
  /** os adicionais que vieram destas linhas, uma pergunta por seção e grupo: são mesmo adicionais? */
  const asChoices = (list: Iterable<Row>): PhotoHint[] => {
    const out = new Map<string, Extract<PhotoHint, { choices: string[]; section: string }>>();
    for (const x of list)
      for (const group of to.get(x.into!) ?? []) {
        const choice = made.find((m) => m.key === group)?.choices.find((c) => addonKey(c.name) === addonKey(rowAsChoice(x.r).name));
        if (!choice) continue;
        const at = `${group} ${normalize(x.r.section)}`;
        const hint = out.get(at) ?? { kind: "addon", group, choices: [], section: x.r.section };
        hint.choices.push(choice.name);
        out.set(at, hint);
        break;
      }
    return [...out.values()];
  };
  /** preço de escolha que a conferência trocou: a loja vê os dois */
  const changedPrices = (): PhotoHint[] => {
    const out = new Map<string, Extract<PhotoHint, { was: unknown[] }>>();
    for (const { g, id, before } of pricedChoices) {
      const now = g.choices.find((o) => o.id === id)?.c;
      const [group] = to.get(id.split(".")[0]) ?? [];
      if (!now || !group || now.price === before) continue;
      const hint = out.get(group) ?? { kind: "price", group, was: [] };
      if (!hint.was.some((w) => w.choice === now.name)) hint.was.push({ choice: now.name, price: before });
      out.set(group, hint);
    }
    return [...out.values()];
  };
  // molho ou porção barata também: sem a palavra "adicional" no nome ou na seção, quem confirma é a loja
  const moved = new Set(wanted.filter((x) => x.gone === "moved" && !looksLikeAddon(x.r)));
  for (const { row, other } of same) if ([row, other].every((k) => items.some((r) => r.key === k))) hints.push({ kind: "same", row, other });
  for (const { id, kind, options } of read(raw, "doubts")) {
    if ((kind === "addon" || kind === "read") && /^[ps]/.test(id)) {
      for (const p of expand([id])) {
        const x = settled(rows.get(p));
        if (!x || mine.has(x.r.key)) continue;
        if (x.gone === "moved") moved.add(x);
        else if (x.gone) continue;
        else if (kind === "addon") doubtful.push(x.r.key);
        else for (const row of items) if (row.key === x.r.key) row.unsure = true;
      }
      continue;
    }
    const x = settled(rows.get(id));
    const at = id.includes(".") ? choiceAt(id) : undefined;
    const g = id.includes(".") ? at?.g : x ? undefined : groups.get(id);
    const key = g && !g.gone ? (to.get(id.split(".")[0])?.[0] ?? "") : "";
    if (x && mine.has(x.r.key)) continue;
    if (kind === "addon" && at && key) hints.push({ kind, group: key, choice: at.g.choices[at.at].c.name });
    else if (kind === "price" && x && !x.gone) hints.push({ kind, row: x.r.key, prices: options.map(money).filter(Boolean) });
    else if ((kind === "where" || kind === "required") && key) hints.push({ kind, group: key });
    else if (kind === "same" && x && !x.gone) {
      const other = settled(rows.get(options[0] ?? ""));
      if (other && other !== x && !other.gone) hints.push({ kind, row: x.r.key, other: other.r.key });
    }
  }
  hints.unshift(...(doubtful.length ? [{ kind: "addon" as const, rows: [...new Set(doubtful)] }] : []), ...asChoices(moved));
  if (!messy) hints.push(...changedPrices());
  return { items, groups: made, fixed: Math.max(0, fixed), guarded: false, hints };
}
