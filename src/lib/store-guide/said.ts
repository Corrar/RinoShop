import { packsIn } from "@/lib/item-check/build";
import { plain } from "@/lib/item-check/suggest";
import { MAX_MONEY_CENTS, centsToInput, parseMoney } from "@/lib/format";
import type { MeasureUnit } from "@/lib/measure";
import type { GuideTalk } from "./types";

/* ==========================================================================
   O que a loja escreveu, em números: preços, quantidades, tempo e prazo, cada
   um com o trecho em que aparece. É a prova que clean.ts e local.ts usam: um
   valor só entra num item se estiver aqui. "12 anos de experiência" e
   "40 minutos" não são preço. Regras puras.
   ========================================================================== */

/** do que é o preço: uma medida, uma quantidade ("o cento" = 100, "cada" = 1), por mês ou por pessoa */
export type Per = MeasureUnit | number | "mes" | "pessoa";
/** `clause`: o trecho do texto, sem acento, com a pergunta quando é resposta. `near`: com vários valores no trecho, só o pedaço logo antes deste */
export type SaidMoney = { cents: number; per?: Per; clause: string; near?: string };
export type SaidNumber = { value: number; clause: string };
export type Said = {
  /** tudo sem acento, com os preços no formato "r$ 12,00" (o que pricesIn e packsIn leem) */
  text: string;
  /** só as respostas e pedidos, sem a história */
  turns: string;
  clauses: string[];
  moneys: SaidMoney[];
  /** número solto no meio da frase ("corte fem 50 masc 30"): pode ser preço, mas sozinho não prova */
  loose: SaidMoney[];
  units: ReadonlySet<number>;
  minutes: SaidNumber[];
  days: SaidNumber[];
  /** "do P ao GG" também diz M e G */
  sizes: readonly string[];
};

/* ------------------------------ números por extenso ------------------------------ */

const WORDS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15,
  dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100,
  duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900, mil: 1000,
};
const W = `(?:${Object.keys(WORDS).join("|")})`;
/** o que se conta em pedaços ou vezes */
export const PIECES = "(?:unidades?|unids?|uns?|und|pecas?|doces|docinhos|salgados|salgadinhos|brigadeiros|beijinhos|coxinhas|esfihas|sessoes|sessao|aulas?|banhos?|lavagens|visitas?|fotos?|escovas?|massagens|cortes|consultas|convites|lembrancinhas)";
const COUNTED = `(?:reais|real|contos?|pilas?|centavos|min\\w*|horas?|dias?|semanas?|mes|meses|anos?|pessoas|sabores|${PIECES})`;
const SPELLED = new RegExp(String.raw`(?<!meio |\d )\b(${W}(?: (?:e )?${W})*)(?= ${COUNTED}\b| (?:a|ate) ${W}(?: (?:e )?${W})* (?:reais|real)\b)`, "g");
const count = (run: string): number => {
  let [total, part] = [0, 0];
  for (const w of run.split(/ (?:e )?/)) {
    if (w === "mil") [total, part] = [total + (part || 1) * 1000, 0];
    else part += WORDS[w];
  }
  return total + part;
};
/** "por seiscentos", no fim do trecho: é preço, mesmo sem "reais". "Por cento" não é */
const SPELLED_PRICE = new RegExp(String.raw`(?<=\b(?:por|custa|cobro) )(${W}(?: (?:e )?${W})*)(?= *(?:$|[,.;\n]))`, "g");
const spelled = (t: string) => t.replace(SPELLED, (run: string) => String(count(run))).replace(SPELLED_PRICE, (run: string) => (run !== "cento" && count(run) >= 20 ? String(count(run)) : run));

/** "5 kg" vira "5kg", nos dois lados de uma comparação de nomes */
export const glueSizes = (name: string): string => name.replace(/(\d) ?(kg|kilos?|quilos?|gr?|gramas?|ml|litros?|lts?|l)(?![\p{L}\d])/giu, (_, n: string, u: string) => `${n}${/^[kq]/i.test(u) ? "kg" : /^g/i.test(u) ? "g" : /^m/i.test(u) ? "ml" : "l"}`);

/* ------------------------------ como se escreve no celular ------------------------------ */

const whole = (words: string) => new RegExp(String.raw`(?<![\p{L}\d])(?:${words})(?![\p{L}\d])`, "giu");
/** abreviação de conversa. Vale com ou sem acento, para a dúvida (doubt.ts) e para a história */
const CHAT: readonly (readonly [RegExp, string])[] = [
  [whole("oq|oque|o q"), "o que"], [whole("q(?! ?\\d)"), "que"], [whole("vcs"), "vocês"], [whole("vc"), "você"], [whole("pq"), "porque"], [whole("dps"), "depois"], [whole("hj"), "hoje"], [whole("agr"), "agora"], [whole("td"), "tudo"], [whole("tds"), "todos"], [whole("kd"), "cadê"], [whole("blz"), "beleza"],
  // "n 38" é número; "n conecta" é não
  [whole("n(?= \\p{L}{2})"), "não"], [whole("t[aá]"), "está"], [whole("t[oô]"), "estou"],
  // "quero cadastra", "vou troca"
  [/(?<=(?<![\p{L}\d])(?:quero|queria|preciso|consigo|posso|vou|(?:tem|teria) como|d[aá] (?:pra|para)) )(cadastra|coloca|troca|muda|tira|apaga|cancela|bota|marca|cobra|deixa|manda|cria|monta|usa)(?![\p{L}\d])/giu, "$1r"],
];
export const unshort = (text: string) => CHAT.reduce((x, [re, to]) => x.replace(re, to), text);

