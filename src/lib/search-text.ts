import { normalize } from "./utils";

/* Texto da busca: palavras vazias, radicais, erros de digitação, sinônimos e intenções ("aberto", "barato"…) */

export const STOPWORDS = new Set(
  (
    "a o as os um uma uns umas de da do das dos d e em no na nos nas num numa ao aos à às " +
    "para pra pro pros pras por pelo pela pelos pelas com sem que qual quais onde quem como " +
    "eu me mim meu minha meus minhas voce vc seu sua tem ter tenha ha quero queria preciso procuro procurando " +
    "busco buscar achar encontrar comprar compra loja lojas perto proximo proxima aqui ai la " +
    "rinopolis piacatu parapua martinopolis salmourao cidade bairro melhor melhores bom boa bons boas mais muito muita algum alguma alguem " +
    "ou se ja so tambem isso esse essa este esta the of and lugar lugares local"
  ).split(" "),
);

/** Palavras que terminam em "s" mas não são plural */
export const NO_STEM = new Set(
  "jeans tenis lapis onibus oculos pires gratis simples ananas virus bonus atlas gas pes mes tres seis lens cuscuz arroz".split(" "),
);

/** plural → singular (heurística PT-BR, aplicada igualmente ao índice e à consulta) */
export function stem(w: string): string {
  if (w.length <= 3 || NO_STEM.has(w) || /\d/.test(w)) return w;
  if (w.endsWith("oes") || w.endsWith("aes")) return w.slice(0, -3) + "ao";
  if (w.endsWith("ais")) return w.slice(0, -3) + "al";
  if (w.endsWith("eis") && w.length > 4) return w.slice(0, -3) + "el";
  if (w.endsWith("ois")) return w.slice(0, -3) + "ol";
  if (w.endsWith("ns")) return w.slice(0, -2) + "m";
  if (w.endsWith("res") || w.endsWith("zes")) return w.slice(0, -2);
  if (w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is")) return w.slice(0, -1);
  return w;
}

/** Expressões compostas reescritas da mesma forma no índice e na consulta */
export const PHRASES: [RegExp, string][] = [
  // cidade atendida: "pizza três lagoas" acha pizza ("três" sozinho continua valendo: "três queijos")
  [/\b(tres|3) lago?a?s?\b/g, "cidade"],
  [/\bcachorros? quentes?\b/g, "hotdog lanche"],
  [/\bhot dogs?\b/g, "hotdog"],
  [/\bpet ?shops?\b/g, "petshop"],
  [/\blava ?(jatos?|rapidos?)\b/g, "lavajato"],
  [/\bself ?services?\b/g, "selfservice"],
  [/\bdelivery\b/g, "entrega"],
  [/\bmilk ?shakes?\b/g, "milkshake"],
  [/\bsmart ?phones?\b/g, "smartphone"],
];

/** Tokens normalizados (sem acento, minúsculos). "x-tudo"/"x tudo" → "xtudo". */
export function tokenize(text: string): string[] {
  let s = normalize(text);
  for (const [re, rep] of PHRASES) s = s.replace(re, rep);
  const words = s.split(" ").filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (w === "x" && words[i + 1] && /^[a-z]/.test(words[i + 1])) {
      out.push("x" + words[++i]);
      continue;
    }
    out.push(w);
  }
  return out;
}

/** Distância Damerau-Levenshtein (OSA) com corte: retorna max+1 se passar do limite */
export function damerauLevenshtein(a: string, b: string, max = Infinity): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > max) return max + 1;
  if (la === 0) return lb;
  if (lb === 0) return la;
  let pp = new Array<number>(lb + 1).fill(0);
  let prev = Array.from({ length: lb + 1 }, (_, j) => j);
  let cur = new Array<number>(lb + 1).fill(0);
  for (let i = 1; i <= la; i++) {
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, pp[j - 2] + 1);
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    [pp, prev, cur] = [prev, cur, pp];
  }
  return prev[lb];
}

/** Erros tolerados conforme o tamanho da palavra */
export const maxTypos = (len: number) => (len <= 3 ? 0 : len <= 7 ? 1 : 2);

