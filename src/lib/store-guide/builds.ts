import { MAX_OPTION_CHOICES } from "@/lib/cart";
import { guessBuild, type Build } from "@/lib/build";
import { plain } from "@/lib/item-check/suggest";
import { moreKey, type ItemAsk, type ItemFix, type MoreGroup } from "@/lib/item-check/types";

/* ==========================================================================
   "Combo de 2 açaís por 30, o cliente escolhe os complementos": um item em que
   o cliente monta cada um, e não 2 unidades para escolher. Aqui a história é
   lida antes das outras regras (local.ts): o combo vira uma palavra só e a
   lista do que se escolhe sai do texto, para não virar produto.
   Tudo sobre o texto de said.ts, sem acento.
   ========================================================================== */

/** Uma lista que o cliente escolhe. `paid`: cada escolha soma o seu preço */
export type Group = { title: string; names: string[]; max: number; paid?: true; prices?: Record<string, number>; /** "Fruta", que sozinha se chama Complemento */ own?: string };
export type Mark = { /** o nome com _ no lugar do espaço, como fica no texto */ token: string; build: Build; /** a loja falou do que o cliente escolhe? null = não disse */ choice: (Group & { /** "sabor, 5 complementos e adicionais pagos": as outras listas */ more?: Group[]; /** "monta cada um", sem dizer o quê */ guess?: true }) | null };

const N = "(?:[2-6]|dois|duas|tres|quatro|cinco|seis)";
const THING = String.raw`(?:mini )?(?:hot[ -]dogs?|cachorros?[ -]quentes?|milk[ -]shakes?|x-[a-z]+|[a-z]{3,})`;
const SIZE = String.raw`(?: (?:de )?\d{1,4} ?(?:ml|gr?|l|litros?|cm)\b| (?:grandes?|pequen[oa]s?|medi[oa]s?|brotos?))?`;
/** "+ 1 refri", "e um suco": vem junto, e o cliente não monta */
const ALSO = String.raw`(?: (?:\+|e|mais|com) (?:1|uma?) [a-z]{3,}(?: (?:lata|\d+ ?(?:ml|l|litros?)))?| \+ [a-z]{3,}(?: lata)?| (?:e|com|mais) [a-z]{3,}(?: frita| lata)?(?= (?:por |a |sai por )?r\$))?`;
const FOUND = new RegExp(
  String.raw`(?<![\w$,.-])(?:(combos?|combinhos?|kits?|pacotes?|promoc(?:ao|oes)|promo|ofertas?|casal)((?: (?:casal|familia|do dia|especial|promocional|de|com|para|pra))*) )?(?:(${N}) ?x? (${THING})(${SIZE})|(dupla|duplinha|trio) (?:de )?(${THING})(${SIZE}))(${ALSO})(?![\w-])`,
  "g",
);
const ONE: Record<string, string> = { combos: "combo", combinhos: "combinho", kits: "kit", pacotes: "pacote", promocoes: "promocao", ofertas: "oferta" };
/** quantidades para escolher: "kit com 3 por 100 e com 5 por 150", "combos de 2, 3 e 5 açaís" */
const MORE_AFTER = /(?:,| e| ou) (?:(?:o |a |de |com |kits? |combos? |pacotes? |leve )*)\d{1,3} (?:(?:por|a|sai|fica|unidades)\b|r\$|=)/;
const MORE_BEFORE = /\d(?:,| e| ou) (?:(?:de|com) )*$/;
const PRICE_NEXT = /^ (?:por |a |sai(?:em)? (?:por |a )?|custam? |= )?r\$ [\d,]+(?! (?:cada|o |a |por ))/;

/* ------------------------------ o que o cliente escolhe ------------------------------ */

