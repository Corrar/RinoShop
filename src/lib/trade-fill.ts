import { catalogExamples, type CatalogExamples } from "./catalog-examples";
import type { ChargeMode } from "./charge-mode";
import { monthlyKit } from "./monthly";
import { withIds } from "./quote-questions";
import { optionPresetsFor, questionPresets, teachesByName, teachingTrade, type OptionPreset } from "./service-kinds";
import type { ServiceQuestion } from "./service-questions";
import { packOf, SWEETS_TRADE, type PackId, type PackStore, type ServiceSuggestion, type TradePack } from "./trade-packs";
import { normalize } from "./utils";
import { storeKindOf } from "./verticals";

/* ==========================================================================
   Cadastro de serviço pela profissão da loja: o que ainda falta cadastrar, o
   serviço que o nome digitado diz e o que o app preenche sozinho. Nunca preço.
   Contas puras: servem na tela e no servidor.
   ========================================================================== */

type Question = Omit<ServiceQuestion, "id">;
type Sold = { name: string; price: number; priceType?: string | null };

/** O que o cadastro sabe da profissão da loja */
export type Profession = {
  pack: TradePack;
  /** serviços do pacote que a loja ainda não tem */
  missing: ServiceSuggestion[];
  /** preço da consulta, para conferir o do retorno; null = não tem ou não mostra */
  consult: number | null;
};

/** O pacote de quem presta serviço. Loja de produto continua com o cadastro dela, mesmo com nome de profissão */
export const servicePack = (about: PackStore): TradePack | null => (storeKindOf(about) === "service" ? packOf(about) : null);

export function professionOf(about: PackStore, products: readonly Sold[]): Profession | null {
  const pack = servicePack(about);
  if (!pack) return null;
  const have = new Set(products.map((p) => nameOf(p.name)));
  return { pack, missing: pack.services.filter((s) => !have.has(nameOf(s.name))), consult: consultPrice(products) };
}

/** Jeitos de cobrar por mês que esta loja vê em "Como você cobra?" */
export type MonthWays = { /** mensalidade com matrícula, turma e aula */ course: boolean; /** preço fechado de 1 a 12 meses (monthly.ts) */ monthly: boolean };
export const NO_MONTH_WAYS: MonthWays = { course: false, monthly: false };

/**
 * Todo serviço cobra por mês; quem ensina usa o curso. Sem profissão reconhecida ("Judô Kids", "Prof. Ana"), os dois:
 * só dá para tirar um quando se sabe o que a loja faz. A frase da loja só acrescenta o curso, nunca tira o "Por mês".
 * `hasCourse`: a loja já tem um e pode criar outro
 */
export function monthWays(about: PackStore, hasCourse = false): MonthWays {
  if (storeKindOf(about) !== "service") return NO_MONTH_WAYS;
  const pack = servicePack(about);
  const said = `${about.name ?? ""} . ${about.categoryOther ?? ""}`;
  const teaches = pack ? monthlyKit(pack.id) === null : teachesByName(said);
  return { course: teaches || !pack || hasCourse || teachingTrade(`${said} . ${about.tagline ?? ""}`) !== null, monthly: !teaches };
}

/** "Retorno" e "Consulta de retorno" são o mesmo serviço */
const BACK = /^consultas? de (?=retorno\b)/;
/** "+" e "&" viram "e" antes de sumir na limpeza: "Corte + barba" e "Corte e barba" são o mesmo */
const nameOf = (name: string) => normalize(name.replace(/[+&,]/g, " e ")).replace(BACK, "").trim();
export const isReturn = (name: string) => /^retornos?\b/.test(nameOf(name));

/** A consulta mais cara: um retorno abaixo dela pode ser de propósito */
export function consultPrice(products: readonly Sold[]): number | null {
  const prices = products.filter((p) => /^consultas?\b/.test(nameOf(p.name)) && p.priceType !== "QUOTE" && p.price > 0).map((p) => p.price);
  return prices.length ? Math.max(...prices) : null;
}

/** Os exemplos dos campos: os da profissão por cima dos do ramo */
export const storeExamples = (about: Parameters<typeof catalogExamples>[0], pack: Pick<TradePack, "examples"> | null | undefined): CatalogExamples => ({ ...catalogExamples(about), ...pack?.examples });

/* ------------------------------ o nome digitado ------------------------------ */