/** "7.9", "7,9": sete e noventa. "5,5 kg" e "1.5 m" são medida */
export const TENTHS = /(?<![\d.,/:a-z-])(\d{1,4})[.,](\d)(?= *(?:$|[;!?\n]|,(?!\d)| (?:reais|e|o|a|cada|por)\b))/g;
/** "por 30, 40 min": o preço e o tempo do mesmo item */
const PRICE_TIME = /(?<=\b(?:por|custa|cobro|=|[a-z]{4,}) (?:r\$ ?)?)(?<!\b(?:leva|dura|demora|entre|sessao|sessoes|aulas?|pacote|minutos) )(\d{1,4}(?:,\d{2})?)(?: reais)?, ?(?=\d{1,3} ?min)/g;
const TYPED: readonly (readonly [RegExp, string])[] = [
  [TENTHS, "$1,$20"], [PRICE_TIME, "$1 reais de "],
  // "x tudo 28 x salada 22": sem o traço, o "x" pareceria conta
  [/\bx (?=(?:tudo|salada|burgue?r|burguer|bacon|egg|ovo|frango|calabresa|file|queijo|coracao|costela|picanha|tropical)\b)/g, "x-"],
  [/\b(?:tb|tbm|tmb|tbem|tambm)\b/g, "tambem"], [/\bp\/ ?(?=[a-z])/g, "para "], [/\bp (?=(?:festas?|casament\w+|aniversari\w+|eventos?|criancas?|empresas?|levar|viagem)\b)/g, "para "],
  [/\bapartir\b/g, "a partir"], [/\ba partir (?=(?:r\$ ?)?\d)/g, "a partir de "], [/\bfasso\b/g, "faco"], [/\bconcert(?=[oa]s?\b|amos\b)/g, "consert"], [/\bemcomend/g, "encomend"], [/\bdusia/g, "duzia"],
  [/\bsento(?= (?:r\$ ?)?\d| de [a-z])|(?<=\b(?:o|por|no|meio) )sento\b/g, "cento"],
  // "30–40 min", com o traço que o celular escreve
  [/(\d) ?[–—] ?(?=\d{1,3} ?(?:min|h))/g, "$1-"],
  [/\bfem\b\.?/g, "feminino"], [/\bmasc\b\.?/g, "masculino"], [/\bpeq\b\.?/g, "pequeno"], [/\b(?:gde|grd)\b\.?/g, "grande"],
];
const typed = (t: string) => TYPED.reduce((x, [re, to]) => x.replace(re, to), t);

/** "marmitex P 18 M 22 G 25": sem isto, "18 M" seriam metros e "22 G", gramas */
const SIZE_RUN = /(?<!\d ?)(?:\b(?:pp|p|m|g|gg|xg) ?[=:-]? ?(?:r\$ ?)?\d{1,4}(?:[.,]\d{2})?(?: ?reais)?(?!\d)(?:,? e |, ?| ?\/ ?| )?){2,}/g;
const SIZE_ONE = /(pp|p|m|gg|g|xg) ?[=:-]? ?(?:r\$ ?)?(\d{1,4}(?:[.,]\d{2})?)(?: ?reais)?/g;
const sizeRuns = (t: string) =>
  t.replace(SIZE_RUN, (run: string) => {
    const all = [...run.matchAll(SIZE_ONE)].map((m) => ({ size: m[1], cents: parseMoney(m[2]) }));
    // só vale em ordem, do menor para o maior ou ao contrário
    const steps = all.slice(1).map((x, i) => Math.sign(LETTERS.indexOf(x.size) - LETTERS.indexOf(all[i].size)));
    if (!all.every((x) => x.cents > 0) || steps.some((d) => d === 0 || d !== steps[0])) return run;
    const tail = /(?:,? e |, ?| ?\/ ?| )$/.exec(run)?.[0] ?? "";
    return `${all.map((x) => `${x.size} r$ ${centsToInput(x.cents)}`).join(", ")}${tail}`;
  });

/** "18 a P, 22 a M e 25 a G", "R$ 40 P, R$ 50 M": o preço veio antes, e a lista vira a mesma de cima. Precisa de um tamanho que não seja medida: "20 m, 30 g" fica como está */
const SIZE_AFTER = String.raw`(?:r\$ ?)?(\d{1,4}(?:[.,]\d{2})?)(?: ?reais)?,? ?(?:(?:e|=|o|a|no|na|pro|(?:para|pra)(?: [oa])?|cada) )?(pp|p|m|gg|g|xg)\b`;
const SIZE_BACK = new RegExp(String.raw`(?<![\w$.,/-]|\$ |\b(?:pp|p|m|gg|g|xg) ?[=:-]? ?)${SIZE_AFTER}(?:(?:,? e |,? ?\n ?|, ?| ?\/ ?| )${SIZE_AFTER})+(?! ?[=:-]? ?(?:r\$ ?)?\d)`, "g");
const sizesBack = (t: string) =>
  t.replace(SIZE_BACK, (run: string) => {
    const all = [...run.matchAll(new RegExp(SIZE_AFTER, "g"))].map((m) => ({ size: m[2], cents: parseMoney(m[1]) }));
    const steps = all.slice(1).map((x, i) => Math.sign(LETTERS.indexOf(x.size) - LETTERS.indexOf(all[i].size)));
    return all.every((x) => x.cents > 0) && all.some((x) => !/^[mg]$/.test(x.size)) && steps.every((d) => d !== 0 && d === steps[0]) ? all.map((x) => `${x.size} r$ ${centsToInput(x.cents)}`).join(", ") : run;
  });

/** "moto cg 160", "biz 125": a cilindrada faz parte do nome da moto. O "_" cola as duas; a tela mostra espaço */
const ENGINE = "(?:100|110|125|150|160|190|200|223|230|250|300|400|450|500|600|650|660|750|800|900|1000|1200)";
const BIKE = new RegExp(String.raw`\b((?:(?:cg|biz|titan|bros|cb|cbx|cbr|crf|xre|xtz|xt|nx|nxr|ybr|pcx|nmax)|(?<=\bmotos?(?: [a-z]+){0,2} )(?:mt|fan|start|pop|twister|fazer|factor|lander|crosser)|(?<=\b(?:cg|biz|titan)(?:[ _]\d+)? (?:e |ou )?)(?:fan|pop))(?: (?:titan|fan|start|factor))?) (${ENGINE})(?![\d.,]*\d| ?(?:reais|real|contos?|pilas?)\b)`, "g");
const bikes = (t: string) => t.replace(BIKE, "$1_$2");

