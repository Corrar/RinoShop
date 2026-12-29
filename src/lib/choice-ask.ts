import type { StoreKind } from "./verticals";

/* ==========================================================================
   Escolhas que o cliente precisa fazer e a loja não cadastrou como opção.

   Muita loja escreve "Consultar sabores", "catupiry ou cheddar" ou a lista de
   refrigerantes na descrição, sem criar o grupo de opções: o pedido chegava
   "1× Frango c/ catupiry ou cheddar" e a loja não sabia qual. Aqui sai a
   pergunta que falta, usada igual na ficha, no "+", na sacola e no servidor.

   A resposta vai na frente da observação ("Sabor: Coca zero · sem gelo"), que é
   o que já chega na loja por todos os caminhos (painel, aviso, WhatsApp, papel).
   As opções achadas no texto são sugestão: o cliente sempre pode escrever outra.
   Regras puras, sem dependência de servidor.
   ========================================================================== */

/** igual a NOTE_MAX (cart.ts), que não é importado aqui para não fazer um ciclo */
const NOTE_LIMIT = 140;
const MAX_CHOICES = 20;
/** perguntas por produto: com até três, as respostas cabem na observação */
const MAX_ASKS = 3;
/** maior resposta que o cliente escreve (menor quando há mais de uma pergunta) */
export const choiceTextMax = (asks: number) => (asks > 1 ? 30 : 80);
const SEP = " · ";

export type ChoiceAsk = {
  /** como a resposta chega na loja: "Sabor: …" */
  key: string;
  label: string;
  placeholder: string;
  /** o que deu para ler no texto da loja (vazio = o cliente escreve) */
  choices: string[];
  /** quantas o cliente pode marcar */
  max: number;
};

type ProductText = {
  name: string;
  description?: string | null;
  options: readonly { name: string; role?: string }[];
  requiresPrescription?: boolean;
};

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/* ------------------------------ ler uma lista ------------------------------ */

const cap = (s: string) => s.charAt(0).toLocaleUpperCase("pt-BR") + s.slice(1);

/** Item de lista que serve de botão: curto, sem preço nem quantidade na frente */
function okChoice(s: string) {
  return s.length <= 36 && s.split(" ").length <= 6 && !/r\$|\d,\d{2}|:|[.!?]\s/i.test(s) && !/^\d+\s/.test(s) && !/^etc\b/i.test(s);
}

/** Itens limpos e sem repetir; null = o texto não é uma lista de escolhas */
function toChoices(parts: string[]): string[] | null {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of parts) {
    const s = raw.replace(/^[\s\-–•*]+|[\s.;,]+$/g, "").replace(/\s+/g, " ");
    if (!s) continue;
    if (!okChoice(s)) return null;
    const k = fold(s);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(cap(s));
  }
  return out.length >= 2 && out.length <= MAX_CHOICES ? out : null;
}

/** "carne, queijo e frango" · "P / M / G" · uma por linha */
function splitList(text: string): string[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length > 1) return lines;
  // "c/" e "s/" são "com" e "sem", não separador
  const parts = text.split(/[,;•]|\s\/\s|(?<!\b[cs])\/|\sou\s/i);
  // "e" separa só o último item, e só se nenhum outro usa "e" ("queijo e presunto, frango e catupiry")
  const last = parts.at(-1) ?? "";
  if (!parts.slice(0, -1).some((p) => /\se\s/i.test(p.trim()))) parts.splice(-1, 1, ...last.split(/\se\s/i));
  return parts;
}

/* -------------------------------- perguntas -------------------------------- */

const NUMBER: Record<string, number> = { dois: 2, duas: 2, tres: 3, quatro: 4 };

/** "escolha 2 sabores" → 2 */
function howMany(d: string): number {
  const m = /\bescolh\w*\s+(?:ate\s+)?(\d{1,2}|dois|duas|tres|quatro)\b/.exec(d);
  const n = m ? (NUMBER[m[1]] ?? Number(m[1])) : 1;
  return Math.max(1, Math.min(MAX_CHOICES, n));
}

/** sem saber o que é o item, nenhum palpite */
const ANY_FLAVOR = "Escreva o sabor";

const KINDS: { word: RegExp; key: string; one: string; many: string; example: string }[] = [
  { word: /\bsabor(?:es)?\b/, key: "Sabor", one: "Qual sabor?", many: "Quais sabores?", example: ANY_FLAVOR },
  { word: /\bcor(?:es)?\b/, key: "Cor", one: "Qual cor?", many: "Quais cores?", example: "Ex.: preta" },
  { word: /\btamanhos?\b/, key: "Tamanho", one: "Qual tamanho?", many: "Quais tamanhos?", example: "Ex.: M" },
  { word: /\bmodelos?\b/, key: "Modelo", one: "Qual modelo?", many: "Quais modelos?", example: "Ex.: o da foto" },
  { word: /\bopc(?:ao|oes)\b/, key: "Opção", one: "Qual você quer?", many: "Quais você quer?", example: "Escreva a que você quer" },
];
const LIST_TITLE = /^(.*?)\b(sabores|cores|tamanhos|modelos|op[cç][oõ]es)\b[^:]{0,30}:(.*)$/i;

