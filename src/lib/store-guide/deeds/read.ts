import { toMinutes } from "@/lib/booking";
import { addDays, dayTitle, weekdayOf } from "@/lib/calendar-grid";
import { money } from "@/lib/format";
import { plain } from "@/lib/item-check/suggest";
import { damerauLevenshtein } from "@/lib/search-text";
import { RETURN_DAYS } from "@/lib/service-product";
import { sectionHref } from "@/lib/store-sections";
import { TENTHS, glueSizes, moneyIn, stem, unshort } from "../said";
import { speller } from "../spell";
import {
  AGENDA_HREF, DEED_KEEP, ITEMS_HREF, MAX_ALL, MAX_DEEDS, PACK_MONTHS, applyDeed, checkDeed, clockText, cutTurns, hhmm, isHe, lineOf, minutesText, nameProblem, openItem, partText, priceText, spanTitle, turnsOf, turnsText, upper, weekdayName, bigJump,
} from "./check";
import type { Deed, DeedAsk, DeedItem, DeedOption, DeedPlace, DeedRead, MonthPack, Turns } from "./types";
import { readClock, readWhen, type Clock, type Span } from "./when";

/* ==========================================================================
   "Muda a consulta para 200 e fecho sexta à tarde": o que a pessoa mandou
   fazer, sem IA. Devolve ordens prontas para conferir, perguntas de um toque
   ou null, quando não é ordem (dúvida, história, reclamação). Na dúvida entre
   ordem e história não faz: pergunta. Regras puras.
   ========================================================================== */

/** acima disto é história, não ordem */
const MAX_ORDER = 400;
const CHOICES = 4;
const MAX_ASKS = 3;

/* ------------------------------ os verbos ------------------------------ */

/** Cada jeito de mandar vira um código em maiúsculas (o texto está todo em minúsculas) */
const CODES: Record<string, string> = {
  CHG: "muda mudar mude altera alterar altere troca trocar troque atualiza atualizar atualize corrige corrigir corrija ajusta ajustar ajuste reajusta reajustar passa passar passe",
  PUT: "coloca colocar coloque poe por ponha bota botar bote deixa deixar deixe",
  UP: "sobe subir suba aumenta aumentar aumente",
  LOW: "abaixa abaixar abaixe baixa baixar baixe diminui diminuir diminua reduz reduzir reduza",
  HID: "esconde esconder esconda oculta ocultar oculte tira tirar tire retira retirar retire remove remover remova desativa desativar desative",
  END: "acabou acabaram acabo cabou esgotou esgotaram esgotado esgotada",
  ERA: "apaga apagar apague exclui excluir exclua deleta deletar delete",
  SHO: "mostra mostrar mostre volta voltar voltou voltaram reativa reativar reative ativa ativar ative chegou chegaram",
  ADD: "cadastra cadastrar cadastre adiciona adicionar adicione acrescenta acrescentar acrescente inclui incluir inclua cria criar crie",
  NAM: "renomeia renomear renomeie",
};
const CODE_OF = new Map(Object.entries(CODES).flatMap(([code, words]) => words.split(" ").map((w) => [w, code] as const)));
/** também são nome de serviço ("troca de tomada") ou palavra solta ("por", "volta em 30 dias") */
const TWO_FACED = new Set(["troca", "volta", "passa", "ajuste", "bota", "por", "baixa", "ativa"]);
const CODE = "(?:CHG|PUT|UP|LOW|HID|END|ERA|SHO|ADD|NAM|SHUT|OPEN|WORK)";

const WEEK_DAY = "(?:domingos?|segundas?|tercas?|quartas?|quintas?|sextas?|sabados?)";
const NOT_MORE = "(?:quero |vou )?(?:mais )?(?:mostra|mostrar|faco|fazer|vendo|vender|ofereco|oferecer|trabalho com|tem|temos)";
const REWRITE: readonly (readonly [RegExp, string])[] = [
  // "meu horário é das 9 às 18": conta como é, sem mandar
  [new RegExp(String.raw`\b(?:(?:[oa]|meu|nosso) )?(?:novo )?(?:horario|expediente)(?: de (?:atendimento|funcionamento|trabalho))?(?: agora)?(?: ?:| =| sera| vai ser| passa a ser| fica| ficou)?(?: agora)?(?= (?:(?:das?|de) )?(?:\d{1,2}(?::\d\d| ?h(?:\d\d|s|oras)?)? (?:as|a|ate|ate as) |${WEEK_DAY}\b|todos os dias\b|todo dia\b))`, "g"), "WORK horario"],
  // "reajusta tudo em 10%" é para cima
  [/\breajust(?:a|ar|e)\b(?=.*\d ?(?:%|por cento\b))/g, "UP"],
  // dia fechado. "ponto": "não atendo às 14h" pode ser só aquela hora; "fecho às 14h" é dali em diante
  [/\bnao quero mais (?:atender|abrir|trabalhar)\b/g, "SHUT mais"],
  [/\bnao (?:tem|vai ter|tera|havera) (?:atendimento|expediente)\b|\b(?:eu )?descanso\b/g, "SHUT"],
  [/\bnao (?:vou |vamos |irei |quero )?(?:poder )?(?:atendo|atende|atender|atenderei|atendemos|abro|abre|abrir|abrirei|abrimos|trabalho|trabalhar|trabalharei|trabalhamos|funciono|funciona|funcionar)\b|\b(?:vou |vamos |irei )?bloque(?:ia|ar|ie)\b/g, "SHUT ponto"],
  [/\b(?:vou |vamos |irei )?(?:fecho|fecha|fechar|feche|fecharei|fechamos)\b/g, "SHUT"],
  [/\b(?:estou|estarei|esta|estara|fica|ficara|vai (?:estar|ficar)|vou (?:estar|ficar)) (?:fechad[oa]|fora|de ferias|de folga)\b/g, "SHUT"],
  [/\b(?:(?:vou|vamos|irei) (?:viajar|tirar ferias|sair de ferias)|viajo|viajando|tiro ferias|(?:minhas )?ferias|recesso)\b/g, "SHUT fora"],
  [/\b(?:folgo|(?:vou |vamos |irei )?(?:folgar|tirar folga)|tiro folga|(?:minha )?folga)\b/g, "SHUT folga"],
  // "sexta só até meio-dia"
  [/\bso (?:(?:vou )?(?:atendo|atender|abro|abrir)\b|(?=(?:ate|de manha|a tarde|a noite)\b))/g, "OPEN "],
  [/\b(?:vou |vamos )?(?:abro|abre|abrir|abra|abrirei|abrimos|funciono|funciona|funcionamos)\b/g, "OPEN"],
  [/\b(?:vou )?(?:atendo|atender|atendemos)\b/g, "WORK"],
  [/\b(?:agenda )?fechad[oa]s?\b/g, "SHUT"],
  // "fecha tudo hoje" é o dia inteiro
  [/\bSHUT tudo\b/g, "SHUT"],
  // "abro às 9 e fecho às 18"
  [/\bOPEN (?:as )?(\d{1,2}(?:(?::| ?h ?)[0-5]\d)?(?: ?h(?:s|oras)?)?)(?: e|,) SHUT (?:as )?(?=\d)/g, "OPEN das $1 as "],
  [/\bfaz(?:er)? (?=[oa]s? .+ (?:por|a) \d)/g, "CHG "],
  // não vende mais; voltou
  [new RegExp(String.raw`\bnao ${NOT_MORE} mais\b|\bnao mais (?:tem|temos|faco|vendo)\b|\bnao quero mais (?:mostrar|vender|fazer|oferecer)\b|\bnao mostrar?\b|\bhoje nao tem\b|\bparei de (?:fazer|vender|oferecer)\b|\bpar(?:a|e) de (?:mostrar|vender|oferecer)\b|\bsom[ea] com\b`, "g"), "HID"],
  [/\b(?:coloca|colocar|bota|poe|traz|tem) (.+?) (?:de volta|de novo|novamente)\b/g, "SHO $1"],
  [/\b(?:coloca|bota|poe|traz) (?:de volta|de novo) /g, "SHO "],
];

const HELLO = /^(?:(?:oi+|ola|oie|bom dia|boa tarde|boa noite|tudo bem|por favor|por gentileza|pfv?|favor|entao|olha|gente|nao(?=,)|sim(?=,)|ok|certo|e ai|muito obrigad[oa]|obrigad[oa]|valeu|errei|desculpa|na verdade|alias|opa)[ ,!]+)+/;
/** pedido educado: com "?", confirma antes */
const POLITE = /^(?:(?:eu )?(?:quero|queria|preciso(?: de)?|gostaria de|vamos|(?:voce )?(?:pode|poderia|consegue)|me ajuda a|ajuda a|(?:da para|tem como) voce|voce)(?: me)? )+(?=(?:a |o )?[a-z]*[A-Z]{2,4}\b)/;
const SOON = /^(?:eu )?(?:vou|irei|vamos) (?=[A-Z]{2,4}\b)/;

const QUESTION = /^(?:e )?(?:como|onde|aonde|quando|qual|quais|quant[oa]s?|por ?que|sera|posso|podemos|consigo|tem (?:como|jeito)|da para|e possivel|o que|cade|alguem|existe|precisa|devo|vale a pena|me (?:explica|ensina)|ensina|explica|duvida|preciso de ajuda|me ajuda(?! a\b))\b|\b(?:saber|sei|aprender|entender|ensina|explica|ajuda com) (?:como|onde|se|quando|quanto)\b/;
const MAYBE = /\b(?:se eu|quando eu|caso eu|acho que|talvez|sera que|pensando em|seria melhor|melhor (?:se|que))\b|\b(?:clientes?|pacientes?|alun[oa]s?|pesso(?:a|as)|mae|pai|mulher|moca|homem)\b.{0,20}\b(?:pediu|pediram|quer|querem|perguntou|falou|disse|reclamou)\b/;
const TROUBLE = /\bnao (?:muda|mudou|mudar?|altera\w*|troca\w*|aparece\w*|salva\w*|carrega\w*|entra|esta|deixa|consig\w+|consegu\w+|da (?:para|certo)|some|sai|atualiza\w*|vai\b)|\b(?:erro|bug\w*|trav(?:ou|ando)|sumiu|sumiram|sozinh[oa])\b|\b(?:mas|so que|porem) (?:ainda|continua|aparece|nao|esta)\b/;
const STORY = /(?<!nao )\b(?:sou|somos|atuo|comecei|comecando|trabalho (?:com|como|ha|em|na|no)|faco|fazemos|vendo|vendemos|WORK (?:em|no|na|por|com|particular|criancas?|adultos?)|tenho (?:um|uma|\d+)|minha loja (?:=|e|vende|faz)|experiencia|formad[oa]|meu nome)\b/;
/** já fez, ou diz que fez: talvez queira que o assistente faça */
const DONE_BY_HER = /\b(?:mudei|alterei|troquei|aumentei|subi|baixei|abaixei|coloquei|reajustei|diminui|reduzi)\b/;
/** de agora em diante: muda, não descreve */
const NOW = /\b(?:agora|passou|passa a|nov[oa] (?:preco|valor|tempo)|vai (?:ser|para|custar|passar|durar)|foi para|\d[\d.,]* para (?:r\$ ?)?\d+|subiu|fica|ficou|ficar|a partir de|de agora em diante|daqui para frente|tem que (?:ser|custar|ficar)|quero que)\b/;
/** "em janeiro", "a partir de amanhã": a ordem vale na hora, então pergunta antes */
const LATER = /\b(?:(?:no |a partir d[aeo] )?(?:mes|semana|ano) que vem|(?:no )?proxim[oa] (?:mes|semana|ano)|(?:em|a partir de|no mes de) (?:janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|20\d\d)|a partir d[aeo] (?:amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo|dia \d+))(?:-feira)?\b/g;
/** assuntos que não são item: o assistente responde sobre eles, mas não mexe */
const ELSEWHERE =
  /\b(?:promoc\w+|cupo\w+|descont\w+|fotos?|imagem|entregas?|fretes?|taxas?|endereco|bairros?|telefone|celular|numero|whats\w*|zap|instagram|facebook|pix|chave|senha|assinatura|conta|e-?mail|logo|capa|cor|cores|cnpj|cpf|documentos?|cartao|pagamentos?|funcionari[oa]s?|motoboys?|pedidos?|site|link|loja|categoria|secao|estoque|agenda|descricao|texto|clientes?|pacientes?|quem|\d+ ?x|parcelad\w+)\b/;
const MY_OWN = /\b(?:meu|minha) (?:plano|conta|senha|chave|nome|numero|telefone|whats\w*|zap|pix|e-?mail|endereco|cadastro|loja)\b/;
/** marca de consulta, não de item: "muda a consulta para sexta" */
const ON_A_DAY = /\b(?:hoje|amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo|semana|\d{1,2}\/\d{1,2}|(?:as|das) \d{1,2})\b/;
/** "café por 15 até domingo": o preço muda agora, e ninguém volta sozinho no domingo */
const FOR_NOW = new RegExp(String.raw`\b(?:(?:so )?hoje|n?es[st]a semana|n?este (?:mes|fim de semana)|(?:so )?ate (?:[oa] )?(?:amanha|${WEEK_DAY}(?:-feira)?|(?:o )?(?:fim|final) d[aeo] (?:semana|mes|ano)|(?:dia )?\d{1,2}\/\d{1,2}|dia \d{1,2}))\b`, "g");
const TO_TIME = /\b(?:tempo|dura\w*|demora\w*|leva)\b/;

/* ------------------------------ arrumar o texto ------------------------------ */