/** "300ml 12 500ml 18", "2kg 140 3kg 200": sem isto, o preço de um some no tamanho do outro */
const MEASURE = String.raw`(?:de )?\d{1,4}(?:,\d)? ?(?:ml|kg|gr?|cm|l|litros?)`;
const MEASURE_RUN = new RegExp(String.raw`(?<![\d.,/-] ?)\b${MEASURE} ?[=:-]? ?(?:r\$ ?)?\d{1,4}(?:[.,]\d{2})?(?: ?reais)?(?: ${MEASURE} ?[=:-]? ?(?:r\$ ?)?\d{1,4}(?:[.,]\d{2})?(?: ?reais)?(?![\d.,]*\d| ?(?:ml|kg|gr?|cm|l|litros?)\b))+`, "g");
const MEASURE_ONE = new RegExp(String.raw`(${MEASURE}) ?[=:-]? ?(?:r\$ ?)?(\d{1,4}(?:[.,]\d{2})?)(?: ?reais)?(?= |$)`, "g");
const measureRuns = (t: string) =>
  t.replace(MEASURE_RUN, (run: string) => {
    const all = [...run.matchAll(MEASURE_ONE)].map((m) => ({ size: m[1], cents: parseMoney(m[2]) }));
    return all.length > 1 && all.every((x) => x.cents > 0) ? all.map((x) => `${x.size} r$ ${centsToInput(x.cents)}`).join(", ") : run;
  });

/** "1, 3 e 6 meses" são três durações: sem isto, o "1" viraria R$ 1,00 */
const MONTH_LIST = /(?<![\d.,$/-] ?)\b\d{1,2}(?:(?:, ?| e | ou |\/)\d{1,2})+ ?mes(?:es)?\b/g;
const monthLists = (t: string) =>
  t.replace(MONTH_LIST, (run: string) => {
    const all = run.match(/\d+/g)!.map(Number);
    if (!all.every((n, i) => n >= 1 && n <= 24 && (!i || n > all[i - 1]))) return run;
    let n = 0;
    return run.replace(/ ?mes(?:es)?$/, "").replace(/\d+/g, (d) => `${d} ${all[n++] === 1 ? "mes" : "meses"}`);
  });

/* ------------------------------ preços ------------------------------ */

