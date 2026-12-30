import { isGoods } from "@/components/painel/charge/form";
import type { ChargeMode, ChargeTrade } from "@/lib/charge-mode";
import { plain } from "@/lib/item-check/suggest";
import { monthlyKit } from "@/lib/monthly";
import type { ServiceKind } from "@/lib/service-kinds";
import { carriedItem } from "./carried";
import { cleanReturnDays } from "@/lib/service-product";
import { attends, hidesPrice } from "@/lib/trade-fill";
import { PACKS, packOf, type PackAsk, type PackId, type ServiceSuggestion, type TradePack } from "@/lib/trade-packs";
import { normalize } from "@/lib/utils";
import { makeItem, type Known } from "./item";
import { isLostTap } from "./lost-tap";
import { monthPacks, type MonthsTold } from "./months";
import { readSaid, stems } from "./said";
import type { GuideAnswer, GuideAsk, GuideItem, GuidePlan, GuideStore, GuideTalk, GuideTurn } from "./types";

/* ==========================================================================
   O Assistente na língua da profissão. Tudo vem de trade-packs: o que ela
   costuma oferecer (tempo, jeito de cobrar, volta), as perguntas e os cuidados
   de propaganda. O preço de lá é só exemplo e nunca chega aqui.
   A IA (clean.ts) e as regras (local.ts) usam as mesmas funções.
   ========================================================================== */

/* ------------------------------ qual profissão ------------------------------ */

/** o pacote de quem se apresenta com estas palavras; dois ramos, ou quem vende para a área: null */
const packIn = (words: string) => packOf({ name: words, categorySlug: "servicos", offersServices: true });
const CALLS = /(?<!\b(?:nao|nem|que|quem) )\b(?:sou|somos|trabalho como|trabalhamos como|atuo como) (?:uma? )?([^,.;:!?\n|]+)/g;
const DOES = /(?<!\b(?:nao|nem) )\b(?:faco|fazemos|dou|damos|trabalho com|trabalhamos com|ofereco) ([^,.;:!?\n|\d]+)/g;
/** aqui acaba a profissão: "nutricionista e atendo online", "pedreiro há 10 anos" */
const REST = / (?:e (?=[a-z]+[oa]mos\b|(?:faco|atendo|vendo|tenho|cobro|trabalho|quero|dou|moro|gosto|estou|preciso|instalo|troco|conserto|monto)\b)|mas|que|ha|desde|aqui|n[oa]s?|porque|com|faco|atendo|vendo|tenho|quero|cobro)\b.*$/;
/** quem fala não é o profissional */
const RELATED = /^(?:filh|espos|mulher|marid|mae\b|pai\b|irma|client|pacient|alun|ajudant|auxiliar|estudant|secretari|recepcionist|vendedor|represent|amig|casad|assistente\b)/;
/** respostas que contam o que a loja faz: o pedido livre e a pergunta do começo */
const tells = (t: GuideTurn) => !t.question.trim() || /\bcombina mais\b|^posso montar sua lista\b|\bo que (?:voce )?(?:mais )?(?:vende|faz|oferece)/.test(plain(t.question));
const toldText = ({ story, turns }: GuideTalk) => plain([story, ...turns.filter((t) => t.answer.trim() && tells(t)).map((t) => t.answer)].join("\n"));

/** A profissão que vale nesta conversa: a que a pessoa contou agora; sem ela, a da loja. Não muda o cadastro */
export function craftFor(talk: GuideTalk, store: Pick<GuideStore, "pack" | "service" | "trade">): TradePack | null {
  const text = toldText(talk);
  const called = [...text.matchAll(CALLS)].map((m) => m[1].replace(REST, "")).filter((x) => !RELATED.test(x)).map(packIn).findLast(Boolean);
  if (called) return called;
  const own = store.pack ? PACKS[store.pack] : null;
  // regra de propaganda não some porque a frase falou de outro serviço
  if (own && Object.keys(own.careful).length) return own;
  // "faço bolo" numa doceria não é profissão: só em quem atende, ou em loja sem ramo certo
  if (!store.service && store.trade !== "retail") return own;
  const does = [...text.matchAll(DOES)].map((m) => m[1].replace(REST, "").trim());
  const found = [...new Set(does.filter((x) => !own || !serviceIn(own, x)).flatMap((x) => packIn(x) ?? []))];
  if (found.length === 1) return found[0];
  if (own || !store.service) return own;
  // "nutricionista consulta 200": a profissão solta no começo
  return packIn(/^\W*([a-z]+)/.exec(text)?.[1] ?? "");
}

/** A pessoa disse a profissão nesta conversa, em vez de só estar no cadastro */
export const toldCraft = (talk: GuideTalk): boolean => [...toldText(talk).matchAll(CALLS)].some((m) => !RELATED.test(m[1]) && packIn(m[1].replace(REST, "")));

/** "Sou nutricionista", "faço unha": disse o ofício e mais nada. "Faço aula de violão" diz qual aula */
export function saidOnlyCraft(story: string, pack: TradePack): boolean {
  const m = /^\W*(?:(?:oi|ola|bom dia|boa tarde|boa noite)\W+)?(?:eu )?(?:(sou|somos|trabalho como|atuo como)|trabalho com|faco|dou) (?:uma? )?([^,.;:!?\n]+)\W*$/.exec(plain(story));
  return Boolean(m) && !REST.test(m![2]) && (m![1] ? packIn(m![2])?.id === pack.id : isCraftWord(pack, m![2]));
}

/* ------------------------------ os serviços ------------------------------ */