const WORDS: readonly (readonly [RegExp, string])[] = [
  [/^(?:sabor|recheio)/, "Sabor"], [/^adiciona/, "Adicional"], [/^(?:complemento|acompanhamento|cobertura|fruta|ingrediente)/, "Complemento"], [/^cor/, "Cor"], [/^tamanho/, "Tamanho"], [/^modelo/, "Modelo"], [/^opc/, "Opção"],
];
const WORD = "sabor(?:es)?|recheios?|adiciona(?:l|is)|complementos?|acompanhamentos?|coberturas?|frutas|(?<=\\b(?:1|uma) )fruta|ingredientes|cor(?:es)?|tamanhos?|modelos?|opcoes";
const WHO = String.raw`(?:(?:onde|em que|que|e|ai|dai) )*(?:(?:o |a |os |as )?(?:clientes?|pessoas?|fregues(?:a|es)?) |cada (?:um|uma|cliente|pessoa) |ele |ela |voce )?`;
const PICKS = String.raw`(?:(?:podem?|vai|consegue) )?(?:escolh\w+|mont\w+|personaliz\w+|decid\w+)`;
/** "o cliente escolhe os complementos", "cada um com seus adicionais", "sabores …" */
const CHOICE = new RegExp(String.raw`(?:^|(?<=[ ,]))${WHO}(?:${PICKS} |tem |com |de )*(?:(?:ate )?(\d|dois|duas|tres|quatro|cinco|seis) )?(?:(?:os|as|o|a|seus?|suas?|qual|quais|entre) )*(${WORD})\b(?! (?:do dia|da casa|unico))`);
/** sem dizer o quê: "o cliente monta cada um", "cada um do seu jeito" */
const FREE = new RegExp(String.raw`(?:^|(?<=[ ,]))(?:${WHO}${PICKS}(?: (?:os? |as? )?(?:cada um\w?|do (?:seu )?jeito|como quiser|o seu|a sua|o que (?:vai|quer|quiser)|\w+ d[eoa]s? cada um\w?|os dois|os tres|separad\w+))|cada um\w? do (?:seu )?jeito)[^,.]*`);
/** "escolhe a carne": só com o verbo, porque "pastel com carne" já vem assim */
const PICKED = new RegExp(String.raw`(?:^|(?<=[ ,]))${WHO}${PICKS} (?:(?:os|as|o|a|seus?|suas?|qual|quais) )*(carne|molho|mistura|massa|proteina|fruta)s?\b`);
/** depois da palavra, isto não é lista */
const NOT_NAME = /^(?:diferentes?|variad\w+|sortid\w+|a vontade|a escolha|que |quer|do |dele|dela|da |de cada|cada|por |para |pra |em |n[oa]s? |separad\w+|a parte|gratis|inclus\w+|tambem|se |quando|iguais|livre)/;
const COUNT: Record<string, number> = { dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6 };
/** "1 fruta e 2 coberturas": cada uma é uma lista, com o seu limite */
const OWN: Record<string, string> = { acom: "Acompanhamento", cobe: "Cobertura", frut: "Fruta", ingr: "Ingrediente", comp: "Complemento" };
/** complemento se põe à vontade; sabor e cor, um por vez */
export const pickMany = (title: string) => title === "Complemento" || title === "Adicional" || Object.values(OWN).includes(title);
/** depois da palavra: "complementos grátis", "adicionais pagos à parte" */
const HOW = /^(?: (?:(?:sao|e|saem) )?(?:gratis|gratuit[oa]s?|de graca|inclus[oa]s?|sem custo|livres?|opciona(?:l|is)|extras?|pag[oa]s?|cobrad[oa]s?|(?:a|por) (?:parte|fora)|separad[oa]s?)\b)+/;
const PAID = /\b(?:pag[oa]s?|cobrad[oa]s?|(?:a|por) (?:parte|fora))\b/;

/** "até 3 complementos", "com 3 adicionais" */
export const upTo = (text: string): number | undefined => {
  const m = /\b(\d|dois|duas|tres|quatro|cinco|seis) (?:complemento|adiciona|acompanhamento|cobertura|fruta)/.exec(text);
  return m ? (COUNT[m[1]] ?? Number(m[1])) : undefined;
};