const SMALL = new Set(["e", "com", "mais", "de", "do", "da", "dos", "das", "a", "o", "as", "os", "em", "no", "na", "ou", "para", "por", "um", "uma"]);
const words = (n: string) => n.split(/[^a-z0-9]+/).filter((w) => w && !SMALL.has(w));
/** "Barba e massagem": dois serviços num só não têm o tempo de um deles */
const JOINED = / (e|com|mais) /;
/** onde o atendimento é feito não muda o serviço */
const WHERE = /\b(online|presencial|(a|em) domicilio|em casa|no consultorio)\b/g;

/** O serviço do pacote que este nome diz; null = nenhum, ou pode ser mais de um */
export function matchService(pack: Pick<TradePack, "services">, name: string): ServiceSuggestion | null {
  const n = nameOf(name);
  const same = pack.services.find((s) => nameOf(s.name) === n);
  if (same) return same;
  const list = pack.services.map((s) => ({ s, w: words(nameOf(s.name)), joined: JOINED.test(nameOf(s.name)) }));
  const find = (text: string) => {
    const typed = words(text);
    if (!typed.length) return null;
    const near = list.filter((x) => x.w[0] === typed[0] && (x.joined || !JOINED.test(text)));
    // "Consulta nutricional online": o serviço mais completo que cabe no nome
    const inside = near.filter((x) => x.w.every((w) => typed.includes(w))).sort((a, b) => b.w.length - a.w.length);
    if (inside.length) return inside[1]?.w.length === inside[0].w.length ? null : inside[0].s;
    // "Consulta": o começo de um só
    const starts = near.filter((x) => typed.every((w, i) => x.w[i] === w));
    return starts.length === 1 ? starts[0].s : null;
  };
  return find(n) ?? (n.search(WHERE) > 0 ? find(n.replace(WHERE, " ").trim()) : null);
}

export const suggestionMode = (s: ServiceSuggestion): ChargeMode => (s.packs ? "qty" : s.unit ? "measure" : s.priceType === "QUOTE" ? "quote" : s.priceType === "FROM" ? "from" : "fixed");

/* ------------------------------ o que o conferente olha ------------------------------ */

/** O que a profissão diz de um item já escrito */
export type ItemCare = {
  /** falta o tempo: o que esta profissão costuma usar, em minutos */
  minutes?: number;
  /** retorno: o preço da consulta da loja */
  consult?: number;
  /** o conselho não deixa mostrar preço: a frase para a loja */
  quoteOnly?: string;
  /** está em promoção e o conselho não deixa: a frase para a loja */
  noPromo?: string;
  /** o jeito de cobrar deste serviço na profissão */
  usual?: ChargeMode;
  /** as perguntas se ele passar a ser sob orçamento */
  asks?: ServiceQuestion[];
};

/** Não é uma hora marcada só: aula gravada, mês, semana, pacote */
const NOT_ONE = /\b(gravad[oa]s?|videos?|apostilas?|pdf|e ?books?|mes|mensa(l|is)|mensalidades?|trimestra(l|is)|semestra(l|is)|anua(l|is)|semanas?|semana(l|is)|quinzena(l|is)|\d+ ?x|\d+ vezes|pacotes?|planos?|combos?|assinaturas?)\b/;
/** Atendimento com hora: sem o tempo, a agenda não sabe quanto reservar */
const VISIT = /^(consultas?|retornos?|avaliac(ao|oes)|sess(ao|oes)|aulas?)\b/;

function usualMinutes(pack: TradePack, name: string): number | undefined {
  const n = nameOf(name);
  if (!VISIT.test(n) || NOT_ONE.test(n)) return undefined;
  const first = n.split(" ")[0].replace(/s$/, "");
  const timed = pack.services.filter((s) => s.durationMin && VISIT.test(nameOf(s.name)));
  const near = matchService(pack, name)?.durationMin ?? timed.find((s) => nameOf(s.name).split(" ")[0] === first)?.durationMin;
  return near ?? (/^(retorno|avaliac)/.test(n) ? undefined : (timed[0]?.durationMin ?? undefined));
}

/* ------------------------------ atendimento ou produto ------------------------------ */