const ALIAS: Partial<Record<PackId, readonly (readonly [RegExp, string])[]>> = { unhas: [[/^(?:pe e mao|mao e pe|manicure e pedicure)$/, "Manicure e pedicure"]], cabelo: [[/^(?:pe e mao|mao e pe)$/, "Manicure e pedicure"]] };
const WHERE: ReadonlySet<string> = new Set(stems("online video domicilio casa primeira particular"));
/** onde "tomada" pode ser a peça, e não a troca dela. Na saúde, na beleza e na foto, "pilates" e "aniversário" são o serviço */
const HAS_PARTS: ReadonlySet<ServiceKind> = new Set<ServiceKind>(["install", "auto", "other"]);
/** "óleo" só aparece depois do "de" em "Troca de óleo": quem escreve óleo fala do produto */
const isPart = (pack: TradePack, service: string, words: readonly string[]) => HAS_PARTS.has(pack.kind) && / d[aeo]s? /.test(service) && !stems(service.split(/ d[aeo]s? /)[0]).some((w) => words.includes(w));
/** O serviço do pacote de que este nome fala. "Consulta" é a consulta nutricional; se couber em dois, nenhum */
export function serviceIn(pack: TradePack, name: string): ServiceSuggestion | null {
  const key = plain(name);
  const alias = ALIAS[pack.id]?.find(([re]) => re.test(key))?.[1];
  const words = stems(name);
  if (!words.length) return null;
  const same = pack.services.find((s) => (alias ? s.name === alias : normalize(s.name) === normalize(name) || (stems(s.name).length === words.length && words.every((w) => stems(s.name).includes(w)))));
  if (same) return same;
  // onde e em que ordem não muda o serviço: "consulta online", "primeira consulta"
  const main = words.filter((w) => !WHERE.has(w));
  const all = pack.services.filter((s) => main.length > 0 && main.every((w) => stems(s.name).includes(w)));
  // "corte" é o corte, e não o "corte e barba"
  const near = all.length > 1 ? all.filter((s) => !/ (?:e|\+) /.test(s.name)) : all;
  // "unha" sozinha é o ofício inteiro, e não a unha em gel
  return near.length === 1 && !isPart(pack, near[0].name, words) && !(words.length === 1 && packIn(name)?.id === pack.id) ? near[0] : null;
}
/** O nome é deste ofício ("unha", "fisioterapia", "aula de inglês"), e não um serviço da lista */
export const isCraftName = (pack: TradePack, name: string) => !serviceIn(pack, name) && (stems(name).length === 1 || /^aulas?\b/.test(plain(name))) && packIn(name)?.id === pack.id;

/** O nome diz só o ofício ("unha", "cabelo", "fisioterapia") e mais nada: só ele dá lugar à lista pronta. "Shiatsu", "trança" e "aula de violão" dizem o serviço, e ficam */
export function isCraftWord(pack: TradePack, name: string): boolean {
  const [word, ...rest] = stems(name);
  const known = stems([pack.label, ...pack.services.map((s) => s.name)].join(" "));
  return Boolean(word) && !rest.length && !/\d/.test(name) && isCraftName(pack, name) && known.some((w) => w.slice(0, 4) === word.slice(0, 4));
}

const modeOf = (s: ServiceSuggestion): ChargeMode => (s.packs ? "qty" : s.unit ? "measure" : s.priceType === "QUOTE" ? "quote" : s.priceType === "FROM" ? "from" : "fixed");
type Made = Omit<GuideItem, "id">;
type Where = { trade: ChargeTrade; known: Known };
/** "Manutenção do mês", "Treino online do mês": na lista da profissão, é por mês */
const BY_MONTH = (s: ServiceSuggestion) => s.priceType === "FIXED" && !s.packs && !s.unit && (/ do mes$/.test(plain(s.name)) || s === NUTRI_MONTH);
/** as durações que mais se vende, em branco para ela pôr o preço */
const NO_PRICES: MonthsTold["prices"] = { 1: null, 3: null, 6: null };
/** O que ela contou que vende por mês. Sem nome, vale o da profissão */
export function monthItem(told: MonthsTold, pack: TradePack | null, { trade, known, spell }: Where & { spell: (s: string) => string }): Made {
  const s = pack && told.name ? serviceIn(pack, told.name) : null;
  const called = spell(told.name);
  return makeItem({
    name: s && BY_MONTH(s) ? s.name : called ? called.charAt(0).toLocaleUpperCase("pt-BR") + called.slice(1) : (monthlyKit(pack?.id)?.name ?? "Acompanhamento"),
    description: [told.with && (/^\d+ vez/.test(told.with) ? `${told.with}.` : `Com ${spell(told.with).toLocaleLowerCase("pt-BR")}.`), told.pay && `Pode pagar ${told.pay}.`].filter(Boolean).join(" "),
    section: s?.section ?? pack?.services[0].section ?? "",
    why: "",
    trade,
    mode: "qty",
    packs: monthPacks(told.prices, told.check),
    monthly: { visits: told.visits },
    about: "",
    saysUnit: true,
    saysQty: true,
    known,
  });
}
function itemFrom(s: ServiceSuggestion, { trade, known }: Where): Made {
  const month = BY_MONTH(s);
  const item = makeItem({
    name: s.name,
    description: s.description ?? "",
    section: s.section,
    why: "",
    trade,
    mode: month ? "qty" : modeOf(s),
    unit: s.unit,
    monthly: month ? { visits: null } : null,
    packs: month ? monthPacks(NO_PRICES) : s.packs?.map(([name]) => ({ units: Number(/\d+/.exec(name)![0]), name })),
    about: "",
    saysUnit: true,
    saysQty: true,
    minutes: s.durationMin ?? undefined,
    sure: true,
    known,
  });
  return { ...item, ...(s.returnDays ? { returnDays: s.returnDays } : {}), common: true };
}