/** Nomes da lista, com ou sem o preço de cada um; o que não parece nome encerra */
function namesIn(text: string): { names: string[]; end: number; prices: Record<string, number> } {
  const start = /^(?: a (?:escolha|vontade)(?=:))?(?:\s|:|,|=)*(?:(?:sao|como|entre|sendo|tipo|de|tem|vai) )*/.exec(text)![0].length;
  const names: string[] = [];
  const prices: Record<string, number> = {};
  let end = 0;
  let at = start;
  for (const piece of text.slice(start).split(/(,(?!\d) ?| e | ou )/)) {
    const raw = piece.trim();
    if (!/^(?:,|e|ou)$/.test(raw)) {
      const name = raw.replace(/(?: (?:por|a|\+))? ?\+?r\$ [\d,]+.*$/, "").replace(/^(?:o|a|os|as|de) /, "").trim();
      if (!/^[a-z0-9][a-z0-9 ]{0,39}$/.test(name) || !(/[a-z]{2}/.test(name) || /^(?:p|m|g|\d{2})$/.test(name)) || name.split(" ").length > 4 || NOT_NAME.test(name) || STOP.test(name) || NEXT.test(raw)) break;
      names.push(name);
      const cost = /r\$ (\d+),(\d{2})/.exec(raw);
      if (cost) prices[name] = Number(cost[1]) * 100 + Number(cost[2]);
      end = at + piece.length;
    }
    at += piece.length;
  }
  return names.length > 1 || Object.keys(prices).length ? { names: [...new Set(names)].slice(0, MAX_OPTION_CHOICES), end, prices } : { names: [], end: 0, prices: {} };
}
/** aqui começa outro assunto */
const STOP = /\b(?:vendo|tenho|temos|faco|fazemos|entreg\w+|cliente|custa|sai|cada|escolh\w+|combos?|kits?|encomenda|reais)\b/;

/** ", 5 complementos grátis", "e adicionais": a lista seguinte */
const NEXT = new RegExp(String.raw`^[ ,]*(?:(?:e|mais|tambem|com) )*(?:${WHO}(?:${PICKS} |tem |com |de )*)?(?:(?:ate )?(\d|dois|duas|tres|quatro|cinco|seis) )?(?:(?:os|as|o|a|seus?|suas?|qual|quais) )*(${WORD})\b(?! (?:do dia|da casa|unico))`);
export const wordTitle = (word: string) => WORDS.find(([re]) => re.test(word))?.[1] ?? (word === "proteina" ? "Proteína" : word.charAt(0).toUpperCase() + word.slice(1));
const countOf = (n: string | undefined) => (n ? (COUNT[n] ?? Number(n)) : 0);