/** Qualidade (0..1) do casamento de um termo da consulta com um token do índice */
export function termQuality(t: string, d: string): number {
  if (t === d) return 1;
  // digitação em andamento: "farm" → "farmacia"
  if (t.length >= 2 && d.startsWith(t)) return t.length >= 3 ? 0.6 + 0.32 * (t.length / d.length) : 0.45;
  // variação/derivado: "pizzaria" ↔ "pizza", "hamburgueria" ↔ "hamburguer"
  if (d.length >= 4 && t.startsWith(d) && t.length - d.length <= 4) return 0.72;
  const max = maxTypos(t.length);
  if (max > 0 && Math.abs(t.length - d.length) <= max) {
    const dist = damerauLevenshtein(t, d, max);
    // erros na 1ª letra são raros (exceto troca das duas primeiras)
    const sameStart = t[0] === d[0] || (t[0] === d[1] && t[1] === d[0]);
    if (dist <= max && sameStart) return dist === 1 ? 0.74 : 0.5;
  }
  // erro dentro de um prefixo: "farmc" → "farmacia"
  if (t.length >= 5 && d.length > t.length + 1 && t[0] === d[0]) {
    if (damerauLevenshtein(t, d.slice(0, t.length), 1) <= 1) return 0.48;
  }
  return 0;
}

/* ------------------------------------------------------------------------ */
/* Sinônimos e intenção                                                      */
/* ------------------------------------------------------------------------ */

export const RAW_SYNONYMS: Record<string, string> = {
  remedio: "farmacia drogaria medicamento generico",
  medicamento: "farmacia drogaria remedio",
  farmacia: "drogaria remedio",
  drogaria: "farmacia",
  xtudo: "lanche hamburguer burger",
  xburguer: "lanche hamburguer burger",
  xsalada: "lanche hamburguer burger",
  xbacon: "lanche hamburguer burger",
  xis: "lanche hamburguer",
  hamburguer: "burger hamburgueria lanche smash",
  hamburger: "hamburguer burger lanche",
  burger: "hamburguer lanche",
  lanche: "lanchonete hamburguer pastel salgado",
  hotdog: "lanche",
  pizza: "pizzaria esfiha",
  pizzaria: "pizza",
  esfiha: "pizzaria",
  tenis: "calcado sapato",
  sapato: "calcado tenis",
  calcado: "tenis sapato chinelo",
  chinelo: "calcado",
  roupa: "moda vestuario boutique",
  vestido: "moda roupa",
  camiseta: "moda roupa",
  cabelo: "salao beleza cabeleireiro barbearia",
  cabeleireiro: "salao cabelo",
  salao: "beleza cabelo",
  corte: "cabelo barbearia salao",
  barba: "barbearia",
  unha: "manicure beleza",
  manicure: "unha beleza",
  celular: "smartphone eletronico assistencia",
  conserto: "assistencia reparo manutencao",
  reparo: "conserto assistencia manutencao",
  computador: "informatica notebook",
  racao: "pet petshop agropecuaria",
  cachorro: "pet cao petshop",
  cao: "cachorro pet",
  gato: "pet petshop",
  veterinario: "pet veterinaria",
  acai: "sorvete cupuacu",
  sorvete: "acai sorveteria",
  doce: "confeitaria bolo",
  bolo: "confeitaria padaria",
  mercado: "supermercado mercearia",
  supermercado: "mercado",
  pao: "padaria",
  cafe: "padaria cafeteria",
  carne: "acougue",
  churrasco: "espetinho carne acougue carvao",
  cerveja: "bebida bar",
  bebida: "cerveja refrigerante",
  comida: "restaurante marmita lanche",
  almoco: "restaurante marmita marmitex selfservice",
  janta: "restaurante pizza lanche",
  jantar: "restaurante pizza lanche",
  marmita: "marmitex restaurante",
  marmitex: "marmita restaurante",
  dentista: "odontologia clinica",
  oculos: "otica",
  medico: "clinica",
  mecanico: "oficina mecanica automotivo",
  oficina: "mecanica automotivo",
  carro: "automotivo oficina lavajato",
  moto: "automotivo oficina",
  automovel: "carro automotivo",
  picape: "caminhonete",
  camionete: "caminhonete",
  garagem: "carro automotivo",
  concessionaria: "carro automotivo",
  pneu: "borracharia automotivo",
  presente: "bazar presentes",
  caderno: "papelaria",
  escolar: "papelaria",
  impressao: "grafica",
  eletricista: "servico eletrica",
  encanador: "hidraulica servico",
  construcao: "cimento tinta",
  movel: "moveis decoracao",
  sofa: "moveis",
  colchao: "moveis",
  semente: "agro agropecuaria",
};

/**
 * Nome do comércio, ou de quem trabalha nele → a palavra que as lojas usam. Só entra o que é o mesmo ramo:
 * "pedreiro" não leva à loja de material, porque quem procura um pedreiro não quer cimento.
 * Fica fora das sugestões de escrita: "pedreiro" não é "padeiro" com erro.
 */