/** Completa o que a pessoa não disse com o costume da profissão: tempo, seção e volta. Preço, nunca. `sold`: ela disse que vende isto */
export function withCustom(item: Made, pack: TradePack | null, trade: ChargeTrade, sold = false): Made {
  const s = pack && !isGoods(trade) ? serviceIn(pack, item.name) : null;
  if (!s || item.exists || (sold && !sameText(s.name, item.name))) return item;
  const byTime = item.fix.unit === "hora" || item.fix.unit === "diaria";
  const minutes = item.minutes ?? (byTime ? null : s.durationMin);
  const returnDays = item.returnDays ?? s.returnDays;
  return { ...item, section: item.section || s.section, minutes, ...(returnDays ? { returnDays } : {}), ...(minutes !== item.minutes || returnDays !== item.returnDays ? { common: true } : {}) };
}

/* ------------------------------ serviço ou produto ------------------------------ */

const SELLING = /(?<!\b(?:nao|nem) )\b(?:re)?vend(?:o|emos|em?)\b ([^.;!?\n]+)/g;
/** aqui ela para de dizer o que vende e conta o que faz */
const DOING = /\b(?:faco|fazemos|dou|damos|ofereco|oferecemos|presto|prestamos|atendo|atendemos|trabalho|trabalhamos|sou|somos|realizo|instalo|instalamos|troco|trocamos|arrumo|arrumamos|monto|montamos|alugo|alugamos|conserto(?! d[eoa]))\b.*$/;
/** o próprio nome já é um trabalho, mesmo depois de "vendo" */
const ACTION = /^(?:trocas?|instalac\w+|consertos?|reparos?|manutenc\w+|limpezas?|lavage\w+|montage\w+|reformas?|alugue\w+|fretes?|carretos?|mudancas?|visitas?|aulas?|cursos?|sess(?:ao|oes)|consultas?|avaliac\w+|atendimentos?|servicos?|diarias?|ensaios?|massage\w+|cortes?)\b/;
const LESSON = /^(?:cursos?|aulas? (?:gravadas?|em video)|video ?aulas?)\b/;
/** Ela disse que vende isto? "Vendo móveis e faço frete": os móveis, sim */
export function soldIn(talk: GuideTalk, /** quem não divulga o preço do atendimento: o curso que vende é produto */ lessons = false): (name: string) => boolean {
  const said = new Set([...toldText(talk).matchAll(SELLING)].flatMap((m) => stems(m[1].replace(DOING, ""))));
  return (name) => {
    const words = stems(name);
    return words.length > 0 && words.every((w) => said.has(w)) && ((lessons && LESSON.test(plain(name))) || !ACTION.test(plain(name)));
  };
}
/** Loja de produto que também atende: o ramo de cada item. `told`: ela contou a profissão, então o que não vende é serviço */
export function sideOf(goods: ChargeTrade, service: ServiceKind | null, { pack, sells, told }: { pack: TradePack | null; sells: (name: string) => boolean; told: boolean }): (name: string) => ChargeTrade {
  const does = (n: string) => !sells(n) && (told || (pack ? Boolean(serviceIn(pack, n) || isCraftName(pack, n) || packIn(n)) : ACTION.test(plain(n))));
  return (name) => (service && does(name) ? service : goods);
}

/* ------------------------------ o que cada resposta muda ------------------------------ */

/** drop: não faz, sai da lista. say: frase que entra na descrição. add: item novo */
type Effect = { drop?: readonly string[]; say?: string; add?: ServiceSuggestion };
const no = (...drop: string[]) => ({ Não: { drop } });
const SERVICE: ServiceSuggestion = { name: "", section: "", price: 0, priceType: "FIXED", durationMin: null };
const NUTRI_MONTH: ServiceSuggestion = { ...SERVICE, name: "Acompanhamento", section: "Consultas", returnDays: 30, description: "Consultas do mês e ajuste do plano." };
/** só as perguntas em que a resposta muda a lista; as outras o assistente não faz */
export const EFFECTS: { [K in PackId]?: Record<string, Record<string, Effect>> } = {
  nutri: {
    mensal: { Sim: { add: NUTRI_MONTH } },
    retorno: { Sim: { drop: ["Retorno"], say: "Retorno incluso." } },
  },
  psico: { publico: { Adultos: { drop: ["Terapia de casal"] }, Crianças: { drop: ["Terapia de casal"] } } },
  fisio: { onde: { "No consultório": { drop: ["Atendimento em casa"] }, Online: { drop: ["Atendimento em casa"] } }, pilates: no("Aula de pilates") },
  dentist: { aparelho: no("Manutenção do aparelho"), crianca: no("Atendimento infantil") },
  fono: { exames: no("Teste da orelhinha", "Audiometria") },
  ocupacional: { onde: { "No consultório": { drop: ["Atendimento em casa"] }, Online: { drop: ["Atendimento em casa"] } } },
  veterinaria: { onde: { "No meu espaço": { drop: ["Consulta em casa"] } }, cirurgia: no("Castração") },
  adestrador: { passeio: no("Passeio educativo") },
  barbeiro: { crianca: { Sim: { add: { ...SERVICE, name: "Corte infantil", section: "Cabelo", durationMin: 30, returnDays: 30 } } } },
  cabelo: { unhas: no("Manicure e pedicure") },
  unhas: { gel: no("Unha em gel", "Manutenção do gel") },
  tatuagem: { retoque: { Sim: { drop: ["Retoque"], say: "Retoque incluso." } }, piercing: no("Perfuração com joia") },
  personal: { onde: { "Na academia": { drop: ["Treino online do mês"] }, "Na casa dele": { drop: ["Treino online do mês"] }, "Ao ar livre": { drop: ["Treino online do mês"] } }, grupo: no("Treino em dupla") },
  aulas: { turma: no("Aula em grupo") },
  jardineiro: { mensal: no("Manutenção de jardim") },
  piscineiro: { mensal: { "Não tenho plano": { drop: ["Manutenção do mês"] } } },
  chaveiro: { carro: no("Abertura de carro", "Chave codificada") },
  "assistencia-tecnica": { aparelhos: { Celular: { drop: ["Formatação", "Limpeza interna"] }, Computador: { drop: ["Troca de tela", "Conector de carga"] } } },
  costureira: { medida: { "Só ajuste e conserto": { drop: ["Roupa sob medida", "Vestido de festa"] } } },
  "lava-jato": { estetica: no("Higienização interna", "Polimento", "Cristalização de pintura") },
  borracharia: { socorro: no("Socorro na rua") },
  fotografo: { video: no("Vídeo de casamento, festa ou formatura") },
  som: { aluga: no("Aluguel de caixa de som", "Aluguel de microfone") },
  "decoracao-festa": { pegue: no("Kit pegue e monte") },
  projeto: { obra: no("Acompanhamento de obra") },
  design: { mensal: no("Gestão de redes do mês") },
  contador: { mensal: no("Contabilidade do mês") },
  advogado: { onde: { "No escritório": { drop: ["Consulta online"] } }, empresas: no("Assessoria para empresas") },
  corretor: { negocio: { Venda: { drop: ["Alugar meu imóvel"] }, Aluguel: { drop: ["Vender meu imóvel"] } } },
};
/** as perguntas que se repetem de um pacote para o outro */
const SAYS: Record<string, Record<string, string>> = {
  onde: {
    "No consultório": "Atendimento no consultório.", "No escritório": "Atendimento no escritório.", "No meu espaço": "Atendimento no meu espaço.", "Na academia": "Treino na academia.", "No estúdio": "Fotos no estúdio.", "Ao ar livre": "Ao ar livre.",
    "Em casa": "Vou até você.", "Na casa do cliente": "Vou até você.", "Na casa dele": "Vou até você.", "Na casa do aluno": "Vou até você.", Online: "Atendimento online.",
  },
  convenio: { "Só particular": "Atendimento particular.", "Convênio também": "Particular e convênio." },
  material: { "Só mão de obra": "Só mão de obra.", "Com material": "Material incluso.", "Dos dois jeitos": "Com ou sem material." },
  peca: { "Só mão de obra": "Só mão de obra.", "Com peça": "Peça inclusa.", "Dos dois jeitos": "Com ou sem a peça." },
  visita: { "Cobro e abato no serviço": "O valor é abatido no serviço." },
};
const VISIT = /^Visita/;