type Read = NonNullable<Mark["choice"]> & { from: number; to: number };
/** Uma lista a partir da palavra dela ("complementos"), e onde ela acaba no texto */
function groupAt(s: string, word: string, top: number, end: number): { group: Group; to: number } {
  const title = wordTitle(word);
  const own = OWN[word.slice(0, 4)];
  const how = HOW.exec(s.slice(end))?.[0] ?? "";
  const list = namesIn(s.slice(end + how.length));
  const priced = list.names.length > 0 && Object.keys(list.prices).length > 0;
  const paid = pickMany(title) && (priced || PAID.test(how));
  const at = end + how.length;
  // sem lista, sai só até a vírgula: "escolhe os complementos de cada um, e entrego"
  const to = list.end ? at + list.end : NEXT.test(s.slice(at)) ? at : at + /^(?:[^,]|,(?=\d))*/.exec(s.slice(at))![0].replace(/ e (?=\S*(?:vendo|tenho|faco|temos)\b).*$/, "").replace(new RegExp(` e (?=${NEXT.source.slice(1)}).*$`), "").replace(/ ?(?:por |a )?r\$.*$/, "").length;
  return { group: { title, names: list.names, max: top || (pickMany(title) ? MAX_OPTION_CHOICES : 1), ...(paid ? { paid: true as const } : {}), ...(paid && priced ? { prices: list.prices } : {}), ...(own ? { own } : {}) }, to };
}
function choiceIn(s: string): Read | null {
  const m = CHOICE.exec(s) ?? PICKED.exec(s);
  if (m) {
    const word = m[2] ?? m[1];
    const first = groupAt(s, word, m[2] && m[1] ? countOf(m[1]) : 0, m.index + m[0].length);
    const groups = [first.group];
    let to = first.to;
    for (let next = NEXT.exec(s.slice(to)); next; next = NEXT.exec(s.slice(to))) {
      const read = groupAt(s, next[2], countOf(next[1]), to + next[0].length);
      join(groups, read.group);
      to = read.to;
    }
    settlePaid(groups);
    const [main, ...more] = groups;
    return { ...main, ...(more.length ? { more } : {}), from: m.index, to };
  }
  const f = FREE.exec(s);
  return f && { title: "", names: [], max: 1, from: f.index, to: f.index + f[0].length };
}
const sameList = (a: Group, b: Group) => (a.own && b.own ? a.own === b.own : a.title === b.title);
/** A lista dita de novo completa a que já estava; a nova entra no fim */
function join(groups: Group[], g: Group): void {
  const at = groups.findIndex((x) => sameList(x, g));
  if (at < 0) {
    // "frutas" e "coberturas" no mesmo item: cada uma com o seu nome
    const twin = groups.findIndex((x) => x.title === g.title);
    if (twin < 0) return void groups.push(g);
    groups[twin] = { ...groups[twin], title: groups[twin].own ?? g.title };
    return void groups.push({ ...g, title: g.own ?? g.title });
  }
  const old = groups[at];
  groups[at] = { ...old, ...g, title: old.title, names: g.names.length ? g.names : old.names, max: g.max === (pickMany(g.title) ? MAX_OPTION_CHOICES : 1) ? old.max : g.max, ...(old.paid ? { paid: true as const } : {}) };
}
/** ao lado dos complementos, o adicional é o que se paga à parte: a loja diz o preço */
function settlePaid(groups: Group[]): void {
  if (!groups.some((g) => pickMany(g.title) && !g.paid && g.title !== "Adicional")) return;
  groups.forEach((g, n) => g.title === "Adicional" && (groups[n] = { ...g, paid: true }));
}

/** As listas do combo no formato do conserto: a primeira que não se paga, e as outras */
export function choiceFix(choice: NonNullable<Mark["choice"]>, spell: (s: string) => string): { main: Group | null; more: MoreGroup[] } {
  const all = [choice, ...(choice.more ?? [])];
  const main = all.find((g) => !g.paid) ?? null;
  const more = all.filter((g) => g !== main).map((g): MoreGroup => {
    // no grupo pago, um nome sem preço faz a tela perguntar a lista
    const ready = !g.paid || g.names.every((n) => g.prices?.[n] != null) ? g.names : [];
    return { title: g.title, items: ready.map((n) => ({ name: spell(n), ...(g.paid ? { price: g.prices![n] } : {}) })), max: g.max, ...(g.paid ? { paid: true as const } : {}) };
  });
  return { main, more };
}
const MANY: Record<string, string> = { Sabor: "os sabores", Cor: "as cores", Tamanho: "os tamanhos", Modelo: "os modelos", Complemento: "os complementos", Adicional: "os adicionais", Acompanhamento: "os acompanhamentos", Cobertura: "as coberturas", Fruta: "as frutas", Ingrediente: "os ingredientes" };
/** A pergunta de cada lista que ainda está vazia */
export const moreAsks = (fix: ItemFix): ItemAsk[] =>
  (fix.more ?? []).flatMap((g, n): ItemAsk[] => {
    if (g.items.length) return [];
    const what = MANY[g.title] ?? "as opções";
    if (g.paid) return [{ key: moreKey(n), label: `Quais são ${what}, e quanto custa cada um${what.startsWith("as") ? "a" : ""}?`, kind: "names", hint: "Escreva o nome com o preço: morango 3,00, paçoca 2,00.", required: true }];
    return [{ key: moreKey(n), label: `Quais são ${what}?`, kind: "names", hint: g.max > 1 && g.max < MAX_OPTION_CHOICES ? `Separe por vírgula. O cliente escolhe até ${g.max}.` : "Separe por vírgula.", required: true }];
  });