function ask(key: string, found: string[] = [], max = 1): ChoiceAsk {
  const k = KINDS.find((x) => x.key === key) ?? KINDS[KINDS.length - 1];
  // marcando as mais compridas ainda tem de caber na observação; senão, o cliente escreve
  const longest = found.map((c) => c.length).sort((a, b) => b - a).slice(0, max);
  const choices = longest.reduce((n, l) => n + l + 2, 0) <= 110 ? found : [];
  return { key, label: max > 1 ? k.many : k.one, placeholder: k.example, choices, max: choices.length ? Math.min(max, choices.length) : max };
}

/** "Sabores: morango, uva" / "Tamanhos:" com um por linha embaixo */
function titledLists(description: string, max: number): ChoiceAsk[] {
  const lines = description.split(/\r?\n/);
  const out: ChoiceAsk[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = LIST_TITLE.exec(lines[i]);
    if (!m) continue;
    const kind = KINDS.find((k) => k.word.test(fold(m[2])));
    if (!kind || out.some((a) => a.key === kind.key)) continue;
    let body = m[3].split(/\.\s/)[0];
    if (!body.trim()) {
      const below: string[] = [];
      while (i + 1 < lines.length && lines[i + 1].trim() && !lines[i + 1].includes(":")) below.push(lines[++i]);
      body = below.join("\n");
    }
    const parts = splitList(body);
    const n = kind.key === "Sabor" || kind.key === "Opção" ? max : 1;
    const choices = toChoices(parts);
    if (choices) out.push(ask(kind.key, choices, n));
    // tem mais de uma, mas não dá para virar botão (preço, "etc."): o cliente escreve
    else if (parts.filter((p) => p.trim()).length > 1) out.push(ask(kind.key, [], n));
  }
  return out.slice(0, MAX_ASKS);
}

const SIZE = /\s*\(.*?\)\s*$|\s+\d+([.,]\d+)?\s*(ml|l|lt|litros?|g|kg|un|und|unidades?|cm)?\.?\s*$/i;