/** "sessões", "aulas", "banhos": o que se vende em pacote */
const PIECE: Partial<Record<PackId, string>> = { "banho-tosa": "banhos", "lava-jato": "lavagens", adestrador: "aulas", aulas: "aulas", idiomas: "aulas", personal: "treinos", massagem: "massagens", design: "artes" };
const pieceOf = (pack: TradePack) => PIECE[pack.id] ?? "sessões";
const AMOUNTS: Partial<Record<PackId, readonly number[]>> = { "banho-tosa": [2, 4], "lava-jato": [2, 4] };
/** vende em pacote? O que o pacote já tem, ou um novo com as quantidades em branco */
function bundleOf(pack: TradePack): ServiceSuggestion | null {
  const own = pack.id === "borracharia" || pack.id === "fotografo" || pack.id === "decoracao-festa" ? undefined : pack.services.find((s) => s.packs);
  if (own || !pack.asks.some((a) => a.id === "pacote")) return own ?? null;
  const main = mainOf(pack);
  return { ...main, name: `Pacote de ${pieceOf(pack)}`, description: undefined, packs: (AMOUNTS[pack.id] ?? [5, 10]).map((n) => [`${n} ${pieceOf(pack)}`, 0] as const) };
}
/** o serviço que o pacote repete: "Sessão de fisioterapia" para sessões */
const mainOf = (pack: TradePack) => pack.services.find((s) => !s.packs && stems(s.name).includes(stems(pieceOf(pack))[0])) ?? pack.services[0];

function effectOf(pack: TradePack, ask: PackAsk, choice: string): Effect {
  const own = EFFECTS[pack.id]?.[ask.id]?.[choice] ?? {};
  const say = own.say ?? SAYS[ask.id]?.[choice];
  const bundle = ask.id === "pacote" ? bundleOf(pack) : null;
  return {
    ...own,
    ...(say ? { say } : {}),
    ...(bundle && choice === "Sim" ? { add: bundle } : bundle && choice === "Não" ? { drop: [bundle.name] } : {}),
    ...(ask.id === "visita" && choice === "Não cobro" ? { drop: pack.services.filter((s) => VISIT.test(s.name)).map((s) => s.name) } : {}),
  };
}
/** a frase cabe neste item? O valor da visita só fala da visita; "Vou até você" não vai na consulta online */
const speaks = (ask: PackAsk, name: string) => (ask.id === "visita" ? VISIT.test(name) : ask.id === "retorno" ? /^Consulta/.test(name) : ask.id === "onde" ? !/\b(?:casa|online)\b/i.test(name) : ask.id === "material" || ask.id === "peca" ? !VISIT.test(name) : true);

const sameText = (a: string, b: string) => normalize(a) === normalize(b);
/** as respostas de botão desta conversa, com o que cada uma muda */
const answered = (pack: TradePack, turns: readonly GuideTurn[]) =>
  turns.flatMap((t) => {
    const ask = pack.asks.find((a) => sameText(a.question, t.question));
    const choice = ask?.choices.find((c) => sameText(c, t.answer));
    return ask && choice ? [{ ask, ...effectOf(pack, ask, choice) }] : [];
  });
/** Nomes que saíram da lista pelas respostas */
export const droppedBy = (pack: TradePack | null, turns: readonly GuideTurn[]): string[] => (pack ? answered(pack, turns).flatMap((e) => e.drop ?? []) : []);