/* ------------------------------ a história ------------------------------ */

/** O texto com cada combo numa palavra só. `goods`: loja de produto (serviço não monta por unidade) */
export function markBuilds(text: string, goods: boolean): { text: string; marks: Mark[] } {
  const marks: Mark[] = [];
  if (!goods) return { text, marks };
  let open: Mark[] = [];
  const out = text.split(/([\n;!?]+|\.(?!\d))/).map((said, i) => {
    if (i % 2 || !said.trim()) return said;
    // "o sabor (tradicional ou ninho)" é a lista do sabor
    const s = said.replace(/ ?\(([^()]*(?:,| ou | e )[^()]*)\)/g, ": $1");
    const found = [...s.matchAll(FOUND)].flatMap((m) => {
      const [whole, lead, extra, count, thing, , set, setThing] = m;
      const [what, many] = set ? [setThing, set] : [thing, count];
      const read = (led: boolean, one: string) => guessBuild({ name: set ? `${many} de ${one}` : `${led ? "combo " : ""}${many} ${one}` });
      // "combo 2 x-salada" é o combo de número 2; "combo de 2 x-salada" são dois
      const said = (led: boolean) => read(led, what) ?? (/\b(?:de|com)\b/.test(extra ?? "") && !what.endsWith("s") && read(false, `${what}s`) ? read(led, `${what}s`) : null);
      const after = s.slice(m.index + whole.length);
      const build = said(Boolean(lead));
      if (!build || MORE_AFTER.test(after) || MORE_BEFORE.test(s.slice(0, m.index + whole.indexOf(many)))) return [];
      return [{ m, build, made: said(false) !== null, combo: Boolean(set) || (Boolean(lead) && !/^(?:kit|pacote)/.test(lead)), led: Boolean(lead ?? set), after }];
    });
    const last = found.at(-1);
    if (!last) {
      // "Combo de 2 açaís por 30. O cliente escolhe os complementos": a frase seguinte ainda fala dele
      const waiting = open;
      const more = waiting.length && !/\b(?:vendo|vendemos|tenho|temos|faco|fazemos)\b/.test(s) ? choiceIn(s) : null;
      // o que a loja já disse não se refaz: só entra lista nova, ou a que faltava
      const fresh = more && waiting.some((x) => !x.choice?.names.length || [more, ...(more.more ?? [])].some((g) => g.title && !listed(x.choice!, g)));
      if (!more || !fresh || s.slice(0, more.from).replace(/[^a-z]/g, "").length > 12) {
        if (/r\$/.test(s)) open = [];
        return said;
      }
      waiting.forEach((x) => (x.choice = addTo(x.choice, pickOf(more, x.build))));
      return cut(s, more);
    }
    const tail = last.m.index + last.m[0].length;
    const picked = choiceIn(s.slice(tail)) ?? null;
    // "o cliente escolhe os adicionais no combo de 2 açaís"
    const before = picked ? null : choiceIn(s.slice(0, found[0].m.index));
    const next = nextChoice(text, s);
    const choice = picked ?? before ?? null;
    const good = found.filter((f) => (choice || next ? f.led || (f.made && PRICE_NEXT.test(f.after)) : f.combo && f.made));
    if (!good.length) {
      open = [];
      return said;
    }
    let body = picked ? s.slice(0, tail) + cut(s.slice(tail), picked) : before ? cut(s, before) : s;
    open = good.map((f) => {
      const phrase = f.m[0].replace(/^[a-z]+/, (w) => ONE[w] ?? w).replace(/ \+ /g, " mais ");
      const mark: Mark = { token: phrase.replace(/ /g, "_"), build: f.build, choice: choice && pickOf(choice, f.build) };
      body = body.replace(f.m[0], mark.token);
      return mark;
    });
    marks.push(...open);
    return body;
  });
  return { text: marks.length ? out.join("") : text, marks };
}
/** "monta cada um", sem dizer o quê: no açaí são os complementos, na pizza é o sabor */
const titleFor = (name: string) => (/^acai/.test(plain(name)) ? "Complemento" : /^(?:pizza|paste|esfi|crepe|sorvete|casquinha|milk|suco|vitamina|bolo|torta|brownie|geladinho|sundae|calzone)/.test(plain(name)) ? "Sabor" : "Opção");
const pickOf = (c: NonNullable<Mark["choice"]>, build: Build): NonNullable<Mark["choice"]> => {
  const title = c.title || titleFor(build.name);
  // "p, m e g" são letras de tamanho
  const names = title === "Tamanho" ? c.names.map((n) => (/^(?:pp?|m|gg?|xg)$/.test(n) ? n.toUpperCase() : n.charAt(0).toUpperCase() + n.slice(1))) : c.names;
  return { title, names, max: c.title || !pickMany(title) ? c.max : MAX_OPTION_CHOICES, ...(c.paid ? { paid: c.paid } : {}), ...(c.prices ? { prices: c.prices } : {}), ...(c.own ? { own: c.own } : {}), ...(c.more ? { more: c.more } : {}), ...(c.title ? {} : { guess: true as const }) };
};
/** Já tem os nomes desta lista? */
const listed = (c: NonNullable<Mark["choice"]>, own: Group) => [c, ...(c.more ?? [])].some((g) => sameList(g, own) && g.names.length > 0);
/** "Sabores: … Complementos: …", uma frase para cada lista */
function addTo(old: Mark["choice"], now: NonNullable<Mark["choice"]>): NonNullable<Mark["choice"]> {
  if (!old || old.guess) return now;
  if (now.guess) return old;
  const alone = ({ title, names, max, paid, prices, own }: Group): Group => ({ title, names, max, ...(paid ? { paid } : {}), ...(prices ? { prices } : {}), ...(own ? { own } : {}) });
  const groups = [old, ...(old.more ?? [])].map(alone);
  for (const g of [now, ...(now.more ?? [])]) if (!listed(old, g)) join(groups, alone(g));
  settlePaid(groups);
  const [main, ...more] = groups;
  return { ...main, ...(more.length ? { more } : {}) };
}
const cut = (s: string, { from, to }: Read) => `${s.slice(0, from).replace(/[ ,]+$/, "")}${/^[ ,]*$/.test(s.slice(to)) ? "" : `, ${s.slice(to).replace(/^[ ,]+(?:e )?/, "")}`}`;
/** A frase logo depois desta diz o que se escolhe? */
function nextChoice(text: string, s: string): boolean {
  const after = /^[\s.;!]*([^\n.;!?]*)/.exec(text.slice(text.indexOf(s) + s.length))?.[1] ?? "";
  const c = choiceIn(after);
  return Boolean(c && after.slice(0, c.from).replace(/[^a-z]/g, "").length <= 12 && !FOUND_ONE.test(after));
}
const FOUND_ONE = /\b(?:combos?|kits?|pacotes?|dupla|trio|promoc\w+)\b/;