/** Fala de encontro com o profissional: "Kit 4 sessões" é atendimento, "Kit higiene" não */
const MEETING = /\b(consultas?|retornos?|avaliac(ao|oes)|sess(ao|oes)|aulas?|atendimentos?|visitas?|terapias?)\b/;
const PRINTED = /^(livr(o|os|inhos?)|e ?books?|apostilas?|cartilhas?|guias?|cadernos?|planners?|revistas?|pdfs?|jogos?|baralhos?)\b/;
/** o que se compra e leva: conta só a primeira palavra */
const GOODS = /^(mini |novo |nova )?(kits?|caixas?|racao|racoes|petiscos?|bifinhos?|sache|saches|areias?|coleiras?|guias?|peitora(l|is)|focinheiras?|brinquedos?|bolas?|bolinhas?|ossos?|camas?|caminhas?|casinhas?|comedouros?|bebedouros?|arranhador(es)?|tapetes?|fraldas?|antipulgas?|vermifugos?|remedios?|medicamentos?|suplementos?|vitaminas?|whey|creatina|escovas?|pastas?|fios?|enxaguantes?|cremes?|gel|geis|loc(ao|oes)|pomadas?|oleos?|sabonetes?|shampoos?|xampus?|condicionador(es)?|perfumes?|colonias?|sprays?|protetor(es)?|camisetas?|camisas?|roupas?|roupinhas?|canecas?|garrafas?|bolsas?|cartoes|quadros?|almofadas?|travesseiros?|faixas?|elasticos?|rolos?|meias?|palmilhas?|chinelos?|velas?|chas?|temperos?|marmitas?|bolos?|doces|cestas?|produtos?|acessorios?|tabletes?|comprimidos?|capsulas?|coletes?|transportadoras?|gaiolas?|aquarios?|pilhas?|soluc(ao|oes)|aliment\w+|equipamentos?|instrumentos?|embalage(m|ns)|lencos?|luvas?|tesouras?|pentes?|cortador(es)?|porta|estojos?|necessaires?|fixador(es)?|pastilhas?|ceras?|plaquinhas?|tags?|laminas?|toalhas?|codigos?|suportes?(?! juridic)|refis|refil|cadernetas?|chaveiros?|bones?|adesivos?|algodao|gazes?|mordedor(es)?)\b/;
/** o que faz quem tem conselho (saúde e advocacia) */
const WORK = /\b(cortes?|bioimpedancia|planos?|dietas?|cardapios?|protocolos?|programas?|pilates|rpg|acupuntura|quiropraxia|ventosas?|palestras?|grupos?|supervis(ao|oes)|ac(ao|oes)|vacinas?|cirurgias?|exames?|testes?|banhos?|tosas?|limpezas?|canal|canais|implantes?|proteses?|facetas?|lentes?|aparelhos?|manutenc\w+|coroas?|pontes?|dentaduras?|siso|raspage(m|ns)|botox|profilaxia|bruxismo|check ?up|raio x|ultrassom|partos?|plantao|laudos?|pareceres|parecer|contratos?|divorcios?|inventarios?|testamentos?|usucapiao|pensao|pensoes|guarda|recursos?|defesas?|process(o|os)|audiencias?|peticao|peticoes|procurac\w+|aposentadorias?|beneficios?|indeniza\w+|assessoria|consultoria|advocacia|fono\w*|odonto\w*|orto\w*|perio\w*|endo\w*|\w{3,}(cao|coes|mentos?|metrias?|grafias?|logias?|scopias?|terapias?|plastias?|ectomias?|agem|agens))\b/;

/** Quem não pode divulgar valor nenhum do que atende. Aqui a dúvida se inverte: só é produto o que claramente é */
export const hidesPrice = (pack: { id?: TradePack["id"] }) => pack.id === "advogado";
/** palavra de produto que na advocacia quer dizer outra coisa: alimentos, luvas (de aluguel), quadro societário, refis */
const LEGAL_TOO = /^(?:mini |novo |nova )?(?:kits?|caixas?|aliment\w+|luvas?|quadros?|bolsas?|produtos?|fraldas?|remedios?|medicamentos?|faixas?|cestas?|cartoes|soluc(?:ao|oes)|equipamentos?|instrumentos?|suportes?|transportadoras?|protetor(?:es)?|refis|refil|porta|tags?|fios?|racao|racoes|codigos?)\b|^(?:apostila\w* (?:de |da )?haia|jogos? d[eo] azar|guias? (?:de |do |da )?(?:recolhiment\w+|custas|inss|fgts|itcmd))\b/;
const LEGAL_BOOK = /^(?:codigos? (?:d[eo] |civil|penal|tributari|comentad)|vade ?mecum|manua(?:l|is)\b|cursos? (?:gravad|on ?line|em video)|videoaulas?\b|moleto(?:m|ns)\b|canetas?\b|ecobags?\b)/;
const KIT_OF = /^(?:mini |novo |nova )?(?:kits?|caixas?|cestas?)(?: (?:de|com|\d+))+ /;
const surelyGoods = (n: string) => LEGAL_BOOK.test(n) || (!LEGAL_TOO.test(n) && (PRINTED.test(n) || GOODS.test(n)));