const AMOUNT = /(?<![a-z0-9.,/:_-])(r\$ ?)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d{1,7}(?:[.,]\d{1,2})?)(?!\d)( ?mil\b)?( ?centavos\b| ?(?:reais|real|contos?|pilas?)\b(?: e (\d{1,2}) centavos\b)?)?/g;
/** depois de um número solto, só isto deixa ele ser preço: "12 a fatia", "35 e barba", fim da frase */
const AFTER_OK = /^(?:$|\s*[,;!?)\n]|\s*\.(?!\d)|\s*:(?!\d)|\s*\/ ?(?:kg|kilo|quilo|m2|m\b|metro|hora|h\b|dia|litro|un)| (?:o|a|os|as|cada|por|e|ou|no|na|pra|para|com|mas|cento|meio cento|duzia|a cada|pelo|pela|leva|levam|demora|demoram|dura|duram|sai|levo|busco|entrego|faco|aceito|so|somente|apenas|precisa|sob encomenda|por encomenda|em promocao|agora(?= *(?:$|[,.;\n]))|hoje|n?es[st]a semana|ate (?:domingo|segunda|terca|quarta|quinta|sexta|sabado|amanha|hoje|dia \d|o fim|o final))\b)/;
/** "violão 70 de 45 minutos", "inglês 80 45 minutos", "corte 40 em meia hora": o tempo vem depois, e o número de antes é o preço */
const TIME_NEXT = /^(?:,? ?[-|/(])? ?(?:(?:de|em|com|dura|leva) )?(?:(?:\d{1,3} ?(?:a |ate |ou |[-/] ?|(?=\d))?)?\d{1,3} ?min\w*|(?:\d{1,2} ?(?:a |ate |ou |[-/]) ?)?\d{1,2} ?h(?:rs?|s|oras?)?(?: ?\d{2})?|meia hora)\b/;
/** "30-40 min", "60/90 minutos", "45 60 min", "10-19h": dois números com a unidade só no fim, o primeiro menor e perto do segundo. Com traço ou barra é faixa de tempo ou horário */
const SPAN = /^( ?[-/] ?| )(\d{1,3}) ?(?:(min)\w*|h(?:rs?|s|oras?)?(?: ?\d{2})?)\b/;
/** o preço logo depois do tempo: "30-40 min 45 reais", "40/50 min, R$ 45" */
const PRICE_NEXT = /^[ ,:=-]*(?:(?:por|a|custa|sai|de) )?(?:r\$ ?\d|\d[\d.,]* ?(?:reais|real|contos?|pilas?)\b)/;
/** "maybe": só espaço entre os dois ("barba 25 30min"). Pode ser preço e tempo, e quem diz é a loja */
function spanOf(n: number, before: string, after: string): "time" | "maybe" | null {
  const m = SPAN.exec(after);
  if (!m) return null;
  if (PRICE_NEXT.test(after.slice(m[0].length))) return "time";
  const last = Number(m[2]);
  // "por 40 45 min", "a partir de 40 45 minutos": ela disse que o primeiro é o preço
  if (m[1] === " " && /\b(?:por|custa|cobro|sai|valor|preco|partir de)\s*:?\s*$/.test(before)) return null;
  if (n >= last || last > (m[3] ? n * 2 : 24)) return null;
  return m[1] === " " && m[3] && !TIME_BEFORE.test(before) ? "maybe" : "time";
}
/** "meu horário é 10 às 18". "12 a unidade, as 3 por 30" é preço */
function toHour(n: number, after: string): boolean {
  const m = /^ as (\d{1,2})(?:h|(?!\d|,\d))(?! ?(?:por|reais|sai\w*|unid\w*)\b)/.exec(after);
  return Boolean(m) && n < Number(m![1]) && Number(m![1]) <= 24;
}
/** "leva de 30 40 minutos", "pacote 4 de 1 hora": aí o número conta outra coisa. "A partir de 150 de 2 horas" é o preço */
const TIME_BEFORE = /\b(?:leva\w*|demora\w*|dura\w*|(?<!\bpartir )de|em|uns|umas|das|as|pacotes?|kits?|combos?|turmas?)\s*$/;
const SIZE_UNIT = /^ ?(?:kg|kilos?|quilos?|g|gr|gramas|m2?|metros?|cm|mm|l|litros?|ml|h|hs|horas?|min\w*)\b/;
/** antes de um número solto, isto diz que ele conta outra coisa */
const BEFORE_NOT = /\b(?:(?:kits?|pacotes?|caixas?|combos?|bandejas?) (?:com|de)|(?:rua|avenida|av|travessa|rodovia)(?: [a-z.]+){0,5}|tenho|temos|ha|faz|desde|idade|com|tamanhos?|tam|numeros?|n|numeracao|aro|casa|sala|lote|quadra|km|das|as|os|ate|dia|dias|entre|anos?|whats\w*|zap|tel(?:efone)?s?|fone|(?<!\bd[eo] )cel\w*|cep|cpf|cnpj|em|mais de|cerca de|quase|umas?|uns|atendo|somos|do|ao|x|maior de)\s*:?\s*$/;

/** "sessão 150, 4 sessões 500": o número cai, então não é "25, 50 e 100 unidades" */
const drops = (n: number, after: string) => Number(/^, ?(\d+)/.exec(after)?.[1] ?? Infinity) < n;
function readMoney(t: string): string {
  let out = "";
  let last = 0;
  for (const m of t.matchAll(AMOUNT)) {
    const [whole, sign, digits, thousand, word, coins] = m;
    const [before, after] = [t.slice(0, m.index), t.slice(m.index + whole.length)];
    if (/^ ?%| ?por cento de desconto/.test(after)) continue;
    const said = Boolean(sign || word);
    if (!said) {
      const written = /[.,]\d{2}$/.test(digits);
      // "pão francês 18,90 kg" é preço; "2,50 kg" é peso
      const byKilo = written && parseMoney(digits) >= 500 && /^ ?(?:kg|kilo|quilo)\b/.test(after);
      if ((SIZE_UNIT.test(after) && !byKilo) || /^[a-zºª°]/.test(after) || (!written && /[.,]\d$/.test(digits))) continue;
      if (!written) {
        const n = parseMoney(digits) / 100;
        const asks = /\b(?:por|custa|cobro|sai|valor|preco|reais)\s*:?\s*$/.test(before);
        // "25, 50 e 100 unidades", "30 a 40 minutos": quem diz o que é vem no fim da lista
        const rest = after.replace(/^(?: ?(?:a|ate|e|ou|x) ?\d[\d.,]*)+/, "");
        const list = after.replace(/^(?:(?:, ?| ?(?:a|ate|e|ou) ?)\d[\d.,]*)+/, "");
        // o que ficou em dúvida é lido em looseIn, para a loja confirmar
        if (spanOf(n, before, after) || toHour(n, after)) continue;
        const timed = n >= 10 && TIME_NEXT.test(after) && !TIME_BEFORE.test(before);
        if ((!timed && (!AFTER_OK.test(rest) || !AFTER_OK.test(after))) || (list !== after && !drops(n, after) && new RegExp(`^ ?${PIECES}\\b`).test(list))) continue;
        if (BEFORE_NOT.test(before) || /^ por (?:cento\b(?! (?:de|do|da)\b)|(?:r\$ ?)?\d)/.test(after) || (/\($/.test(before) && /^\)/.test(after)) || /^\)? ?\d{4,}/.test(after)) continue;
        // "desde 1998", "em 2010"
        if (!asks && n >= 1900 && n <= 2100) continue;
        if (digits.replace(/\D/g, "").length > 5) continue;
      }
    }
    const base = parseMoney(digits);
    const cents = /^ ?centavos/.test(word ?? "") ? Math.round(base / 100) : base * (thousand ? 1000 : 1) + Number(coins ?? 0);
    if (!(cents > 0) || cents > MAX_MONEY_CENTS) continue;
    out += `${t.slice(last, m.index)}r$ ${centsToInput(cents)}`;
    last = m.index + whole.length;
  }
  return out + t.slice(last);
}

const GROUP = "(?:(?:o|a|por|cada|no|na) )?(?:meio cento|cento|meia duzia|duzia|unidade)";
const CASH = String.raw`(?:(?:por|a|=|:|sai) ?)?r\$ \d+,\d{2}`;
/** "2,50 o cento 200": há outro valor depois de "o cento", então ele é o do cento, e o de antes é o da unidade */
const ONE_THEN = new RegExp(String.raw`(r\$ \d+,\d{2})((?: ${GROUP}:? ${CASH})+)(?! ?${GROUP})`, "g");
/** "o cento 200 a unidade 2,50": cada valor vem depois do nome dele */
const NAMED = new RegExp(String.raw`(?<!r\$ \d+,\d{2} )\b(${GROUP}:? ${CASH}) (?=${GROUP}:? r\$)`, "g");
/** "2,50 cada e 200 o cento": ao lado do preço de outra quantidade, "cada" é a unidade */
const SIDE = String.raw`(?:o |por |a )?(?:meio cento|cento|meia duzia|duzia)\b`;
const EACH = [new RegExp(String.raw`(r\$ \d+,\d{2}) cada(?: um[a]?)?(?=,? ?(?:e |, )?r\$ \d+,\d{2} ${SIDE})`, "g"), new RegExp(String.raw`(?<=r\$ \d+,\d{2} ${SIDE},? ?(?:e )?)(r\$ \d+,\d{2}) cada(?: um[a]?)?\b(?! [a-z])`, "g")];
const groups = (all: string) => pairs(EACH.reduce((t, re) => t.replace(re, "$1 a unidade"), all));
const pairs = (t: string) => t.replace(ONE_THEN, (_, one: string, rest: string) => `${one}${rest.replace(new RegExp(` (${GROUP}:? ${CASH})`, "g"), ", $1")}`).replace(NAMED, "$1, ");