export const TRADE_NAMES: Record<string, string> = {
  lanchonete: "lanche hamburguer pastel salgado",
  lanchinho: "lanche",
  salgadinho: "salgado lanche",
  salgaderia: "salgado",
  salgadeira: "salgado",
  dogueria: "hotdog",
  dogao: "hotdog",
  burgueria: "hamburguer burger lanche",
  espetaria: "espetinho churrasco",
  churrascaria: "churrasco espetinho",
  bar: "boteco choperia petiscaria",
  boteco: "bar petisco",
  choperia: "bar",
  chope: "bar choperia",
  petisco: "porcao bar",
  petiscaria: "petisco porcao bar",
  esfirra: "esfiha pizzaria",
  marmiteria: "marmita marmitex",
  quentinha: "marmita marmitex",
  padeiro: "padaria",
  panificadora: "padaria",
  confeiteiro: "confeitaria",
  confeiteira: "confeitaria",
  boleira: "bolo confeitaria",
  acaiteria: "acai",
  picole: "sorvete sorveteria",
  gelateria: "sorvete sorveteria",
  sacolao: "hortifruti verdura",
  verdurao: "hortifruti verdura",
  verdureiro: "hortifruti verdura",
  quitanda: "hortifruti verdura",
  sacola: "embalagem",
  minimercado: "mercearia mercado",
  emporio: "mercearia",
  conveniencia: "mercearia",
  barbeiro: "barbearia barba",
  maquiadora: "maquiagem",
  maquiador: "maquiagem",
  esteticista: "estetica",
  depiladora: "depilacao",
  massagista: "massagem massoterapia",
  cosmetico: "perfumaria dermocosmetico",
  oculista: "otica oculos",
  veterinaria: "veterinario pet",
  borracheiro: "borracharia pneu",
  funileiro: "funilaria",
  marceneiro: "marcenaria",
  serralheiro: "serralheria",
  vidraceiro: "vidracaria",
  estofado: "sofa",
  sapataria: "calcado sapato",
  xerox: "copia impressao",
  fotocopia: "copia impressao",
  confeccao: "moda vestuario",
  bijuteria: "semijoia",
  semijoia: "bijuteria",
  relojoeiro: "relojoaria",
  fotografo: "fotografia",
  advogado: "advocacia",
  tatuador: "tatuagem",
};

/** chave(stem) → alternativas(stem) */
export const SYNONYMS = new Map<string, string[]>(
  Object.entries({ ...RAW_SYNONYMS, ...TRADE_NAMES }).map(([k, v]) => [stem(k), [...new Set(v.split(" ").map(stem))]]),
);

/**
 * "pizzaria" → "pizza", "hamburgueria" → "hamburguer": sinônimo da busca em que uma palavra
 * começa com a outra. Os outros sinônimos ficam separados: quem pede açaí não pede sorveteria.
 */
export const ROOTS = new Map<string, string>();
for (const [key, alts] of SYNONYMS) {
  for (const alt of alts) {
    const [short, long] = key.length < alt.length ? [key, alt] : [alt, key];
    if (short !== long && short.length >= 4 && long.startsWith(short)) ROOTS.set(long, short);
  }
}

/** Palavra que é tipo de loja: vender o item não basta ("pizza" entra porque quem busca só isso quer uma pizzaria) */
export const SHOP_WORDS = new Set([...ROOTS.keys(), "pizza", "hamburguer"]);

/**
 * O mesmo ramo com outros nomes (começo da palavra). Só diz se a loja na tela é a procurada ("Quero essa loja"):
 * não muda o que a busca encontra.
 */
const SAME_TRADE = [
  "frete carreto mudanca transport",
  "costur atelie alfaiat roupa",
  "grafic impress copiadora xerox banner adesivo comunicac",
  "contab contad",
  "eletric instalac",
  "encanad hidraulic desentup",
  "burger burguer hamburguer",
].map((g) => g.split(" "));

export const sameTrade = (a: string, b: string) =>
  SAME_TRADE.some((g) => g.some((p) => a.startsWith(p)) && g.some((p) => b.startsWith(p)));

export type SearchIntents = { open: boolean; delivery: boolean; cheap: boolean; coupon: boolean };

export const INTENT_PATTERNS: [keyof SearchIntents, RegExp][] = [
  ["open", /\b(abert[oa]s?|funcionando|abre)( (agora|ja|hoje|now))?\b|\bagora\b|\b24 ?h(oras)?\b/g],
  ["delivery", /\b(com )?frete (gratis|free)\b|\b(com |que )?(entrega|entregas|entregam|entregar|tele ?entrega|disk|disque)( (em casa|gratis|rapida))?\b/g],
  ["cheap", /\b(barat[oa]s?|baratinh[oa]s?|em conta|preco baixo|economic[oa]s?|promocao|promocoes|oferta|ofertas)\b/g],
  ["coupon", /\b(cupom|cupons|cupon|desconto|descontos)\b/g],
];