/** Atende, em vez de vender uma coisa? O que o conselho diz de preço e promoção só vale para isto */
export function attends(pack: Pick<TradePack, "services"> & { id?: TradePack["id"] }, name: string, { minutes, unit }: { minutes?: number | null; unit?: string | null } = {}): boolean {
  // "Luva para tosa" é a luva
  const n = nameOf(name).split(" para ")[0];
  if (hidesPrice(pack)) return !(surelyGoods(n) || surelyGoods(n.replace(KIT_OF, "")) || Boolean(unit && !["hora", "diaria"].includes(unit)));
  if (PRINTED.test(n) || (unit && !["hora", "diaria"].includes(unit))) return false;
  if (MEETING.test(n)) return true;
  return !GOODS.test(n) && (Boolean(minutes) || WORK.test(n) || matchService(pack, name) !== null);
}

export function careOf(p: { name: string; durationMin?: number | null; promoPrice?: number | null }, mode: ChargeMode, unit: string | null, { pack, consult }: Pick<Profession, "pack" | "consult">): ItemCare | null {
  const { quoteOnly, noPromo, note = "Na sua profissão isso não é permitido." }: TradePack["careful"] = attends(pack, p.name, { minutes: p.durationMin, unit }) ? pack.careful : {};
  // por hora ou em pacote, o tempo vem do que o cliente pede
  const minutes = p.durationMin || mode === "qty" || unit === "hora" || unit === "diaria" ? undefined : usualMinutes(pack, p.name);
  const known = matchService(pack, p.name);
  const care: ItemCare = {
    ...(minutes ? { minutes } : {}),
    ...(consult && isReturn(p.name) ? { consult } : {}),
    ...(quoteOnly ? { quoteOnly: note } : {}),
    ...(noPromo && p.promoPrice != null && mode !== "quote" ? { noPromo: note } : {}),
    ...(known ? { usual: suggestionMode(known) } : {}),
    ...(mode !== "quote" ? { asks: startAsks(pack, p.name) } : {}),
  };
  return Object.keys(care).length ? care : null;
}

/* ------------------------------ o que é preenchido ------------------------------ */

const PLURAL: readonly (readonly [RegExp, string])[] = [[/(oes|aes)$/, "ao"], [/([aeou])is$/, "$1l"], [/([rz])es$/, "$1"], [/ns$/, "m"], [/tis$/, "til"], [/s$/, ""]];
const singular = (w: string) => {
  const p = PLURAL.find(([re]) => re.test(w));
  return p ? w.replace(p[0], p[1]) : w;
};
const sectionKey = (name: string) => words(nameOf(name)).map(singular).join(" ");
/** A seção da loja com o mesmo nome, sem ligar para acento e plural */
export const sameSection = (wanted: string, sections: readonly string[]): string | undefined => (sections.includes(wanted) ? wanted : sections.find((x) => sectionKey(x) === sectionKey(wanted)));
/** Onde o serviço entra: na seção da loja que já diz isso; senão, na do último item. A do pacote é só da loja ainda sem itens */
export const sectionFor = (wanted: string, sections: readonly string[], last: string): string => sameSection(wanted, sections) ?? (sections.length ? last : wanted);

/** O serviço achado, do jeito desta loja: na seção dela e, em aula gravada ou consulta do mês, sem tempo nem volta */
export function serviceHere(s: ServiceSuggestion, name: string, { sections, last, picked }: { sections: readonly string[]; last: string; /** a loja escolheu a seção antes de abrir o cadastro */ picked: boolean }): ServiceSuggestion {
  const once = nameOf(name) === nameOf(s.name) || !NOT_ONE.test(nameOf(name));
  return { ...s, section: picked ? last : sectionFor(s.section, sections, last), ...(once ? {} : { durationMin: null, returnDays: undefined }) };
}

/** "Desfazer" da ficha: volta o que ainda está como o app pôs. O que a pessoa mexeu fica (`kept`) */
export function undoStarter<T extends object>(was: T, put: T, now: T): { back: T; kept: boolean } {
  const mine = (Object.keys(was) as (keyof T)[]).filter((k) => JSON.stringify(now[k]) !== JSON.stringify(put[k]));
  return { back: { ...was, ...Object.fromEntries(mine.map((k) => [k, now[k]])) }, kept: mine.length > 0 };
}