/** A lista com o que as respostas mudaram */
export function answerItems(items: readonly Made[], pack: TradePack, turns: readonly GuideTurn[], where: Where): Made[] {
  let out = [...items];
  for (const { ask, drop, say, add } of answered(pack, turns)) {
    if (drop) out = out.filter((i) => !drop.some((d) => sameText(d, i.name)));
    if (say) out = out.map((i) => (i.exists || !i.common || !speaks(ask, i.name) || i.description.includes(say) ? i : { ...i, description: `${ask.id === "material" ? i.description.replace(/Só mão de obra[^.]*\.\s*/, "") : i.description} ${say}`.trim() }));
    if (add) out = out.some((i) => sameText(i.name, add.name)) ? out.map((i) => (sameText(i.name, add.name) ? { ...i, off: undefined } : i)) : [...out, itemFrom(add, where)];
  }
  return out;
}

/** o que a história já respondeu: não se pergunta de novo */
const KNOWN: Record<string, RegExp> = { onde: /\b(?:consultorio|clinica|escritorio|estudio|academia|online|por video|em casa|na casa|ate a casa|domicilio|meu espaco|ao ar livre)\b/, convenio: /\b(?:convenios?|particular)\b/, pacote: /\bpacotes?\b/, mensal: /\b(?:mensal|mes)\b/, visita: /\bvisitas?\b/, material: /\b(?:materia(?:l|is)|mao de obra)\b/, peca: /\b(?:pecas?|mao de obra)\b/, retorno: /\bretornos?\b/ };
/** A próxima pergunta, uma por vez: só a que muda esta lista e ainda não foi respondida nem pulada */
export function nextAsk(pack: TradePack, items: readonly Made[], talk: GuideTalk): GuideAsk[] {
  const text = toldText(talk);
  const list = items.filter((i) => !i.exists);
  const found = pack.asks.find((a) => {
    if (talk.turns.some((t) => sameText(t.question, a.question)) || KNOWN[a.id]?.test(text)) return false;
    return a.choices.some((c) => {
      const { drop, say, add } = effectOf(pack, a, c);
      return Boolean(add) || Boolean(drop?.some((d) => list.some((i) => sameText(i.name, d)))) || Boolean(say && list.some((i) => i.common && speaks(a, i.name)));
    });
  });
  return found ? [{ id: `oficio-${found.id}`, question: found.question, options: [...found.choices] }] : [];
}

/* ------------------------------ a lista pronta ------------------------------ */

/** "lista de consultas" */
const NOUN: Partial<Record<PackId, string>> = { nutri: "consultas", psico: "consultas", advogado: "consultas", fisio: "sessões", fono: "sessões", ocupacional: "sessões", dentist: "atendimentos", podologia: "atendimentos", veterinaria: "atendimentos", personal: "treinos", aulas: "aulas", idiomas: "aulas", fotografo: "ensaios" };
const nounOf = (pack: TradePack) => NOUN[pack.id] ?? "serviços";
/** Não deu para entender: em vez de perguntar o ramo, que já se sabe, oferece a lista */
export const offerList = (pack: TradePack): GuideAsk => ({ id: "ask-comeco", question: `Posso montar sua lista de ${nounOf(pack)}?`, options: ["Sim, monte a lista", "Quero contar do meu jeito"] });
/** Os itens são desta profissão? Quem é dentista e vende bolo na loja de doces segue pela loja */
export const fitsCraft = (pack: TradePack, names: readonly string[]) => !names.length || names.some((n) => serviceIn(pack, n) || isCraftName(pack, n));
const lower = (s: string) => (/^\p{Lu}{2}/u.test(s) ? s : s.charAt(0).toLocaleLowerCase("pt-BR") + s.slice(1));

/** Um começo de um toque: a frase que vai e os serviços que ela monta; sem serviços, é uma dúvida */
type Tap = { label: string; text: string; services?: readonly ServiceSuggestion[] };
/** com "Dar orçamento de" na frente, ainda cabe em uma linha no celular */
const MAX_TAP = 27;
const HOURS: Tap = { label: "Como o cliente marca um horário?", text: "Como o cliente marca um horário?" };
function tapsOf(pack: TradePack): Tap[] {
  const bundle = bundleOf(pack);
  const month = EFFECTS[pack.id]?.mensal?.Sim?.add;
  const visit = pack.services.find((s) => VISIT.test(s.name));
  // "Vender meu imóvel" já é uma frase: "orçamento de vender" ficaria estranho
  const quote = pack.careful.quoteOnly ? undefined : pack.services.find((s) => s.priceType === "QUOTE" && s.name.length <= MAX_TAP && !VISIT.test(s.name) && !/^\p{L}+[aei]r /u.test(s.name));
  const more: [string, ServiceSuggestion[]] | null =
    bundle ? [`Cobrar pacote de ${pieceOf(pack)}`, [mainOf(pack), bundle]]
    : month ? ["Cobrar por mês", [pack.services[0], month]]
    : visit && pack.asks.some((a) => a.id === "visita") ? [`Cobrar a ${lower(visit.name)}`, [visit]]
    : quote ? [`Dar orçamento de ${lower(quote.name)}`, [quote]]
    : null;
  const tap = (label: string, services: readonly ServiceSuggestion[]): Tap => ({ label, text: `${label}.`, services });
  return [tap(`Montar minha lista de ${nounOf(pack)}`, pack.services), ...(more ? [tap(...more)] : []), HOURS];
}
/** pedido de lista com as palavras da pessoa: o verbo de montar colado na lista */
const KINDS = "(?:servicos|consultas|atendimentos|sessoes|aulas|treinos|ensaios)";
const FILL = "(?:(?:para|pra|mim|me|a|o|as|os|uma?|minhas?|meus?|nossa|ja|logo|toda|inteira|nova|por favor) )*";
const WANTS = new RegExp(
  String.raw`\b(?:quero|queria|preciso de|me (?:da|passa|manda)) (?:uma |a |minha )?lista de ${KINDS}\b|\b(?:mont(?:a|e|ar)|sug(?:ere|erir|ira)|prepar(?:a|e|ar)|faz(?:er)?|faca|cri(?:a|e|ar)) ${FILL}(?:lista|catalogo)\b(?! de (?:espera|clientes?|compras|contatos?|pacientes?|presentes?|convidad\w+|casamento|pedidos?|materia\w+|tarefas|alunos|entregas?)\b)|\b(?:mont(?:a|e|ar)|sug(?:ere|erir|ira)) ${FILL}${KINDS}\b`,
);
/** a mesma frase, mas é dúvida, ou fala de algo que já existe */
const NOT_WANTS = /(?<!\btem )\bcomo\b|\b(?:onde|qual|quais|por ?que|pq)\b|\bnao (?:consigo|consegui|estou conseguindo|quero|precis\w+|da|deixa|vai)\b|\b(?:mud|troc|alter|edit|apag|exclu|imprim|compartilh)(?:o|a|e|ar|ir|ei)\b|\b(?:precos?|valor(?:es)?|promoc\w+|descontos?|cupo(?:m|ns)|fotos?|hoje|amanha|ontem)\b/;
/** o que ela não faz ou não quer: "não faço barba nem sobrancelha", "sem unha em gel", "menos pilates". Acaba onde ela volta a contar */
const OUT = /\b(?:nao (?:faco|fazemos|atendo|atendemos|ofereco|oferecemos|dou|trabalho com|tenho|quero|precisa(?: de)?|coloc\w+|poe|inclu\w+)|sem|nem|(?<!\b(?:mais ou|pelo) )menos|exceto|tirando)(?: mais)? ([^.;:!?\n]+?)(?=,? (?:mas|porem|so|somente|apenas|pode|faco|fazemos|dou|quero|sou|atendo|mont[ae]|cri[ae]|faca|coloca|poe)\b|[.;:!?\n]|$)/g;
/** Pedido claro de lista: o resto da frase não pode ser uma dúvida */
const wantsList = (text: string) => text.replace(OUT, " ").split(/[,.;!?\n]/).some((c) => WANTS.test(c) && !NOT_WANTS.test(c));