const NUMBER = "(?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzentos|trezentos|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos|mil)";
const RUN = `${NUMBER}(?: (?:e )?${NUMBER})*`;
const UNIT = "(?:reais|minutos?|min|horas?|dias?|semanas?|mes|meses)";
/** "duzentos reais", "para duzentos": o valor é lido por said.ts, o mesmo de sempre */
const digits = (words: string) => String((moneyIn(`${words} reais`)[0] ?? 0) / 100);
const spelled = (t: string) =>
  t
    // "10 por cento" antes dos números por extenso: o "cento" daqui não é 100
    .replace(new RegExp(String.raw`\b(\d{1,3}(?:,\d+)?|${RUN}) por cento\b`, "g"), (_, n: string) => `${/\d/.test(n) ? n : digits(n)}%`)
    .replace(new RegExp(String.raw`(?<=\bhoras? e )(${RUN})\b(?! ${UNIT})`, "g"), (x) => digits(x))
    .replace(new RegExp(String.raw`\b(?<!meia )(${RUN})(?= ${UNIT}\b)`, "g"), (x) => digits(x))
    .replace(new RegExp(String.raw`(?<=\b(?:para|por|=|custa|agora) )(${RUN})(?=$|[ ,.;!?](?!${NUMBER}))`, "g"), (x) => (Number(digits(x)) >= 5 ? digits(x) : x));