export type Basics = { section: string; duration: number | null; returns: number | null; description: string };

/**
 * Completa pelo serviço achado (null = tira o que o app tinha posto). `auto` é o último valor que o app pôs em cada
 * campo: diferente dele, a pessoa mexeu e fica o dela. A descrição só vem da ficha de um toque, e troca junto com ela.
 */
export function completeBasics(s: ServiceSuggestion | null, now: Basics, auto: Basics, start: Basics): { now: Basics; auto: Basics } {
  const next: Basics = {
    section: s?.section ?? start.section,
    duration: s ? s.durationMin : start.duration,
    returns: s ? (s.returnDays ?? null) : start.returns,
    description: auto.description === start.description ? start.description : (s?.description ?? start.description),
  };
  const pick = <K extends keyof Basics>(k: K): Basics[K] => (now[k] === auto[k] ? next[k] : now[k]);
  return { now: { section: pick("section"), duration: pick("duration"), returns: pick("returns"), description: pick("description") }, auto: next };
}

/* ------------------------------ opções e perguntas prontas ------------------------------ */

const one = (label: string, ...choices: string[]): OptionPreset => ({ label, min: 1, max: 1, choices });
const extras = (...choices: string[]): OptionPreset => ({ label: "Adicionais", min: 0, max: 3, choices });
const CLINIC = one("Local", "No consultório", "Online", "Em casa");
const PAYS = one("Atendimento", "Particular", "Convênio");
const PLACE = one("Local", "No meu espaço", "Na sua casa");
const JOB = [one("Material", "Só mão de obra", "Com material"), one("Horário", "Horário comercial", "Noite ou fim de semana")];

/** Só de quem as do ramo não servem: barbeiro não pergunta o comprimento do cabelo, eletricista não vende BTU */
const OPTIONS: Partial<Record<PackId, OptionPreset[]>> = {
  nutri: [CLINIC, PAYS],
  psico: [CLINIC, PAYS],
  fono: [CLINIC, PAYS],
  ocupacional: [one("Local", "No consultório", "Em casa"), PAYS],
  fisio: [one("Local", "No consultório", "Em casa"), PAYS],
  podologia: [PLACE],
  adestrador: [one("Local", "Na sua casa", "Ao ar livre", "No meu espaço"), one("Porte do cão", "Pequeno", "Médio", "Grande")],
  barbeiro: [extras("Sobrancelha", "Lavagem", "Hidratação")],
  unhas: [one("Esmalte", "Comum", "Em gel"), extras("Unha decorada", "Retirada do gel", "Hidratação")],
  cilios: [extras("Retirada dos cílios antigos", "Henna na sobrancelha")],
  sobrancelhas: [one("Cor da henna", "Castanho claro", "Castanho médio", "Castanho escuro"), extras("Henna", "Buço", "Retoque")],
  estetica: [PLACE, extras("Esfoliação", "Hidratação", "Massagem")],
  maquiagem: [PLACE, extras("Cílios postiços", "Penteado")],
  depilacao: [one("Método", "Cera quente", "Cera fria", "Linha")],
  massagem: [PLACE, extras("Óleo aromático", "Pedras quentes")],
  tatuagem: [one("Cor", "Preto e cinza", "Colorida")],
  personal: [one("Local", "Na academia", "Na sua casa", "Ao ar livre", "Online")],
  aulas: [one("Local", "No meu espaço", "Na sua casa", "Online"), one("Nível", "Iniciante", "Intermediário", "Avançado")],
  idiomas: [one("Nível", "Iniciante", "Intermediário", "Avançado"), one("Local", "No meu espaço", "Na sua casa", "Online")],
  eletricista: JOB,
  encanador: JOB,
  pintor: JOB,
  pedreiro: JOB,
  marceneiro: [one("Acabamento", "Branco", "Amadeirado", "Colorido"), extras("Montagem", "Retirada do móvel antigo")],
  serralheiro: [one("Acabamento", "Pintado", "Só com fundo"), extras("Instalação")],
  jardineiro: [extras("Levar a poda", "Adubo")],
  piscineiro: [one("Tamanho da piscina", "Pequena", "Média", "Grande")],
  montador: [one("Tamanho do móvel", "2 portas", "3 ou 4 portas", "5 ou 6 portas")],
  chaveiro: [one("Horário", "Horário comercial", "Noite ou fim de semana")],
  dedetizacao: [one("Tamanho do lugar", "Até 2 quartos", "3 quartos", "4 quartos ou mais")],
  eletrodomesticos: [one("Local", "Na sua casa", "Na oficina")],
  "assistencia-tecnica": [one("Aparelho", "Celular", "Tablet", "Computador")],
  diarista: [one("Tamanho da casa", "1 quarto", "2 quartos", "3 quartos ou mais"), extras("Passar roupa", "Lavar a geladeira", "Levar os produtos")],
  cuidadora: [one("Horário", "De dia", "À noite")],
  costureira: [one("Prazo", "Normal", "Urgente")],
  frete: [extras("Ajudante", "Desmontar e montar", "Embalagem")],
  mecanico: [one("Peça", "Só mão de obra", "Com a peça")],
  borracharia: [one("Veículo", "Moto", "Carro", "Caminhonete")],
  som: [extras("Hora extra", "Microfone", "Máquina de fumaça")],
  "decoracao-festa": [one("Montagem", "Eu retiro", "Montagem no local"), extras("Arco de balões", "Bolo falso")],
  design: [one("Entrega", "Prazo normal", "Urgente")],
  contador: [one("Atendimento", "Online", "No escritório")],
  advogado: [one("Atendimento", "Online", "No escritório")],
  despachante: [extras("Buscar e levar o documento")],
};