const matches = (t: Tap, text: string) => sameText(t.text, text) || sameText(t.label, text);
/** Ela pediu a lista, mesmo que tenha escrito um número junto? */
export const asksList = (talk: GuideTalk, pack: TradePack | null) => Boolean(pack) && wantsList(toldText(talk));
/** Ela tocou num começo pronto, em vez de escrever? */
export const isTap = ({ story }: GuideTalk, pack: TradePack | null) => Boolean(pack && tapsOf(pack).some((t) => t.services && matches(t, story)));
/** Os serviços que este pedido quer ver prontos; null = a pessoa contou outra coisa */
export function wishOf({ story, turns }: GuideTalk, pack: TradePack | null): readonly ServiceSuggestion[] | null {
  if (!pack) return null;
  const tap = tapsOf(pack).find((t) => matches(t, story));
  if (tap?.services) return tap.services;
  const text = toldText({ story, turns });
  // com número ou tempo escrito, valem os dela. Só com os nomes, localPlan vê se sobrou algum serviço
  return wantsList(text) && !counts(text) ? servicesFor(pack, { story, turns }) : null;
}
const counts = (t: string) => /\d|\bmeia hora\b/.test(readSaid({ story: t, turns: [] }).text);
/** conversa em volta do pedido, que não é nome de serviço */
const WISH_TALK = /\b(?:que|mas|porem|so|voces?|favor|tudo|todos|todas|complet\w+|pront[oa]s?|bonit\w+|nov[oa]s?|rapid\w+|agora|hoje|logo|ajud\w+|app|loja|site|negocio|salao|clientes?|profissao|area|servicos?|precos?|valor(?:es)?|principa\w+|comu(?:m|ns)|basic\w+|costum\w+|normal\w*|faz(?:em)?|mim|gente|isso|sou|somos|trabalho|atendo|obrigad[oa]|oi|ola|bom dia|boa tarde|boa noite|automatic\w+|sozinh\w+)\b/;
const namesWork = (x: string) => /[a-z]{3}/.test(x) && !WISH_TALK.test(x) && x.split(/, | e /).every((n) => n.trim().split(" ").length <= 5);
/** "monta minha lista com corte, barba 30 e escova" → "corte, barba 30 e escova". O que não traz número, tempo nem nome só fazia parte do pedido */
function besideWish(clause: string): string {
  const p = plain(clause);
  const m = WANTS.exec(p);
  if (!m) return clause;
  const head = p.slice(0, m.index).trim().replace(/(?:^| )(?:e|eu|ai|entao|quero|queria|pode|por favor)$/, "").trim();
  const tail = p.slice(m.index + m[0].length).replace(new RegExp(`^ (?:(?:de|com|dos|das|do|da) )*(?:(?:os|as|meus|minhas) )*${KINDS}\\b`), "").replace(/^[ ,:]*(?:(?:com|de|e|que tem|tem|assim) )*/, "").trim();
  // "menos pilates e drenagem" diz o que ela não faz
  return [head, tail].map((x) => (counts(x) ? x : x.replace(OUT, " ").trim())).filter((x) => x && (counts(x) || namesWork(x))).join(", ");
}
/** Tira da história a frase que só pede a lista: dela não sai item. `bits`: só o pedaço entre vírgulas, para ver se sobrou uma dúvida */
export function withoutWish(text: string, pack: TradePack | null, bits = false): string {
  if (pack && tapsOf(pack).some((t) => t.services && matches(t, text))) return "";
  if (bits) return text.split(/(?<=[,.!?\n])/).filter((s) => !WANTS.test(plain(s)) || /\d/.test(s)).join("");
  return text.split(/(?<=[.!?\n])(?!\d)/).map((s) => {
    if (!WANTS.test(plain(s))) return s;
    // "monta minha lista, corte de meia hora": o que vem com número é dela; "monta minha lista, sou barbeiro" é só o pedido
    const rest = s.split(/,(?!\d)|;|:(?!\d)/).map(besideWish).map((c) => c.trim().replace(/[.!?]+$/, "")).filter(Boolean).join(", ");
    return counts(rest) || namesWork(plain(rest)) ? `${rest}.\n` : "";
  }).join("");
}