/** o que um número solto costuma contar quando não é preço */
const COUNTED_THING = new RegExp(String.raw`^ ?(?:x\b(?!-)|mil\b|%|(?:por|de|d[ao]s?|ate|a|o|${PIECES}|reais|real|anos?|dias?|semanas?|mes|meses|vezes|pessoas?|convidados|sabor(?:es)?|recheios?|cores|tamanhos|tipos?|modelos?|opcoes|pedacos?|fatias?|bolas?|andar|andares|portas?|lugares|bocas|quartos?|filh[oa]s?|funcionari[oa]s?|ajudantes?|clientes?|alunos?|turmas?|itens|produtos?|marcas|cadeiras?|mesas?|folhas|paginas|btus?|watts?|volts?|polegadas)\b)`);
const LOOSE = /(?<=[a-z]{2} |[a-z]{2} ?[:=] ?)(\d{1,5}(?:[.,]\d{2})?)(?= (?:[a-z]|\d{1,3} ?min))/g;
/** Números soltos que podem ser preço, com o lugar deles no texto. `timed`: o tempo vem colado ("barba 25 30min") */
export function looseIn(t: string): { at: number; end: number; cents: number; timed?: true }[] {
  return [...t.matchAll(LOOSE)].flatMap((m) => {
    const [before, after] = [t.slice(0, m.index), t.slice(m.index + m[1].length)];
    const n = parseMoney(m[1]) / 100;
    if (/^ \d/.test(after)) return spanOf(n, before, after) === "maybe" && !BEFORE_NOT.test(before) ? [{ at: m.index, end: m.index + m[1].length, cents: parseMoney(m[1]), timed: true as const }] : [];
    if (SIZE_UNIT.test(after) || COUNTED_THING.test(after) || BEFORE_NOT.test(before) || toHour(n, after) || !(n > 0) || (n >= 1900 && n <= 2100)) return [];
    return [{ at: m.index, end: m.index + m[1].length, cents: parseMoney(m[1]) }];
  });
}

/** quem diz uma faixa de preço conta de dinheiro, e não de hora, de gente ou de medida */
const PRICED = String.raw`(?:r\$ )?(\d{1,5}(?:,\d{2})?)(?![\d,.]*\d|%| ?(?:kg|kilos?|quilos?|g|gr|gramas|m2?|metros?|cm|mm|l|litros?|ml|h|hs|horas?|min\w*|anos?|dias?|semanas?|mes|meses|vezes|pessoas?|convidados|quilometros|km|${PIECES})\b)`;
/** "entre 40 e 80", "de 40 a 80", "40 a 80 reais", "no mínimo 40 e no máximo 80" */
const RANGES = [String.raw`\bentre ${PRICED} (?:e|a|ate) ${PRICED}`, String.raw`(?:\bde |(?<![\w$,.])(?<!\$ ))${PRICED}(?: (?:a|ate) (?:o )?| ?- ?)${PRICED}`, String.raw`\bminimo (?:de |e |= )?${PRICED}(?:,| e)? (?:n?o )?maximo (?:de |e |= )?${PRICED}`].map((re) => new RegExp(re));
/** A faixa de preço que um texto de readSaid diz: o menor e o maior, em centavos, e o trecho dela */
export function rangeIn(t: string): { min: number; max: number; said: string } | null {
  for (const re of RANGES) {
    const m = re.exec(t);
    // sem nenhum preço lido, "de 8 a 12" é horário ou dia. "Entre 40 e 80 dependendo do cabelo" não é
    if (!m || !(/r\$/.test(m[0]) || (/^entre/.test(m[0]) && Math.max(parseMoney(m[1]), parseMoney(m[2])) > 2400))) continue;
    const both = [m[1], m[2]].map(parseMoney);
    if (both.every((c) => c > 0) && both[0] !== both[1]) return { min: Math.min(...both), max: Math.max(...both), said: m[0] };
  }
  return null;
}

/** "fica entre 40 e 80" → "a partir de r$ 40,00": o maior valor nunca é o preço */
export function fromLeast(t: string): string {
  const range = rangeIn(t);
  return range ? t.replace(range.said, `a partir de r$ ${centsToInput(range.min)}`).replace(/\b(?:(?:fica|varia|vai|custa|sai|no) )+(?=a partir de r\$)/, "") : t;
}

/** Os preços de um texto qualquer, em centavos (o que a IA escreveu, por exemplo) */
export const moneyIn = (text: string): number[] => [...readMoney(spelled(plain(text))).matchAll(/r\$ (\d+,\d{2})/g)].map((m) => parseMoney(m[1]));