/** As opções que o cadastro oferece com um toque, pela profissão ou pelo ramo dela */
export const packOptions = (pack: Pick<TradePack, "id" | "kind">, mode: string | null): OptionPreset[] => OPTIONS[pack.id] ?? optionPresetsFor(pack.kind, mode);

const text = (label: string, required = false): Question => ({ label, kind: "text", required });
const LEVEL: Question = { label: "Qual é o nível?", kind: "choice", required: false, choices: ["Iniciante", "Intermediário", "Avançado"] };
const QUESTIONS: Partial<Record<PackId, Question[]>> = {
  personal: [{ label: "Já treina hoje?", kind: "yesno", required: false }, text("Onde vai ser o treino?")],
  aulas: [text("Qual é a matéria?"), LEVEL],
  idiomas: [text("Qual é o idioma?"), LEVEL],
  montador: [text("Qual é o móvel?", true), text("Bairro e cidade", true)],
  cuidadora: [text("Bairro e cidade", true), text("Quais dias e horários?")],
  design: [text("Conte sobre a sua marca")],
};
/** nestes ramos a pergunta pronta é de outra profissão ("Já tem o suporte instalado?") */
const OWN_ONLY = new Set(["install", "other", "auto"]);
const MAX_READY = 5;

/** As perguntas prontas: as do serviço, as da profissão e as do ramo, sem repetir */
export function packQuestions(pack: TradePack, s?: ServiceSuggestion | null): Question[] {
  const seen = new Set<string>();
  const unique = (list: readonly Question[]) => list.filter((q) => !seen.has(normalize(q.label)) && seen.add(normalize(q.label)));
  const own = unique([...(s?.questions ?? []), ...(QUESTIONS[pack.id] ?? []), ...(OWN_ONLY.has(pack.kind) ? pack.services.flatMap((x) => x.questions ?? []) : [])]);
  const kind = own.length && OWN_ONLY.has(pack.kind) ? [] : unique(questionPresets(pack.kind));
  return [...own, ...kind].slice(0, MAX_READY);
}

/** As perguntas com que o serviço sob orçamento nasce */
export const startAsks = (pack: TradePack, name: string): ServiceQuestion[] => {
  const s = matchService(pack, name);
  return withIds(s?.questions ?? packQuestions(pack));
};

/** Exemplo de frase da loja: os dois primeiros serviços da profissão, ou o do ramo. Nunca promessa */
export function taglineExample(about: PackStore): string {
  const pack = packOf(about);
  if (pack) {
    const [one, two] = pack.services.map((s) => s.name);
    // sigla continua sigla ("CNH"): só a primeira letra desce
    const both = `${one} e ${two.charAt(0).toLocaleLowerCase("pt-BR")}${two.slice(1)}`;
    return [both, one, pack.label].find((t) => t.length <= 34) ?? pack.label;
  }
  if (about.trade === SWEETS_TRADE) return "Doces por encomenda";
  return { food: "Comida feita na hora", fashion: "Roupas novas toda semana", service: "Atendimento com hora marcada", retail: "Tudo para o seu dia a dia" }[storeKindOf(about)];
}