const FILLER = new Set(stems("mais mesmo aqui ainda favor hoje nada disso isso essa esse esta este agora nunca tambem"));
/** Os serviços da profissão, sem os que ela disse que não faz */
export function servicesFor(pack: TradePack, talk: GuideTalk): readonly ServiceSuggestion[] {
  const out = [...toldText(talk).matchAll(OUT)]
    .flatMap((m) => m[1].split(/,| e | nem | ou /))
    .map((x) => stems(x).filter((w) => !FILLER.has(w)))
    .filter((w) => w.length > 0);
  return pack.services.filter((s) => !out.some((w) => w.every((x) => stems(s.name).includes(x))));
}

/** quantos já vêm marcados: cada um pede um preço, e uma lista grande pediria muitos de uma vez */
const MARKED = 3;
export const readyItems = (services: readonly ServiceSuggestion[], where: Where): Made[] =>
  services.map((s, n) => ({ ...itemFrom(s, where), ...(n >= MARKED ? { off: true } : {}) }));

/** O começo da sugestão, na língua da profissão */
export function listText(pack: TradePack, items: readonly Made[]): Pick<GuidePlan, "heard" | "advice"> {
  const priced = items.some((i) => !i.exists && i.asks.length);
  return {
    heard: `Sua lista de ${nounOf(pack)} já tem um começo.`,
    advice: [
      items.some((i) => i.minutes) ? "Já coloquei o tempo que cada um costuma levar." : "Já coloquei o que costuma ter.",
      priced && !pack.careful.quoteOnly ? "Falta só o seu preço." : "O cliente conta o que precisa e você responde.",
      items.some((i) => i.off) && "Marque os outros que você também faz.",
      // por que não há preço, ou o que todo anúncio precisa ter
      (pack.careful.quoteOnly || !pack.careful.noPromo) && pack.careful.note,
    ].filter(Boolean).join(" "),
  };
}

/** Dá para responder na hora, sem gastar a IA: um toque pronto, ou um botão das perguntas da profissão */
export function byRules(talk: GuideTalk, store: GuideStore): boolean {
  // o item do cadastro, sem mais explicação, já vem pronto
  if (!talk.turns.length && carriedItem(talk.story)?.extra === "") return true;
  if (!talk.turns.length) return Boolean(store.pack && tapsOf(PACKS[store.pack]).some((t) => t.services && matches(t, talk.story)));
  if (isLostTap(talk)) return true;
  const pack = craftFor(talk, store);
  const last = talk.turns.at(-1)!;
  if (!pack || !talk.before?.items.length || !last.question.trim()) return false;
  const round = talk.turns.slice(talk.turns.findLastIndex((t) => !t.question.trim()) + 1).filter((t) => t.answer.trim());
  return round.length > 0 && answered(pack, round).length === round.length;
}

/* ------------------------------ os cuidados ------------------------------ */

const PROMO = /\b(?:promoc\w+|descontos?|brindes?|sorte(?:io|ios|ar|ie)|cupo(?:m|ns)|gratis|gratuit[oa]s?|de graca|preco (?:baixo|especial)|mais barat[oa])\b/;
const RESULTS = /\bantes e (?:de |a de |o )?depois\b|\bde antes\b|\bcura(?:r|mos)?\b|\bgaranti\w+|\bmilagr\w+|\bsem dor\b|\bresultados? (?:certo|rapido|incrive|real|reais)\w*|\b(?:casos?|causas?|processos?) (?:ganh\w+|vencid\w+)|\bcausa ganha\b/;
/** O que esta profissão não pode dizer na página. O texto vem sem acento (plain) */
export const refuses = (pack: TradePack | null) => (t: string): boolean => Boolean(pack && ((hidesPrice(pack) && /r\$ ?\d|\d ?reais\b/.test(t)) || boasts(pack, t)));
const boasts = ({ careful }: TradePack, t: string) => Boolean((careful.noPromo && PROMO.test(t)) || (careful.noResults && RESULTS.test(t)));

const hasPrice = ({ fix, asks }: Pick<GuideItem, "fix" | "asks">) => [fix.price, ...(fix.packs ?? []).map((p) => p.price), ...(fix.flavors?.items ?? []).map((i) => i.price), ...asks.map((a) => a.value)].some((v) => v != null);
export const QUOTE_WHY = "O cliente conta o que precisa e você responde com o valor.";
export const quoteFor = <T extends Pick<GuideItem, "fix" | "asks" | "why" | "exists">>(item: T, pack: TradePack | null): T =>
  !pack?.careful.quoteOnly || item.exists || item.fix.mode === "quote" || (hasPrice(item) && !hidesPrice(pack)) ? item : { ...item, fix: { mode: "quote" }, asks: [], why: QUOTE_WHY };