/* ------------------------------ na conversa ------------------------------ */

/** Sem dizer se o cliente escolhe, só a loja sabe */
export const buildAsk = (name: string) => `Em ${name}, o cliente escolhe o que vai em cada um?`;
export const BUILD_ANSWERS = ["Sim, monta cada um", "Não, já vem pronto"];
/** "Sim, granola e banana" → a lista; null = não */
export function readBuildAnswer(answer: string, build: Build): NonNullable<Mark["choice"]> | null {
  const t = plain(answer).trim();
  if (/^(?:nao|ja vem|vem pronto|n\b|e pronto|pronto)/.test(t)) return null;
  const rest = t.replace(/^(?:(?:sim|isso|pode|claro|escolhe|monta cada um|cada um|o cliente|s)\b[ ,.:]*)+/, "");
  const said = choiceIn(rest);
  return pickOf(said ?? { title: "", names: namesIn(rest).names, max: 1 }, build);
}

/** "agora são 3": said.ts leu o 3 como preço, mas ninguém baixa o combo de 30 para 3 reais */
export const countNotPrice = (text: string, price: number | undefined): string =>
  text.replace(/\b(sao|vem|vem com|tem|com|de|para|pra) r\$ ([2-6]),00(?=$| (?:em|no|na|agora)\b)/g, (all, verb: string, n: string) => (price != null && price < Number(n) * 300 ? all : `${verb} ${n}`));