/** "de hoje", "do dia", "no domingo". O índice não tem dia nem hora: sozinhas, não dizem o que a pessoa procura */
const TIME_WORDS =
  /\b(?:(?:de|do|da|no|na|a|ao|aos|em|essa|esta|nessa|nesta|todo) )*(?:hoje|amanha|dia|noite|tarde|semana|sabados?|domingos?|feriados?)\b/g;

/**
 * "pizza hoje à noite" → "pizza". Só com duas palavras de tempo ou mais: aí elas pesam mais que o resto e a busca
 * não acha nada. Com uma ("prato do dia", "Padaria Bom Dia") ela costuma fazer parte do nome. null = nada a tirar
 */
export function withoutTimeWords(text: string): string | null {
  const s = normalize(text);
  const useful = (t: string) => tokenize(t).filter((w) => !STOPWORDS.has(w)).length;
  const left = s.replace(TIME_WORDS, " ").replace(/\s+/g, " ").trim();
  return useful(left) && useful(s) - useful(left) >= 2 ? left : null;
}

/** Extrai intenções do texto e devolve o restante para a busca textual */
export function parseIntents(text: string): { rest: string; intents: SearchIntents } {
  let s = normalize(text);
  for (const [re, rep] of PHRASES) s = s.replace(re, rep);
  const intents: SearchIntents = { open: false, delivery: false, cheap: false, coupon: false };
  for (const [key, re] of INTENT_PATTERNS) {
    s = s.replace(re, () => {
      intents[key] = true;
      return " ";
    });
  }
  const squeeze = (t: string) => t.replace(/\s+/g, " ").trim();
  if (Object.values(intents).some(Boolean)) {
    // "promoções de hoje", "aberto domingo": sem outra palavra, o tempo não é o que se procura.
    // Com outra ("prato do dia com entrega", "Padaria Bom Dia aberta") ele faz parte dela
    const noTime = squeeze(squeeze(s).replace(TIME_WORDS, " "));
    if (tokenize(noTime).every((w) => STOPWORDS.has(w))) return { rest: noTime, intents };
  }
  return { rest: squeeze(s), intents };
}

/** Ligação que sobra quando o filtro sai do texto ("pizza com [cupom]"). Nome de cidade não entra: ele muda a busca */
const LOOSE = new Set(
  (
    "a o as os um uma de da do das dos e em no na nos nas com sem que quem qual onde como para pra pro por eu mim " +
    "quero queria preciso procuro busco tem ter ha loja lojas lugar perto aqui ja esta"
  ).split(" "),
);

/**
 * O texto sem as palavras que ligam um filtro (aberto, entrega, cupom), com o resto como a pessoa escreveu:
 * "Açaí aberto agora" → "Açaí". "Barato" fica, porque não tem filtro na tela para ele.
 */
export function withoutFilterWords(text: string): string {
  const read = (s: string) => {
    const { rest, intents } = parseIntents(s);
    return { filter: intents.open || intents.delivery || intents.coupon, more: Boolean(rest) || intents.cheap };
  };
  if (!read(text).filter) return text;
  const words = text
    .split(/[\s,;!?/]+/)
    // filtro grudado em outra palavra: "pizza-aberta"
    .flatMap((w) => (read(w).filter ? w.split(/[^\p{L}\p{M}\p{N}]+/u) : w))
    .filter(Boolean);
  const loose = (w: string) => !normalize(w) || LOOSE.has(normalize(w));
  const kept: string[] = [];
  const dropLooseEnd = () => {
    while (kept.length && loose(kept[kept.length - 1])) kept.pop();
  };
  for (let i = 0; i < words.length; ) {
    // o maior trecho que é só filtro ("aberta agora com tele entrega em casa"); o "do dia" de um prato fica com ele
    let n = words.length - i;
    for (; n > 0; n--) {
      const text = words.slice(i, i + n).join(" ");
      const chunk = read(text);
      if (chunk.filter && !chunk.more && normalize(text).search(TIME_WORDS) !== 0) break;
    }
    if (n === 0) kept.push(words[i++]);
    else {
      i += n;
      dropLooseEnd();
    }
  }
  dropLooseEnd();
  while (kept.length && loose(kept[0])) kept.shift();
  return kept.join(" ");
}

/* ------------------------------------------------------------------------ */
/* Índice                                                                    */
/* ------------------------------------------------------------------------ */