/** "Como faço promoção?": o cuidado da profissão vem antes do passo a passo */
export function withNote(reply: GuideAnswer, talk: GuideTalk, store: GuideStore): GuideAnswer {
  const pack = store.service ? craftFor(talk, store) : null;
  const note = reply.answer && refuses(pack)(plain(talk.turns.at(-1)?.answer || talk.story)) && pack?.careful.note;
  return note ? { ...reply, answer: `${note} ${reply.answer}` } : reply;
}
/** O que é atendimento nesta sugestão. A regra é dele, como no conferente do cadastro: livro, caneca e escova de dente continuam com o preço dela */
export function servedBy(pack: TradePack, talk: GuideTalk, asService: boolean): (i: { name: string; minutes?: number | null; fix: { unit?: string } }) => boolean {
  const sold = asService || hidesPrice(pack) ? soldIn(talk, hidesPrice(pack)) : () => false;
  // "vendo moletom" é produto; "vendo liminar" continua sendo o trabalho do advogado
  // curso e aula gravada são produto pela primeira palavra, qualquer que seja o assunto
  const goods = (name: string) => sold(name) && (LESSON.test(plain(name)) || !(hidesPrice(pack) && LAW.test(plain(name))));
  return (i) => !goods(i.name) && attends(pack, i.name, { minutes: i.minutes, unit: i.fix.unit });
}
const LAW = /\b(?:liminar(?:es)?|acordos?|holdings?|causas?|ac(?:ao|oes)|registros?|marcas?|patentes?|abertura|empresas?|cobrancas?|dividas?|diligencias?|honorarios?|hora tecnica|aliment\w+|divorcios?|inventarios?|partilhas?|testamentos?|contratos?|defesas?|recursos?|parecer(?:es)?|process(?:o|os)|peticao|peticoes|audiencias?|guarda|pens(?:ao|oes)|usucapiao|aposentadorias?|beneficios?|juros|(?:consult|assess|audit)oria|(?:indeniza|retifica|regulariza|notifica|contesta|apela|execu|concilia|media|negocia|separa|ado|interdi|legaliza|homologa|constitui|dissolu|procura|declara|autentica|orienta|representa|recupera|incorpora|contrata)c(?:ao|oes)|(?:rescis|revis)(?:ao|oes))\b/;
const spoken = ({ story, turns }: GuideTalk) => [story, ...turns.filter((t) => tells(t)).map((t) => t.answer)].join("\n");
/** A sugestão pronta, já dentro das regras da profissão */
export function mindful(plan: GuidePlan, pack: TradePack | null, talk: GuideTalk): GuidePlan {
  if (!pack) return plan;
  const { noPromo, noResults } = pack.careful;
  // advogado não mostra caso; na saúde, os trabalhos já mostram só o espaço
  const works = noResults && pack.kind === "other" ? [] : plan.works;
  const steps = plan.steps.filter((s) => !(noPromo && s.id === "deals") && !(noResults && pack.kind === "other" && s.id === "works"));
  const sold = plan.asService ? soldIn(talk) : () => false;
  const served = servedBy(pack, talk, Boolean(plan.asService));
  // só quando a conversa tocou nela: promoção, resultado, ou o preço de um atendimento
  const touched = plan.items.length > 0 && (boasts(pack, plain(spoken(talk))) || (pack.careful.quoteOnly && plan.items.some((i) => !i.exists && hasPrice(i) && served(i))));
  const note = touched ? (pack.careful.note ?? "") : "";
  return {
    ...plan,
    works, steps,
    lead: plan.lead === "works" && !works.length && !steps.some((s) => s.id === "works") ? "items" : plan.lead,
    items: plan.items.map((i) => (served(i) || !hasPrice(i) && !sold(i.name) ? quoteFor(i, pack) : i)),
    advice: note && !plan.advice.includes(note) ? `${plan.advice} ${note}` : plan.advice,
  };
}

/** Dias da volta que a loja escreveu: "o retorno é com 30 dias" */
export function saidReturn(text: string): number | null {
  const m = /\b(?:retornos?|volta[mr]?|voltarem?|manutencao)\b[^.\n\d]{0,30}(\d{2}) dias\b/.exec(readSaid({ story: text, turns: [] }).text);
  return m ? cleanReturnDays(Number(m[1])) : null;
}

/* ------------------------------ o que vai no caso, para a IA ------------------------------ */

export const craftData = (pack: TradePack) => ({
  nome: pack.label,
  // sem o preço do pacote: ele é exemplo, e a IA poderia repetir como se fosse da loja
  costuma_oferecer: pack.services.map((s) => ({ name: s.name, section: s.section, mode: pack.careful.quoteOnly ? "quote" : modeOf(s), ...(s.unit ? { unit: s.unit } : {}), ...(s.durationMin ? { minutes: s.durationMin } : {}), ...(s.returnDays ? { volta_em_dias: s.returnDays } : {}) })),
  perguntas_que_valem: pack.asks.map((a) => a.question),
  cuidados: [
    pack.careful.noPromo && "Não sugira promoção, desconto, cupom, brinde nem sorteio.",
    pack.careful.noResults && "Não prometa resultado nem sugira antes e depois.",
    pack.careful.quoteOnly && "Não sugira nem pergunte preço do atendimento: o jeito é quote. Produto que ela vende, como livro, fica com o preço que ela disse.",
    pack.careful.note,
  ].filter(Boolean),
});
/** Como usar a profissão do caso. Vai junto do caso, e não nas instruções, que são iguais para toda loja */
export const CRAFT_TASK =
  "A profissão está em profissao. Se ela só disse o que faz, ou pediu a lista, monte os itens de costuma_oferecer que servem, com preço em branco. Se ela já contou os itens, fique com os dela. Pergunte uma coisa por vez. Siga os cuidados.";

/* ------------------------------ a abertura da tela ------------------------------ */

/** O que a tela mostra para esta profissão. Montado no servidor: o pacote inteiro não vai para o celular */
export type CraftScreen = { /** exemplo no campo: a pessoa lê, mas ele não vai para a loja */ story: string; taps: { label: string; text: string }[]; /** "também faço terapia de casal" */ change: string | null; /** não mostra resultado: a dúvida de trabalhos dá lugar à de horários */ noResults: boolean };
/** até 29 letras: cabe em uma linha no celular */
const MAX_CHANGE = 29;
/** `agendaOn`: o cliente já marca horário, e a dúvida de como ele marca não serve mais */
export function craftScreen(pack: TradePack, agendaOn = false): CraftScreen {
  const change = pack.services.slice(1).map((s) => `também faço ${lower(s.name)}`).find((t) => t.length <= MAX_CHANGE);
  return { story: pack.story, taps: tapsOf(pack).filter((t) => !agendaOn || t !== HOURS).map(({ label, text }) => ({ label, text })), change: change ?? null, noResults: Boolean(pack.careful.noResults) };
}