const TO_N = new RegExp(String.raw`(?<![\w$,.])(\d{1,2}|um|uma|dois|duas|tres|quatro|cinco|seis)(?: (?:so|apenas))?(?: ?x)?(?: ([a-z-]{3,}))?`, "g");
/** "são 3 açaís", "agora são 3", "muda o combo para 3": quantos passam a vir. undefined = o pedido não fala disso */
export function unitsAsked(text: string, name: string): number | undefined {
  if (!/\b(?:sao|vem|vao|vai|agora|para|pra|mud\w+|troc\w+|tem|com|de|e|=|na verdade)\b/.test(text)) return undefined;
  const one = guessBuild({ name: `combo 2 ${plain(name)}s` })?.name ?? name;
  const forms = new Set([plain(name), plain(one), `${plain(name)}s`]);
  const hits = [...text.replace(/r\$ [\d,]+/g, " r$ ").matchAll(TO_N)].flatMap((m) => {
    const next = m[2] ?? "";
    const same = next !== "" && (forms.has(next) || plain(guessBuild({ name: `combo 2 ${next}` })?.name ?? "") === plain(name));
    const bare = !next || /^(?:por|agora|unidades|em|no|na|nao|que|cada)$/.test(next);
    return same || bare ? [{ n: COUNT[m[1]] ?? (/^um/.test(m[1]) ? 1 : Number(m[1])), same }] : [];
  });
  return (hits.filter((h) => h.same).at(-1) ?? hits.filter((h) => h.n > 1).at(-1))?.n;
}
/** "vem pronto", "o cliente não escolhe": deixa de montar cada um */
export const STOPS_BUILD = /\b(?:(?:ja )?vem pront\w+|nao (?:monta|escolhe|e para montar|precisa (?:montar|escolher)|quero que (?:monte|escolha))|sem montar|(?:monta|escolhe) (?:uma vez so|so uma vez))\b/;
/** "o cliente monta cada um", "monta o primeiro e depois o segundo" */
export const STARTS_BUILD = /\b(?:mont\w+|escolh\w+|personaliz\w+)\b.*\b(?:cada um\w?|os dois|os tres|primeir\w+|separad\w+|um por um)\b|\bcada um\w? (?:do (?:seu )?jeito|com (?:o |os |a |as )?(?:seus?|suas?))\b/;
/** "Combo 2 açaís" → "Combo 3 açaís" */
export const renameUnits = (name: string, from: number, to: number) => {
  const words = Object.keys(COUNT).filter((w) => COUNT[w] === from).join("|").replace("tres", "tr[eê]s");
  return name.replace(new RegExp(String.raw`(?<![\d.,])(?:${from}|${words})(?=(?: ?x)? \p{L})`, "iu"), String(to));
};

/** O conserto sem a montagem: quando o que se escolhe saiu, ou o jeito de cobrar não aceita */
export function fitBuild(fix: ItemFix, goods: boolean): ItemFix {
  const { more = [], ...own } = fix;
  if (fix.build && goods && (fix.mode === "fixed" || fix.mode === "from")) {
    if (fix.flavors || (more.length && more.every((g) => g.paid))) return fix;
    // a primeira lista saiu: a seguinte toma o lugar
    const next = more.find((g) => !g.paid);
    if (next) return { ...own, flavors: { title: next.title, items: next.items.map(({ name }) => ({ name })), max: next.max }, ...(more.length > 1 ? { more: more.filter((g) => g !== next) } : {}) };
  }
  if (!fix.build && !fix.more) return fix;
  delete own.build;
  return own;
}
