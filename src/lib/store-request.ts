import { SEARCH_TERM_MAX, isNoiseSearch } from "./search-noise";
import { isBlockedSearch } from "./search-popular";
import { STOPWORDS, SYNONYMS, parseIntents, stem, tokenize } from "./search-text";
import { SERVED_CITIES, servedCityBySlug, type ServedCity } from "./served-cities";
import { normalize } from "./utils";

/**
 * "Quero essa loja no Vitraa": quem busca e não acha pede o tipo de loja, e o admin vê em
 * "Lojas que a cidade pede" (junto com as buscas sem resultado). Aqui ficam as regras sem banco:
 * termo que vale, variações do mesmo pedido, contagem de pessoas e o texto do convite.
 */

const tidy = (text: string) => text.replace(/\s+/g, " ").replace(/^[-&'’ ]+|[-&'’ ]+$/g, "");

/**
 * O texto vai para o admin e para o convite do lojista: só pontuação simples e letras e números
 * que `normalize` também enxerga. Assim nada aparece sem passar pelos filtros: letra "de enfeite"
 * vira a comum (NFKC), e a de outro alfabeto ou sinal invisível sai.
 */
const cleanLabel = (text: string) =>
  tidy([...text.normalize("NFKC").replace(/[\p{M}\p{Cf}]/gu, "")].map((c) => (/[&'’-]/.test(c) || normalize(c) ? c : " ")).join(""));

/** "em Piacatu", "piacatu/SP", "na cidade de Três Lagoas" (texto já sem acento e pontuação; "3 lagoa" vale, como na busca) */
const CITY_PATTERNS = SERVED_CITIES.map((city) => {
  const name = normalize(city.name).replace(/^tres lagoas$/, "(?:tres|3) +lago?a?s?");
  return { city, re: new RegExp(`\\b(?:(?:aqui|perto|cidade|em|de|da|do|na|no|para|pra) +)*${name}(?: +${city.uf.toLowerCase()})?\\b`, "g") };
});

/** Separa a cidade atendida que a pessoa escreveu; com duas cidades não dá para saber qual, então nenhuma */
function splitCity(label: string): { city: ServedCity | null; label: string } {
  // uma letra para cada letra: as posições valem também no texto com acento
  const plain = [...label].map((c) => normalize(c) || " ").join("");
  const found = CITY_PATTERNS.filter(({ re }) => plain.search(re) >= 0);
  if (found.length !== 1) return { city: null, label };
  let rest = "";
  let from = 0;
  for (const m of plain.matchAll(found[0].re)) {
    rest += `${label.slice(from, m.index)} `;
    from = m.index + m[0].length;
  }
  return { city: found[0].city, label: tidy(rest + label.slice(from)) };
}

/**
 * Cidade escrita na busca, quando é diferente da cidade do app. Se apareceu uma loja com a cidade
 * e a palavra buscada no nome ("mercado piacatu" → "Supermercado Piacatu"), a pessoa procurava a
 * loja, não a cidade. Só a cidade ("lojas em Piacatu") lista tudo, então o nome não diz nada.
 */
export function elsewhereCity(query: string, current: ServedCity, stores: { name: string; related: boolean }[]): ServedCity | null {
  const { city, label } = splitCity(cleanLabel(query));
  if (!city || city.slug === current.slug) return null;
  const words = contentWords(normalize(label)).map(stem);
  const named = stores.some((s) => {
    if (s.related) return false;
    const store = splitCity(cleanLabel(s.name));
    return store.city === city && words.some((w) => normalize(store.label).includes(w));
  });
  return named ? null : city;
}

/** Palavras que dizem o que a pessoa procura (sem "loja", "perto", cidade, "aberto agora"…) */
const contentWords = (text: string) =>
  tokenize(parseIntents(text).rest).filter((w) => !STOPWORDS.has(w) && (w.length > 1 || /\d/.test(w)));

/**
 * Termo pronto para gravar, ou null quando não dá para pedir (ruído, palavrão, telefone, só palavra vazia).
 * A cidade atendida escrita no texto sai dele e vem em `citySlug` (null = a pessoa não escreveu).
 */
export function storeRequestTerm(input: unknown): { term: string; label: string; citySlug: string | null } | null {
  if (typeof input !== "string") return null;
  // corta antes de tratar (texto gigante); o que passar do limite de verdade cai em isNoiseSearch
  const { city, label } = splitCity(cleanLabel(input.slice(0, 200)));
  const term = normalize(label);
  // "pu'ta" e "pu-ta" aparecem juntos na tela: confere também sem a pontuação do meio
  const joined = normalize(label.replace(/[&'’-]/g, ""));
  if (isBlockedSearch(joined)) return null;
  if (label.length > SEARCH_TERM_MAX || isNoiseSearch(term) || isBlockedSearch(term) || !contentWords(term).length) return null;
  return { term, label, citySlug: city?.slug ?? null };
}

/**
 * "pizzaria" → "pizza", "hamburgueria" → "hamburguer": sinônimo da busca em que uma palavra
 * começa com a outra. Os outros sinônimos ficam separados: quem pede açaí não pede sorveteria.
 */
const ROOTS = new Map<string, string>();
for (const [key, alts] of SYNONYMS) {
  for (const alt of alts) {
    const [short, long] = key.length < alt.length ? [key, alt] : [alt, key];
    if (short !== long && short.length >= 4 && long.startsWith(short)) ROOTS.set(long, short);
  }
}

/** Chave que junta as variações do mesmo pedido ("pizza", "pizzas", "loja de pizza", "pizzaria"); "" = nada a pedir */
export function demandKey(term: string): string {
  const words = contentWords(term).map((w) => {
    const s = stem(w);
    return ROOTS.get(s) ?? s;
  });
  return [...new Set(words)].sort().join(" ");
}

/** Uma pessoa num termo e numa cidade (buscas sem resultado e pedidos já juntos) */
export type DemandRow = {
  term: string;
  label: string;
  citySlug: string | null;
  person: string;
  /** tocou em "Quero essa loja no Vitraa" */
  asked: boolean;
  lastAt: Date;
};

export type DemandItem = {
  key: string;
  label: string;
  /** null = busca antiga, de antes de a cidade ser registrada */
  citySlug: string | null;
  /** pessoas distintas que pediram ou buscaram sem achar */
  people: number;
  asked: number;
  lastAt: Date;
};

/**
 * Junta as variações e conta as pessoas. O que o admin escondeu de "Em alta" continua aqui:
 * a lista é só dele, e esconder uma busca popular não quer dizer que a loja não faz falta.
 */
export function groupStoreDemand(rows: DemandRow[]): DemandItem[] {
  type Group = { key: string; citySlug: string | null; people: Set<string>; asked: Set<string>; terms: Map<string, { people: Set<string>; label: string; at: Date }>; lastAt: Date };
  const groups = new Map<string, Group>();
  for (const r of rows) {
    const t = storeRequestTerm(r.term);
    if (!t) continue;
    const key = demandKey(t.term);
    // o texto que aparece tem de ser o mesmo que passou nos filtros; senão, vale o termo
    const written = storeRequestTerm(r.label);
    const label = written?.term === t.term ? written.label : t.label;
    // "farmácia aberta agora" sem resultado pode ser só farmácia fechada: não prova que falta a loja
    const { intents } = parseIntents(r.term);
    if (!r.asked && (intents.open || intents.delivery || intents.coupon)) continue;
    const citySlug = servedCityBySlug(r.citySlug)?.slug ?? t.citySlug;
    const id = `${citySlug ?? ""}|${key}`;
    let g = groups.get(id);
    if (!g) groups.set(id, (g = { key, citySlug, people: new Set(), asked: new Set(), terms: new Map(), lastAt: r.lastAt }));
    g.people.add(r.person);
    if (r.asked) g.asked.add(r.person);
    if (r.lastAt > g.lastAt) g.lastAt = r.lastAt;
    const same = g.terms.get(t.term);
    if (!same) g.terms.set(t.term, { people: new Set([r.person]), label, at: r.lastAt });
    else {
      same.people.add(r.person);
      if (r.lastAt > same.at) Object.assign(same, { label, at: r.lastAt });
    }
  }
  return [...groups.values()]
    .map((g) => {
      // o jeito de escrever que mais gente usou; no empate, o mais recente
      const top = [...g.terms.values()].sort((a, b) => b.people.size - a.people.size || b.at.getTime() - a.at.getTime())[0];
      return { key: g.key, label: top.label, citySlug: g.citySlug, people: g.people.size, asked: g.asked.size, lastAt: g.lastAt };
    })
    .sort((a, b) => b.people - a.people || b.asked - a.asked || b.lastAt.getTime() - a.lastAt.getTime());
}

/** Lista vazia: busca com filtro ou palavra que não entra na lista também pode ter ficado sem resultado */
export const emptyDemandText = (zeroCount: number) =>
  zeroCount > 0
    ? "Nenhuma loja em falta no período. As buscas sem resultado pediam loja com aberto, entrega ou cupom, ou tinham palavras que não entram nesta lista."
    : "Nenhuma busca ficou sem resultado e ninguém pediu loja nova no período.";

/** Mensagem pronta para o admin mandar a um comerciante do ramo */
export function inviteText(i: {
  label: string;
  /** nome da cidade; null = não registrada */
  city: string | null;
  days: number;
  people: number;
  asked: number;
  url: string;
  /** sem cobrança ligada (o mesmo que a página de ajuda diz ao lojista) */
  free: boolean;
}) {
  const one = i.people === 1;
  const found = `Nos últimos ${i.days} dias, ${i.people} ${one ? "pessoa procurou" : "pessoas procuraram"} “${i.label}”${i.city ? ` em ${i.city}` : ""} pelo Vitraa e não ${one ? "encontrou" : "encontraram"}.`;
  const who = one ? "Ela pediu" : i.asked === i.people ? "Todas pediram" : `${i.asked} delas ${i.asked === 1 ? "pediu" : "pediram"}`;
  const asked = i.asked > 0 ? ` ${who} essa loja no app.` : "";
  return [
    "Oi! Tudo bem? Aqui é do Vitraa, o app das lojas da Região.",
    found + asked,
    `Você trabalha com isso? Cadastre a sua loja e receba os pedidos por aqui:\n${i.url}`,
    ...(i.free ? ["Durante o lançamento é grátis: sem mensalidade e sem comissão sobre os pedidos."] : []),
  ].join("\n\n");
}