/** quem fala de quanto cobrar. "Vale a pena" e "separe em três itens" não falam */
const PRICE_TALK = /\b(?:cobr\w+|vend\w+|cust\w+|sai(?:r|a|em|am)?|suger\w*|sugir\w*|recomend\w*|val(?:e|em|er|eria)(?! a pena)|precos?|valor(?:es)?|faixa|pedir|peca|pag\w+)\b/;
const LOOSE_NUMBER = new RegExp(String.raw`(?<![a-z0-9.,/:-])(?:(\d{1,6})(?:[.,]\d{1,2})?|(${W}(?: (?:e )?${W})*))(?![a-z0-9]|[.,:/]\d)(?= *(?:$|[.,;:!?)]|/|(?:a|ate|e|ou|o|por|no|na|em|para|pra|mais|cada|reais|real|contos?)\b))`, "g");
/** Números que uma frase dá como preço, por extenso ou não ("sugiro de cinquenta a oitenta"). O que conta outra coisa ("3 fotos", "2 tamanhos") fica de fora */
export function pricesTalked(text: string): number[] {
  const t = plain(text);
  const from = t.search(PRICE_TALK);
  if (from < 0) return [];
  // "de 3 a 8 fotos": quem diz o que é vem no fim
  const ranges = t.replace(/\b(\w+) (?:a|ate|e|ou) (\w+) (?!(?:por|o|a|no|na|reais|real|cada|para|pra|em|e|mais)\b)(?=[a-z])/g, (x: string, a: string, b: string) => ([a, b].every((w) => /^\d+$/.test(w) || Object.hasOwn(WORDS, w)) ? "" : x));
  return [...ranges.matchAll(LOOSE_NUMBER)].flatMap((m) => {
    if (m[1]) return [Number(m[1])];
    const n = Number(spelled(`${m[2]} reais`).replace(" reais", ""));
    // "um", "dois jeitos", "os três": número pequeno por extenso é conta, não preço
    return n >= 10 ? [n] : [];
  });
}

/* ------------------------------ do que é o preço ------------------------------ */

const PER: readonly (readonly [string, Per])[] = [
  ["100 ?g(?:r|ramas)?", "100g"],
  ["kg|kilo|quilo", "kg"],
  ["m2|metros? quadrados?", "m2"],
  ["metros?(?: linear)?|m", "m"],
  ["litros?", "l"],
  ["horas?(?! marcada)|h", "hora"],
  ["dia|diarias?", "diaria"],
  ["meio cento", 50],
  ["cento|centena", 100],
  ["meia duzia", 6],
  ["duzia", 12],
  ["mes|mensalidade|mensal|mensais", "mes"],
  ["pessoa|convidad[oa]|cabeca", "pessoa"],
  ["unidade|unid|un|peca|cada(?! \\w)", 1],
];
const JOIN = String.raw`^ ?(?:\/ ?|(?:a |ao |o |os |as )?(?:cada |por |no |na |pelo |pela |o |a |de |do |da )?)`;
const PER_AFTER = PER.map(([w, per]) => [new RegExp(`${JOIN}(?:${w})\\b`), per] as const);
/** "cobro por hora 50", "diaria 200", "cento de brigadeiro 130". "Bolo de 2 kg 120" é o preço do bolo */
const PER_BEFORE: readonly (readonly [RegExp, Per])[] = (
  [
    ["100 ?g(?:r|ramas)?", "100g"], ["kg|kilo|quilo", "kg"], ["m2|metros? quadrados?", "m2"], ["(?:por|pelo|o) metro(?! quadrado)", "m"], ["(?:por|o) litro", "l"],
    ["(?:por|a) hora(?! marcada)|hora tecnica", "hora"], ["por dia|diarias?", "diaria"], ["meio cento", 50], ["cento|centena", 100], ["meia duzia", 6], ["duzia", 12],
    ["mensalidade|mensal|por mes", "mes"], ["por (?:pessoa|cabeca|convidad[oa])", "pessoa"],
  ] as const
).map(([w, per]) => [new RegExp(String.raw`(?<!\d ?)(?<!meio |meia )\b(?:${w})\b`, "g"), per]);

function perOf(before: string, after: string): Per | undefined {
  const count = new RegExp(`${JOIN}(\\d{1,4}) ?${PIECES}\\b`).exec(after);
  if (count) return Number(count[1]);
  const next = PER_AFTER.find(([re]) => re.test(after));
  if (next) return next[1];
  const now = before.slice(before.lastIndexOf("r$") + 1);
  const group = /(?<!\b(?:iphone|galaxy|samsung|xiaomi|redmi|moto|motorola|poco|ps|playstation|xbox|windows|tamanho|tam|numero|aro|modelo|ano)(?: [a-z])? ?)\b(\d{1,3}) (?:sai(?:em)? )?por $/.exec(now) ?? [...now.matchAll(new RegExp(`\\b(\\d{1,4}) ?${PIECES}\\b`, "g"))].at(-1) ?? /\b(?:kits?|pacotes?|caixas?|combos?) (?:com|de) (\d{1,4})\b(?! ?(?:kg|g|ml|l)\b)/.exec(now);
  if (group) return Number(group[1]);
  let [at, per]: [number, Per | undefined] = [-1, undefined];
  for (const [re, p] of PER_BEFORE) for (const m of now.matchAll(re)) if (m.index > at) [at, per] = [m.index, p];
  return per;
}

/* ------------------------------ tempo e prazo ------------------------------ */