/** "seg a sex 8 às 17", "sáb": o dia abreviado. "Ter" e "dom" só ao lado de outro dia, porque também são palavra */
const SHORT_DAYS: readonly (readonly [RegExp, string])[] = [
  [/\bseg\b/g, "segunda"], [/\bqua\b/g, "quarta"], [/\bqui\b/g, "quinta"], [/\bsex\b/g, "sexta"], [/\bsab\b/g, "sabado"],
  [new RegExp(String.raw`\bter(?=(?: (?:a|e|ate)|,|-) ?${WEEK_DAY}\b)|(?<=\b${WEEK_DAY}(?: (?:a|e|ate) |, ?|-))ter\b`, "g"), "terca"],
  [new RegExp(String.raw`(?<=\b${WEEK_DAY}(?: (?:a|e|ate) |, ?|-))dom\b`, "g"), "domingo"],
  [new RegExp(String.raw`\b(${WEEK_DAY})-(?=${WEEK_DAY}\b)`, "g"), "$1 a "],
];
const tidy = (raw: string) =>
  SHORT_DAYS.reduce((t, [re, to]) => t.replace(re, to), spelled(
    plain(unshort(raw.normalize("NFC").replace(/(?<=\d)[ºª°]/g, "")).replace(/(?<=\s)é(?=\s)/giu, "="))
      .replace(/\bp\/ ?/g, "para ")
      .replace(/\bpr[ao]s?\b/g, "para")
      .replace(/\bsao(?= (?:r\$|\d|cem|duzentos))/g, "=")
      .replace(/\b1o(?= de )/g, "1")
      .replace(/\bapartir\b/g, "a partir")
      .replace(/\bon-line\b/g, "online")
      // "200/220" são dois preços; "24/12" é dia
      .replace(/(?<![\d/])(\d{2,4})\/(\d{2,4})(?![\d/a-z]| ?(?:v|volts?)\b)/g, (x, a: string, b: string) => (!/^20\d\d$/.test(b) && (Number(a) > 31 || Number(b) > 12) ? `${a} ou ${b}` : x))
      .replace(/\bnao = (?:mais )?(?:r\$ ?)?\d[\d.]*(?:,\d\d)?,? (?:agora )?=/g, "agora =")
      .replace(/ nem (?=(?:n[ao] )?(?:dia|segunda|terca|quarta|quinta|sexta|sabado|domingo))/g, " e ")
      .replace(/["“”']/g, ""),
  ));
/** "Consulta180 pra 200": faltou o espaço. Nome com número grudado ("B12") fica como está */
const apart = (t: string, items: readonly DeedItem[]) => {
  const own = (x: string) => items.some((i) => plain(i.name).includes(x));
  // "óleo 7.9" é 7,90; "Consulta 2.0" é nome
  return (/\b(?:nome|chama\w*)\b/.test(t) ? t : t.replace(TENTHS, (x, a: string, b: string) => (own(x) ? x : `${a},${b}0`))).replace(/\b([a-z]{4,})(\d{2,5})(?![a-z\d])/g, (x, w: string, n: string) => (own(x) ? x : `${w} ${n}`));
};

/** "«b»" no lugar de um nome com mais de uma palavra: "corte e barba" não é partido ao meio, nem "500 ml" vira valor */
const letters = (n: number) => String(n).replace(/\d/g, (d) => "abcdefghij"[Number(d)]);
function mask(t: string, items: readonly DeedItem[]) {
  const names = [...new Set(items.map((i) => plain(i.name)).filter((n) => /[a-z]/.test(n) && /[ \d]/.test(n)))].sort((a, b) => b.length - a.length);
  const masked = names.reduce((x, n, i) => x.replace(new RegExp(String.raw`(?<![a-z0-9«])${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/(\d) (?=[a-z])/g, "$1 ?")}(?:s|es)?(?![a-z0-9»])`, "g"), `«${letters(i)}»`), t);
  return { masked, open: (s: string) => s.replace(/«([a-j]+)»/g, (_, l: string) => names[Number(l.replace(/[a-j]/g, (c) => String("abcdefghij".indexOf(c))))]) };
}

/** Troca os verbos pelos códigos */
function encode(sentence: string, boots = true): string {
  const t = REWRITE.reduce((x, [re, to]) => x.replace(re, to), sentence);
  const words = t.split(" ");
  // erro de digitação só no verbo que abre a frase: "escode o retorno"
  let head = true;
  return words
    .map((raw, i) => {
      const w = raw.replace(/[^a-z]+$/, "");
      const next = (words[i + 1] ?? "").replace(/[^a-z0-9$«]+$/, "");
      const noun = TWO_FACED.has(w) && (w === "por" ? !head : /^[oa]s?$|^d[aeo]s?$/.test(words[i - 1] ?? "") || /^d[aeo]s?$|^em$|^$/.test(next) || (w === "bota" && (boots || !head) && !/^(?:[oa]s?|uma?|\d.*|r\$.*|no|na|preco|valor|mais|«.*)$/.test(next)));
      let code = noun ? undefined : CODE_OF.get(w);
      if (!code && !noun && head && w.length >= 5 && !DONE_BY_HER.test(w)) code = [...CODE_OF].find(([v]) => v.length >= 5 && !TWO_FACED.has(v) && v[0] === w[0] && damerauLevenshtein(v, w, 1) <= 1)?.[1];
      head &&= /^(?:eu|voce|pode|poderia|consegue|quero|queria|preciso|gostaria|de|me|ajuda|a|vou|irei|vamos|favor|por|ai|e|agora)$/.test(w);
      return code ? raw.replace(w, code) : raw;
    })
    .join(" ");
}

/** Uma ordem por pedaço: corta antes de cada verbo, com até quatro palavras de assunto na frente ("e o retorno muda para 90") */
const SPLIT = new RegExp(String.raw`(?: ?[,;] ?(?:e |depois |tambem )?| (?:e|depois|tambem|e tambem|e depois) )(?!(?:\d{1,2}(?: e |, ?))*\d{1,2} (?:nao )?(?:SHUT|OPEN|WORK)\b)(?=(?:(?:(?!e |ou )[^ ,;]+ ){0,4}?|dias? \d{1,2}(?:(?: e |, ?)\d{1,2})* )(?:nao )?${CODE}\b)`);

/* ------------------------------ de que item ------------------------------ */

const SMALL = /^(?:d?[aeo]s?|n[ao]s?|em|com|um|uma|para|por)$/;
const wordsOf = (t: string) => (glueSizes(t).match(/[a-z0-9]+/g) ?? []).filter((w) => !SMALL.test(w)).map((w) => (w.length > 3 ? stem(w) : w));
const near = (a: string, b: string) => a[0] === b[0] && Math.min(a.length, b.length) >= 4 && !/\d/.test(a + b) && damerauLevenshtein(a, b, a.length >= 8 ? 2 : 1) <= (a.length >= 8 ? 2 : 1);

/** 3 = é o nome; 2 = um pedaço do nome; 1 = o nome e mais alguma coisa; 0 = nenhum */
type Found = { level: 0 | 1 | 2 | 3; items: DeedItem[]; /** o pedaço da frase que falou deste */ said: string };
function findIn(phrase: string, items: readonly DeedItem[], same: (a: string, b: string) => boolean): Found {
  const said = wordsOf(phrase);
  if (!said.length) return { level: 0, items: [], said: phrase };
  const all = items.map((item) => {
    const own = wordsOf(plain(item.name));
    const inName = said.filter((w) => own.some((o) => same(w, o))).length;
    const inSaid = own.filter((o) => said.some((w) => same(w, o))).length;
    const level = !own.length ? 0 : inName === said.length && inSaid === own.length ? 3 : inName === said.length ? 2 : inSaid === own.length ? 1 : 0;
    return { item, level: level as Found["level"] };
  });
  const level = Math.max(0, ...all.map((x) => x.level)) as Found["level"];
  return { level, items: level ? all.filter((x) => x.level === level).map((x) => x.item) : [], said: phrase };
}
function find(phrase: string, items: readonly DeedItem[]): Found {
  const exact = findIn(phrase, items, (a, b) => a === b);
  if (exact.level >= 2) return exact;
  const typo = findIn(phrase, items, (a, b) => a === b || near(a, b));
  return typo.level > exact.level ? typo : exact;
}
/** Um pedaço do nome basta? "Tosa" não é "Banho e tosa". `strict`: precisa ser o começo do nome */
function surely(phrase: string, item: DeedItem, strict: boolean): boolean {
  const name = plain(item.name);
  if (/ (?:e|com|\+) /.test(name) && !/ (?:e|com|\+) /.test(phrase)) return false;
  const [first, own] = [wordsOf(phrase)[0], wordsOf(name)[0]];
  return !strict || first === own || near(first, own);
}
/** "o retorno e a avaliação": um nome só, ou um de cada */
function findAll(phrase: string, items: readonly DeedItem[]): Found[] {
  const whole = find(phrase, items);
  // "a consulta e a online" são dois; "o banho e a tosa" é o item "Banho e tosa"
  if (whole.level >= 2 && (!/ e |,/.test(phrase) || whole.items.some((i) => / e |,/.test(plain(i.name))))) return [whole];
  const pieces = phrase.split(/ e |, ?/).map((p) => p.trim()).filter(Boolean);
  const each = pieces.map((p) => find(p, items));
  return pieces.length > 1 && each.every((f) => f.level >= 2) ? each : [whole];
}

/** palavras que cercam o nome, mas não fazem parte dele */
const AROUND = new Set(
  "o a os as ao aos de do da dos das no na nos nas em para por e = : com um uma que eu meu minha meus minhas preco precos valor valores novo nova tempo duracao custa custar custam custando custe custem fique fiquem quero queria sao tem mim cobro cobrar cobra cobrando dura durar duracao leva levar demora demorar agora ser vai vao passou ficou fica ficar foi subiu desceu item itens servico servicos produto produtos tambem atual so favor ai ja isso esse essa este esta errado errada loja cardapio catalogo lista site app menu vitrine ar volta voltar cliente clientes cada aviso lembrar lembrete mais menos hoje r$ reais mudei alterei troquei aumentei subi baixei abaixei coloquei exatamente certo obrigada obrigado chamado chamada".split(" "),
);
function core(gap: string, extra: ReadonlySet<string> = new Set()): string {
  const words = gap.replace(new RegExp(CODE, "g"), " ").replace(/[,;:!?.|]+/g, " ").split(" ").filter(Boolean);
  const out = (w: string | undefined) => w != null && (AROUND.has(w) || extra.has(w));
  while (out(words[0])) words.shift();
  while (out(words.at(-1))) words.pop();
  return words.join(" ");
}

/* ------------------------------ os valores ------------------------------ */

type Value = { at: number; end: number; kind: "money" | "time" | "days" | "percent"; n: number; /** dito em meses */ months?: number; /** "de 180 para 200": o de antes, como ela lembra */ was?: number; /** "200 ou 220", "200. Não, 210": os outros valores que ela escreveu para a mesma coisa */ or?: Value[] };
const TIME = /\b(\d{1,2})(?: ?(?:horas?|hrs?|hs|h) e | ?h ?)(meia\b|\d{1,2}\b(?! ?(?:reais|dias|mes)))(?: ?min(?:utos?)?\b)?|\b(\d{1,2}) ?(?:horas?|hrs?|hs|h)\b|\bmeia hora\b|\b(\d{1,3}) ?(?:min(?:utos?|s)?)\b/g;
const DAYS = /\b(\d{1,3}) ?(dias?|semanas?|mes|meses)\b/g;
const PERCENT = /\b(\d+(?:,\d+)?) ?(?:%|por cento\b)/g;
const MONEY = /(?<![\d.,:/a-z])(?:r\$ ?)?\d{1,7}(?:\.\d{3})*(?:[.,]\d{1,2})?(?![\d]|[.,:/]\d)(?: ?(?:mil|reais|real|contos?|pilas?)\b(?: e \d{1,2} centavos\b)?)?(?![a-z])(?! ?(?:kg|kilos?|quilos?|gr?|gramas?|ml|l|litros?|cm|mm|m2?|metros?|un|unid\w*|x|vezes|anos?|pessoas?|fatias?|pedacos?|volts?|watts?|btus?)\b)|\bgratis\b|\bde graca\b/g;
/** o que liga dois valores da mesma coisa: "ou", "não", "ou melhor", "digo" */
const OR = /\b(?:ou|nao|ate|melhor|alias|digo|dizer|errei|verdade)\b|[-/]/;
const OR_WORDS = new Set("ou nao ate melhor alias digo dizer quer errei desculpa perdao verdade corrigindo opa ops entao talvez".split(" "));
const linked = (gap: string) => gap === " a " || gap === ", " || (OR.test(gap) && !core(gap.replace(/[-/]/g, " "), OR_WORDS));
/** "5 sessões", "10 consultas": conta o que vem dentro do pacote, e faz parte do nome */
const COUNTED = "(?:sess(?:ao|oes)|consultas|aulas|encontros|visitas|atendimentos|unidades|pecas|fotos|pessoas|lugares|lanches|pizzas|salgad(?:os|inhos)|doces|docinhos|brigadeiros|coxinhas|bolos|cortes|banhos|massagens|marmitas|paginas|posts|videos|treinos)";
function valuesIn(t: string, add = false): Value[] {
  const out: Value[] = [];
  let left = t;
  const take = (re: RegExp, value: (m: RegExpMatchArray) => Omit<Value, "at" | "end"> | null) => {
    for (const m of left.matchAll(re)) {
      const v = value(m);
      if (v) out.push({ ...v, at: m.index, end: m.index + m[0].length });
    }
    left = left.replace(re, (x) => "·".repeat(x.length));
  };
  take(DAYS, (m) => ({ kind: "days", n: Number(m[1]) * (m[2].startsWith("d") ? 1 : m[2].startsWith("s") ? 7 : 30), ...(m[2].startsWith("m") ? { months: Number(m[1]) } : {}) }));
  take(TIME, (m) => ({ kind: "time", n: m[0] === "meia hora" ? 30 : m[4] ? Number(m[4]) : Number(m[1] ?? m[3]) * 60 + (m[2] === "meia" ? 30 : Number(m[2] ?? 0)) }));
  take(PERCENT, (m) => ({ kind: "percent", n: Number(m[1].replace(",", ".")) }));
  take(/(?<!\be )\b(\d{1,2}) centavos\b/g, (m) => ({ kind: "money", n: Number(m[1]) }));
  // "pacote de 4 sessões por 600", "pacote 5 sessões 400": o 4 e o 5 contam sessões e fazem parte do nome
  left = left.replace(new RegExp(String.raw`(?<![\d.,/$]|\$ )\b\d{1,3}(?= ${COUNTED}\b.*\d)`, "g"), (x) => "·".repeat(x.length));
  if (add) left = left.replace(/(?<=\b(?:de|com|pacote|mais) )\d+(?= (?!reais|real|conto|pila|e |com |por |a )[a-z«]{3,}.*\d)/g, (x) => "·".repeat(x.length));
  take(MONEY, (m) => {
    if (/^(?:gratis|de graca)$/.test(m[0])) return { kind: "money", n: 0 };
    const cents = moneyIn(`por ${m[0]}`)[0];
    return cents == null ? null : { kind: "money", n: cents };
  });
  out.sort((a, b) => a.at - b.at);
  const bare = new Set(out.filter((v) => v.kind === "money" && /^\d+$/.test(t.slice(v.at, v.end))));
  const one: Value[] = [];
  for (const v of out) {
    const before = one.at(-1);
    const gap = before ? t.slice(before.end, v.at) : "";
    if (before && linked(gap) && !(before.kind === "money" && /\bde (?:r\$ ?)?$/.test(t.slice(0, before.at)))) {
      // "45 ou 60 minutos", "45 minutos ou 60": o número sozinho é da mesma medida
      if (OR.test(gap) && bare.has(before) && !before.or && (v.kind === "time" || (v.kind === "days" && !v.months))) Object.assign(before, { kind: v.kind, n: (before.n / 100) * (/hora|\dh/.test(t.slice(v.at, v.end)) ? 60 : 1) });
      else if (OR.test(gap) && bare.has(v) && before.kind !== "money" && before.kind !== "percent" && !before.months && v.n <= 48_000) Object.assign(v, { kind: before.kind, n: v.n / 100 });
      if (before.kind === v.kind && !before.months === !v.months && (OR.test(gap) || before.kind === "money")) {
        before.or = [...(before.or ?? []), v];
        before.end = v.end;
        continue;
      }
    }
    one.push(v);
  }
  // número sem "reais": "45 minutos na consulta e 30 no retorno", "a consulta passa a durar 45"
  if (!add)
    one.forEach((v, i) => {
      if (v.kind !== "money" || ![v, ...(v.or ?? [])].every((x) => bare.has(x))) return;
      const [n, before] = [v.n / 100, one[i - 1]];
      const as = (kind: Value["kind"]) => [v, ...(v.or ?? [])].forEach((x) => Object.assign(x, { kind, n: x.n / 100 }));
      if (n <= 90 && (before?.kind === "time" || before?.kind === "days")) as(before.kind);
      else if (!before && one.length === 1 && n >= 10 && n <= 480 && TO_TIME.test(t)) as("time");
    });
  return one;
}
/** Todos, um por um */
const allValues = (t: string) => valuesIn(t).flatMap((v) => [v, ...(v.or ?? [])]);
/** A mesma frase com cada valor no lugar. null = dúvida em mais de um lugar */
function eachValue(values: Value[]): Value[][] | null {
  const at = values.findIndex((v) => v.or);
  if (at < 0) return [values];
  const { or, ...first } = values[at];
  return values.some((v, i) => i !== at && v.or) ? null : [first, ...or!].map((v) => values.map((x, i) => (i === at ? v : x)));
}

/** De quem é cada valor: "a consulta para 200 e o retorno para 90" ou "200 na consulta e 90 no retorno" */
type Pair = { phrase: string; values: Value[]; /** depois do valor ainda veio uma condição: "para 200 para pacientes novos" */ tail?: string };
function pairsOf(t: string, extra: ReadonlySet<string>, add = false): Pair[] {
  let values = valuesIn(t, add);
  // "de 180 para 200": o primeiro é o preço de antes
  const old = (v: Value, i: number) => values[i + 1]?.kind === v.kind && /\bde $|[a-z»] $/.test(t.slice(0, v.at)) && (/\bde $/.test(t.slice(0, v.at)) || t.slice(v.end, values[i + 1].at) === " para ") && /^ (?:para|a|por) $/.test(t.slice(v.end, values[i + 1].at));
  values = values.flatMap((v, i) => (old(v, i) ? [] : [i && old(values[i - 1], i - 1) ? { ...v, was: values[i - 1].n } : v]));
  const gaps = [...values.map((v, i) => core(t.slice(i ? values[i - 1].end : 0, v.at).replace(v.was != null ? /(?:\bde )?\b\d[\d.,]* ?(?=para|a |por)/ : /\bde \d[\d.,]* ?(?=para|a |por)/, ""), extra)), core(t.slice(values.at(-1)?.end ?? 0), extra)];
  if (gaps[0]) {
    const out: Pair[] = [];
    values.forEach((v, i) => (gaps[i] || !out.length ? out.push({ phrase: gaps[i], values: [v] }) : out.at(-1)!.values.push(v)));
    if (out.length && gaps.at(-1)) out.at(-1)!.tail = gaps.at(-1);
    return out;
  }
  const out: Pair[] = [];
  let open: Value[] = [];
  values.forEach((v, i) => {
    open.push(v);
    if (!gaps[i + 1]) return;
    out.push({ phrase: gaps[i + 1], values: open });
    open = [];
  });
  if (open.length) out.push({ phrase: "", values: open });
  return out;
}

/* ------------------------------ juntar tudo ------------------------------ */

const KEEP: DeedOption = { label: DEED_KEEP, deeds: [] };
const ALL_ITEMS: DeedOption = { label: "Ver meus itens", href: ITEMS_HREF };
const PAUSE: DeedOption = { label: "Abrir o Início", href: "/painel" };
const EVERYTHING = /\btud[oa]\b|\btod[oa]s\b(?= (?:(?:em|por|para|mais) )?(?:r\$ ?)?\d|$)|\btod[oa]s? (?:[oa]s )?(?:meus )?(?:itens|produtos|servicos|precos|valores)\b/;
/** o que ainda pode virar pergunta em vez de ordem */
type Mood = "do" | "ask";

class Reader {
  deeds: Deed[] = [];
  asks: DeedAsk[] = [];
  already: string[] = [];
  /** descreveu o que quer sem mandar: uma pergunta só para todas */
  maybe: Deed[] = [];
  why?: string;
  lost = 0;
  /** dinheiro escrito num pedaço que não entendi */
  left: number[] = [];
  /** a loja antes de qualquer ordem desta conversa */
  private first: DeedPlace;
  constructor(public place: DeedPlace, public spell: (name: string) => string, public open: (s: string) => string) {
    this.first = place;
  }

  /** Confere e guarda. A próxima ordem da mesma frase já conta com esta */
  put(deed: Deed, mood: Mood = "do") {
    // na dúvida entre ordem e conversa, a diferença grande também é avisada
    const c = checkDeed(mood === "ask" && deed.kind === "price" && !bigJump(deed.from, deed.to) ? { ...deed, sure: true } : deed, this.place);
    if (c.ok) {
      (mood === "ask" ? this.maybe : this.deeds).push(c.deed);
      if (mood === "do" && deed.kind !== "add") this.place = applyDeed(this.place, c.deed);
    } else if ("ask" in c) this.asks.push(mood === "ask" && this.why && c.ask.why ? { ...c.ask, why: `${c.ask.why} ${this.why}` } : c.ask);
    else if ("already" in c) this.already.push(c.already);
    else this.asks.push({ question: c.problem, options: [deed.kind === "close" || deed.kind === "open" ? { label: "Abrir a agenda", href: AGENDA_HREF } : deed.kind === "hours" ? HOURS : ALL_ITEMS] });
  }

  /** Acha o item e aplica. Dois servem: pergunta qual, sem repetir o que a pessoa escreveu */
  each(phrase: string, make: (i: DeedItem) => Deed[], mood: Mood, { prefer, strict = false, many, moodOf }: { /** a conta em cima do preço confirma antes, mesmo com verbo */ moodOf?: (i: DeedItem) => Mood; prefer?: (i: DeedItem) => boolean; /** só um pedaço do nome não basta: "acabou o chocolate" não é o bolo de chocolate */ strict?: boolean; /** ela escreveu mais de um valor: um botão para cada */ many?: (i: DeedItem) => DeedAsk | null } = {}): boolean {
    const found = findAll(phrase, this.place.items);
    if (found.some((f) => !f.level || (f.level < 2 && ELSEWHERE.test(phrase))) || (mood === "ask" && found.some((f) => f.level < 2))) return false;
    for (const f of found) {
      const fit = prefer ? f.items.filter(prefer) : [];
      const items = fit.length ? fit : f.items;
      if (items.length === 1 && (f.level === 3 || (f.level === 2 && surely(f.said, items[0], strict)))) {
        const ask = many?.(items[0]);
        if (ask) this.asks.push(ask);
        make(items[0]).forEach((d) => this.put(d, moodOf?.(items[0]) ?? mood));
      } else this.which(items, make, items.length === 1 ? `Você quer dizer ${items[0].name}?` : "Qual deles?", many);
    }
    return true;
  }
  which(items: readonly DeedItem[], make: (i: DeedItem) => Deed[], question: string, many?: (i: DeedItem) => DeedAsk | null) {
    const twin = (i: DeedItem) => items.some((o) => o !== i && plain(o.name) === plain(i.name));
    const options = items.flatMap((i): DeedOption[] => {
      const label = twin(i) ? `${i.name} · ${money(i.price)}` : i.name;
      const values = many?.(i)?.options.filter((o) => o.deeds?.length);
      // a pessoa escolheu o item: só a diferença grande ainda é perguntada
      const seen = (d: Deed): Deed => (d.kind === "price" && !i.lock && !bigJump(d.from, d.to) ? { ...d, sure: true } : d);
      return values?.length ? values.map((o) => ({ label: `${label}: ${o.label}`, deeds: o.deeds! })) : [{ label, deeds: make(i).map(seen) }];
    });
    this.asks.push({ question, options: [...options.slice(0, CHOICES), ALL_ITEMS] });
  }
  /** Confirma antes o que já tinha lido: a frase seguinte corrigiu alguma coisa */
  doubt(from: number) {
    for (const d of this.deeds.splice(from)) this.asks.push(sureAsk([d], this.place));
  }
  /** Dois valores para a mesma coisa do mesmo item, em frases diferentes: não escolhe, pergunta */
  private settleTwice() {
    const key = (d: Deed) => ("id" in d ? `${d.kind} ${d.id}` : "");
    /** a pergunta que só confirma uma ordem */
    const single = (a: DeedAsk) => (a.options.length === 2 && a.options[0].deeds?.length === 1 && a.options[1].deeds?.length === 0 ? a.options[0].deeds[0] : null);
    const all = [...this.deeds, ...this.maybe, ...this.asks.flatMap((a) => single(a) ?? [])].filter((d): d is OneValue => "id" in d && d.kind !== "months" && d.kind !== "packs");
    for (const k of new Set(all.map(key))) {
      const same = all.filter((d) => key(d) === k);
      if (new Set(same.map((d) => d.to)).size < 2) continue;
      const mine = (d: Deed | null) => !!d && key(d) === k;
      this.deeds = this.deeds.filter((d) => !mine(d));
      this.maybe = this.maybe.filter((d) => !mine(d));
      this.asks = this.asks.filter((a) => !mine(single(a)));
      const item = this.first.items.find((i) => i.id === same[0].id);
      if (item) this.asks.push(choose(same.sort((a, b) => (typeof a.to === "number" && typeof b.to === "number" ? a.to - b.to : 0)), item));
    }
  }

  done(sentences: number): DeedRead | null {
    this.settleTwice();
    if (this.maybe.length && (this.deeds.length || this.lost < sentences)) this.asks.push(sureAsk(this.maybe, this.place, this.why));
    const { deeds, asks, already } = this;
    if (!deeds.length && !asks.length && !already.length) return null;
    const used = new Set([...deeds, ...asks.flatMap((a) => a.options.flatMap((o) => o.deeds ?? []))].flatMap(centsOf));
    const left = [...new Set(this.left)].filter((n) => n > 0 && !used.has(n)).map((n) => money(n));
    return { deeds: deeds.slice(0, MAX_DEEDS), asks: asks.slice(0, MAX_ASKS).map(withExit), already, missed: this.lost > 0 || deeds.length > MAX_DEEDS || asks.length > MAX_ASKS, ...(left.length ? { left } : {}) };
  }
}
/** O dinheiro que uma ordem usa */
const centsOf = (d: Deed) => (d.kind === "price" ? [d.from, d.to] : d.kind === "add" ? [d.price, ...(d.months ?? []).map((m) => m.price)] : d.kind === "months" || d.kind === "packs" ? d.to.map((m) => m.price) : []);
/** Ordem que troca um valor só do item; o preço por mês troca a lista inteira, e nunca vira escolha entre valores */
type OneValue = Exclude<Extract<Deed, { id: string }>, { kind: "months" | "packs" }>;
/** Um botão para cada valor escrito, a partir do que está na loja agora */
function choose(same: readonly OneValue[], item: DeedItem): DeedAsk {
  const { name } = item;
  const from = { price: item.price, time: item.minutes, return: item.returnDays, name, show: item.on }[same[0].kind];
  const seen = new Set<unknown>();
  const options = same.flatMap((d): DeedOption[] => {
    if (seen.has(d.to)) return [];
    seen.add(d.to);
    const label = d.kind === "price" ? upper(priceText(d.to)) : d.kind === "time" ? (d.to ? minutesText(d.to) : "Sem tempo") : d.kind === "return" ? (d.to ? `${d.to} dias` : "Sem retorno") : d.kind === "name" ? d.to : d.to ? "Mostrar" : "Esconder";
    return [{ label, deeds: d.to === from ? [] : [{ ...d, from, ...(d.kind === "price" ? { sure: true as const } : {}) } as Deed] }];
  });
  const ask = { price: `Qual é o preço de ${name}?`, time: `Quanto dura ${name}?`, return: `Em quantos dias o cliente volta para ${name}?`, name: `Qual é o nome novo de ${name}?`, show: `${name}: mostrar ou esconder?` };
  return { question: ask[same[0].kind], options: [...options, KEEP] };
}
/** Toda pergunta que muda alguma coisa tem por onde sair */
const withExit = (a: DeedAsk): DeedAsk => (a.options.some((o) => o.deeds?.length) && !a.options.some((o) => o.label === DEED_KEEP) ? { ...a, options: [...a.options, KEEP] } : a);
const HOURS: DeedOption = { label: "Abrir os horários", href: sectionHref("horarios") };

/** Uma pergunta só para tudo o que ficou em dúvida: "Consulta: mudar de R$ 180,00 para R$ 200,00?" */
export function sureAsk(deeds: Deed[], place: DeedPlace, why?: string): DeedAsk {
  const [l, ...more] = deeds.map((d) => lineOf(d, place));
  const [d] = deeds;
  const [question, label] = more.length
    ? ["Quer que eu faça agora?", deeds.every((x) => "from" in x) ? "Mudar" : "Fazer"]
    : d.kind === "name" ? [`Mudar o nome de ${l.before} para ${l.after}?`, "Mudar o nome"]
    : d.kind === "show" ? [`${d.to ? "Mostrar" : "Esconder"} ${l.title}?`, d.to ? "Mostrar" : "Esconder"]
    : d.kind === "add" ? [`Colocar ${l.title} por ${l.after}?`, "Colocar na loja"]
    : d.kind === "close" ? [`Fechar ${l.title}${partText(d.start, d.end) && ` ${partText(d.start, d.end)}`}?`, "Fechar"]
    : [`${l.title}: mudar de ${l.before} para ${l.after}?`, "Mudar"];
  const list = more.length ? [l, ...more].map((x) => `${x.title}: ${x.after}`).join(" · ") : "";
  return { question, ...(list || why ? { why: [list, why].filter(Boolean).join(". ") } : {}), options: [{ label, deeds }, KEEP] };
}

/* ------------------------------ item: preço, tempo, retorno ------------------------------ */

const RETURN_WORDS = new Set(["retorno", "retornos", "reavaliar"]);
const steps = (n: number, options: readonly number[]) => [options.filter((x) => x < n).at(-1), options.find((x) => x > n)].filter((x): x is number => x != null);
const QUARTERS = Array.from({ length: 32 }, (_, i) => (i + 1) * 15);

/** "1, 3 e 6 meses por 250, 600 e 1000": lista de durações, que a sugestão sabe ler (months.ts) */
const MONTH_LIST = /\b\d{1,2}(?: mes(?:es)?)?(?:,| e| ou) (?:\d{1,2}(?: mes(?:es)?)?(?:,| e| ou) )*\d{1,2} ?mes(?:es)?\b/;

function valuesPart(r: Reader, part: string, told: string | undefined, mood: Mood): boolean {
  const shows = told === "SHO";
  const code = shows ? undefined : told;
  // o nome do item continua coberto: "Kit 10 lanches" e "Barra 100% cacau" têm número que não é preço
  const said = part.replace(/\ba partir de (?:hoje|agora)\b/g, " ").replace(LATER, " ").replace(/ +/g, " ");
  const text = said.replace(FOR_NOW, " ").replace(/ +/g, " ").trim();
  if (LATER.test(part)) {
    LATER.lastIndex = 0;
    mood = "ask";
    r.why = "Eu mudo na hora, não numa data. Se for para depois, me peça no dia.";
  } else if (text !== said.trim()) {
    mood = "ask";
    r.why = "Vale até você mudar de novo. Eu não volto sozinho.";
  }
  // "muda dia 5 para dia 6" é horário de alguém, não preço
  if (EVERYTHING.test(text) || /\bdia \d/.test(text)) return false;
  const isReturn = /\b(?:retorn\w+|volt\w+|a cada|reavalia\w*)\b/.test(text);
  if (MONTH_LIST.test(text)) return false;
  const pairs = (() => {
    const plainPairs = pairsOf(text, new Set());
    // "30 dias de retorno na consulta": "retorno" diz o que é o número, a não ser que não sobre outro item
    if (!isReturn || !plainPairs.some((p) => p.values.some((v) => v.kind === "days"))) return plainPairs;
    const soft = pairsOf(text.replace(/\bretornos?\b(?: d[aeo]s?\b)?|\bvolt\w+\b|\ba cada\b/g, " ").replace(/ +/g, " "), RETURN_WORDS);
    return soft;
  })().map((p) => ({ ...p, phrase: r.open(p.phrase) }));
  if (!pairs.length) return false;
  if (/\b(?:prazo|encomenda|antecedencia|entrega|validade|garantia|parcelas?)\b/.test(text) || pairs.some((p) => ON_A_DAY.test(p.phrase.replace(/\bhoje\b/, "")) || ELSEWHERE.test(p.tail ?? "") || PER.test(p.tail ?? "") || ON_A_DAY.test(p.tail ?? "")) || /\b(?:as|das) ·?\d/.test(text)) return false;
  // "a consulta e o retorno para 200 e 90": um de cada, na ordem; "a consulta para 200 e 220": um dos dois
  for (const [i, p] of [...pairs.entries()].reverse()) {
    const prices = p.values.filter((v) => v.kind === "money");
    if (prices.length < 2) continue;
    if (prices.length !== p.values.length || !p.phrase || p.tail || prices.some((v) => v.or)) return false;
    const found = findAll(p.phrase, r.place.items);
    if (found.length === prices.length && found.every((f) => f.level >= 2)) {
      mood = "ask";
      pairs.splice(i, 1, ...found.map((f, n) => ({ phrase: f.said, values: [prices[n]] })));
      continue;
    }
    if (found.length > 1 || found[0].level < 2) return false;
    // "7 50" quase sempre é 7,50
    const [a, b] = prices;
    const cents = prices.length === 2 && /^\d{1,3} \d\d$/.test(text.slice(a.at, b.end)) ? [{ ...a, n: a.n + b.n / 100 }] : [];
    const [first, ...or] = [...cents, ...prices];
    pairs[i] = { ...p, values: [{ ...first, or }] };
  }
  if (pairs.some((p) => p.tail)) mood = "ask";
  // "quero 2 bolos de pote" conta bolos, não reais
  if (!code && /^(?:[^\d]*(?:quero|queria|tem|sao|uns|mais) )?\d+ (?!n[ao]s? |reais|para |em )/.test(text)) return false;
  const down = code === "LOW" || code === "HID";
  const relative = (v: Value, at: number, price = 0) => v.kind === "percent" || (v.kind === "money" && (code === "UP" || code === "LOW" || code === "HID") && (/\b(?:em|mais|menos|UP|LOW|HID)(?: r\$)? $/.test(text.slice(0, v.at)) || (at === 0 && code === "HID") || (!/\b(?:para|por|a)(?: r\$)? $/.test(text.slice(0, v.at)) && v.n < (down ? price / 2 : price))));
  // "coloca torta alemã por 80" é item novo; "coloca a torta por 80" fala do que já existe
  const fresh = code === "PUT" && !/\bPUT (?:[oa]s?|r\$|\d)/.test(text);
  for (const { phrase, values } of pairs) {
    const make = (i: DeedItem): { deeds: Deed[]; asks: DeedAsk[]; mood: Mood } => {
      const out = { deeds: [] as Deed[], asks: [] as DeedAsk[], mood };
      values.forEach((v, at) => {
        // "o acompanhamento de 3 meses para 650": 3 meses é a duração, não o retorno
        if (v.months && !isReturn && values.some((x) => x.kind === "money")) return;
        const all = [v, ...(v.or ?? [])];
        if (v.kind === "money" || v.kind === "percent") {
          const prices = all.map((x): Extract<Deed, { kind: "price" }> => {
            const rel = relative(x, at, i.price);
            const change = x.kind === "percent" ? Math.round((i.price * x.n) / 100) : x.n;
            const to = rel ? i.price + (down ? -change : change) : x.n;
            // "sobe para 100" quem já custa 180: um dos dois está errado
            if (rel || (x.was != null && x.was !== i.price) || (code === "UP" && to < i.price) || (code === "LOW" && to > i.price)) out.mood = "ask";
            return { kind: "price", id: i.id, from: i.price, to };
          });
          if (v.or && !i.lock) out.asks.push(choose(prices, i));
          else out.deeds.push(prices[0]);
          return;
        }
        const [list, fits] = v.kind === "time" ? [QUARTERS, (n: number) => n % 15 === 0 || n > 480] : [RETURN_DAYS as readonly number[], (n: number) => (RETURN_DAYS as readonly number[]).includes(n)];
        const deed = (n: number): Extract<Deed, { kind: "time" | "return" }> => (v.kind === "time" ? { kind: "time", id: i.id, from: i.minutes, to: n } : { kind: "return", id: i.id, from: i.returnDays, to: n });
        if (all.length === 1 && fits(v.n)) {
          if (v.kind === "days" && !isReturn) out.mood = "ask";
          out.deeds.push(deed(v.n));
          return;
        }
        const ask = choose([...new Set(all.flatMap((x) => (fits(x.n) ? [x.n] : steps(x.n, list))))].map(deed), i);
        out.asks.push(v.kind === "time" && !all.every((x) => fits(x.n)) ? { ...ask, question: `O tempo é de 15 em 15 minutos. Quanto dura ${i.name}?` } : ask);
      });
      return out;
    };
    const many = (i: DeedItem) => make(i).asks[0] ?? null;
    if (!r.place.serves && values.some((v) => v.kind === "time" || v.kind === "days")) return false;
    if (!phrase) {
      // "muda para 200", sem dizer o quê
      const simple = r.place.items.filter((i) => i.on && !i.lock);
      if (!code || !simple.length || values.some((v) => relative(v, 0))) return false;
      r.which(simple, (i) => make(i).deeds, simple.length === 1 ? `Você quer dizer ${simple[0].name}?` : "De qual item?", many);
      continue;
    }
    // "corte infantil por 30, 40 min": o preço e o tempo do item novo
    const cash = values.filter((v) => v.kind === "money");
    const only = cash.length === 1 && values.every((v) => v.kind === "money" || (fresh && v.kind === "time")) ? cash[0] : null;
    if (only && (fresh || shows)) {
      const found = findAll(phrase, r.place.items);
      const [item] = found[0].items;
      const sole = found.length === 1 && found[0].items.length === 1;
      if (sole && found[0].level === 3 && !item.on && !item.lock && values.length === 1) {
        r.asks.push(showAt(item, [only, ...(only.or ?? [])].map((v) => v.n)));
        continue;
      }
      // "coloca corte infantil 30" numa loja que tem Corte: pode ser outro serviço
      const news = fresh && !ELSEWHERE.test(phrase) && (found.length > 1 || (found[0].level > 0 && found[0].level < 3)) ? newItems(r, phrase, values) : null;
      if (news) {
        const many = found.length > 1;
        const changed = many ? found.flatMap((f) => f.items) : sole ? [item] : [];
        const change = changed.length === 0 ? [ALL_ITEMS] : changed.some((i) => i.lock) ? changed.filter((i) => i.lock).map(openItem) : news.map((n): DeedOption => ({ label: `Mudar ${many ? "os que já tenho" : item.name} para ${priceText(n.price)}`, deeds: changed.map((i) => ({ kind: "price", id: i.id, from: i.price, to: n.price, sure: true })) }));
        r.asks.push({ question: "É um item novo?", options: [...news.map((n): DeedOption => ({ label: `Colocar ${n.name} por ${lineOf(n, r.place).after}`, deeds: [n] })), ...change, KEEP] });
        continue;
      }
    }
    const ok = r.each(phrase, (i) => make(i).deeds, mood, { strict: !code, many, moodOf: (i) => make(i).mood });
    if (ok) continue;
    if (!code || mood === "ask" || ELSEWHERE.test(text) || values.some((v, i) => (v.kind !== "money" && !(fresh && v.kind === "time" && values.length > 1)) || relative(v, i))) return false;
    if (wordsOf(phrase).length > 5) return false;
    const made = newItems(r, phrase, values);
    if (!made) return false;
    // "muda a drenagem para 90" pode ser nome errado
    if (!fresh) r.asks.push({ question: "Não achei esse item na sua loja.", options: [...made.map((d): DeedOption => ({ label: made.length > 1 ? `Colocar novo por ${priceText(d.price)}` : "Colocar como item novo", deeds: [d] })), ALL_ITEMS] });
    else if (made.length > 1) r.asks.push(addOne(r, made));
    else r.put(made[0], mood);
  }
  return true;
}
/** "a, b e c" */
const listed = (names: readonly string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`);
/** até três nomes, e quantos mais */
const few = (items: readonly DeedItem[]) => (items.length > 4 ? `${items.slice(0, 3).map((i) => i.name).join(", ")} e mais ${items.length - 3}` : listed(items.map((i) => i.name)));
/** acima disto é dedo a mais, e não aumento */
const MAX_RAISE = 200;
const ALL_PRICES = /\b(?:(?:[oa]s|meus|os meus) )(?:precos|valores)\b/;

/** o nome do ramo inteiro: numa doceria, "os doces" são tudo o que ela vende */
const TRADE_WORDS: Record<string, RegExp> = { sweets: /^(?:doces?|doceria)$/, food: /^(?:lanches|pratos|comidas?|refeicoes)$/, fashion: /^(?:roupas?|pecas)$/, retail: /^mercadorias?$/, any: /^(?:produtos|itens|servicos|atendimentos)$/ };
/** "os bolos", "as consultas", "os doces": todos os itens com esse nome, os da seção com esse nome, ou a loja toda. null = fala de um item só */
function groupOf(r: Reader, phrase: string, plural: boolean): DeedItem[] | null {
  const said = wordsOf(phrase);
  if (!said.length) return r.place.items;
  if (!plural && !/[a-z]{3,}s$/.test(phrase.split(" ")[0])) return null;
  const own = r.place.items.filter((i) => said.every((w) => wordsOf(plain(i.name)).includes(w)));
  const inSection = r.place.items.filter((i) => i.section && wordsOf(plain(i.section)).join() === said.join());
  const all = r.place.items.filter((i) => own.includes(i) || inSection.includes(i));
  if (all.length) return all.length > 1 ? all : null;
  return TRADE_WORDS.any.test(phrase) || TRADE_WORDS[r.place.trade ?? ""]?.test(phrase) ? r.place.items : null;
}
const PLURAL = /\b(?:UP|LOW|CHG|PUT) (?:tod[oa]s )?(?:[oa]s|meus|minhas) /;

/** "aumenta tudo 10%": nada é feito antes de a pessoa ver o antes e o depois de cada item. null = não é isso */
function allPart(r: Reader, part: string, code: string): boolean | null {
  const text = part.replace(new RegExp(EVERYTHING.source, "g"), " ").replace(ALL_PRICES, " ").replace(/\b(?:na|da) (?:minha )?loja\b/g, " ").replace(/ +/g, " ").trim();
  const down = code === "LOW";
  const [told, but] = text.split(/,? \b(?:menos|exceto|fora|tirando|sem ser) /);
  const values = valuesIn(told);
  const bare = core(values.reduceRight((x, v) => `${x.slice(0, v.at)} ${x.slice(v.end)}`, told.replace(LATER, " ")));
  const pool = groupOf(r, r.open(bare), PLURAL.test(told));
  if (!pool || values.length > 1 || (values[0] && values[0].kind !== "percent" && values[0].kind !== "money")) return null;
  const [v] = values;
  /** "muda tudo para 100": o mesmo preço em todos */
  const same = code === "CHG" || code === "PUT";
  // "aumenta tudo para 50" não diz se é o valor novo ou quanto sobe
  if (same ? !v || v.kind !== "money" || v.or || !v.n || !/\b(?:para|por|a)(?: r\$)? $/.test(told.slice(0, v.at)) : v && /\b(?:para|por)(?: r\$)? $/.test(told.slice(0, v.at))) return null;
  if (v?.kind === "percent" && !down && v.n > MAX_RAISE) {
    r.asks.push({ question: "Aumentar quanto?", why: `${String(v.n).replace(".", ",")}% é muita coisa: um item de R$ 10,00 iria para ${money(Math.round(1000 + v.n * 10))}. Escreva assim: aumenta tudo 10%.`, options: [ALL_ITEMS] });
    return true;
  }
  if (!v || v.or || !v.n || (down && v.kind === "percent" && v.n >= 100)) {
    r.asks.push({ question: `${down ? "Baixar" : "Aumentar"} quanto?`, why: `Escreva um valor só, assim: ${down ? "baixa" : "aumenta"} tudo 10%.`, options: [ALL_ITEMS] });
    return true;
  }
  const found = but ? findAll(core(r.open(but)), r.place.items) : [];
  if (found.some((f) => f.level < 2)) return null;
  const out = new Set(found.flatMap((f) => f.items));
  const to = (i: DeedItem) => same ? v.n : i.price + (down ? -1 : 1) * (v.kind === "percent" ? Math.round((i.price * v.n) / 100) : v.n);
  const rest = pool.filter((i) => !out.has(i));
  const locked = rest.filter((i) => i.lock);
  const free = rest.filter((i) => !i.lock && (i.price === 0 || to(i) <= 0));
  const items = rest.filter((i) => !i.lock && !free.includes(i) && to(i) !== i.price);
  if (!items.length) return null;
  const n = items.length;
  if (n > MAX_ALL) {
    r.asks.push({ question: `São ${n} itens. De uma vez eu mudo até ${MAX_ALL}.`, why: "Mude por partes, na tela de cada item.", options: [ALL_ITEMS] });
    return true;
  }
  const deeds = items.map((i): Deed => ({ kind: "price", id: i.id, from: i.price, to: to(i), sure: true }));
  const later = LATER.test(part);
  LATER.lastIndex = 0;
  const stay = (list: readonly DeedItem[], why = "") => (list.length ? [`${few(list)} ${list.length > 1 ? "ficam como estão" : "fica como está"}.${why}`] : []);
  const why = [
    ...(later ? ["Eu mudo na hora, não numa data. Se for para depois, me peça no dia."] : []),
    ...stay([...out]),
    ...stay(free, down ? ` ${free.length > 1 ? "Eles ficariam" : "Ele ficaria"} sem preço.` : ""),
    ...stay(locked, ` O preço ${locked.length > 1 ? "deles" : "dele"} se muda na tela do item.`),
  ];
  const verb = same ? "Mudar" : down ? "Baixar" : "Aumentar";
  r.asks.push({
    question: same ? `Colocar ${n === 1 ? "1 item" : `todos os ${n} itens`} por ${money(v.n)}?` : `${verb} ${v.kind === "percent" ? `${String(v.n).replace(".", ",")}%` : money(v.n)} em ${n === 1 ? "1 item" : `${n} itens`}?`,
    ...(why.length ? { why: why.join(" ") } : {}),
    lines: items.map((i, at) => ({ ...lineOf(deeds[at], r.place), ...(i.on ? {} : { note: "Está escondido do cliente." }) })),
    options: [{ label: n === 1 ? `${verb} o preço` : `${verb} os ${n} itens`, deeds }, KEEP],
  });
  return true;
}

/** Está cadastrado, mas o cliente não vê */
function showAt(i: DeedItem, prices: number[]): DeedAsk {
  return { question: `${i.name} já está cadastrado, mas escondido.`, options: [...[...new Set(prices)].map((to): DeedOption => ({ label: to === i.price ? "Mostrar" : `Mostrar por ${priceText(to)}`, deeds: [...(to === i.price ? [] : [{ kind: "price" as const, id: i.id, from: i.price, to, sure: true as const }]), { kind: "show", id: i.id, from: false, to: true }] })), KEEP] };
}
/** O item novo com dois valores: um botão para cada */
const addOne = (r: Reader, made: Extract<Deed, { kind: "add" }>[]): DeedAsk => ({ question: `Por quanto eu coloco ${made[0].name}?`, options: [...made.map((d): DeedOption => ({ label: upper(lineOf(d, r.place).after), deeds: [d] })), KEEP] });

/* ------------------------------ item novo ------------------------------ */

/** cobrança que pede mais do que nome e preço: fica com a sugestão de sempre */
const COMPLEX = /\b(?:kg|kilo|quilo|cento|duzia|unidades?|cada|metros?|m2|litros?|tamanhos?|sabor(?:es)?|por pessoa|por hora|por dia|diaria|por mes|ao mes|(?:cada|todo) mes|mensa(?:l|is)|mensalidade|combo|kit|p m g|(?:[ao]|por|cada) (?:fatia|pedaco|copo|bandeja|caixa))\b/;
/** "80 o cento": o preço não é de um */
const PER = /^(?:cento|duzia|kg|kilo|quilo|litro|metro|fatia|pedaco|copo|bandeja|caixa|pacote|pessoa|hora|dia|mes)\b/;
const MONTHLY = { trimestral: 3, semestral: 6, anual: 12 } as const;

function newItem(r: Reader, phrase: string, values: Value[], text = ""): Extract<Deed, { kind: "add" }> | null {
  if (r.place.clothes || COMPLEX.test(phrase)) return null;
  const name = r.spell(phrase);
  if (nameProblem(name, r.place) || !/[a-z]{3}/.test(phrase) || ELSEWHERE.test(phrase)) return null;
  const prices = values.filter((v) => v.kind === "money");
  const packs = values.filter((v) => v.months);
  let months: MonthPack[] | null = null;
  if (packs.length) {
    if (packs.length !== prices.length || packs.some((v) => !PACK_MONTHS.includes(v.months!)) || !r.place.serves) return null;
    months = packs.map((v, i) => ({ months: v.months!, price: prices[i].n })).sort((a, b) => a.months - b.months);
  } else if (prices.length !== 1) return null;
  if (prices.some((p) => p.n === 0) || values.some((v) => v.kind === "percent")) return null;
  // o tempo é de 15 em 15: 40 minutos reserva 45, como na sugestão
  const told = values.find((v) => v.kind === "time")?.n;
  const time = told ? Math.ceil(told / 15) * 15 : null;
  const back = values.find((v) => v.kind === "days" && !v.months)?.n ?? null;
  if ((time != null || back != null) && !r.place.serves) return null;
  if ((time != null && time > 480) || (back != null && !(RETURN_DAYS as readonly number[]).includes(back))) return null;
  return { kind: "add", name, price: Math.min(...prices.map((p) => p.n)), priceType: !months && /\ba partir de(?: r\$)? ?$/.test(text.slice(0, prices[0].at)) ? "FROM" : "FIXED", minutes: time, returnDays: back, months };
}

/** O item novo com cada valor que ela escreveu. null = algum não serve */
function newItems(r: Reader, phrase: string, values: Value[], text = ""): Extract<Deed, { kind: "add" }>[] | null {
  const made = eachValue(values)?.map((v) => newItem(r, phrase, v, text));
  return made?.every((d) => d != null) ? made : null;
}

function addPart(r: Reader, part: string, mood: Mood): boolean {
  const text = part.replace(/^.*?\bADD\b/, "").replace(/\b(trimestral|semestral|anual)\b/g, (x) => `de ${MONTHLY[x as keyof typeof MONTHLY]} meses`);
  // "adiciona cobertura no brownie" é adicional do item, não item novo
  if (MONTH_LIST.test(text) || COMPLEX.test(r.open(text)) || /\b(?:pp?|m|gg?) (?:r\$ ?)?\d/.test(text) || [...text.matchAll(/ n[ao]s? ([^\d,]+)/g)].some((m) => find(core(r.open(m[1])), r.place.items).level >= 2)) return false;
  const pairs = pairsOf(text.replace(/\bretorno (?:em|de)\b|\bvolta em\b/g, " "), new Set(["partir"]), true).map((p) => ({ ...p, phrase: r.open(p.phrase) }));
  // "3 meses 600 e 6 meses 1000": o nome está só no começo
  const made = pairs.map((p) => ({ p, deeds: p.phrase ? newItems(r, p.phrase, p.values, text) : null }));
  if (!made.length || made.some((m) => !m.deeds)) return false;
  for (const { p, deeds } of made) {
    const known = find(p.phrase, r.place.items);
    const old = known.level === 3 ? known.items[0] : null;
    const [deed] = deeds!;
    if (!old) {
      if (deeds!.length > 1) r.asks.push(addOne(r, deeds!));
      else r.put(deed, mood);
    } else if (!old.on && !old.lock && !deed.months) r.asks.push(showAt(old, deeds!.map((d) => d.price)));
    else if (deed.months && old.months && old.on) {
      const to = [...old.months.filter((m) => !deed.months!.some((n) => n.months === m.months)), ...deed.months].sort((a, b) => a.months - b.months);
      if (JSON.stringify(to) === JSON.stringify(old.months)) r.already.push(`${old.name} já está com esses preços.`);
      else {
        const change: Deed = { kind: "months", id: old.id, from: old.months, to };
        r.asks.push({ question: `${old.name} já está na sua loja. Mudar os preços?`, lines: [lineOf(change, r.place)], options: [{ label: "Mudar os preços", deeds: [change] }, KEEP] });
      }
    } else if (deed.months || old.lock) r.asks.push(old.on ? { question: `${old.name} já está na sua loja.`, why: "Mude os preços na tela do item.", options: [openItem(old)] } : { question: `${old.name} já está cadastrado, mas escondido.`, why: "Os preços se mudam na tela do item.", options: [{ label: "Mostrar", deeds: [{ kind: "show", id: old.id, from: false, to: true }] }, openItem(old)] });
    else if (deeds!.length > 1) r.asks.push(choose(deeds!.map((d) => ({ kind: "price", id: old.id, from: old.price, to: d.price })), old));
    else if (old.price === deed.price) r.already.push(`${old.name} já está na loja por ${priceText(old.price)}.`);
    else r.asks.push({ question: `${old.name} já está na sua loja por ${priceText(old.price)}. Mudar para ${priceText(deed.price)}?`, options: [{ label: "Mudar o preço", deeds: [{ kind: "price", id: old.id, from: old.price, to: deed.price, sure: true }] }, KEEP] });
  }
  return true;
}

/* ------------------------------ nome, esconder, mostrar ------------------------------ */

const RENAME: readonly RegExp[] = [
  /\bnome (?:d[aeo]s? )?(.+?) (?:para|por|=) (.+)$/,
  /\bNAM (?:[oa]s? )?(.+?) (?:para|por|como|de) (.+)$/,
  /^(.+?) (?:agora |passa a |vai )?(?:se )?(?:chama|chamar)(?: agora| de)? (.+)$/,
];
function namePart(r: Reader, part: string, mood: Mood): boolean | null {
  const m = RENAME.map((re) => re.exec(part)).find(Boolean);
  if (!m) return null;
  // "para brownie recheado por 12": o nome vai até o preço
  const [, name, cost] = /^(.+?)(?: (?:por|a|e custa|custando) ((?:r\$ ?)?\d[\d.,]*(?: reais)?))?$/.exec(r.open(m[2]).trim())!;
  // "consulta nutricional ou consulta completa": são dois nomes, ela escolhe
  const names = name.split(/,? ou (?:melhor )?/).map((n) => r.spell(n.replace(/^(?:(?:[oa]s?|de|que|=|so) )+/, "").replace(/(?:[ ,.;]+(?:por favor|ta|ok|agora|obrigad[oa]))*[ ,.;]*$/, "")));
  if (names.some((n) => !n || /^\d/.test(n))) return false;
  const [to] = names;
  const price = cost ? valuesIn(cost)[0]?.n : null;
  const many = (i: DeedItem) => (names.length > 1 ? choose(names.map((n) => ({ kind: "name", id: i.id, from: i.name, to: n })), i) : null);
  return r.each(core(r.open(m[1])), (i) => [...(names.length > 1 ? [] : [{ kind: "name" as const, id: i.id, from: i.name, to }]), ...(price != null ? [{ kind: "price" as const, id: i.id, from: i.price, to: price }] : [])], mood, { many });
}

function showPart(r: Reader, part: string, code: string, mood: Mood): boolean {
  const on = code === "SHO";
  // "acabou o brownie, amanhã tem mais"
  const text = r.open(part).replace(/,? (?:mas |que )?(?:(?:amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo|depois|mais tarde) (?:tem|eu faco|faco|chega|SHO)|so (?:amanha|segunda|terca|quarta|quinta|sexta|sabado|domingo))\b.*$/, "");
  // "tudo menos a consulta": quem fica é justo o item que aparece
  if (EVERYTHING.test(text) || /\b(?:menos|exceto|nao|mas)\b/.test(text)) return false;
  if (ON_A_DAY.test(text.replace(/\b(?:por |so )?hoje\b/g, " ")) || (on && /\bme SHO\b/.test(text))) return false;
  // "tira o tempo da consulta": é o tempo que sai, não o item
  const field = on ? null : /\b(?:HID|ERA) (?:[oa]s? )?(?:aviso de )?(tempo|duracao|preco|valor|retorno) d[aeo]s? (.+)$/.exec(text);
  if (field) {
    const own = find(core(field[2]), r.place.items);
    const [only] = own.items;
    if (/^[pv]/.test(field[1])) return false;
    if (own.level >= 2 && own.items.length === 1 && (field[1] !== "retorno" || only.returnDays != null)) {
      r.put(field[1] === "retorno" ? { kind: "return", id: only.id, from: only.returnDays, to: null } : { kind: "time", id: only.id, from: only.minutes, to: null }, mood);
      return true;
    }
    if (field[1] !== "retorno") return false;
  }
  const phrase = core(text.replace(/\bd[oa] (?:loja|cardapio|catalogo|lista|site|app|menu|vitrine|ar)\b/g, " ").replace(/\bpor (?:enquanto|hoje|agora)\b/g, " ").replace(/, (?!e )/g, " e "));
  if (!phrase || (/\d/.test(phrase) && find(phrase, r.place.items).level < 2)) return false;
  return r.each(phrase, (i) => [{ kind: "show", id: i.id, from: i.on, to: on, ...(code === "ERA" ? { erase: true as const } : {}) }], mood, { prefer: (i) => i.on !== on, strict: true });
}

/** "zera o estoque do leite", "coloca 20 no estoque do leite": a quantidade se muda na tela do item */
function stockPart(r: Reader, part: string): boolean {
  const about = /\bestoque (?:d[aeo]s? |para )?(.+)$/.exec(r.open(part)) ?? /^(.+?) .*\bestoque\b/.exec(r.open(part));
  const phrase = core((about?.[1] ?? "").replace(/\b\d+\b/g, " ").replace(/ +/g, " "), new Set(["esta", "sem", "zerado", "zerou", "acabou", "unidades"]));
  const found = phrase ? find(phrase, r.place.items) : null;
  if (!found || found.level < 2) return false;
  const gone = /\b(?:END|zer\w+|sem)\b/.test(part) && !/\bestoque\b.*\b[1-9]\d*\b|\b[1-9]\d* .*\bestoque\b/.test(part);
  for (const i of found.items.slice(0, 2)) {
    r.asks.push(gone && i.on
      ? { question: `${i.name} acabou?`, why: "Escondido, o cliente não vê. A quantidade em estoque se muda na tela do item.", options: [{ label: "Esconder do cliente", deeds: [{ kind: "show", id: i.id, from: true, to: false }] }, openItem(i)] }
      : { question: `O estoque de ${i.name} se muda na tela do item.`, options: [openItem(i)] });
  }
  return true;
}

/** "quanto custa a consulta?": o preço de agora, com o caminho para mudar. null = não é sobre um item dela */
const MY_PRICE = /^(?:e )?(?:quanto (?:que )?(?:custa|esta|=|sai|vale|ficou|fica|(?:eu )?(?:cobro|vendo|estou cobrando))(?: (?:em|n[ao]s?|pel[ao]s?|por))?|(?:qual|quais) (?:= )?(?:[oa]s? )?(?:precos?|valor(?:es)?)(?: atual)?|por quanto (?:eu )?(?:vendo|cobro|faco|estou vendendo|esta)|(?:o )?preco)(?: (?:d?[aeo]s?|n[ao]s?|em))? (.+)$/;
function priceAsk(text: string, place: DeedPlace): DeedAsk | null {
  const m = MY_PRICE.exec(text.replace(/[ ?!.]+$/, "").replace(HELLO, ""));
  if (!m || MY_OWN.test(m[1])) return null;
  const phrase = core(m[1]);
  const found = phrase ? find(phrase, place.items) : null;
  if (!found || found.level < 2) return null;
  const items = found.items.slice(0, CHOICES);
  const told = (i: DeedItem) => `${i.name} está ${lineOf({ kind: "price", id: i.id, from: i.price, to: i.price }, { ...place, items: [i] }).after.replace(/^Sob/, "sob")}${i.on ? "" : ", mas escondido do cliente"}.`;
  return { question: items.map(told).join(" "), options: items.length === 1 ? [{ label: "Mudar o preço", href: openItem(items[0]).href! }] : [ALL_ITEMS] };
}

/* ------------------------------ agenda e horário ------------------------------ */

const oneLabel = (weekday: number, day: string) => `Só ${isHe(weekday) ? "este" : "esta"} ${weekdayName(weekday)}, ${dayTitle(day).replace(/^[^,]+, /, "")}`;
const allLabel = (weekday: number) => `${isHe(weekday) ? "Todo" : "Toda"} ${weekdayName(weekday)}`;
const PERIODS = { manha: [0, 720], tarde: [720, 1080], noite: [1080, 1440] } as const;

/** Os pedaços fechados do dia. `opens`: disse quando abre, e o resto fecha */
function closedIn(clock: Clock, opens: boolean, turns: Turns): [number, number][] {
  if (clock.period) {
    const [start, end] = PERIODS[clock.period];
    // a tarde de quem fecha às 19h vai até as 19h
    const late = clock.period === "tarde" ? turns.map(([a, b]) => [a, b].map((x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3)))).find(([a, b]) => a < 1080 && b > 1080 && b <= 1200)?.[1] : null;
    return opens ? ([[0, start], [end, 1440]] as [number, number][]).filter(([a, b]) => b > a) : [[start, late ?? end]];
  }
  if (clock.turns.length) {
    if (!opens) return clock.turns;
    const sorted = [...clock.turns].sort((a, b) => a[0] - b[0]);
    return [...sorted.map(([a], i): [number, number] => [i ? sorted[i - 1][1] : 0, a]), [sorted.at(-1)![1], 1440] as [number, number]].filter(([a, b]) => b > a);
  }
  // "fecho às 8" numa loja que abre às 8 ou mais tarde é às 20h
  const night = (at: number) => (clock.loose && turns.length && at <= toMinutes(turns[0][0]) ? at + 720 : at);
  if (clock.from != null) return opens ? [[0, clock.from]] : [[night(clock.from), 1440]];
  if (clock.until != null) return opens ? [[night(clock.until), 1440]] : [[0, clock.until]];
  return opens ? [] : [[0, 1440]];
}

const DAY_WORDS = /\b(?:domingos?|segundas?|tercas?|quartas?|quintas?|sextas?|sabados?|fi(?:m|ns|nal|nais) de semana|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\b|\d{1,4}(?:\/\d+)*/g;
const PLAIN_WORDS = /\b(?:SHUT|OPEN|WORK|CHG|PUT|fora|folga|ponto|nada|ninguem|horarios?|funcionamento|atendimentos?|dias?|semana|que vem|proxim[ao]|tod[ao]s?|feiras?|agora|natal|vespera|ano novo|mes|sempre|cedo|n?est[ae]|n?ess[ae]|depois|amanha|ate|entre|viagem|feriado|loja|agenda|exceto|sera|vai|vou|estar)\b/g;
const WEEK_FILL = new Set(["nosso", "nossa", "das", "ate", "almoco", "intervalo", "SHUT"]);
/** "tô doente, fecha tudo hoje": o motivo é dela e não muda o que fazer */
const REASON = /^(?:(?:eu |hoje |amanha )?(?:to|tou|estou|fiquei|acordei|passei) (?!fechad|fora|de f)(?:[a-z]+ ){1,4}?)(?=(?:hoje |amanha |n?[ao]? ?(?:segunda|terca|quarta|quinta|sexta|sabado|domingo) )*(?:SHUT|nao)\b)/;
/** Segunda primeiro, como a semana de quem trabalha */
const WEEK = [1, 2, 3, 4, 5, 6, 0];
/** "de segunda a sexta", "segunda, quarta e sexta" */
function daysText(days: readonly number[]): string {
  if (days.length === 7) return "todos os dias";
  const names = days.map(weekdayName);
  const at = days.map((d) => WEEK.indexOf(d));
  if (days.length > 2 && at.every((n, i) => !i || n === at[i - 1] + 1)) return `de ${names[0]} a ${names.at(-1)}`;
  return listed(names);
}
/** "das 9 às 18", sem dizer os dias. Os que a loja já abre vêm primeiro */
function whichDays(place: DeedPlace, clock: Clock, out: readonly number[] = []): DeedAsk {
  const to = clock.turns.map(([a, b]): [string, string] => [hhmm(a), hhmm(b)]);
  const open = WEEK.filter((d) => turnsOf(place.hours, d).length && !out.includes(d));
  const change = (days: readonly number[]) => days.filter((d) => JSON.stringify(turnsOf(place.hours, d)) !== JSON.stringify(to)).map((d): HoursDeed => ({ kind: "hours", weekday: d, from: turnsOf(place.hours, d), to }));
  const lunch = keepBreak(change(open), `Vale ${daysText(open).replace(/^(?!de |todos)/, "para ")}. Os outros dias ficam como estão.`);
  if (lunch) return { ...lunch, options: [...lunch.options, { ...HOURS, label: "Escolher os dias" }] };
  const lists: [string, readonly number[]][] = out.length ? [[upper(daysText(open)), open]] : [["Nos dias que já abro", open], ...[5, 6, 7].map((n): [string, readonly number[]] => [upper(daysText(WEEK.slice(0, n))), WEEK.slice(0, n)]).filter(([, days]) => days.join() !== open.join())];
  const options = lists.flatMap(([label, days]): DeedOption[] => (change(days).length ? [{ label, deeds: change(days) }] : []));
  return {
    question: "Em quais dias?",
    why: open.length ? `${change(open).length ? `Hoje você abre ${daysText(open)}` : `Você já abre assim ${daysText(open)}`}. Os outros dias ficam como estão.` : "Os dias que faltarem ficam fechados para o cliente.",
    options: [...options.slice(0, CHOICES - 1), { ...HOURS, label: "Escolher os dias" }],
  };
}

type HoursDeed = Extract<Deed, { kind: "hours" }>;
/** O dia tinha intervalo e o horário novo passa por cima: "das 9 às 18" pode ser com almoço. null = nenhum perde o intervalo */
function keepBreak(deeds: readonly HoursDeed[], why?: string): DeedAsk | null {
  const at = toMinutes;
  const gaps = deeds.map((d) => (d.to.length !== 1 ? [] : d.from.slice(1).map(([start], i): [number, number] => [at(d.from[i][1]), at(start)]).filter(([a, b]) => b > a && at(d.to[0][0]) < a && (at(d.to[0][1]) || 1440) > b)));
  const all = [...new Set(gaps.flatMap((g) => g.map(([a, b]) => partText(a, b))))];
  if (!all.length) return null;
  const kept = deeds.map((d, i): Deed => ({ ...d, to: gaps[i].reduce<Turns>((t, [a, b]) => cutTurns(t, a, b), d.to) })).filter((d, i) => JSON.stringify((d as HoursDeed).to) !== JSON.stringify(deeds[i].from));
  return {
    question: all.length === 1 ? `Manter o intervalo ${all[0]}?` : "Manter o intervalo de cada dia?",
    ...(why ? { why } : {}),
    options: [{ label: "Sim, manter", deeds: kept }, { label: "Não, direto", deeds: [...deeds] }],
  };
}
/** "agora abro às 7", "fecho pro almoço das 12 às 13", sem dizer o dia: muda só essa ponta, em cada dia que ela já abre */
function eachDay(place: DeedPlace, clock: Clock, opens: boolean, lunch: boolean): DeedAsk | null {
  const open = WEEK.filter((d) => turnsOf(place.hours, d).length);
  const next = (turns: Turns): Turns | null => {
    if (!opens && clock.turns.length) return clock.turns.reduce((t, [a, b]) => cutTurns(t, a, b), turns);
    const [first, ...rest] = turns;
    if (opens && clock.from != null && !clock.turns.length && clock.from < (toMinutes(first[1]) || 1440)) return [[hhmm(clock.from), first[1]], ...rest];
    // "fecho às 20": só o fim muda
    const last = turns.at(-1)!;
    if (!opens && clock.from != null && clock.from > toMinutes(last[0])) return [...turns.slice(0, -1), [last[0], hhmm(clock.from)]];
    return null;
  };
  const deeds = open.flatMap((d): Deed[] => {
    const from = turnsOf(place.hours, d);
    const to = next(from);
    return to?.length && JSON.stringify(to) !== JSON.stringify(from) ? [{ kind: "hours", weekday: d, from, to }] : [];
  });
  if (!deeds.length) return null;
  const today: DeedOption[] = !opens && !lunch && place.agenda ? [{ label: "Só hoje", deeds: (clock.turns.length ? clock.turns : [[clock.from!, 1440] as [number, number]]).map(([start, end]): Deed => ({ kind: "close", day: place.today, endDay: place.today, start, end })) }] : [];
  return { question: "Em quais dias?", why: `Hoje você abre ${daysText(open)}. O resto do horário fica como está.`, options: [...today, { label: today.length ? "Toda semana" : "Nos dias que já abro", deeds }, { ...HOURS, label: "Escolher os dias" }] };
}

/** "abre exceção na sexta". Aqui não existe abrir um dia só: diz como está e leva ao lugar certo */
const EXCEPTION = /\b(?:OPEN|CHG|PUT|ADD|faz|fazer|faca|tem como OPEN) (?:uma? )?(?:exces?cao|exces?s?ao|escecao)\b/;
function exceptionPart(r: Reader, part: string): boolean {
  const { clock, rest } = readClock(part.replace(EXCEPTION, " "), true);
  const when = readWhen(rest, r.place.today);
  const agenda: DeedOption[] = r.place.agenda ? [{ label: "Abrir a agenda", href: AGENDA_HREF }] : [];
  const day = when?.kind === "dates" ? when.spans[0].day : when?.kind === "week" ? when.day : null;
  if (!day) {
    r.asks.push({ question: "Exceção em qual dia?", why: "Escreva assim: abre exceção no sábado.", options: [...agenda, HOURS] });
    return true;
  }
  const w = weekdayOf(day);
  const turns = turnsOf(r.place.hours, w);
  if (!Object.keys(r.place.hours).length) r.asks.push({ question: "Sua loja ainda não tem horário.", options: [{ ...HOURS, label: "Preencher os horários" }] });
  else if (turns.length) r.asks.push({ question: `${dayTitle(day)}: sua loja já abre das ${turnsText(turns)}.`, ...(agenda.length ? { why: "Se esse dia está fechado na agenda, tire o bloqueio por lá." } : {}), options: [...agenda, HOURS] });
  else {
    // só oferece mudar a semana quando ela disse a hora e mais nada
    const to = clock.turns.map(([a, b]): [string, string] => [hhmm(a), hhmm(b)]);
    const alone = when?.kind === "week" && when.days.length === 1 && !core(rest.replace(DAY_WORDS, " ").replace(PLAIN_WORDS, " "));
    r.asks.push({
      question: `Sua loja fica fechada ${isHe(w) ? "no" : "na"} ${weekdayName(w)}.`,
      why: "Eu não abro um dia só. No horário da semana, vale até você mudar de novo.",
      options: [...(to.length && alone ? [{ label: `${allLabel(w)}, ${clock.turns.map(([a, b]) => partText(a, b)).join(" e ")}`, deeds: [{ kind: "hours" as const, weekday: w, from: turns, to }] }] : []), ...agenda, HOURS],
    });
  }
  return true;
}

function agendaPart(r: Reader, part: string, code: string, mood: Mood): boolean {
  const opens = code !== "SHUT";
  // o motivo é dela, e pode ser de saúde: fica de fora
  const { clock, rest } = readClock(part.replace(REASON, "").replace(/\bmais (?:cedo|tarde)\b/, " ").replace(/,? (?:porque|pois|por causa|por conta|que (?:vou|tenho)|para (?:ir|fazer|cuidar|resolver))\b.*$/, ""), code === "CHG" || code === "WORK");
  const back = /,? (?:e )?(?:so )?volto (?:n[ao] |so )?(.+)$/.exec(rest);
  const when = readWhen(back ? rest.slice(0, back.index) : rest, r.place.today);
  const [away, off] = [/\bfora\b/.test(part), /\bfolga\b/.test(part)];
  // "fecho com o cliente dia 5" é negócio, não agenda
  if (/\bcom\b/.test(rest) || MOVED.test(rest)) return false;
  if (back && !opens) {
    // "volto dia 20": só ela sabe se no dia 20 já atende
    const until = readWhen(back[1], r.place.today);
    const [day, next] = [when, until].map((w) => (w?.kind === "dates" ? w.spans[0].day : w?.kind === "week" && w.days.length === 1 ? w.day : null));
    if (!day || !next || !r.place.agenda) return false;
    const end = next > day ? next : addDays(next, 7);
    if (end <= day) return false;
    const shut = (endDay: string, label: string): DeedOption => ({ label, deeds: [{ kind: "close", day, endDay, start: 0, end: 1440 }] });
    r.asks.push({ question: `${dayTitle(end)}: você já atende nesse dia?`, options: [shut(addDays(end, -1), "Sim, já atendo"), shut(end, "Não, só depois")] });
    return true;
  }
  // "o horário da Joana é das 9 às 10" fala de outra coisa
  // "das 9 às 18 menos quarta": os dias que ela já abre, sem a quarta
  const but = opens && clock.turns.length ? /^(.*?)\b(?:menos|exceto|fora|tirando) (.+)$/.exec(rest) : null;
  const out = but && !readWhen(but[1], r.place.today) && !core(but[1].replace(PLAIN_WORDS, " "), WEEK_FILL) ? readWhen(but[2], r.place.today) : null;
  if (out?.kind === "week") {
    r.asks.push(whichDays(r.place, clock, out.days));
    return true;
  }
  const lunch = /\balmoco\b|\bintervalo\b/.test(rest);
  if (!when && !core(rest.replace(PLAIN_WORDS, " "), WEEK_FILL) && ((!opens && (clock.turns.length > 0 || (clock.at && !/\bponto\b/.test(part))) && !away && !off) || (code === "OPEN" && clock.from != null && clock.at))) {
    const ask = eachDay(r.place, clock, opens, lunch);
    if (ask) r.asks.push(ask);
    else if (!opens && clock.turns.length) r.already.push(`Sua loja já fica fechada ${clock.turns.map(([a, b]) => partText(a, b)).join(" e ")}.`);
    if (ask || (!opens && clock.turns.length)) return true;
  }
  if (!when && clock.turns.length && opens && !core(rest.replace(PLAIN_WORDS, " "), WEEK_FILL)) {
    r.asks.push(whichDays(r.place, clock));
    return true;
  }
  if (!when) {
    if ((away || off) && !opens) r.asks.push({ question: "Quais dias você quer fechar?", options: [{ label: "Escolher os dias", href: AGENDA_HREF }] });
    return (away || off) && !opens;
  }
  // o que sobra diz outra coisa: "não atendo criança na sexta"
  const extra = core(rest.replace(DAY_WORDS, " ").replace(PLAIN_WORDS, " ").replace(/-/g, " "));
  if (extra) return false;
  if (when.kind === "bad") {
    r.asks.push({ question: "Não entendi os dias. Quais você quer fechar?", options: [{ label: "Escolher os dias", href: AGENDA_HREF }] });
    return true;
  }
  if (/\bmais (?:cedo|tarde)\b/.test(part) && !clock.turns.length && clock.from == null && clock.until == null) {
    r.asks.push({ question: `A que horas você quer ${opens ? "abrir" : "fechar"}?`, why: `Escreva assim: hoje ${opens ? "abro às 10h" : "fecho às 16h"}.`, options: [r.place.agenda ? { label: "Escolher a hora", href: AGENDA_HREF } : PAUSE] });
    return true;
  }
  if (opens && !clock.turns.length && clock.from == null && clock.until == null && !clock.period) {
    if (when.kind !== "week" || code !== "OPEN") return false;
    r.asks.push({ question: `Qual é o horário${when.days.length === 1 ? ` de ${weekdayName(when.days[0])}` : ""}?`, why: "Escreva assim: sábado abro das 8 às 12.", options: [HOURS] });
    return true;
  }

  const close = (spans: Span[], turns: Turns): Deed[] =>
    closedIn(clock, opens, turns)
      // fechar antes de abrir não muda nada
      .filter(([a, b]) => !opens || !turns.length || JSON.stringify(cutTurns(turns, a, b)) !== JSON.stringify(turns))
      .flatMap(([start, end]) => spans.map((s): Deed => ({ kind: "close", ...s, start, end })));
  /** Num dia só dá para fechar mais cedo ou abrir mais tarde: abrir fora do horário da semana é outra coisa */
  const beyond = (weekday: number): boolean => {
    const turns = turnsOf(r.place.hours, weekday);
    if (!opens || !clock.turns.length || (turns.length && clock.turns[0][0] >= toMinutes(turns[0][0]) && clock.turns.at(-1)![1] <= (toMinutes(turns.at(-1)![1]) || 1440))) return false;
    r.asks.push({ question: `${upper(weekdayName(weekday))}: ${turns.length ? `sua loja abre das ${turnsText(turns)}` : "sua loja fica fechada"}.`, why: "Para abrir fora disso, mude o horário da semana.", options: [HOURS] });
    return true;
  };
  // "não atendo todos os dias" pode ser "nem todo dia"
  if (!opens && when.kind === "week" && when.days.length === 7 && !clock.turns.length && clock.from == null && clock.until == null && !clock.period) {
    r.asks.push({ question: "Para parar por um tempo, pause os pedidos no Início.", options: [PAUSE] });
    return true;
  }
  // "não atendo às 14h": só aquela hora ou dali em diante?
  if (!opens && clock.at && clock.from != null && clock.from < 1380 && /\bponto\b/.test(part) && r.place.agenda) {
    const from = clock.from;
    const spans = when.kind === "dates" ? when.spans : when.scope === "one" ? when.days.map((d) => span(when.day, when.days[0], d)) : null;
    const shut = (end: number, label: string): DeedOption => ({ label, deeds: spans!.map((s) => ({ kind: "close", ...s, start: from, end })) });
    r.asks.push(spans
      ? { question: `${spanTitle(spans[0].day, spans.at(-1)!.endDay)}: até que horas?`, options: [shut(from + 60, upper(partText(from, from + 60))), shut(1440, `Das ${clockText(from)} em diante`), KEEP] }
      : { question: "Até que horas?", why: `Escreva assim: ${weekdayName(when.kind === "week" ? when.days[0] : 1)} não atendo ${partText(from, from + 60)}.`, options: [{ label: "Abrir a agenda", href: AGENDA_HREF }] });
    return true;
  }
  if (when.kind === "dates") {
    if (!r.place.agenda) r.asks.push({ question: "Para fechar só um dia, pause os pedidos no Início.", why: "Sua loja não usa agenda. A pausa vale na hora e você volta quando quiser.", options: [PAUSE] });
    else if (!beyond(weekdayOf(when.spans[0].day))) close(when.spans, turnsOf(r.place.hours, weekdayOf(when.spans[0].day))).forEach((d) => r.put(d, mood));
    return true;
  }

  const known = Object.keys(r.place.hours).length > 0;
  const weekly = (weekday: number): Extract<Deed, { kind: "hours" }> => {
    const from = turnsOf(r.place.hours, weekday);
    const to = opens && clock.turns.length ? clock.turns.map(([a, b]): [string, string] => [hhmm(a), hhmm(b)]) : closedIn(clock, opens, from).reduce((t, [a, b]) => cutTurns(t, a, b), from);
    return { kind: "hours", weekday, from, to };
  };
  const days = when.days;
  // abrir com começo e fim é o horário da semana; fechar sem dizer qual pergunta
  if (when.scope === "all" || (opens && when.scope === "?" && (when.range || clock.turns.length > 0))) {
    if (!known && (!opens || days.length < 5)) {
      const names = days.map(weekdayName).join(" e ");
      r.asks.push(opens
        ? { question: "Sua loja ainda não tem horário. Abrir só nesses dias?", why: "Os dias que faltarem ficam fechados para o cliente.", options: [{ label: `Só ${names}`, deeds: days.map(weekly) }, { label: "Preencher os horários", href: sectionHref("horarios") }] }
        : { question: "Sua loja ainda não tem horário.", options: [{ label: "Preencher os horários", href: sectionHref("horarios") }] });
      return true;
    }
    const week = days.map(weekly);
    const lunch = opens ? keepBreak(week) : null;
    if (lunch) r.asks.push(lunch);
    else {
      // "quinta das 9 às 12" fecha a tarde de quem abria: diz antes de mudar
      const gone = opens && mood === "ask" ? week.flatMap((d) => {
        const [first, last] = [d.to[0], d.to.at(-1)];
        return first && last && last[1] > first[0] ? d.from.filter(([a]) => a >= last[1]) : [];
      }) : [];
      if (gone.length) r.why = `${toMinutes(gone[0][0]) >= 1080 ? "A noite" : "A tarde"} fica fechada.`;
      week.forEach((d) => r.put(d, mood));
    }
    return true;
  }
  // ninguém viaja toda sexta
  if (when.scope === "one" || (away && !opens)) {
    if (!r.place.agenda) r.asks.push({ question: "Para fechar só um dia, pause os pedidos no Início.", options: [PAUSE] });
    else days.forEach((d) => beyond(d) || close([span(when.day, days[0], d)], turnsOf(r.place.hours, d)).forEach((x) => r.put(x, mood)));
    return true;
  }
  // dia (ou pedaço dele) que já não abre não tem o que perguntar
  const open = days.filter((d) => !known || JSON.stringify(weekly(d).to) !== JSON.stringify(turnsOf(r.place.hours, d)));
  if (!open.length) {
    days.forEach((d) => r.put(weekly(d)));
    return true;
  }
  const one: DeedOption = r.place.agenda
    ? { label: open.length === 1 ? oneLabel(open[0], span(when.day, days[0], open[0]).day) : "Só desta vez", deeds: open.flatMap((d) => close([span(when.day, days[0], d)], turnsOf(r.place.hours, d))) }
    : { label: open.length === 1 ? oneLabel(open[0], span(when.day, days[0], open[0]).day) : "Só desta vez", href: PAUSE.href! };
  r.asks.push({
    question: "Só desta vez ou toda semana?",
    ...(r.place.agenda ? {} : { why: "Para fechar só um dia, pause os pedidos no Início." }),
    options: [one, known ? { label: open.length === 1 ? allLabel(open[0]) : "Toda semana", deeds: open.map(weekly) } : { label: "Preencher os horários", href: sectionHref("horarios") }],
  });
  return true;
}
const span = (first: string, from: number, weekday: number): Span => {
  const day = addDays(first, (weekday - from + 7) % 7);
  return { day, endDay: day };
};

/* ------------------------------ uma frase ------------------------------ */

const DAY_TALK = new RegExp(String.raw`^das? \d{1,2}(?::\d\d| ?h(?:\d\d)?)? (?:as|ate|ate as) \d{1,2}(?::\d\d| ?h(?:\d\d)?)?(?=$| (?:menos|exceto|fora|tirando) )|\b(?:SHUT|OPEN|WORK)\b|\bhorarios? (?:de|do|das?|para|no|na)\b|^(?:agora |CHG |PUT )?(?:n?[ao]s? |n?est[ae] )?${WEEK_DAY}\b.* ?\d{1,2}(?:h|:\d\d)?(?: horas)?(?: (?:as|ate|ao) |-\d)`);

/** "passa o sábado para domingo": trocar um dia pelo outro mexe nos dois, e aqui só se muda um horário */
const MOVED = new RegExp(String.raw`\b${WEEK_DAY}\b.* (?:para|por) (?:[oa] )?${WEEK_DAY}\b`);
const EACH_DAY = new RegExp(String.raw`(?<=\d(?::\d\d)? ?(?:h|hs|horas)?(?: da (?:manha|tarde|noite))?)(?: e|,) (?=(?:(?:n?[oa]s?|de) )?${WEEK_DAY}(?:-feiras?| feiras?)? (?:das?|de|para|=) \d)`);

/** true = entendi; false = não entendi; null = não era ordem (negação, reclamação) */
function readPart(r: Reader, part: string, asked: boolean, story: boolean): boolean | null {
  const polite = part.replace(POLITE, "").replace(SOON, "");
  const soon = SOON.test(part.replace(POLITE, ""));
  const t = polite.trim();
  if (!t) return null;
  const verb = new RegExp(`\\b${CODE}\\b`).exec(t)?.[0];
  const code = verb === "END" ? "HID" : verb;
  if (new RegExp(`\\bnao (?:(?:me|quero|queria|precisa|preciso|vou|pode|e para) )*${CODE}\\b`).test(t) || /\bnao$/.test(t)) return null;
  if (EXCEPTION.test(t)) return exceptionPart(r, t);
  if (DAY_TALK.test(t)) {
    if (story && code !== "SHUT") return false;
    const agenda = code === "SHUT" || code === "OPEN" || code === "WORK" ? code : code ? "CHG" : "WORK";
    // "sábado das 8 às 12 e domingo das 9 às 11": cada dia com a sua hora
    return t.split(EACH_DAY).map((day) => agendaPart(r, day, agenda, asked || agenda === "WORK" ? "ask" : "do")).every(Boolean);
  }
  const whole = EVERYTHING.test(t) || ALL_PRICES.test(t);
  if (code === "UP" || code === "LOW" || (whole && (code === "CHG" || code === "PUT") && !asked)) {
    const all = allPart(r, t, code);
    if (all != null) return all;
  }
  if (MY_OWN.test(t)) return false;
  if (/\bestoque\b/.test(t)) return stockPart(r, t);
  if (/\bnome\b|\bNAM\b|\bchamar?\b/.test(t)) {
    const named = namePart(r, t, asked || soon ? "ask" : "do");
    if (named != null) return named;
  }
  const asking: Mood = asked || soon ? "ask" : "do";
  if (code === "ADD") return addPart(r, t, asking);
  const valued = valuesIn(t).length > 0;
  if (!valued) {
    if (code === "HID" || code === "ERA" || code === "SHO") return showPart(r, t, code, verb === "END" && r.place.serves ? "ask" : asking); // "acabou a consulta" pode ser só o fim do atendimento
    if (code && /\b(?:sob orcamento|sob consulta|a combinar)\b/.test(t)) return r.each(core(r.open(t).replace(/\b(?:sob orcamento|sob consulta|a combinar|como)\b/g, " ")), (i) => (r.asks.push({ question: `O jeito de cobrar de ${i.name} se muda na tela dele.`, options: [openItem(i)] }), []), "do");
    // "muda a consulta para consulta nutricional": só com uma palavra do nome de agora
    const m = code === "CHG" && !ELSEWHERE.test(t) && !ON_A_DAY.test(t) ? /^CHG (?:[oa]s? )?(.+?) (?:para|por) (.+)$/.exec(r.open(t)) : null;
    if (!m) return false;
    const [was, to] = [find(core(m[1]), r.place.items), core(m[2])];
    if (was.level < 2 || was.items.length !== 1 || !wordsOf(to).some((w) => wordsOf(plain(was.items[0].name)).includes(w))) return false;
    r.put({ kind: "name", id: was.items[0].id, from: was.items[0].name, to: r.spell(to) }, "ask");
    return true;
  }
  const now = NOW.test(t);
  const lasting = r.place.serves && !story && /\b(?:dura\w*|leva|demora|volta em|retorno d[aeo] .+ (?:em|=))\b/.test(t);
  if (!code && story && !now) return false;
  const mood: Mood = asked || soon || story && !code || (!code && (DONE_BY_HER.test(t) || !(now || lasting))) ? "ask" : "do";
  return valuesPart(r, t, code, mood);
}

/** "terça e quinta não atendo", "a coxinha e o brownie acabaram": o começo sem verbo nem valor é assunto da mesma ordem */
function partsOf(t: string): string[] {
  const out: string[] = [];
  let topic = "";
  for (const raw of t.split(SPLIT)) {
    const p = `${topic}${raw.replace(/^[ ,;]+|[ ,;]+$/g, "")}`;
    topic = new RegExp(`\\b${CODE}\\b|\\d`).test(p) && !/^(?:n?os? )?dias? \d{1,2}(?:(?: e|,) (?:dia )?\d{1,2})*$/.test(p) ? "" : `${p} e `;
    if (!topic && /[a-zA-Z«]/.test(p)) out.push(p);
  }
  return topic ? [...out, topic.slice(0, -3)] : out;
}

/** Uma frase que não é ordem: pergunta, hipótese, reclamação. `t` já com os códigos */
const talksOnly = (t: string, asked: boolean) => (asked && !POLITE.test(t) && !new RegExp(`^${CODE}\\b`).test(t)) || QUESTION.test(t) || MAYBE.test(t) || TROUBLE.test(t);
/** "Não, 210", "ou melhor, o retorno": corrige a frase de antes */
const FIXES = /^(?:nao,|ou\b|errei|alias|digo|quer dizer|corrigindo|na verdade|desculpa|perdao|ops|opa)/;
type Sentence = { asked: boolean; t: string; /** corrige o que veio antes */ fixes: boolean; /** um valor da frase seguinte veio para cá: não dá para saber de qual item ele é */ mixed?: true };
const sentencesOf = (t: string, boots = true) =>
  t.split(/(?<=[!?])|[;\n]+|\.(?!\d)/).reduce<Sentence[]>((out, raw) => {
    const s = raw.trim();
    const now = { asked: s.endsWith("?"), t: encode(`${s.replace(/[!?]+$/, "")} `.replace(HELLO, "").trim(), boots), fixes: FIXES.test(s) };
    const before = out.at(-1);
    const values = valuesIn(now.t);
    // "a consulta agora é 200. Não, 210", ou o 210 sozinho na linha de baixo: é outro valor para a mesma coisa
    if (before && values.length && !core(values.reduceRight((x, v) => x.slice(0, v.at) + x.slice(v.end), now.t), OR_WORDS) && !DAY_TALK.test(before.t) && valuesIn(before.t).at(-1)?.kind === values[0].kind) {
      before.t = `${before.t.replace(/[ ,;:]+$/, "")} ou ${values.map((v) => now.t.slice(v.at, v.end)).join(" ou ")}`;
      before.mixed = true;
    } else if (/[a-zA-Z«]/.test(now.t) || (before && values.length)) out.push(now);
    return out;
  }, []);

/** "aumenta tudo 5 reais", "amanhã não vou atender", "a consulta estava 180, agora 200": quer mudar a loja, e não conta o que vende.
    `ADD` e `PUT` ficam de fora: "coloca coxinha 6" é item novo */
const WHEN = String.raw`(?:(?:hoje|amanha|depois de amanha|(?:n?[oa] |n?esta |n?este )?(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)(?:-feira)?|(?:no )?dia \d{1,2}|(?:de|a) (?:manha|tarde|noite)|agora|tambem|e|eu|ja)[ ,]+)*`;
const ORDERS = new RegExp(String.raw`^${WHEN}(?:CHG|UP|LOW|HID|NAM|ERA|SHO|SHUT|OPEN)\b|\bSHUT ponto\b`);
const WAS_NOW = /\b(?:estava|era|custava|tava) .*\b(?:agora|hoje|passou|passa)\b/;
/** As frases que mandam mudar a loja, separadas do resto do texto. Só para o que as ordens não leram */
export function splitOrders(raw: string): { orders: string[]; rest: string } {
  const parts = raw.split(/(?<=[!?;\n])|(?<=\.)(?!\d)/);
  const orders = parts.filter((p) => {
    const text = tidy(p).trim();
    const t = encode(text.replace(/[!?.;]+$/, "").replace(HELLO, "").trim()).replace(POLITE, "").replace(SOON, "");
    // "não faço torta" diz o que tirar da lista, e "chegou vestido 89" é item novo
    if (!t || talksOnly(t, text.endsWith("?")) || /^(?:mas |e )?(?:nao (?!vou|atendo|abro|trabalho|funciono|tem)|chegou|chegaram|(?:eu )?volt\w+ (?:em|a cada|depois) )/.test(text)) return false;
    return ORDERS.test(t) || new RegExp(`^${WHEN}${DONE_BY_HER.source}`).test(t) || WAS_NOW.test(t);
  });
  return { orders, rest: parts.filter((p) => !orders.includes(p)).join("").trim() };
}

export const isDayTalk = (raw: string) => /\b(?:SHUT|OPEN|WORK)\b/.test(encode(tidy(raw)));

/** O que a IA pode usar como prova: os valores e as palavras que a pessoa escreveu. null = o texto não manda fazer nada */
export function proofOf(raw: string): { text: string; values: { kind: Value["kind"]; n: number }[]; words: ReadonlySet<string>; /** os verbos de ordem que ela usou: sem o certo, confirma antes */ told: ReadonlySet<string> } | null {
  const text = tidy(raw);
  const live = sentencesOf(text).filter((s) => /[a-zA-Z«]/.test(s.t) && !talksOnly(s.t, s.asked));
  if (!live.length) return null;
  const code = new RegExp(`\\b(?!WORK)${CODE}\\b`, "g");
  return { text, values: allValues(text).map(({ kind, n }) => ({ kind, n })), words: new Set(wordsOf(text)), told: new Set(live.flatMap((s) => (s.asked ? [] : (s.t.match(code) ?? [])))) };
}
/** Confere uma lista de ordens já montada (a da IA) e devolve no mesmo formato da leitura */
export function settle(deeds: readonly Deed[], place: DeedPlace, sure: (d: Deed) => boolean): DeedRead | null {
  const r = new Reader(place, (x) => x, (x) => x);
  deeds.forEach((d) => r.put(d, sure(d) ? "do" : "ask"));
  return r.done(1);
}
export const isNear = (a: string, b: string) => a === b || near(a, b);

/** As ordens do que a pessoa escreveu. null = não é ordem: segue o caminho de sempre (resposta, lista ou sugestão) */
export function readDeeds(raw: string, place: DeedPlace): DeedRead | null {
  if (raw.length > MAX_ORDER || !/\p{L}/u.test(raw)) return null;
  const text = apart(tidy(raw), place.items);
  const mine = priceAsk(text, place);
  if (mine) return { deeds: [], asks: [mine], already: [], missed: false };
  const { masked, open } = mask(text, place.items);
  const boots = place.clothes || place.items.some((i) => /\bbotas?\b/.test(plain(i.name)));
  const r = new Reader(place, speller(raw), open);
  const story = STORY.test(encode(masked));
  let parts = 0;
  /** onde começam as ordens da frase de antes */
  let last = 0;
  let days = false;
  for (const { t, asked, fixes, mixed } of sentencesOf(masked, boots)) {
    if (talksOnly(t, asked)) {
      r.lost++;
      r.left.push(...moneyOf(t));
      continue;
    }
    // a correção pode ser de qualquer ordem de antes: confirma, em vez de escolher
    const before = fixes ? r.deeds.splice(last) : [];
    last = r.deeds.length;
    days = DAY_TALK.test(t) || (days && !/[a-zA-Z«]/.test(t));
    const all = partsOf(t);
    if (!all.length) {
      r.lost++;
      if (!days) r.left.push(...moneyOf(t));
    }
    for (const part of all) {
      parts++;
      if (readPart(r, part, asked, story) !== false) continue;
      r.lost++;
      // "dia 6" e "às 13" não são dinheiro
      if (!days && !/\b(?:SHUT|OPEN|WORK|dias?)\b/.test(part)) r.left.push(...moneyOf(part));
    }
    if (mixed) r.doubt(last);
    before.forEach((d) => r.asks.push(sureAsk([d], r.place)));
  }
  return parts ? r.done(parts) : null;
}
/** Os valores de uma ordem que ninguém entendeu, em centavos, para o aviso dizer quais eram */
export const moneyWritten = (raw: string) => moneyOf(encode(tidy(raw)));
const moneyOf = (t: string) => allValues(t).flatMap((v) => (v.kind === "money" ? [v.n] : []));