/** "Frango c/ catupiry ou cheddar" → Catupiry, Cheddar */
function fromName(name: string): string[] | null {
  const parts = name.replace(SIZE, "").split(/\s+ou\s+/i);
  if (parts.length < 2) return null;
  const first = parts[0].trim();
  // o que vem depois do último "com"; senão, do último "de"
  const after = /^.*\s(?:c\/\s*|com\s+|sabor\s+)(.+)$/i.exec(first) ?? /^.*\s(?:de|do|da)\s+(.+)$/i.exec(first);
  // "Pizza grande ou média": vale a última palavra; "Carne assada ou frango grelhado": o trecho todo
  const lead = after ? after[1] : parts.slice(1).every((p) => !p.trim().includes(" ")) ? (first.split(" ").at(-1) ?? first) : first;
  if (/^\(?\d/.test(lead) || parts.slice(1).some((p) => /^\d/.test(p.trim()))) return null;
  return toChoices([lead, ...parts.slice(1)]);
}

/** Bebida vendida por marca ou sabor: a lista da descrição é de escolha, não de ingredientes */
const SODA = /^(refri(gerante)?s?|cacul\w*|energeticos?|cervejas?|picoles?)\b/;
const JUICE = /^sucos?\b/;
/** "Refrigerante 1 litro", "Refrigerante lata": não diz qual */
const ONLY_SODA = /^refri(gerante)?s?(\s+(de|em|lata|garrafa|pet|\d+([.,]\d+)?|ml|l|lt|litros?|latas?))*$/;

function drinkList(name: string, description: string): string[] | null {
  const lines = description.split(/\r?\n/).filter((l) => l.trim());
  if (SODA.test(name)) return toChoices(splitList(description));
  // suco com vírgula costuma ser a receita ("couve, limão, gengibre"): só uma por linha
  return JUICE.test(name) && lines.length > 1 ? toChoices(lines) : null;
}

const FLAVOR_WORD = /\bsabor(es)?\b/;
/** a descrição deixa a escolha para o cliente */
const LETS_CHOOSE = /\b(consult|escolh|pergunt|temos|mesmos|quais|qual|varios|diversos|outros|confira)/;
/** "crepes salgados e doces": tem mais de um tipo e o cliente precisa dizer qual */
const SWEET_SAVORY = /\bsalgad[oa]s? e doces?\b|\bdoces? e salgad[oa]s?\b/;
const MANY_FLAVORS = /\b(\d+|dois|duas|tres)\s+sabores\b/;
/** "Monte o seu pastelão: 8 ingredientes da sua preferência" */
const BUILD = /\b(ingredientes|recheios|acompanhamentos|coberturas)\b.*\b(preferencia|escolh)|\bescolh.*\b(ingredientes|recheios|acompanhamentos|coberturas)\b/;

/* Exemplo do campo de sabor: combina com o item (bolo → chocolate, pizza → calabresa) */

const SWEET = ["chocolate", "coco", "morango"];
const SAVORY = ["carne", "queijo", "frango"];
const FRUIT = ["morango", "uva", "maracujá"];
/** o que é o item → sabores comuns dele, do mais ao menos provável; `both` = existe doce e salgado */
const FLAVOR_EXAMPLES: { word: RegExp; list: string[]; both?: true }[] = [
  { word: /\bpizzas?\b/, list: ["calabresa", "mussarela", "frango"], both: true },
  { word: /\b(past(el|eis|elao|eloes|elzinhos?)|pasteizinhos|esfi(h|rr)as?|empad(a|ao|inha)s?|tapiocas?|crepes?|panquecas?|folhados?|salgados?|salgadinhos?|assados|coxinhas?|enrolados?|lasanhas?|croissants?|quiches?)\b/, list: SAVORY, both: true },
  { word: /\bbolos?\b/, list: SWEET, both: true },
  // torta tanto pode ser de limão como de frango: só com "doce" ou "salgada" no texto
  { word: /\btortas?\b/, list: [], both: true },
  { word: /\b(brigadeiros?|docinhos?|doces?|trufas?|bombo(m|ns)|cupcakes?|cookies?|biscoitos?|mousses?|musses?|pudi(m|ns)|donuts?|rosquinhas?|churros?|alfajor(es)?|macarons?|brownies?|copos? da felicidade|pa(o|es) de mel|sonhos?|ovos? de pascoa)\b/, list: SWEET },
  { word: /\b(sorvetes?|picoles?|geladinhos?|gelatos?|paletas?|milk ?shakes?|acais?|iogurtes?|gelatinas?|geleias?)\b/, list: ["morango", "chocolate", "coco"] },
  { word: /\b(sucos?|vitaminas?|refrescos?|polpas?|raspadinhas?)\b/, list: ["laranja", ...FRUIT] },
  { word: /\bchas?\b/, list: ["hortelã", "camomila", "limão"] },
  { word: /\bwhey\b/, list: SWEET },
];

/** "chocolate", "coco"…; vazio = não dá para saber */
function flavorsFor(name: string, description: string): string[] {
  // "Pastel e suco", "Combo": cada parte tem o seu sabor
  const mixed = /\+|\bcombos?\b|\bkits?\b/.test(name);
  const found = (t: string) => FLAVOR_EXAMPLES.map((x) => ({ ...x, at: t.search(x.word) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at);
  const inName = found(name);
  if (mixed || (inName.length > 1 && /\s(e|com)\s/.test(name))) return [];
  const inText = inName.length ? [] : found(description);
  const hit = inName[0] ?? (inText.length === 1 ? inText[0] : undefined);
  if (!hit) return [];
  if (!hit.both) return hit.list;
  const taste = (t: string) => ({ sweet: /\bdoces?\b/.test(t), salty: /\bsalgad[oa]s?\b/.test(t) });
  const own = taste(name);
  const { sweet, salty } = own.sweet || own.salty ? own : taste(description);
  if (sweet && salty) return [];
  if (sweet) return SWEET;
  return salty ? ["frango", "carne", "queijo"] : hit.list;
}

/** Troca o exemplo neutro pelo do item; o que já é botão não serve de exemplo de "Outro" */
function withExample(a: ChoiceAsk, p: ProductText): ChoiceAsk {
  if (a.placeholder !== ANY_FLAVOR) return a;
  const taken = new Set(a.choices.map(fold));
  const list = flavorsFor(fold(p.name), fold(p.description ?? "")).filter((f) => !taken.has(fold(f)));
  const two = a.max > 1 && !a.choices.length;
  if (list.length < (two ? 2 : 1)) return two ? { ...a, placeholder: "Escreva os sabores" } : a;
  return { ...a, placeholder: `Ex.: ${two ? `${list[0]} e ${list[1]}` : list[0]}` };
}

/** O que falta perguntar neste produto (vazio = nada) */
export const choiceAsks = (p: ProductText, kind: StoreKind): ChoiceAsk[] => findAsks(p, kind).map((a) => withExample(a, p));

function findAsks(p: ProductText, kind: StoreKind): ChoiceAsk[] {
  // serviço tem perguntas próprias; remédio com receita não vai para a sacola
  if (kind === "service" || p.requiresPrescription) return [];
  // "Meio cento, cento" não diz o sabor: a quantidade não conta como escolha cadastrada
  const groups = p.options.filter((g) => g.role !== "pack").map((g) => fold(g.name));
  // o grupo que muda o preço vale como sabor com qualquer nome ("Escolha o recheio"), menos se disser outra coisa ("Tamanho")
  const flavor = p.options.some((g) => g.role === "flavor" && !KINDS.some((k) => k.key !== "Sabor" && k.key !== "Opção" && k.word.test(fold(g.name))));
  const has = (key: string) => {
    if (key === "Sabor" && flavor) return true;
    const k = KINDS.find((x) => x.key === key);
    return Boolean(k && groups.some((g) => k.word.test(g)));
  };
  const description = (p.description ?? "").trim();
  const d = fold(description);

  const lists = titledLists(description, howMany(d)).filter((a) => !has(a.key));
  if (lists.length) return lists;

  if (!groups.length && kind === "food") {
    const name = fold(p.name).replace(/\s+/g, " ").trim();
    if (/^adicion(al|ais)$/.test(name))
      return [{ key: "Adicional", label: "Qual adicional e em qual item?", placeholder: "Ex.: bacon no pastel de carne", choices: [], max: 1 }];
    const either = fromName(p.name);
    if (either) return [ask("Opção", either)];
    const drinks = description ? drinkList(name, description) : null;
    if (drinks) return [ask("Sabor", drinks)];
    if (!description && ONLY_SODA.test(name))
      return [{ key: "Sabor", label: "Qual refrigerante?", placeholder: "Ex.: Coca-Cola, Guaraná", choices: [], max: 1 }];
    if (d.split("\n").some((l) => BUILD.test(l)))
      return [{ key: "Ingredientes", label: "Quais ingredientes?", placeholder: "Ex.: carne, queijo, milho, bacon", choices: [], max: 1 }];
  }

  if (!has("Sabor") && ((FLAVOR_WORD.test(d) && LETS_CHOOSE.test(d)) || SWEET_SAVORY.test(d))) {
    const many = MANY_FLAVORS.test(d);
    return [ask("Sabor", [], many ? 2 : 1)];
  }
  return [];
}

/* ------------------------- a resposta na observação ------------------------- */

export type ChoiceAnswer = { key: string; value: string };

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();
const prefix = (answers: readonly ChoiceAnswer[]) =>
  answers
    .map((a) => ({ key: a.key, value: oneLine(a.value.replace(/\s*·\s*/g, ", ")) }))
    .filter((a) => a.value)
    .map((a) => `${a.key}: ${a.value}`)
    .join(SEP);

/** Quanto sobra para a observação do cliente depois das escolhas */
export function noteRoom(answers: readonly ChoiceAnswer[]): number {
  const p = prefix(answers);
  return p ? Math.max(0, NOTE_LIMIT - p.length - SEP.length) : NOTE_LIMIT;
}

/** As escolhas na frente e a observação depois: "Sabor: Coca zero · sem gelo" */
export function choiceNote(answers: readonly ChoiceAnswer[], note: string): string {
  return [prefix(answers), oneLine(note)].filter(Boolean).join(SEP).slice(0, NOTE_LIMIT);
}

const KEYS = new Set(["Sabor", "Cor", "Tamanho", "Modelo", "Opção", "Ingredientes", "Adicional"]);

/** Separa as escolhas da observação, para a loja e o cliente verem em destaque */
export function splitChoiceNote(note: string | null | undefined): { choices: ChoiceAnswer[]; rest: string } {
  const parts = (note ?? "").split(SEP);
  const choices: ChoiceAnswer[] = [];
  while (parts.length) {
    const m = /^([^:]+):\s*(\S.*)$/.exec(parts[0]);
    if (!m || !KEYS.has(m[1])) break;
    choices.push({ key: m[1], value: m[2].trim() });
    parts.shift();
  }
  return { choices, rest: parts.join(SEP).trim() };
}

/** A primeira escolha que falta nesta observação (null = completo) */
export function missingChoice(asks: readonly ChoiceAsk[] | undefined, note: string): ChoiceAsk | null {
  if (!asks?.length) return null;
  const done = new Set(splitChoiceNote(note).choices.map((c) => c.key));
  return asks.find((a) => !done.has(a.key)) ?? null;
}