const CLOCK = /\b(?:das|as|ate|desde|entre|abr\w+|fech\w+|aberto|partir das)\s*$|\b(?:9|1\d|2[0-4]) ?[-/] ?$/;
function minutesIn(c: string): number[] {
  const out: number[] = [];
  const add = (re: RegExp, value: (m: RegExpExecArray) => number, clock = false) => {
    for (const m of c.matchAll(re)) {
      // "das 8h às 18h" é horário, não duração
      if (clock && (CLOCK.test(c.slice(0, m.index)) || /^ ?(?:as|ate|a) \d|^ da (?:manha|tarde|noite)/.test(c.slice(m.index + m[0].length)))) continue;
      out.push(value(m));
    }
  };
  add(/(?<![\d.,:])(\d{1,2}) ?h(?:rs?)? ?(\d{2})(?: ?min\w*)?\b/g, (m) => Number(m[1]) * 60 + Number(m[2]), true);
  add(/(?<![\d.,:])(\d{1,2}) ?(?:h|hs|hrs?|horas?) e meia\b/g, (m) => Number(m[1]) * 60 + 30);
  add(/(?<![\d.,:])(\d{1,2}) ?(?:h|hs|hrs?|horas?) e (\d{1,2}) ?min\w*/g, (m) => Number(m[1]) * 60 + Number(m[2]));
  add(/(?<![\d.,:])(\d{1,2}) ?(?:h|hs|hrs?|horas?)\b(?! e (?:meia|\d+ ?min))/g, (m) => Number(m[1]) * 60, true);
  add(/\bmeia hora\b/g, () => 30);
  add(/(?<![\d.,:])(\d{1,3})(?= (?:a|ate|e|ou) \d{1,3} ?min)/g, (m) => Number(m[1]));
  add(/(?<![\d.,:])(?<!horas? e |h e )(\d{1,3}) ?min(?:utos?|s)?\b/g, (m) => Number(m[1]));
  return out.filter((n) => n > 0);
}
function daysIn(c: string): number[] {
  const out: number[] = [];
  for (const m of c.matchAll(/(?<![\d.,:])(\d{1,2}) (dias?|semanas?|mes|meses)\b(?! (?:por|na|da) semana)/g)) if (!/\b(?:ha|faz|abr\w+|aberto|atend\w+|funcion\w+)\s*$/.test(c.slice(0, m.index))) out.push(Number(m[1]) * (m[2].startsWith("d") ? 1 : m[2].startsWith("s") ? 7 : 30));
  for (const m of c.matchAll(/\b(24|48|72) ?h(?:oras)?\b/g)) if (!/\baberto\s*$/.test(c.slice(0, m.index))) out.push(Number(m[1]) / 24);
  if (/\bvespera\b/.test(c)) out.push(1);
  return out.filter((n) => n > 0);
}

/* ------------------------------ tamanhos e quantidades ------------------------------ */

const LETTERS = ["pp", "p", "m", "g", "gg", "xg"];
const KIDS = /\b(?:infant\w+|crianca\w*|bebes?|juvenil)\b/;
const SHOES = /\b(tenis|sapat\w+|sandalias?|chinelos?|botas?|calcados?)\b/;
function sizesIn(t: string, clothes: boolean): string[] {
  const out = new Set<string>();
  for (const m of t.matchAll(/\b(pp|p|m|g) (?:ao?|ate(?: o)?) (p|m|g|gg|xg)\b/g)) LETTERS.slice(LETTERS.indexOf(m[1]), LETTERS.indexOf(m[2]) + 1).forEach((x) => out.add(x));
  for (const m of t.matchAll(/\b(\d{1,2}) (?:ao?|ate(?: o)?) (\d{1,2})\b(?! ?(?:min|anos|dias|pessoas|unid|reais|kg|cm))/g)) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    // roupa vai de dois em dois; calçado, de um em um
    const step = SHOES.test(t) ? 1 : 2;
    // "infantil do 2 ao 10"; fora da loja de roupa, "bolo infantil de 10 a 15 fatias" não é tamanho
    if (clothes && KIDS.test(t) && a >= 1 && b <= 16 && b > a) for (let n = a; n <= b; n += a % 2 === 0 && b % 2 === 0 ? 2 : 1) out.add(String(n));
    if (a >= 16 && b <= 60 && b > a && (step === 1 || (a % 2 === 0 && b % 2 === 0))) for (let n = a; n <= b; n += step) out.add(String(n));
  }
  return [...out];
}

export function unitsIn(t: string): number[] {
  const list = String.raw`(\d{1,5}(?:(?:, ?| e | ou | a | ate )(?:de )?\d{1,5})*)`;
  const nums = (s: string) => (s.match(/\d+/g) ?? []).map(Number);
  return [
    ...packsIn(t).map((p) => p.units),
    ...[...t.matchAll(new RegExp(String.raw`(?<![\d.,]|\$ )${list} ?${PIECES}\b`, "g"))].flatMap((m) => nums(m[1])),
    ...[...t.matchAll(new RegExp(String.raw`\b(?:kits?|pacotes?|caixas?|caixinhas?|bandejas?|combos?|cartelas?) (?:com |de |c\/ ?)${list}\b(?! ?(?:g|gr|kg|ml|cm|l|litros?|anos|pessoas|reais|min\w*|h|horas?)\b)`, "g"))].flatMap((m) => nums(m[1])),
    ...(/\b(?:unidade|avuls[oa]s?)\b/.test(t) ? [1] : []),
  ].filter((n) => n >= 1 && n <= 10_000);
}

/* ------------------------------ ler tudo ------------------------------ */

const CLAUSE = /[\n;!?]+|\.(?!\d)|,(?!\d)| e (?!meia\b|\d{1,2} ?min)| (?:mas|porem|tambem) /;
const NUMBERS_ONLY = /^(?:uns |umas )?\d{1,4}(?:(?:, ?| e | ou )\d{1,4})*$/;
/** Resposta só com número: a pergunta diz o que ele é */
function bare(answer: string, about: string): string {
  if (!NUMBERS_ONLY.test(answer)) return answer;
  if (/\b(preco|valor|custa|quanto (voce )?cobra|reais)\b/.test(about)) return answer;
  if (/\b(dias?|prazo|antecedencia)\b/.test(about)) return `${answer} dias`;
  if (/\b(minutos?|tempo|demora|dura\w*)\b/.test(about)) return `${answer} minutos`;
  return /\b(quant[oa]s|quantidades?|unidades|cento)\b/.test(about) ? `${answer} unidades` : answer;
}

/** `clothes`: loja de roupa ou calçado */
export function readSaid(talk: GuideTalk, clothes = false): Said {
  // "a fatia é 15": sem o acento, o "é" viraria o "e" que separa dois itens
  const read = (text: string, about = "") => ({ about, text: groups(readMoney(bikes(measureRuns(sizesBack(sizeRuns(spelled(bare(monthLists(typed(plain(unshort(text.normalize("NFC")).replace(/(?<=\s)é(?=\s)/giu, "=")))), about)))))))) });
  // pergunta só dá contexto: quem escreveu foi o assistente, e o que está nela não prova nada
  const turns = talk.turns.filter((t) => t.answer.trim()).map((t) => read(t.answer, plain(t.question)));
  const all = [read(talk.story), ...turns];
  const out = { clauses: [] as string[], moneys: [] as SaidMoney[], loose: [] as SaidMoney[], minutes: [] as SaidNumber[], days: [] as SaidNumber[] };
  for (const { text, about } of all)
    for (const raw of text.split(CLAUSE)) {
      const c = raw.trim();
      if (!c) continue;
      const clause = about ? `${c} | ${about}` : c;
      out.clauses.push(clause);
      const all = [
        ...[...c.matchAll(/r\$ (\d+,\d{2})/g)].map((m) => ({ at: m.index, end: m.index + m[0].length, cents: parseMoney(m[1]), to: out.moneys })),
        ...looseIn(c).map((m) => ({ ...m, to: out.loose })),
      ].sort((a, b) => a.at - b.at);
      all.forEach((m, i) => {
        const per = perOf(c.slice(0, m.at), c.slice(m.end));
        m.to.push({ cents: m.cents, ...(per != null ? { per } : {}), clause, ...(all.length > 1 ? { near: c.slice(i ? all[i - 1].end : 0, m.at).trim() } : {}) });
      });
      out.minutes.push(...minutesIn(c).map((value) => ({ value, clause })));
      out.days.push(...daysIn(c).map((value) => ({ value, clause })));
    }
  const text = all.map((s) => s.text).join("\n");
  return { ...out, text, turns: turns.map((t) => t.text).join("\n"), units: new Set(unitsIn(text)), sizes: sizesIn(text, clothes) };
}

/* ------------------------------ de quem é o número ------------------------------ */

const SMALL = new Set(["para", "pra", "com", "sem", "por", "dos", "das", "uma", "sob"]);
/** "Fatias" e "fatia", "pães" e "pão" são a mesma palavra */
export const stem = (w: string) =>
  w
    .replace(/(oes|aes)$/, "ao")
    .replace(/eis$/, "el")
    .replace(/ais$/, "al")
    .replace(/ns$/, "m")
    .replace(/([rz])es$/, "$1")
    .replace(/s$/, "");
export const stems = (text: string): string[] => [...new Set((plain(text).match(/[a-z0-9]+/g) ?? []).filter((w) => w.length >= 3 && !SMALL.has(w)).map(stem))];

/** O trecho fala deste item ("own"), de outro ("other") ou de nenhum ("loose")? */
export function whose(clause: string, name: string, others: readonly string[]): "own" | "other" | "loose" {
  const words = new Set(stems(clause));
  const hits = (n: string) => stems(n).filter((s) => words.has(s)).length;
  const own = hits(name);
  const best = Math.max(0, ...others.map(hits));
  return own > 0 && own >= best ? "own" : best > 0 ? "other" : "loose";
}

/** De quem é este valor: com vários no mesmo trecho ("picanha 89 acém 34"), vale o nome logo antes dele */
export function ownerOf(m: SaidMoney, name: string, others: readonly string[]): "own" | "other" | "loose" {
  const near = m.near ? whose(m.near, name, others) : "loose";
  return near === "loose" ? whose(m.clause, name, others) : near;
}

/** dinheiro que não é preço de item: "entrega R$ 5", "faturo R$ 3.000", "acima de R$ 100" */
const NOT_PRICE = /\b(entregas?|entrego|fretes?|taxas?|descontos?|acima de|fatur\w+|ganho|ganhei|alugue(l|is)|horarios?|expediente|intervalos?|idade|equipe|senha|invest\w+|gast\w+|pago|divida|minimo|matriculas?|sinal|entrada|brindes?|cupom|ingredientes?|custos?|recomend\w+)\b/;
export const unrelated = (clause: string, name: string) => {
  const m = clause.match(new RegExp(NOT_PRICE, "g"));
  const own = new Set(stems(name));
  return Boolean(m?.some((w) => !own.has(stem(w))));
};

export type Wanted = { name: string; others: readonly string[]; /** só este valor */ cents?: number; /** aceita o preço dito assim */ fits: (per: Per | undefined) => boolean };
/** O preço que a loja escreveu para este item. `confirm`: pode ser de outro, a loja confirma. undefined = não está escrito */
export function moneyFor(said: Said, { name, others, cents, fits }: Wanted): { cents: number; confirm: boolean } | undefined {
  const list = said.moneys.filter((m) => fits(m.per) && !unrelated(m.clause, name)).map((m) => ({ ...m, of: ownerOf(m, name, others) }));
  const own = list.filter((m) => m.of === "own");
  const right = own.find((m) => m.cents === cents) ?? (cents == null && new Set(own.map((m) => m.cents)).size === 1 ? own[0] : undefined);
  if (right) return { cents: right.cents, confirm: false };
  if (cents == null) return undefined;
  // o número está escrito, mas solto na frase ("cento 75 coxinha"): a loja confirma
  if (said.loose.some((m) => m.cents === cents && fits(m.per) && !unrelated(m.clause, name) && ownerOf(m, name, others) !== "other")) return { cents, confirm: true };
  if (own.length) return { cents: own[0].cents, confirm: true };
  const found = list.find((m) => m.cents === cents && m.of === "loose") ?? list.find((m) => m.cents === cents);
  return found && { cents, confirm: found.of === "other" };
}

/** Minutos ou dias ditos para este item (ou para a loja toda) */
export function numberFor(list: readonly SaidNumber[], value: (n: number) => boolean, name: string, others: readonly string[]): number | undefined {
  const mine = list.map((n) => ({ ...n, of: whose(n.clause, name, others) })).filter((n) => n.of !== "other" && value(n.value) && !/\b(entrego|entregas?|almoco)\b/.test(n.clause));
  return (mine.find((n) => n.of === "own") ?? mine[0])?.value;
}
