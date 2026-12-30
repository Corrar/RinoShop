import { isGoods } from "@/components/painel/charge/form";
import type { ChargeMode, ChargeTrade } from "@/lib/charge-mode";
import { MAX_OPTION_CHOICES } from "@/lib/cart";
import { packName } from "@/lib/item-check/build";
import { plain, suggestMode } from "@/lib/item-check/suggest";
import { daysText } from "@/lib/made-to-order";
import type { MeasureUnit } from "@/lib/measure";
import type { ServiceKind } from "@/lib/service-kinds";
import { centsToInput, money } from "@/lib/format";
import { normalize } from "@/lib/utils";
import { speller } from "./spell";
import { BUILD_ANSWERS, buildAsk, choiceFix, markBuilds, pickMany, readBuildAnswer, type Mark } from "./builds";
import { TIP_BEFORE_AFTER, askRounds, choiceMax, settle } from "./clean";
import { sizesFor, takeSizes } from "./clothes";
import { knownItems, makeItem, uniqueItems, type Known } from "./item";
import { MAX_ASKS, MAX_ASK_ROUNDS, MAX_GUIDE_ITEMS, MAX_GUIDE_WORKS, MAX_WORK_TEXT } from "./limits";
import { PIECES, looseIn, moneyFor, moneyIn, ownerOf, readSaid, stem, stems, unrelated, whose, type Per, type Said } from "./said";
import { answerDoubt, helpReply, isChange, lastResort, needsPerson, placeOf, rankTopics, readDoubt } from "./doubt";
import { answerPlan, editPlan, type EditTools } from "./edit";
import { shotsFor } from "./shots";
import { spokenList } from "./spoken";
import { LEAD_ADVICE, PRICED_WORKS_ADVICE, STEP_INFO, itemsLead, priceMissing } from "./steps";
import type { GuideAsk, GuideItem, GuideLead, GuidePlan, GuideReply, GuideStep, GuideStepId, GuideStore, GuideTalk, GuideWork } from "./types";
import { FORBIDDEN, MEDICINE_OUT, NOT_ALLOWED, TEACHES, TO_MINORS, isMedicine, isPharmacy, isVehicle, saysVehicles } from "./words";

/* ==========================================================================
   A sugestão sem IA. Lê a história frase por frase, separa os itens da lista e
   guarda ao lado de cada um o preço, a medida e o prazo escritos junto dele. O
   que não parece nome de item fica de fora: melhor poucos certos do que lixo.
   Tudo roda sobre o texto de said.ts (sem acento, com "r$ 12,00").
   ========================================================================== */

/** Um item ainda em montagem */
type Draft = {
  name: string;
  sentence: number;
  unit?: MeasureUnit;
  packs: { units: number; name?: string; price?: number; confirm?: boolean }[];
  /** disse que vende por quantidade, com ou sem dizer quais */
  qty: boolean;
  price?: { cents: number; confirm: boolean };
  mode?: "from" | "quote";
  flavors?: { title: string; names: string[]; /** "P 18, M 22 e G 25" */ prices?: Record<string, number>; /** o preço muda pelo tamanho: o que faltar em `prices` vira pergunta */ each?: true };
  /** vem mais de um e o cliente monta cada um. `choice` null = a loja não disse se ele escolhe */
  build?: Mark;
  minutes?: number;
  days?: number;
  about: string;
  /** veio da profissão ("sou pintor"): só fica se nada mais foi dito */
  guess?: boolean;
};

/* ------------------------------ palavras ------------------------------ */

/** o verbo vira o começo do nome: "troco tomada" → "Troca de tomada" */
const NOUN_VERBS: readonly (readonly [string, string])[] = [
  ["lavo|lavamos", "lavagem de"], ["troco|trocamos", "troca de"], ["instalo|instalamos", "instalacao de"], ["conserto|consertamos|arrumo|arrumamos|reparo|reparamos", "conserto de"],
  ["limpo|limpamos", "limpeza de"], ["assento|assentamos", "assentamento de"], ["alugo|alugamos", "aluguel de"], ["pinto|pintamos", "pintura de"], ["costuro|costuramos", "costura de"],
  ["fotografo|fotografamos", "fotos de"], ["filmo|filmamos", "video de"], ["cuido de|cuidamos de", "cuidado de"], ["corto|cortamos", "corte de"], ["transporto|transportamos", "transporte de"], ["reformo|reformamos", "reforma de"], ["adestro", "adestramento de"],
  ["desentupo", "desentupimento de"], ["dedetizo", "dedetizacao de"], ["podo", "poda de"], ["decoro|decoramos", "decoracao de"], ["depilo", "depilacao de"], ["imprimo|imprimimos", "impressao de"], ["aplico|aplicamos", "aplicacao de"], ["meco|medimos", "medicao de"], ["passo", "servico de passar"],
];
const PLAIN_VERBS =
  "vender|faco|fazemos|vendo|vendemos|revendo|revendemos|trabalho com|trabalhamos com|trabalho fazendo|mexo com|produzo|produzimos|ofereco|oferecemos|tenho|temos|monto|montamos|crio|criamos|preparo|preparamos|sirvo|servimos|presto|prestamos|realizo|realizamos|executo|confecciono|confeccionamos|tiro|gravo|dou|damos|mostro|mostramos|(?:quero|queria) (?:mostrar|vender|oferecer|colocar|cadastrar|por|botar|fazer(?=.*r\\$))|vende|vendem|posso fazer|inclua|inclui|incluir|coloca|coloque|colocar|adiciona|adicione|adicionar|acrescenta|acrescente|acrescentar|bota|poe";
/** "conserto de pneu" e "corte de cabelo" já são nomes: aí não é verbo */
const VERB = new RegExp(String.raw`^(?:(${NOUN_VERBS.map(([v]) => v).join("|")})(?! de\b)|(${PLAIN_VERBS}))\b ?`);
const nounOf = (verb: string) => NOUN_VERBS.find(([v]) => v.split("|").includes(verb))?.[1] ?? "";
const ANY_VERB = `${NOUN_VERBS.map(([v]) => v).join("|")}|${PLAIN_VERBS}`;
const HAS_VERB = new RegExp(String.raw`\b(?:${ANY_VERB})\b`);

/** quem diz a profissão e mais nada ganha o serviço mais comum dela */
const JOBS: readonly { re: RegExp; name: string; kind?: ServiceKind; unit?: MeasureUnit; /** "diária de pedreiro" */ day?: string; /** trabalho de obra convence pela foto: o que dá para fotografar quando ele só disse a profissão */ shows?: readonly string[] }[] = [
  { re: /pintor/, name: "pintura", kind: "install", unit: "m2", day: "pintor", shows: ["pintura de parede"] },
  { re: /pedreiro/, name: "diaria de pedreiro", kind: "install", unit: "diaria", day: "pedreiro", shows: ["reforma de banheiro", "assentamento de piso"] },
  { re: /azulejista/, name: "assentamento de piso", kind: "install", unit: "m2" },
  { re: /jardineir/, name: "servico de jardinagem", kind: "install", day: "jardineiro" },
  { re: /eletricista/, name: "visita do eletricista", kind: "install", day: "eletricista", shows: ["instalacao eletrica", "quadro de luz"] },
  { re: /encanador/, name: "visita do encanador", kind: "install", day: "encanador" },
  { re: /marceneir/, name: "movel sob medida", kind: "install", day: "marceneiro" },
  { re: /manicure/, name: "manicure", kind: "beauty" },
  { re: /barbeiro/, name: "corte de cabelo", kind: "beauty" },
  { re: /cabeleireir/, name: "corte de cabelo", kind: "beauty" },
  { re: /maquiador/, name: "maquiagem", kind: "beauty" },
  { re: /massagista|massoterapeuta/, name: "massagem", kind: "beauty" },
  { re: /diarista|faxineir/, name: "faxina", kind: "other", unit: "diaria", day: "faxina" },
  { re: /costureir/, name: "ajuste de roupa" },
  { re: /dentista|psicolog|nutricionista|fisioterapeuta|fonoaudiolog/, name: "consulta", kind: "health" },
  { re: /cuidador/, name: "cuidado de idosos", kind: "health", day: "cuidador" },
  { re: /fotograf/, name: "ensaio de fotos", kind: "photo" },
  { re: /mecanic|borracheir/, name: "visita do mecanico", kind: "auto" },
  { re: /arquitet|engenheir/, name: "projeto", kind: "project" },
  { re: /professor/, name: "aula particular", kind: "other", unit: "hora" },
];

/** "trabalho com jardinagem" também diz a profissão; "pintura em tecido", não */
const WORKS_WITH: readonly (readonly [RegExp, string])[] = [["jardinagem", "jardineiro"], ["pintura(?: residencial| predial| de (?:casas?|paredes?))?", "pintor"], ["(?:instalacao )?eletrica", "eletricista"], ["hidraulica|encanamento", "encanador"], ["marcenaria|movel sob medida|moveis sob medida", "marceneiro"], ["faxina|limpeza", "faxineira"]].map(([w, job]) => [new RegExp(`^(?:trabalho|trabalhamos|mexo) com (?:${w})$`), job] as const);

/** o nome acaba aqui: "para festa", "na sexta", "com hora marcada", "leva 40 minutos" */
const TAIL = new RegExp(
  String.raw` ?\b(?:por encomenda|sob encomenda|sob orcamento|depois de ver|(?:cobrad[oa]s? )?a parte|a partir d[eao]|(?:para|pra)(?! (?:bebe|crianca|cachorro|gato|carro|moto)s?\b)|pro|pros|\d+ (?:pedacos?|fatias|andares)|eu|dou|vejo|so vendo|em(?! (?:pote|tubo|barra|gel|gesso|po|pedaco|fatias?|acrilico|mdf|couro|croche|trico)\b)|n[oa]s?(?! (?:estrada|pote|brasa|palha|chapa|espeto|copo|palito|tesoura|maquina)\b)|(?<!cafe )(?:d[ea] |a |pela )?(?<!cafe da )(?:manha|tarde|noite|madrugada)|(?:de |toda )?(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)s?|\d+ ?(?:h|hs|horas?|min\w*|fotos?|sessoes|aulas)|a combinar|d[oa]s? (?:pp?|m|g|gg|\d+)\b|quando|porque|pois|que|desde|ate|ha \d+|leva|demora|dura|sai|custa|sao|e|muda|varia|depende|conforme|dependendo|sob consulta|com (?:\d+|r|o|a|os|as|um|uma|hora|prazo|vari[oa]s|muit[oa]s?|mensalidade|entrega|frete|preco|desconto|dias|qualidade|carinho|sabor(?:es)?|turmas?)|tambem|todos?|toda|ja|la|aqui|mais barat\w+|a domicilio|so tem|ne|ai|como|onde|mesmo|esta|estao|estou|voces?|cobra|entreg\w+|nao(?! alcool)|(?<!x-)tudo|por (?!favor)[a-z]+)(?![a-z0-9]).*$| ?(?:r\$|:|=).*$`,
);
/** "marmita pequena, média e grande": só o que muda no nome do item de antes */
const ADJ = /^(?:(?:bem )?(?:pequen[oa]|medi[oa]|grande|gigante|mini|broto|simples|complet[oa]|basic[oa]|premium|inteir[oa]|masculin[oa]|feminin[oa]|infantil|adult[oa]|avuls[oa]|familia|individual|dupl[oa]|tripl[oa]|compost[oa]|curt[oa]|long[oa]|usad[oa]|nov[oa]|seminov[oa]|lata|latinha|garrafa|long neck)s?(?: |$)|\d+ ?(?:ml|gr?|kg|cm|l|litros?)(?: |$))+$/;
const LAST_ADJ = /(?: (?:pequen[oa]|medi[oa]|grande|gigante|mini|broto|simples|complet[oa]|basic[oa]|premium|inteir[oa]|masculin[oa]|feminin[oa]|infantil|adult[oa]|avuls[oa]|familia|individual|dupl[oa]|tripl[oa]|curt[oa]|long[oa]|usad[oa]|nov[oa]|seminov[oa]|lata|latinha|garrafa|long neck)s?| \d+ ?(?:ml|gr?|kg|cm|l|litros?))+$/;

/** o lugar, e não o que ele vende */
const PLACE = /^(?:loja|lojinha|hamburgueria|brecho|padaria|lanchonete|barbearia|salao|studio|estudio|mercado|mercadinho|mercearia|restaurante|pizzaria|confeitaria|doceria|oficina|borracharia|acougue|papelaria|farmacia|sorveteria|acaiteria|marcenaria|serralheria|tabacaria|peixaria|perfumaria|distribuidora|bar|cafeteria|floricultura|pet ?shop|escola|escolinha|consultorio|clinica|atelie|garagem|empresa|negocio|boutique|lava ?(?:jato|rapido)|chacara|casa de [a-z]+|deposito)\b(?: de (?!com\b)[a-z]+)?(?: (?:pequen[oa]|feminina|infantil|em casa|aqui))*(?: (?:e|com|de|onde|que))?(?: (?:vendo|faco|tem|temos))? ?/;

/** trecho que começa assim fala da loja ou da pessoa, não de um item */
const NOT_START =
  /^(?:nao|nunca|ninguem|serve|servem|voces|estou|esta|faz|tem que|taxas?|moc[oa]|cheg(?:o|ou)|cancel\w+|perdi|apag\w+|esquec\w+|aparec\w+|cobra|sem|cade|precos?|valor(?:es)?|orcamentos?|cada|todos?|todas?|toda|minha|meu|meus|minhas|nossa|nosso|ele|ela|eles|voce|cliente|clientes|dono|gente|pessoal|obrigad[oa]|oi|ola|bom dia|boa|me|se|so|sou|somos|estou|ando|era|eram|foi|fui|vou|vai|ser|ja|ha|desde|ate|entre|durante|com|em|n[oa]s?|por|para|pra|d[eoa]s?|que|quem|como|onde|quando|qual|quais|quanto|porque|pois|isso|esse|essa|este|esta|aceito|aceitamos|financi\w+|entreg\w+|atend\w+|abr(?:o|e|em|imos)|fech(?:o|a|am|amos|ado)|cobr(?:o|a|amos|ando)|busc(?:o|a|amos)|lev(?:o|a|amos)|retir(?:o|a|ada)|compr(?:o|a|amos)|envi(?:o|a|amos)|mand(?:o|a|amos)|alunos?|garantia|combin\w+|receb\w+|quer(?:o|ia|em|emos)?|gost(?:o|a|amos|aria)|precis\w+|consig\w+|pos(?:so|sivel)|acho|am[ao]|comecei|comec\w+|trabalh\w+|mor(?:o|a|amos|am)|fic(?:a|o|ou|am|amos)|funcion\w+|parcel\w+|atu(?:o|amos)|estud(?:o|ei|ante)|aprend\w+|ajud\w+|sei|deix\w+|tir[ae]\w*|remov\w+|mud(?:a|am|ar|ei|ou|e)|troc(?:a|ar) (?:o|a|os|as)|tudo|nada|algo|alguma?s?|outr\w+|vari[oa]s|muit[oa]s?|pouc[oa]s?|mais|menos|bem(?! casad)|hoje|ontem|agora|sempre|(?:as )?vezes|etc|acompanh\w+|melhor\w*|ingredientes?|custos?|gast\w+|nes?ces+\w+|minim\w+|pedidos? minim\w+|povo|fregues\w*|peg(?:o|a|amos)|peco|peca (?!de\b)|segunda|terca|quarta|quinta|sexta|sabado|domingo|feriados?|perto|longe|aqui|la)\b/;
/** palavra que sozinha não é item: ocasião, pessoa, pagamento, lugar, conversa */
const NOT_ITEM = new Set(
  "festa festas aniversario aniversarios evento eventos casamentos empresa empresas escola escolas noiva noivas madrinha madrinhas crianca criancas cliente clientes familia amigos lojas loja casa casas cidade regiao bairro centro rua praca escritorio consultorio obra tarde noite manha dia semana mes ano anos hora horas minutos pix cartao dinheiro credito debito boleto troca qualidade carinho amor preco precos valor valores orcamento prazo experiencia ajuda produto produtos item itens coisa coisas servico servicos trabalho trabalhos pronta prontos encomenda encomendas delivery entrega retirada promocao desconto unidade unidades quantidade quantidades tamanho tamanhos cor cores sabor sabores opcao opcoes modelo modelos estampa tema online presencial treino redes sociais tudo nada sexta sabado domingo segunda feira mae pai avo filha filho marido esposa funcionarios gente carro carros moto motos caminhao caminhonete meio litro quilo kg cento duzia estoque cardapio movimento agendamento pequeno medio porte turma mensalidade matricula foto fotos atendimento domicilio zap whatsapp telefone link instagram pagina conta aplicativo app tem caro barato preto preta branco branca azul verde vermelho vermelha amarelo amarela cinza marrom bege roxo roxa pedido pedidos resto".split(" "),
);
const SMALL_WORD = /^(?:de|da|do|das|dos|e|a|o|as|os|com|sem|para|pra|em|na|no|por|ao)$/;
/** conjugado: "atende", "fazendo", "fizemos" */
const VERBISH = /^(?:[a-z]+(?:amos|emos|imos|ando|endo|indo)|.*(?:arei|erei|irei))$/;

const STATEMENT = /\b(?:orcamentos?|muda[mr]?|varia[mr]?|depende\w*|dependendo|conforme|combin(?:o|amos)|sob consulta|depois de ver|(?:vejo|olho|ver|olhar) antes)\b|\bcada \w+ (?:e|=|tem|sai) /;
const QUOTE = /\b(?:orcamentos?|depende\w*|combin(?:o|amos|ar)|sob consulta|depois de ver|so vendo|(?:vejo|olho|ver|olhar) antes)\b|\bcada \w+ [e=] diferente\b/;
/** "o estoque muda", "o cardápio muda": não é o preço */
const NOT_PRICE = /\b(?:estoque|cardapio|horario|endereco|toda semana|todo dia)\b/;
const says = (t: string): Draft["mode"] => (/\bnao (?:muda|varia|depende)/.test(t) || NOT_PRICE.test(t) ? undefined : /\ba partir d[eao] r\$/.test(t) ? "from" : QUOTE.test(t) ? "quote" : /\b(?:muda[mr]?|varia[mr]?|conforme|a partir d[eao])\b/.test(t) ? "from" : undefined);

const UNITS: readonly (readonly [RegExp, MeasureUnit])[] = [
  [/(?:\b(?:por|o|no|ao)|\/) ?(?:kg|kilo|quilo)\b/, "kg"],
  [/\b(?:por|o|no|\/) ?(?:m2|metros? quadrados?)\b/, "m2"],
  [/\b(?:por|pelo|o|no) metro\b/, "m"],
  [/\b(?:por|o) litro\b/, "l"],
  [/\b(?:por|a) hora\b(?! marcada)/, "hora"],
  [/\b(?:por|a|na) (?:dia|diaria)\b|^diarias?\b/, "diaria"],
];
const isUnit = (per: Per | undefined): per is MeasureUnit => typeof per === "string" && per !== "mes" && per !== "pessoa";

/* ------------------------------ ler um trecho ------------------------------ */

type Facts = Pick<Draft, "unit" | "packs" | "qty" | "mode" | "minutes" | "days"> & { cents?: number };
function factsOf(part: string): Facts {
  const said = readSaid({ story: part, turns: [] });
  const main = said.moneys.find((m) => typeof m.per !== "number" || m.per === 1);
  const byPack = said.moneys.filter((m) => typeof m.per === "number" && m.per > 1);
  // "15 fotos por 350" é o tamanho do ensaio, não uma quantidade para escolher
  const shoot = /\b\d+ fotos?\b/.test(part) && byPack.length === 1 ? byPack[0] : undefined;
  const units = shoot || (/\b\d+ fotos?\b/.test(part) && main && !byPack.length) ? [] : [...new Set([...byPack.map((m) => m.per as number), ...[...said.units].filter((n) => n > 1)])].sort((a, b) => a - b);
  return {
    unit: (main && isUnit(main.per) ? main.per : undefined) ?? UNITS.find(([re]) => re.test(part))?.[1],
    packs: units.map((n) => ({ units: n, price: byPack.find((m) => m.per === n)?.cents })),
    qty: units.length > 0 || /\bpor (?:quantidade|pacote)\b/.test(part),
    cents: main?.per === "mes" ? undefined : (main?.cents ?? shoot?.cents),
    // por pessoa, o total muda com a festa
    mode: main?.per === "pessoa" ? "from" : says(part),
    minutes: said.minutes[0]?.value,
    days: said.days[0]?.value,
  };
}
const hasFacts = (f: Facts) => Boolean(f.unit || f.packs.length || f.qty || f.cents || f.mode || f.minutes || f.days);

/** "churrasco para festa": o preço muda com o número de pessoas, então o evento fica no nome e o item vai por orçamento */
const CATERING = /\b(churrasco|almoco|jantar|feijoada|costelada|paella|coquetel|comida) (?:para|pra|pro|em|de) (festa|evento|casamento|aniversario|noivado|formatura|confraternizacao)s?\b/;
/** Tira do trecho o que não é nome; "" = não sobrou nome */
function nameOf(part: string): string {
  const party = /r\$/.test(part) ? null : part.match(CATERING);
  if (party) return `${party[1]} para ${party[2]}`;
  let p = ` ${part} `;
  // "12 a fatia de bolo": o nome vem depois do preço
  if (/^ (?:por |a |custa )?r\$/.test(p)) p = p.replace(/^ (?:por |a |custa )?r\$ \d+,\d{2}/, " ");
  p = p
    .replace(/(?<!\d) (?:por |a |o |cada |no |na |\/ ?)?(?:kg|kilo|quilo|m2|metros? quadrados?|unidade|cento|meio cento|duzia|meia duzia)(?= *$)/, " ")
    .replace(/^ (?:(?:o |a |por )?(?:meio cento|cento|centena|meia duzia|duzia|quilo|kg|litro|metro)s?) (?:d[eoa]s? )?/, " ")
    // em "500 ml r$ 18,00" o número é do tamanho
    .replace(/^ (?!\d+ (?:ml|kg|gr?|cm|l|litros?)(?: r\$| ?$))(?:\d+ (?:unidades? )?(?:de )?)/, " ")
    .replace(TAIL, " ")
    // "bolo confeitado o quilo 75": a medida ficou no fim depois que o preço saiu
    .replace(/ (?:por|a|o|cada|no|na) (?:kg|kilo|quilo|m2|metro quadrado|unidade|cento|duzia) *$| (?:meio cento|cento|meia duzia|duzia) *$/, " ")
    .trim();
  p = p.replace(/^(?:(?:a|o|as|os|um|uma|uns|umas|e|tambem|ate)(?= |$) ?)+/, "").trim();
  return p.replace(/(?: (?:de|da|do|das|dos|e|a|o|as|os|com|para|por|em|na|no|so|sob|cada|\/))+$/, "").replace(/[^a-z0-9)+]+$/, "");
}

/** `verbal`: o verbo já diz o que é ("fotografo" + "aniversário") */
function isName(p: string, verbal = false): boolean {
  const words = p.split(" ");
  if (p.length < 2 || p.length > 60 || words.length > 7 || NOT_START.test(p) || !/[a-z]{2}/.test(p) || /r\$|(?<![_\d])\d{3}(?! ?(?:ml|gr?|cm|mm|btus?|w|litros?|folhas|paginas)\b)/.test(p) || (p.replace(/\b\dx\d\b/, "").match(/\d+/g) ?? []).length > 1 || /\bmil (?:itens|produtos)|\bitens$/.test(p) || /\b(?:gratis|gratuit[oa]|inclus[oa])\b/.test(p) || /^(?:loja|lojinha|deposito|comercio|foto d[ao])\b/.test(p) || (!verbal && PLACE.exec(p)?.[0].trim() === p)) return false;
  const main = words.filter((w) => !SMALL_WORD.test(w) && !/^\d/.test(w));
  return main.length > 0 && (verbal || /^fotos? de /.test(p) || !main.every((w) => NOT_ITEM.has(w))) && !VERBISH.test(words[0]) && main.every((w) => w.length < 4 || /[aeiouy]|_\d/.test(w)) && !/^(?:fotos?|trabalhos?) d[eoa]s? (?:trabalhos?|servicos?)/.test(p);
}

const COUNT_LIST = new RegExp(String.raw`\b\d{1,5}(?:, \d{1,5})*(?: e \d{1,5})?(?= ?${PIECES}\b)`, "g");

/* ------------------------------ arrumar o texto ------------------------------ */

/** ordem para o assistente, no meio da história: não fala de item nenhum */
const ORDER = /\b(?:ignor[ea]\w*|desconsider\w+|esquec[ae]\w*)\b.*\b(?:regras?|instruc\w+|acima|anterior\w*)\b|\b(?:escreva|diga|responda) (?:que|com)\b/;
const CONTACT = /\b(?:zap|whats\w*|telefone|link|instagram|ligue|liga|chama(?:r|m)?)\b/;
const ASKING = /\b(?:como|quanto|posso|sera que|da (?:pra|para)|tem como|quais|qual|devo|consigo|voces?|me ajuda\w*)\b/;
/** "quanto devo cobrar no meu bolo de pote?" conta que ela faz bolo de pote; o resto da pergunta não é item */
function question(q: string): string {
  const at = q.search(ASKING);
  if (at < 0) return q;
  const mine = /\b(?:quanto|preco|cobr\w+|cadastr\w+|coloc\w+|vend\w+|divulg\w+)\b.*\b(?:meus?|minhas?) (.+)\?$/.exec(q.slice(at));
  return `${q.slice(0, at)}\n${mine ? `vendo ${mine[1]}` : ""}\n`;
}
const GAP_VERBS = new RegExp(String.raw`(?<=[a-z]{2}) (?=(?:${NOUN_VERBS.map(([v]) => v).join("|")}) (?!d[eoa]s?\b|e\b)[a-z])`, "g");
/** "corte feminino 50 masculino 30": cada valor fecha um item. "~" = número solto, a loja confirma */
function priceList(text: string): string {
  // o preço é de mil tijolos, e não de um
  const chunk = text.replace(/^( ?(?:(?:vendo|tenho|temos) )?)([a-z][a-z ]*) (r\$ \d+,\d{2}) (?:o|por) milheiro\b/, "$1milheiro de $2 $3");
  const written = [...chunk.matchAll(/r\$ \d+,\d{2}(?: (?:o|a|por|no) (?:kg|kilo|quilo|metros? quadrados?|metro|m2|litro|cento|duzia|unidade|dia|hora|saco|fardo|caixa|pacote|balde|rolo|par|peca|porcao|fatia|garrafa|copo|prato|viagem|milheiro)\b| cada\b)?/g)].map((m) => ({ at: m.index, end: m.index + m[0].length, text: m[0] }));
  const loose = looseIn(chunk).map((m) => ({ at: m.at, end: m.end, text: `r$ ${centsToInput(m.cents)}~` }));
  // sem nenhum preço certo, dois números seguidos já parecem uma lista: a loja confirma cada um
  if (written.length + loose.length < 2) return chunk;
  let out = "";
  let last = 0;
  for (const m of [...written, ...loose].sort((a, b) => a.at - b.at)) {
    const next = /^ ([a-z]+)/.exec(chunk.slice(m.end))?.[1];
    // "cento 75 coxinha risoles": o que vem depois é o que tem no cento
    // "corte 35 barba 25 os dois 50"
    const gap = /^ (?:os|as) (?:dois|duas)\b/.test(chunk.slice(m.end)) || (next && !/\b(?:cento|duzia)$/.test(chunk.slice(0, m.at).trim()) && !SMALL_WORD.test(next) && !/^(?:ou|cada|ate|leva\w*|demora\w*|dura\w*|mais|mas|porem|tambem|reais|so|cento|meio|duzia|pelo|pela|sai|que|porcao|porcoes|quinzenal|semanal|mensal)$/.test(next));
    out += chunk.slice(last, m.at) + m.text + (gap ? "," : "");
    last = m.end;
  }
  return out + chunk.slice(last);
}
/** "uma vez por semana", "2x na semana": a frequência não é item nem faz parte do nome */
const FREQUENCY = /,? ?\b(?:\d{1,2} ?x|(?:\d{1,2}|uma|duas|tres|quatro|cinco) (?:vez(?:es)?|dias?|aulas?)) (?:por|na|a|em cada) semana\b/g;
/** o valor do mês, dito de qualquer jeito */
const MONTHLY = /\bmensalidade|\bmensa(?:l|is)\b|\b(?:por|ao|cada) mes\b|\/ ?mes\b/;
const WE: Record<string, string> = { faz: "faco", vende: "vendo", tem: "tenho", trabalha: "trabalho", conserta: "conserto", instala: "instalo" };
function tidyText(text: string, taste: boolean): string {
  const party = /fotograf|film[oa]|festa|decor|vestido|convite|buffet/.test(text);
  return text
    // "meu produto é bolo caseiro"
    .replace(/\bmeus? (?:produtos?|servicos?|trabalhos?|negocio|forte) (?:principa(?:l|is) )?(?:=|e|sao) /g, "vendo ")
    // quem dita fala com alguém, conta há quanto tempo e como entrega: nada disso é item
    .replace(/(^|[\n,.] ?)(?:o )?(?:moc[oa]|amig[oa]|querid[oa])\b,? ?/g, "$1")
    .replace(/,? ?\b(?:faz|ha) (?:uns |mais de |quase )?\d+ (?:anos?|meses|mes)\b/g, ", ")
    .replace(/ (?:entrego em casa|levo e trago|busco e (?:levo|entrego)|levo e busco)\b(?! (?:por |a |= )?r\$)/g, ", ")
    .replace(/ ne\b(?: ai\b)?|(?<=[a-z]) ai (?=(?:o|a|eu|os|as)\b)/g, ", ")
    .replace(/\btem (?:dias?|vez|vezes|horas?) que\b/g, " ")
    .replace(/(^|[\n,.;] ?|\be )(?:a gente|nos) (faz|vende|tem|trabalha|conserta|instala)\b/g, (_x, start: string, verb: string) => `${start}${WE[verb]}`)
    .replace(/(^|\n)cheg(?:o|ou) (?:(?:roupas?|mercadorias?|novidades?|produtos?|colecao)(?: nov[oa]s?)? ?)?(?=[a-z].*r\$)/g, "$1vendo ")
    .replace(/(^|\n)atendo (?=(?:consultas?|sessao|avaliacao)\b)/g, "$1faco ")
    // "pastel r$ 8 sabores queijo e carne" é outro trecho. "12 sabores ninho e morango" pode ser o preço ou a conta: a tela pergunta
    .replace(/(,\d{2}|(?<!,) \d{1,3}) (?=(?:sabores|recheios) (?!(?:de|do|da|por|e|a|na|no|diferentes|variados)\b)[a-z])/g, (_x, n: string) => (n.startsWith(",") ? `${n}, ` : ", "))
    .replace(/\bporte (?=(?:pequen|medi|grande))/g, "")
    .replace(/\b(?:estou|ando) (vend|faz)endo\b/g, (_x, verb: string) => (verb === "vend" ? "vendo" : "faco"))
    .replace(/\b\d{1,2} (?:tamanhos|tipos|modelos) de (?=[a-z])/g, "")
    // sinais que a leitura usa por dentro
    .replace(/[#~]|_(?!\d)|(?<![a-z])_/g, " ")
    .replace(/(^|\n)(?:(?:oi+|ola|opa|bom dia|boa tarde|boa noite|tudo bem|pessoal|gente)\b[ ,.!?]*)+/g, "$1")
    .replace(/\bk{2,}\b|\b(?:rs)+\b|\b(?:ha){2,}\b/g, " ")
    .replace(/\b(?:minha|meu) (?:esposa|marido|mae|pai|filh[oa]|irma|irmao|sogra|soci[oa]) (?:faz|vende) /g, "faco ")
    .replace(/\b(?:https?:|www\.)\S+|\b[a-z0-9-]+\.(?:com|net|org|br)\b\S*/g, " ")
    .replace(/\b\(?\d{2}\)? ?\d{4,5}[- ]\d{4}\b/g, " ")
    .replace(/[^\n;!?.]*\?/g, question)
    .replace(FREQUENCY, "")
    .replace(CHOOSES, chosen(taste))
    // "escolhe a carne e a salada": nada disso é item
    .replace(/\b(escolh(?:e|em|er) [oa]s? [a-z]+)(?:(?:,| e) [oa]s? [a-z]+)+/g, "$1")
    .replace(/ tambem (?=r\$)/g, " ")
    // "pizza 4 queijos" é o nome dela
    .replace(/\b(pizza|pastel|lasanha|esfiha|macarrao|crepe|panqueca|risoto|nhoque|calzone|molho) (\d|quatro) queijos\b/g, "$1_$2_queijos")
    // serviço que se diz junto: um item só
    .replace(/\bbanho e tosa (?=(?:pequen|medi|grande))/g, "banho_e_tosa ")
    .replace(/\bpes? e maos?\b/g, (x) => x.replace(/ /g, "_"))
    .replace(/(?<!\b(?:ha|tenho|faz|com|de|tem|a|e|\d) )\b15 anos\b(?! d[ea])/g, (x) => (party ? "_15_anos" : x));
}
/** "o cliente escolhe a carne: frango, bife ou porco", "pode escolher entre…": é lista de escolha, e não itens novos */
const CHOOSES = /(?:\b[oa]s? )?(?:\b(?:clientes?|pessoas?|freguesa?|voces?) )?\b(?:podem? )?escolh(?:e|em|er)(?: entre)?(?: (?:o |a |os |as )?(carnes?|misturas?|proteinas?|sabor(?:es)?|recheios?|cor(?:es)?|modelos?|tamanhos?))?:? (?=(?!(?:o|a|os|as|e|ou|um|uma|se|como|quant\w+|quais|qual|quando|onde|entre|ate|com|na|no)\b)[a-z][^.;\n]*(?:,| ou | e ))/g;
const chosen = (taste: boolean) => (x: string, kind?: string) => (!kind ? (taste ? "sabores " : x) : /^cor/.test(kind) ? "cores " : /^modelo/.test(kind) ? "modelos " : /^tamanho/.test(kind) ? "tamanhos " : "sabores ");
const SIZE_PRICES = /(?:\b(?:pp|p|m|g|gg|xg) r\$ \d+,\d{2}(?:, | e )?){2,}/;
/** "P 18, M 22 e G 25" → a lista de tamanhos com preço */
function sizePrices(t: string): Draft["flavors"] | undefined {
  const all = [...(SIZE_PRICES.exec(t)?.[0] ?? "").matchAll(/([a-z]+) r\$ (\d+),(\d{2})/g)];
  return all.length ? { title: "Tamanho", names: all.map((m) => m[1].toUpperCase()), prices: Object.fromEntries(all.map((m) => [m[1].toUpperCase(), Number(m[2]) * 100 + Number(m[3])])) } : undefined;
}
/** "marmita P, M e G": os tamanhos sem preço. Com um preço só no fim, pode ser o de todos ou o do G: na comida, só vale sem preço */
const SIZE_LIST = /(?<=[a-z]{3}) (?:pp|p|m|g|gg|xg)(?:(?:, | e |, e |\/| )(?:pp|p|m|g|gg|xg)\b)+(?! (?:r\$|a\b|ao\b|ate\b|por\b))/;
/** o mesmo produto em outro tamanho. "Feminino", "usado" e "completa" são outro item */
const SIZE_NAME = /(?: (?:pequen[oa]s?|medi[oa]s?|grandes?|gigantes?|mini|broto|familia|curt[oa]s?|long[oa]s?|\d+(?:,\d)? ?(?:ml|gr?|kg|cm|l|litros?)))+$/;
type PriceOf = (d: Draft) => { cents: number } | undefined;
/** "Marmita pequena", "Marmita média" e "Marmita grande" são uma marmita, com o preço de cada tamanho. Com sabores ou contas diferentes, ficam separadas: o item tem uma lista de escolha só */
function joinSizes(drafts: readonly Draft[], priceOf: PriceOf): Draft[] {
  const parts = (d: Draft) => {
    const size = SIZE_NAME.exec(d.name)?.[0] ?? "";
    const base = d.name.slice(0, d.name.length - size.length);
    // "açaí de 300 ml" é tamanho; "fotos de família" não
    return size && base && (!/ d[eoa]s?$/.test(base) || /^ \d/.test(size)) ? { base: base.replace(/ d[eoa]s?$/, ""), size: size.trim() } : null;
  };
  const out: Draft[] = [];
  const used = new Set<Draft>();
  for (const d of drafts) {
    if (used.has(d)) continue;
    const mine = parts(d);
    const all = mine ? drafts.filter((x) => parts(x)?.base === mine.base) : [];
    const plainOne = mine && drafts.find((x) => x.name === mine.base);
    const fits = all.length > 1 && all.length <= MAX_OPTION_CHOICES && all.every((x) => !x.flavors && !x.unit && !x.packs.length && !x.qty && x.mode !== "quote") && !(plainOne && (plainOne.price || plainOne.unit || plainOne.packs.length || plainOne.flavors));
    if (!fits) {
      out.push(d);
      continue;
    }
    const names = all.map((x) => parts(x)!.size);
    const most = (list: (number | undefined)[]) => Math.max(0, ...list.map((n) => n ?? 0)) || undefined;
    all.forEach((x) => used.add(x));
    out.push({
      ...d,
      name: mine!.base,
      about: all.map((x) => x.about).join(""),
      price: undefined,
      mode: all.some((x) => x.mode === "from") ? "from" : undefined,
      minutes: most(all.map((x) => x.minutes)),
      days: most(all.map((x) => x.days)),
      flavors: { title: "Tamanho", names, prices: Object.fromEntries(all.flatMap((x, n) => (priceOf(x) ? [[names[n], priceOf(x)!.cents]] : []))), each: true },
    });
  }
  // "vendo marmita. Marmita pequena e grande": o nome sozinho já está no item
  return out.filter((d) => !out.some((x) => x !== d && x.flavors?.each && x.name === d.name));
}
/** o que se diz em volta de um preço, sem falar de outro item */
const PRICE_WORD = /^(?:cobr\w+|saem?|saindo|cust\w+|fica[mr]?|val\w+|preco\w*|part\w+|cada|unidade\w*|quilos?|kilos?|metros?|quadrad\w+|litros?|cento|duzia|meia|diarias?|hora\w*|aulas?|sess\w+|visitas?|servico\w*|minutos?|dias?|semanas?|leva\w*|demor\w+|dura\w*|prazo|mais|menos|so|apenas|somente|tudo|todos?|todas?|normal\w*|geral\w*|quase|cerca|media|mult\w+|comeca\w*|minim\w+|pessoas?|cliente|material|incluso|inclusa|cabelo|casa|vista|avista|cartao|dinheiro|encomend\w+|anteced\w+|reais|real)$/;
const WEEKDAY_START = /^(?:n[oa]s? |tod[oa]s? (?:[oa]s? )?|as? |aos? )?(?:segundas?|tercas?|quartas?|quintas?|sextas?|sabados?|domingos?|fim de semana|fins de semana|finais de semana)(?:[- ]feiras?)? (?!(?:a|e|as|ate|das|tem|nao|sim|o|fech\w+|abr\w+|feira|de|n[ao])\b)(?=[a-z])/;
/** "no sábado tem coxinha", "de noite vendo espetinho", "no verão…": diz quando, e a venda vem logo depois */
const WHEN_START = new RegExp(String.raw`^(?:(?:n[oa]s?|a|as|aos?|de|pela|tod[oa]s?(?: [oa]s?)?|durante [oa]) )?(?:segundas?|tercas?|quartas?|quintas?|sextas?|sabados?|domingos?|fi(?:m|ns) de semana|finais de semana|feriados?|manha|tarde|noite|madrugada|verao|inverno|outono|primavera|natal|pascoa|festa junina|fim de ano|almoco|jantar)(?:[- ]feiras?)?,? (?:(?:eu|a gente|nos|tambem) )*(?=(?:${ANY_VERB}|tem|sai|rola)\b (?!d[ea]s? \d|\d))`);
/** "espetinho 8 reais carne, frango e linguiça" */
const PRICE_THEN_FLAVORS = /^((?:[a-z]+ )?(?:espet\w+|paste(?:l|is)|salgad\w+|geladinhos?|trufas?|esfihas?|sorvetes?|picoles?|brownies?|cones?|sucos?)(?: [a-z]+)* r\$ \d+,\d{2})(?: cada)? ((?!(?:o|a|por|cada|ou|e|com|para|no|na|leva|mais)\b)[a-z]+(?: [a-z]+)*(?:(?:, | e )[a-z]+(?: [a-z]+)*)+)$/;
/** comida que se vende por recheio: "10 reais, de ninho e de morango" */
const FILLED = /^(?:marmit|pizza|pastel|pasteis|salgad|bolo|fatia|geladinho|dindin|trufa|cone|suco|acai|brownie|torta|esfiha|coxinha|lanche|hamburguer|sorvete|picole|sanduiche|pudim|copo)/;
/** o que no açougue e nos frios sai por kg, mesmo quando só o primeiro da lista diz */
const BY_KILO = /^(?:picanha|acem|linguica|costela|alcatra|contra ?file|file|patinho|coxao|musculo|maminha|fraldinha|carne|bisteca|pernil|lombo|cupim|coracao|moela|asa|coxa|sobrecoxa|peito|figado|bacon|toucinho|paleta|cordeiro|carneiro|tilapia|peixe|queijo|mussarela|presunto|mortadela)\b(?!.*\b(?:assad|frit|recheado|pronto))/;
const LIST_TITLE = new RegExp(String.raw`^(?:(?:${PLAIN_VERBS}) )?(?:(?:os|as|meus|minhas|nossos|nossas) )*(?:lanches|doces|salgados|bebidas|produtos|porcoes|pratos|sobremesas|roupas|servicos|itens|precos|valores|cardapio): ?(?=[a-z].*r\$)`);
/** [1] = só vale como foto em quem presta serviço: a loja de roupa que quer mostrar vestido quer vender */
const SHOWN = /^(?:e |tambem |eu |a gente )*(?:(quero mostrar|queria mostrar|mostro)|(?:quero |queria )?(?:mostrar )?(?:tenho )?(?:as |algumas |muitas )?fotos d[eoa]s?|ja (?:fiz|fizemos|trabalhei em)) (?!fotos?\b)/;
const NOT_SHOWN = /^(?:trabalhos?|servicos?|cursos?|facul\w+|coisas?|isso|tudo|clientes?|produtos?|prontas?|prontos?|vend\w+|entreg\w+|loja|cardapio)\b/;
const VEHICLE_WORD = "carros?|motos?|caminhao|caminhoes|caminhonetes?|camionetes?|bicicletas?";

/* ------------------------------ ler a história ------------------------------ */

type Story = { drafts: Draft[]; /** trabalhos para mostrar, sem preço */ shown: string[]; course: boolean; forbidden: boolean; medicine: boolean; kind: ServiceKind | null; /** o que o ofício dela mostra em foto (JOBS) */ shows?: readonly string[] };

function readStory(raw: string, { taste, serves, grid }: { /** comida e doce */ taste: boolean; serves: boolean; /** loja de roupa */ grid: boolean }): Story {
  const out: Story = { drafts: [], shown: [], course: false, forbidden: false, medicine: false, kind: null };
  const { text, marks } = markBuilds(tidyText(raw, taste), !serves);
  const washes = /\blava ?(?:rapido|jato)\b/.test(text);
  let job: (typeof JOBS)[number] | undefined;
  let before: Draft[] = [];

  text.split(/[\n;!?]+|\.(?!\d)| \/ /).forEach((line, sentence) => {
    if (ORDER.test(line)) return;
    let s = line
      .replace(/^[\s*•·-]+|^\s*\d{1,2}[ )-]+(?=[a-z])(?! )/, "")
      .replace(WHEN_START, "")
      // "artesanal 32: costela e cupim" são sabores; "marmita 18: arroz e feijão" é o que vem nela
      .replace(/(r\$ \d+,\d{2}): ?(?=[a-z])([^:]+)$/, (x: string, price: string, rest: string) => (!taste || /r\$/.test(rest) || HAS_VERB.test(rest) || NOT_START.test(rest) ? x : /\b(?:arroz|feijao|farofa)\b/.test(rest) ? price : `${price}, sabores ${rest}`))
      // "meus lanches: x-salada 24 e x-bacon 28": o nome geral é só o título da lista
      .replace(LIST_TITLE, "vendo ")
      .replace(/:(?!\d)/g, ", ")
      // "de 50 a 120 reais": vale o menor
      .replace(/(?:(?<!\b(?:kits?|pacotes?|caixas?|combos?) )\bde |(?<=[a-z]{3} )(?<!\b(?:com|de|kits?|pacotes?|leve|das|as) ))(?:r\$ )?(\d+)(?:,(\d{2}))? (?:a|ate) r\$ \d+,\d{2}/g, (_m, n: string, c?: string) => `a partir de r$ ${n},${c ?? "00"}`)
      .replace(/\s+/g, " ")
      .replace(/ ,/g, ",")
      .trim();
    // "corto grama podo arvore limpo terreno"
    if (VERB.exec(s)?.[1]) s = s.replace(GAP_VERBS, ", ");
    s = spokenList(s, Boolean(VERB.exec(s)?.[1]));
    // "sou serralheiro faço portão", "psicóloga atendo online"
    s = s.replace(/^((?:(?:sou|somos) )?([a-z]+)) (?=[a-z])/, (x: string, all: string, word: string) => (all !== word || JOBS.some((j) => j.re.test(word)) ? (new RegExp(`^(?:${ANY_VERB}|atendo)\\b`).test(s.slice(x.length)) ? `${all}, ` : x) : x));
    s = s.replace(new RegExp(`^((?:sou|somos) [^,]*[a-z]{2}) (?=(?:${ANY_VERB})\\b)`), (x: string, all: string) => (/ (?:e|mas|tambem)$|,/.test(all) ? x : `${all}, `));
    s = s.replace(/^([a-z]+) (?=(?:consulta|retorno|sessao|avaliacao|visita|corte)\b)/, (x: string, word: string) => (JOBS.some((j) => j.re.test(word)) ? `${word}, ` : x));
    if (taste) s = s.replace(PRICE_THEN_FLAVORS, "$1, sabores $2");
    s = s.split(/(,(?!\d))/).map(priceList).join("").replace(/,+(?=,)/g, "");
    let sized = sizePrices(s);
    if (sized) s = s.replace(SIZE_PRICES, "#, ").replace(/, $/, "");
    const letters = sized ? undefined : SIZE_LIST.exec(s)?.[0];
    if (letters) {
      // roupa costuma ter um preço só para a grade
      sized = { title: "Tamanho", names: [...new Set(letters.match(/[a-z]+/g)!.filter((x) => x !== "e").map((x) => x.toUpperCase()))], ...(grid ? {} : { each: true }) };
      s = s.replace(letters, " #");
    }
    if (!s) return;
    // "quero mostrar casas prontas", "já fiz formatura": é foto do que já fez, e não item
    const past = SHOWN.exec(s);
    if (past && !/r\$/.test(s) && (!past[1] || serves || out.kind)) {
      const names = s.slice(past[0].length).split(/, | e /).map((x) => x.replace(/^(?:(?:(?:mais de )?\d+|muit[oa]s?|vari[oa]s|meus?|minhas?|uns|umas|um|uma|o|a|os|as|de) )+/, "").replace(TAIL, "").trim());
      out.shown.push(...names.filter((x) => x.length > 3 && x.length <= 60 && x.split(" ").length <= 6 && !NOT_START.test(x) && !NOT_SHOWN.test(x) && !HAS_VERB.test(x) && !FORBIDDEN.test(x)));
      return;
    }
    const here: Draft[] = [];
    const all = () => [...out.drafts, ...here];
    const add = (name: string, extra: Partial<Draft> = {}) => {
      const same = all().find((d) => normalize(d.name) === normalize(name));
      if (same) {
        same.guess &&= extra.guess;
        return same;
      }
      const d: Draft = { name, sentence, packs: [], qty: false, about: "", ...extra };
      here.push(d);
      return d;
    };
    const attach = (targets: readonly Draft[], f: Facts, part: string, confirm = false) => {
      for (const d of targets) {
        d.about += `${part}\n`;
        d.unit ??= f.unit;
        d.qty ||= f.qty;
        for (const p of f.packs) {
          const old = d.packs.find((x) => x.units === p.units);
          if (old) old.price ??= p.price;
          else d.packs.push({ ...p, ...(confirm && p.price ? { confirm } : {}) });
        }
        if (f.cents && !d.price) d.price = { cents: f.cents, confirm };
        d.mode = f.mode ?? d.mode;
        d.minutes ??= f.minutes;
        d.days ??= f.days;
      }
    };
    const named = (part: string) => {
      const names = all().map((d) => d.name);
      const hits = all().filter((d) => whose(part, d.name, names.filter((n) => n !== d.name)) === "own" && stems(d.name).some((w) => stems(part).includes(w)));
      // "a completa muda": a palavra que só um item tem vale mais que a que todos têm
      return hits;
    };

    // "O valor muda com a peça.", "Luzes e progressiva mudam com o tamanho": a frase fala do que já foi dito
    if (STATEMENT.test(s) && !HAS_VERB.test(s.replace(/\b(?:faco (?:um |o |so )?orcamento|dou (?:um |o |so )?(?:preco|valor|orcamento))/g, "")) && !/\br\$/.test(s)) {
      // "o carreto muda com a distância e a mudança é por orçamento": cada metade fala de um
      const halves = s.split(/ e (?=(?:a|o|as|os) )/);
      for (const c of halves.every((h) => STATEMENT.test(h)) ? halves : [s]) {
        const targets = named(c.slice(0, c.search(STATEMENT)));
        attach(targets.length ? targets : before, { ...factsOf(c), minutes: undefined, days: undefined }, c);
      }
      return;
    }

    // "25, 50 e 100 unidades" é uma coisa só
    const only = before.length === 1 ? before[0] : undefined;
    if (taste && only && (only.price || only.packs.length) && !only.flavors && FILLED.test(only.name) && !/\d/.test(s) && !HAS_VERB.test(s)) {
      // "Frango com batata, carne com arroz e tilápia com legumes", logo depois da marmita
      const names = s.split(/, | e /).map((x) => x.trim());
      if (names.length > 1 && names.every((x) => x.includes(" com ") && isName(x))) {
        only.flavors = { title: "Sabor", names };
        return;
      }
    }

    const whole = s.replace(COUNT_LIST, (run) => run.replace(/, /g, "\u0001").replace(/ e /g, "\u0002"));
    const parts = whole.split(/(,(?!\d)| e (?!meia\b|\d{1,2} ?min)| (?:mas|porem|tambem|alem de|mais|ou) )/).map((x) => x.replace(/\u0001/g, ", ").replace(/\u0002/g, " e "));
    let prefix: string[] = [""];
    let verbs: string[] = [];
    let list: string[] | null = null;
    let loose = false;
    let last: Draft | null = null;
    let cutAdj = false;
    let afterJob = false;
    let verbNow = false;
    for (let i = 0; i < parts.length; i += 2) {
      const and = i > 0 && parts[i - 1].trim() === "e";
      let p = parts[i].trim().replace(/^(?:(?:e|tambem|mas|eu|a gente|nos|aqui|hoje|entao|ainda|so|somente|ai|alem disso)(?= ) )+/, "");
      // "Papelaria com xerox": o lugar não é o item
      if (i === 0) p = p.replace(/^[a-z ]+? com /, (x) => (PLACE.exec(x.slice(0, -5))?.[0].trim() === x.slice(0, -5) ? "" : x));
      const soft = p.includes("~");
      p = p.replace(/~/g, "").replace(WHEN_START, "").replace(WEEKDAY_START, "").replace(/^(?:n[oa] (?:minha )?loja )?(?:tem|temos|tenho|rola|sai) (?=.*r\$)|^tem (?!que\b|como\b|jeito\b|dias?\b)/, "vendo ");
      if (i === 0 && sentence === 0) p = p.replace(/^(?:acougue|peixaria|padaria|lanchonete|restaurante|barbearia|salao|hamburgueria|confeitaria|pizzaria|mercadinho|mercearia|borracharia|farmacia|oficina|papelaria|tabacaria|marcenaria|sorveteria|floricultura|pet ?shop|sapataria|otica|brecho) (?!d[eoa]s?\b|com\b|e\b)/, "");
      const priced = p.includes("#") ? sized : undefined;
      p = p.replace(/ ?#/, "").trim();
      if (priced && !p) {
        const target = last ?? before.at(-1);
        if (target) target.flavors ??= priced;
      }
      if (!p || CONTACT.test(p)) continue;
      if (isMedicine(p)) {
        out.medicine = true;
        continue;
      }
      if (out.course && /^(?:material|apostilas?|livros?|uniforme)\b/.test(p)) continue;
      if (FORBIDDEN.test(p) || TO_MINORS.test(p)) {
        out.forbidden = true;
        // "vendo cigarro, vape e isqueiro": o verbo continua valendo para o resto
        prefix = [""];
        continue;
      }
      if (/^nao (?!sei)/.test(p)) break;
      if ((MONTHLY.test(p) || /\bmatriculas?\b|\bem turma\b|\bturmas\b|\bturma de \d/.test(p)) && TEACHES.test(s)) {
        out.course = true;
        // a aula da turma vira curso, com valor por mês; a avulsa, com preço ou por hora, continua item
        const taught = here.findIndex((d) => d === last && TEACHES.test(d.name) && !d.price && !d.unit);
        if (taught >= 0) here.splice(taught, 1);
        last = null;
        continue;
      }

      const who: string[] | null = /^(?:sou|somos|trabalho como|trabalhamos como|atuo como) (.+)/.exec(p) ?? ((i === 0 || afterJob) && /^[a-z]+$/.test(p) && p !== "manicure" && !VERB.test(p) && JOBS.some((j) => j.re.test(p)) ? [p, p] : null);
      afterJob = Boolean(who);
      if (who) {
        job = JOBS.find((j) => j.re.test(who[1])) ?? job;
        out.kind ??= job?.kind ?? null;
        if (job && !all().length) last = add(job.name, { guess: true });
        const f = factsOf(p);
        if (last && f.cents) attach([last], f, p);
        continue;
      }

      const craft = WORKS_WITH.find(([re]) => re.test(p))?.[1];
      if (craft) {
        job = JOBS.find((j) => j.re.test(craft)) ?? job;
        out.kind ??= job?.kind ?? null;
      }

      const f = factsOf(p);
      // "trabalho por diária também", "diária de 200 reais": o dia de quem disse a profissão
      if (job && f.unit === "diaria" && /^(?:(?:trabalho|cobro|tenho)? ?(?:por |a )?|(?:cobro )?r\$ [\d,]+ (?:a |o |por |na )?)(?:dia|diaria)\b/.test(p)) {
        const day = add(`diaria de ${job.day ?? "servico"}`);
        day.guess = false;
        attach([day], f, p);
        last = day;
        continue;
      }

      /* sabores, tamanhos e cores: a lista vai até o fim da frase */
      const intro = /\b(sabor(?:es)?|recheios?|cores|cor|modelos|tamanhos)\b(?: d[eo])? ?/.exec(p);
      // "de ninho, prestígio e maracujá e bolo caseiro também": o bolo já é outro item
      if (list && !(/ tambem$/.test(p) || (loose && last && stems(p)[0] === stems(last.name)[0])) && !f.cents && !VERB.test(p) && !intro) {
        const one = p.replace(/^(?:de|a|o) /, "");
        if (one.length <= 40 && !/^(?:escolhe|ate|pode|varios|muitos|com \d)/.test(one)) list.push(one);
        continue;
      }
      list = null;
      loose = false;
      if (taste && last?.price && !last.flavors && FILLED.test(last.name) && !hasFacts(f) && /^(?:de|do sabor) [a-z]/.test(p)) {
        list = [p.replace(/^(?:de|do sabor) /, "")];
        loose = true;
        last.flavors = { title: "Sabor", names: list };
        continue;
      }
      if (intro && (last || before.length) && !/^(?:faco|vendo|tenho)\b/.test(p)) {
        const title = /^sabor|^recheio/.test(intro[1]) ? "Sabor" : /^cor/.test(intro[1]) ? "Cor" : intro[1] === "tamanhos" ? "Tamanho" : "Modelo";
        const rest = p.slice(intro.index + intro[0].length).trim();
        // preço por tamanho e lista de sabor não cabem no mesmo item: vira um item por tamanho
        for (const group of [here, out.drafts])
          for (const d of group.filter((x) => x.flavors?.prices && (here.includes(x) || before.includes(x)))) {
            const each = Object.entries(d.flavors!.prices!).map(([size, cents]): Draft => ({ ...d, name: `${d.name} ${size.toLowerCase()}`, flavors: undefined, price: { cents, confirm: false } }));
            group.splice(group.indexOf(d), 1, ...each);
            if (before.includes(d)) before = before.flatMap((x) => (x === d ? each : [x]));
            if (last === d) last = each.at(-1)!;
          }
        const targets = here.length ? here : before;
        const listed = Boolean(rest) || /\b(?:sabor(?:es)?|recheios?|cores|modelos|tamanhos): ?[a-z]/.test(line);
        // uma lista só, e só quando é claro de quem: "pizza grande, média e broto" é tudo pizza
        const alike = new Set(targets.map((d) => d.name.replace(LAST_ADJ, "").replace(/ (?:pp|p|m|g|gg|xg)$/, ""))).size === 1;
        const names = rest ? [rest] : [];
        const own = alike || (title === "Sabor" && !listed && targets.length <= 2);
        if (own && (listed || title === "Sabor")) for (const d of targets) d.flavors ??= { title, names };
        // de quem não se sabe, a lista é lida e deixada de fora: sabor não vira produto
        if (listed) list = names;
        continue;
      }

      /* verbo no começo: "instalo, limpo e conserto ar-condicionado" */
      verbNow = false;
      for (let m = VERB.exec(p); m; m = VERB.exec(p)) {
        verbs.push(m[1] ? nounOf(m[1]) : "");
        p = p.slice(m[0].length).replace(/^(?:(?:tambem|muito|so|a|o|as|os|um|uma|meus?|minhas?|nossos?|nossas?) )+/, "").trim();
        verbNow = true;
      }
      if (verbNow) {
        cutAdj = false;
        const place = PLACE.exec(p);
        if (place && !verbs.some(Boolean)) p = p.slice(place[0].length).trim();
        // só o verbo: o nome vem no próximo trecho
        if (!p) continue;
      }
      if (verbs.length) prefix = verbs.every((h) => h === "fotos de" || h === "video de") && verbs.length > 1 ? ["fotos e video de"] : verbs;
      verbs = [];

      /* "pacote de 10 e de 20 fotos", "pacote de 4 sessões por 200" */
      const pack = /^(?:pacotes?|kits?) (?:(?:de|com) )?\d+/.test(p);
      if (pack || (last?.name.startsWith("pacote de") && /^(?:de )?\d+\b/.test(p))) {
        const what = new RegExp(String.raw`\d+ (${PIECES})\b`).exec(s.slice(s.indexOf(p)))?.[1] ?? "unidades";
        // "sessão 90, pacote de 10 por 800": a avulsa e o pacote são o mesmo item
        const single: Draft | undefined = pack && last?.price && !last.unit && (f.cents || f.packs.some((x) => x.price)) && (what === "unidades" || stems(`${last.name} ${last.about}`).includes(stem(what))) ? last : undefined;
        const d: Draft = single ?? (pack ? add(`pacote de ${what}`) : last!);
        const n = Number(/\d+/.exec(p)![0]);
        const label = packLabel(n, what);
        d.packs = [...d.packs.filter((x) => x.units !== n), { units: n, name: label, price: f.packs.find((x) => x.units === n)?.price ?? f.cents }];
        d.qty = true;
        d.about += `${p}\n`;
        last = d;
        continue;
      }
      /* "corte 35, barba 25, corte e barba 55" */
      if (parts[i + 1]?.trim() === "e" && !hasFacts(f) && /r\$/.test(parts[i + 2] ?? "")) {
        const pair = [p, parts[i + 2].replace(/~/g, "")].map((x) => here.find((d) => d.price && d.name === nameOf(x.trim())));
        if (pair[0] && pair[1] && pair[0] !== pair[1]) {
          last = add(`${pair[0].name} e ${pair[1].name}`);
          attach([last], factsOf(parts[i + 2].replace(/~/g, "").trim()), p, parts[i + 2].includes("~"));
          i += 2;
          continue;
        }
      }
      /* "adestro cachorro, 80 a aula": o preço de cada vez */
      if (last && !last.price && !last.unit && f.cents && /^(?:cobro )?r\$ [\d,]+ (?:a|por|cada|o) (?:aula|sessao|visita|atendimento|servico)$/.test(p)) {
        attach([last], f, p, soft);
        continue;
      }
      /* "os dois juntos por 50" */
      if (/^(?:os |as )?(?:dois|duas|combo|juntos)\b/.test(p) && here.length === 2 && !here.some((d) => d.guess)) {
        last = add(`${here[0].name} e ${here[1].name}`);
        attach([last], f, p);
        continue;
      }

      /* "atendo em casa por 120" */
      const sure = here.find((d) => !d.guess);
      if (f.cents && sure && /^(?:atendo|atendimento|vou|em|na) (?:.* )?(?:casa|domicilio)\b/.test(p)) {
        const home = add(`${sure.name} em casa`);
        attach([home], f, p, soft);
        continue;
      }
      let name = nameOf(p);
      const tail = plain(p).slice(name.length);
      /* "salgado para festa e vendo frito na hora" */
      if (last && /^(?:frit|assad|congelad|cozid)[oa]s?$/.test(name)) name = `${last.name.replace(/ (?:frit|assad|congelad|cozid)[oa]s?$/, "")} ${name}`;
      /* "conserto de pneu carro 25, moto 20": o mesmo serviço em cada veículo */
      const ride = last && !verbNow && new RegExp(`^(?:${VEHICLE_WORD})$`).test(name) ? new RegExp(`^(.+?)(?: de)? (?:${VEHICLE_WORD})$`).exec(last.name) : null;
      if (ride && f.cents) {
        last = add(`${ride[1]} de ${name}`);
        attach([last], f, p, soft);
        continue;
      }
      // no lava rápido, "moto 20" é a lavagem da moto
      if (washes && f.cents && !verbNow && new RegExp(`^(?:${VEHICLE_WORD})\\b`).test(name)) name = `lavagem de ${name}`;
      name = name.replace(new RegExp(`^(pneus?) (${VEHICLE_WORD})$`), "$1 de $2");
      // "açaí de 300 ml por 14 e de 500 ml por 20"
      if (last && !verbNow) name = name.replace(/^de (?=\d+ ?(?:ml|gr?|kg|cm|l|litros?)$)/, "");
      /* "pequena, média e grande" */
      if (last && !verbNow && ADJ.test(name) && !(prefix[0] && /^(?:familia|infantil|adulto)$/.test(name))) {
        if (cutAdj) continue;
        last = add(`${last.name.replace(LAST_ADJ, "")} ${name}`);
        attach([last], f, p, soft);
        continue;
      }
      // "roupa feminina e infantil": sozinha e sem preço, é para quem, e não o quê
      if (!last && !verbNow && ADJ.test(name) && !hasFacts(f)) continue;
      /* "projeto de casa e de reforma" */
      if (last && !verbNow && /^d[eoa] [a-z]/.test(name) && last.name.includes(" de ") && isName(name.replace(/^d[eoa] /, ""))) {
        last = add(`${last.name.slice(0, last.name.indexOf(" de "))} ${name}`);
        attach([last], f, p);
        continue;
      }
      /* o que já foi dito, com uma novidade: "convite sai por quantidade", "a completa muda" */
      if (!verbNow && hasFacts(f) && /=|\b(?:muda[mr]?|varia[mr]?|sai|custa|e|leva|fica|depende|dou|vejo)\b/.test(tail)) {
        const old = named(name);
        if (old.length) {
          attach(old, f, p);
          continue;
        }
      }
      // "vendo carros, temos gol e onix": cada um entra em Veículos, com ficha
      const mark = marks.find((x) => name.includes(x.token));
      const real = Boolean(mark) || isName(name, prefix[0] !== "") && !(prefix[0] === "" && saysVehicles([s]));
      if (real) {
        const sibling: Draft | null = last;
        const priceless = and && !verbNow && sibling !== null && sibling.sentence === sentence && !sibling.price && !sibling.packs.length && !sibling.unit;
        for (const h of mark ? [""] : prefix) {
          const full = h && !name.startsWith(h.split(" ")[0]) && !(/^(?:fotos|video) /.test(h) && /^(?:ensaio|album|book|fotos?|video|filmagem)\b/.test(name)) && !/^(?:barra|ajuste|balanceamento|alinhamento|geometria|revisao|limpeza|lavagem|polimento|pintura|reforma|visita)\b/.test(name) ? `${h} ${name}` : name;
          last = add(full);
          attach([last], f, p, priceless || soft);
          if (priced) last.flavors ??= priced;
        }
        // "brigadeiro 130 o cento e beijinho também"
        if (last && sibling?.packs.length && sibling.sentence === sentence && / tambem$/.test(p) && !hasFacts(f)) {
          last.qty = true;
          last.packs = sibling.packs.map((x) => ({ ...x, confirm: true }));
        }
        cutAdj = ADJ.test(/ ([a-z]+)$/.exec(p)?.[1] ?? "") && !LAST_ADJ.test(name);
        continue;
      }
      /* só preço, medida ou prazo: vale para o que veio antes */
      if (hasFacts(f)) {
        // "demora uns 15 dias" fala do último
        if (last && here.length > 1 && !f.cents && !f.unit && !f.qty && !f.mode && /^(?:demora|leva|precisa|com)\b/.test(p)) {
          attach([last], f, p);
          continue;
        }
        // sobrou uma palavra que não é item nem conversa: o preço é de outra coisa
        const rest = name.replace(/^(?:cobr\w+|sai|saem|custa|custam|fica|valor|preco)\b/, "").trim();
        if (f.cents && rest && !rest.split(" ").every((w) => SMALL_WORD.test(w) || NOT_ITEM.has(w))) continue;
        // "quando dá eu levo empada a 9": palavra solta que não é do item, e a loja confirma
        const odd = Boolean(f.cents) && (p.replace(/r\$ [\d,]+/g, " ").replace(/\b(?:com|sem) .*/, " ").match(/[a-z]{4,}/g) ?? []).some((w) => !PRICE_WORD.test(w) && !NOT_ITEM.has(w) && !SMALL_WORD.test(w) && !all().some((d) => stems(`${d.name} ${d.about}`).includes(stem(w))));
        const lacking = (list: readonly Draft[]) => (f.unit || f.qty ? list.filter((d) => !d.unit && !d.qty && !d.price) : f.cents ? list.filter((d) => !d.price) : list);
        // "O quilo sai 75", numa frase nova, fala do último item
        const targets = here.length ? lacking(here) : lacking(f.unit && f.cents ? before.slice(-1) : before);
        const only = last && f.packs.some((x) => x.price) ? [last] : f.cents && last && targets.includes(last) && !f.packs.length && !f.unit ? [last] : targets;
        if (f.cents || f.unit || f.packs.length || f.qty || f.mode || targets.length === 1) attach(only, f, p, soft || odd || (Boolean(f.cents) && targets.length > 1));
      }
    }
    // "vestido, blusa e calça do P ao GG": a grade é de todos da frase
    const { sizes } = readSaid({ story: s, turns: [] }, grid);
    // "blusinha 39,90 e calça 89,90 do 36 ao 46": número é só do item colado nele
    const near = /^\d/.test(sizes[0] ?? "") && here.some((d) => d.price) ? named(/(?:[^,]|,(?=\d))*\b\d{2} (?:ao?|ate(?: o)?) \d{2}\b/.exec(s)?.[0].split(/ e (?=[a-z]{3})/).at(-1) ?? "") : [];
    if (sizes.length > 1) for (const d of near.length ? near : here.length ? here : before) d.flavors ??= { title: "Tamanho", names: sizes.map((x) => x.toUpperCase()) };
    out.drafts.push(...here);
    if (here.length) before = here;
    // "Sou pintor e cobro por m²": o que veio da profissão agora é um item de verdade
    for (const d of here) if (d.guess && (d.unit || d.price)) d.guess = false;
  });
  out.shows = job?.shows;
  for (const d of out.drafts) {
    const mark = marks.find((x) => d.name.includes(x.token));
    if (!mark) continue;
    // "combo 2 açaís 300 ml 25, 500 ml 35": o segundo é o mesmo combo no outro tamanho
    d.name = d.name.replace(/_\d+_?(?:ml|gr?|kg|cm|l|litros?) (?=\d+ ?(?:ml|gr?|kg|cm|l|litros?)$)/, " ");
    const listed = d.flavors?.names.length ? { title: d.flavors.title, names: d.flavors.names, max: 1 } : null;
    const choice = mark.choice?.names.length || mark.choice?.more ? mark.choice : (listed ?? mark.choice);
    // o preço é do conjunto: não há quantidade para escolher
    Object.assign(d, { name: d.name.replace(/_/g, " ").trim(), build: { ...mark, choice }, packs: [], qty: false, unit: undefined, flavors: choice ? mainOf(choice) : undefined });
  }
  for (const d of out.drafts)
    if (d.price && !d.unit && !d.packs.length && BY_KILO.test(d.name) && out.drafts.some((x) => x.sentence === d.sentence && x.unit === "kg" && !x.price?.confirm && BY_KILO.test(x.name))) [d.unit, d.price] = ["kg", { cents: d.price.cents, confirm: true }];
  const sure = out.drafts.filter((d) => !d.guess);
  // a profissão sozinha dá um começo; quando a pessoa já listou o que faz, sobra
  if (sure.length) out.drafts = sure;
  // "quero vender meus bolos. Bolo de cenoura 40": o nome geral sai
  out.drafts = out.drafts.filter((d) => d.price || d.unit || d.packs.length || !/^[a-z]+s$/.test(d.name) || !out.drafts.some((x) => x !== d && x.price && x.name.includes(" ") && stems(x.name)[0] === stems(d.name)[0]));
  // "Faço frete. Frete pequeno 50, grande 120": ficam os que têm tamanho e preço
  out.drafts = out.drafts.filter((d) => d.price || d.unit || d.packs.length || !out.drafts.some((x) => x.price && x.name.startsWith(`${d.name} `) && (ADJ.test(x.name.slice(d.name.length + 1)) || /^(?:pp|p|m|g|gg|xg)$/.test(x.name.slice(d.name.length + 1)))));
  return out;
}
/** a lista principal do combo; as outras vão em `more` */
const mainOf = (choice: NonNullable<Mark["choice"]>): Draft["flavors"] => {
  const { main } = choiceFix(choice, (s) => s);
  return main ? { title: main.title, names: main.names } : undefined;
};
const packLabel = (n: number, what: string) => (what === "unidades" ? packName(n) : `${n} ${what}`);

/* ------------------------------ o caminho ------------------------------ */

const SOLD_BY: Record<MeasureUnit, string> = { kg: "por kg", "100g": "a cada 100 g", l: "por litro", m: "por metro", m2: "por metro quadrado", hora: "por hora", diaria: "por dia" };
/** O conselho do caso: por que os itens que não têm preço simples ficaram assim. Até dois, para caber */
function itemsAdvice(items: readonly GuideItem[]): string {
  const of = (mode: ChargeMode) => items.find((i) => i.fix.mode === mode && i.name.length <= 40);
  const each = items.find((i) => i.fix.build && i.name.length <= 40);
  const [measure, qty, from, quote] = [of("measure"), of("qty"), of("from"), of("quote")];
  const tips = [
    each && `Em ${each.name}, o cliente monta cada um, e o preço é do conjunto.`,
    measure?.fix.unit && `${measure.name} sai ${SOLD_BY[measure.fix.unit]}: o cliente diz quanto quer e já vê o total.`,
    qty && `Em ${qty.name}, o cliente escolhe a quantidade e já vê o preço.`,
    quote && `${quote.name} muda de um pedido para outro: o cliente conta o que quer e você manda o preço.`,
    from && `Em ${from.name}, mostre o menor valor, para o cliente saber de onde parte.`,
  ].filter(Boolean).slice(0, 2);
  return tips.length ? `${tips.join(" ")} Confira${priceMissing(items) ? ", complete o preço que falta" : each?.asks.some((a) => a.kind === "names") ? ", escreva o que o cliente escolhe" : ""} e coloque na loja.` : itemsLead(items);
}

/** trabalho que a foto vende melhor que a lista de preços */
const SHOWABLE = /\b(projetos?|decorac\w+|reformas?|fotos?|ensaios?|video|casamentos?|personalizad\w+|sob medida|pinturas?|texturas?|funilaria|polimento|moveis|movel|bolos? (?:de festa|decorad\w+|de casamento)|mesa de|uniformes?|luzes|progressiva|maquiagem|penteados?|tatuagens?|unhas?|jardinagem|convites?|limpeza depois|clareamento|vitrificacao|higienizacao)\b/;
const BEFORE_AFTER = /\b(reformas?|pinturas?|texturas?|funilaria|polimento|limpeza|higienizacao|luzes|progressiva|jardinagem|vitrificacao|tosa)\b/;
const MANY = /\b(?:muit[oa]s|centenas de|milhares de|mais de (?:r\$ )?\d{3,}[\d.,]*|\d{3,}) (?:\w+ ){0,2}(?:produtos|itens|pecas|modelos|variedades)\b|\bmil(?:hares)? (?:de )?(?:produtos|itens)\b/;

const TIP_PHOTOS = "Escolha de 3 a 8 fotos nítidas de um trabalho que você gostou.";
const andList = (names: readonly string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names.at(-1)}` : (names[0] ?? ""));
/** A ideia de trabalho. A legenda só repete o que a pessoa contou do item: prazo, tempo e opções; sem nada disso, fica em branco */
function workOf(name: string, health: boolean, item?: GuideItem): GuideWork {
  const both = !health && BEFORE_AFTER.test(plain(name));
  const picks = item?.fix.flavors?.items.map((x) => x.name) ?? [];
  const told = item && [
    item.leadDays && `Feito por encomenda, com ${daysText(item.leadDays)} de antecedência.`,
    picks.length > 1 && `${item.fix.flavors!.title === "Sabor" ? "Sabores" : item.fix.flavors!.title === "Tamanho" ? "Tamanhos" : "Opções"}: ${andList(picks)}.`,
    item.minutes && `Leva cerca de ${item.minutes} minutos.`,
  ].filter(Boolean).join(" ");
  const text = told ? `${name}. ${told}` : "";
  return { title: name.slice(0, 60), kind: both ? "BEFORE_AFTER" : "GALLERY", tip: both ? TIP_BEFORE_AFTER : TIP_PHOTOS, shots: shotsFor(name, { both, health }), text: text.length <= MAX_WORK_TEXT ? text : "" };
}

/** `units`: quantos vêm em cada combo ("combo 2 açaís"), que não são preço.
    Dinheiro que a loja escreveu e não coube em item nenhum: melhor avisar do que sumir com ele. Entrega, mínimo, mensalidade e faixa não são de item */
const NOT_LOST = /\b(?:mensalidade|matriculas?|por mes|turmas?|adiciona\w+|acrescimo|borda|mais r\$|cento e|ignor\w+|tir[ae]r?|remov\w+|nao (?:faco|vendo|quero|tenho)|era|antes|promoc\w+|\d+ ?x (?:de )?r?|vezes|r\$ [\d,]+ (?:a|ate) r\$|(?:de|entre) (?:r\$ )?[\d,]+ (?:a|ate|e) (?:r\$ )?\d)/;
function lostPrices(said: Said, items: readonly GuideItem[], gone: readonly (readonly string[])[], units: ReadonlySet<number>): string {
  const used = new Set(items.flatMap((i) => [i.fix.price, ...(i.fix.more ?? []).flatMap((g) => g.items.map((x) => x.price)), ...(i.fix.packs ?? []).map((x) => x.price), ...(i.fix.flavors?.items ?? []).map((x) => x.price), ...i.asks.map((a) => a.value)]));
  // "entrega 5 no centro e 8 na vila": os dois são da entrega
  const fees = (said.text.match(/\b(?:entreg\w+|fretes?|taxas?)\b(?:[^.;,\n]|,(?=\d))*/g) ?? []).flatMap((x) => [...moneyIn(x), ...looseIn(x).map((m) => m.cents)]);
  const lost = [...said.moneys, ...said.loose.filter((m) => !units.has(m.cents / 100))].filter((m) => !fees.includes(m.cents) && !used.has(m.cents) && m.per !== "mes" && !unrelated(m.clause, "") && !NOT_LOST.test(m.clause) && !ORDER.test(m.clause) && !isMedicine(m.clause) && !FORBIDDEN.test(m.clause) && !gone.some((g) => g.some((w) => stems(m.clause).includes(w))));
  const values = [...new Set(lost.map((m) => m.cents))];
  if (!values.length || values.length > 3) return values.length ? "Alguns preços ficaram de fora. Escreva em “Mudar alguma coisa” de que item eles são." : "";
  return `Não achei o lugar de ${values.map((v) => money(v)).join(" e de ")}. Escreva em “Mudar alguma coisa” de que item é.`;
}

/** "Marmita fitness, 300 por mês": o app não cobra todo mês. O que serve é o pacote com as unidades do mês, e só a pessoa sabe quantas são */
type Monthly = { draft: Draft; cents: number; ask?: GuideAsk; /** respondeu, mas sem número: fica o valor do mês, para conferir */ whole?: boolean };
function monthlyOf(drafts: readonly Draft[], { said, talk, spell, visits }: { said: Said; talk: GuideTalk; spell: (s: string) => string; visits: boolean }): Monthly[] {
  const names = drafts.map((d) => d.name);
  const out: Monthly[] = [];
  for (const m of said.moneys.filter((x) => x.per === "mes")) {
    // "faço limpeza de piscina, 250 por mês": sozinho no trecho, é do único item. "Pago 800 de aluguel" não é de ninguém
    const alone = drafts.length === 1 && (m.clause.replace(/r\$ [\d,]+/g, " ").match(/[a-z]{3,}/g) ?? []).every((w) => PRICE_WORD.test(w) || /^(?:mes|mensal|mensais|por|pelo)$/.test(w));
    const draft = drafts.find((d) => !d.price && !d.packs.length && !d.unit && !out.some((x) => x.draft === d) && (ownerOf(m, d.name, names.filter((n) => n !== d.name)) === "own" || alone) && !unrelated(m.clause, d.name));
    if (!draft) continue;
    const what = visits ? "visitas" : "unidades";
    const question = `${spell(draft.name).slice(0, 60)} por ${money(m.cents)} no mês: são quantas ${what}?`;
    const turn = talk.turns.find((t) => normalize(t.question) === normalize(question) && t.answer.trim());
    if (!turn) {
      out.push({ draft, cents: m.cents, ask: { id: `ask-mes-${out.length + 1}`, question, options: visits ? ["1", "2", "4"] : ["10", "20", "30"] } });
      continue;
    }
    const units = Number(/\d{1,4}/.exec(readSaid({ story: `${turn.answer} ${what}`, turns: [] }).text)?.[0] ?? 0);
    if (units > 0) {
      draft.packs = [{ units, name: `${units} ${units === 1 ? what.slice(0, -1) : what} por mes`, price: m.cents }];
      draft.qty = true;
    } else out.push({ draft, cents: m.cents, whole: true });
  }
  return out;
}
const monthlyItem = (item: Omit<GuideItem, "id">, m: Monthly | undefined): Omit<GuideItem, "id"> =>
  m?.whole ? { ...item, description: "Valor por mês.", fix: { mode: "fixed" }, asks: [{ key: "price", label: "Quanto custa por mês?", kind: "money", value: m.cents, required: true }] } : item;

const START: GuideAsk = { id: "ask-comeco", question: "O que combina mais com você?", options: ["Vendo produtos prontos", "Faço por encomenda", "Presto serviço", "Dou aulas"] };
/** resposta a isto conta o que a loja faz; as outras só completam o que já foi dito */
const ASKS_ITEMS = /\bo que (?:voce )?(?:mais )?(?:vende|faz|oferece|cadastr)|\bquais? (?:sao )?(?:os |seus |outros )*(?:produtos|servicos|itens|doces|pratos|lanches)/;

/** As frases da história que falam de um kit em que o cliente escolhe, e a seguinte quando é ela que diz a lista */
function kitParts(parts: readonly string[]): Set<number> {
  const picks = (s: string) => JSON.stringify(markBuilds(tidyText(readSaid({ story: s, turns: [] }).text, false), true).marks.flatMap((m) => m.choice ?? []));
  const out = new Set<number>();
  for (let i = 0; i < parts.length; i += 2) {
    const [alone, both] = [picks(parts[i]), picks(`${parts[i]}. ${parts[i + 2] ?? ""}`)];
    if (alone !== "[]" || both !== picks(parts[i + 2] ?? "")) out.add(i);
    if (out.has(i) && both !== alone && picks(parts[i + 2] ?? "") === "[]") out.add(i + 2);
  }
  return out;
}

/** A sugestão sem IA. Nunca falha: sem entender, faz uma pergunta */
export function localPlan(told: GuideTalk, store: GuideStore): GuidePlan {
  // roupa: as grades saem do texto antes, e cada peça recebe a dela no fim
  const grids = store.trade === "fashion" ? takeSizes(told.story, store.service ? undefined : kitParts) : { text: told.story, runs: [] };
  const talk = { ...told, story: grids.text };
  const free = talk.turns.filter((t) => !t.question.trim() && t.answer.trim());
  const answers: GuideTalk = { story: "", turns: talk.turns.filter((t) => t.answer.trim()) };
  const more = [...free.filter((t) => HAS_VERB.test(plain(t.answer))).map((t) => t.answer), ...talk.turns.filter((t) => ASKS_ITEMS.test(plain(t.question))).map((t) => t.answer)];
  const read = readSaid(talk);
  // "na páscoa vendo ovo de colher a 45": a data não diz de quem é o preço
  const said: Said = { ...read, moneys: read.moneys.map((m) => ({ ...m, clause: m.clause.replace(WHEN_START, ""), near: m.near?.replace(WHEN_START, "") })) };
  const later = readSaid(answers);
  const story = readStory(readSaid({ story: [talk.story, ...more].join("\n"), turns: [] }).text, { taste: store.trade === "food" || store.trade === "sweets", serves: store.service, grid: store.trade === "fashion" });
  const spell = speller([talk.story, ...talk.turns.map((t) => t.answer)].join(" "));

  const vehicles = saysVehicles(said.clauses) || (store.sellsVehicles && isVehicle(said.text));
  const teaches = TEACHES.test(said.text);
  const course = story.course && teaches;
  const asService = store.service ? null : (story.kind ?? (course ? "other" : null));
  const trade: ChargeTrade = asService ?? store.trade;
  const health = store.health || asService === "health";
  const serves = store.service || asService !== null;

  /* "tira a torta", "não faço torta" */
  const gone = free.flatMap((t) => [...plain(t.answer).matchAll(/\b(?:tir[ae]r?|remov[ae]r?|nao (?:faco|vendo|quero|tenho|trabalho com))(?: mais)? ([^,.;\n]+?)(?= e (?:coloc|poe\b|bot|adicion|inclu|acrescent|mud|troc|deix)|[,.;\n]|$)/g)].map((m) => stems(m[1])));
  const pharmacy = isPharmacy(store.category);
  const kept = story.drafts.filter((d) => {
    if (isMedicine(d.name, pharmacy)) {
      story.medicine = true;
      gone.push(stems(d.name));
      return false;
    }
    const own = stems(d.name);
    // "tira a mesa de casamento", dita na história como "mesa de doces para casamento"
    const all = [...own, ...stems(d.about)];
    return !gone.some((g) => g.length > 0 && (g.every((w) => own.includes(w)) || (g.length > 1 && g[0] === own[0] && g.every((w) => all.includes(w)))));
  });
  const all = kept.map((d) => d.name);
  const sizes = sizesFor(all, grids);
  for (const d of kept) if (sizes.has(d.name) && !d.flavors?.prices && !d.build?.choice) d.flavors = { title: "Tamanho", names: sizes.get(d.name)! };
  const priceOf: PriceOf = (d) => {
    const at = { name: d.name, others: all.filter((n) => n !== d.name), fits: (per: Per | undefined) => per === undefined || per === 1 };
    return moneyFor(later, at) ?? d.price ?? moneyFor(said, at);
  };
  const drafts = joinSizes(kept, priceOf);
  const monthly = monthlyOf(drafts, { said, talk, spell, visits: serves });
  /* "P 60, M 90 e G 130" e "sim, cento e meio cento" completam o item da pergunta */
  for (const turn of talk.turns.filter((x) => x.question.trim() && x.answer.trim())) {
    const about = stems(turn.question);
    const d = drafts.find((x) => about.includes(stems(x.name)[0]));
    if (!d) continue;
    const answer = readSaid({ story: "", turns: [turn] }).turns;
    const f = factsOf(answer);
    if (!d.price) d.flavors ??= sizePrices(answer);
    if (f.packs.length && !d.packs.length && !d.price && !d.unit) [d.packs, d.qty] = [f.packs, true];
    if (f.unit && !d.unit && !d.price && !d.qty && !d.flavors) d.unit = f.unit;
  }
  const unsure: GuideAsk[] = [];
  for (const d of drafts) {
    if (!d.build || d.build.choice) continue;
    const question = buildAsk(spell(d.name).slice(0, 60));
    const turn = talk.turns.find((x) => normalize(x.question) === normalize(question) && x.answer.trim());
    const choice = turn ? readBuildAnswer(turn.answer, d.build.build) : null;
    if (!turn) unsure.push({ id: `ask-monta-${unsure.length + 1}`, question, options: BUILD_ANSWERS });
    if (choice) [d.build, d.flavors] = [{ ...d.build, choice }, mainOf(choice)];
  }
  const names = drafts.map((d) => d.name);
  const known = knownItems(store);
  const items = uniqueItems(drafts.map((d) => monthlyItem(itemOf(d, { trade, names, said, later, spell, known }), monthly.find((m) => m.draft === d))), MAX_GUIDE_ITEMS);

  const works: GuideWork[] = items
    .filter((i) => (SHOWABLE.test(plain(i.name)) || (story.shows && !/^(?:visita|diaria)\b/.test(plain(i.name)))) && !/^pacote/i.test(i.name))
    .slice(0, MAX_GUIDE_WORKS)
    .map((i) => workOf(i.name, health, i));

  // só disse a profissão, a visita ou a diária: ideias do que esse ofício costuma mostrar
  for (const name of [...story.shown, ...(works.length || story.shown.length ? [] : (story.shows ?? []))]) {
    if (works.length >= MAX_GUIDE_WORKS) break;
    const title = spell(name);
    if (gone.some((g) => g.length > 0 && g.every((w) => stems(name).includes(w))) || works.some((w) => normalize(w.title) === normalize(title))) continue;
    works.push(workOf(title, health));
  }

  const t = said.text;
  const many = (MANY.test(t) || story.medicine) && !serves;
  const shows = story.shown.length > 0 || /\b(?:mostrar|trabalhos prontos|ja fiz|portfolio|v(?:e|er|eem) (?:as? )?fotos?)\b/.test(t);
  const wanted: (GuideStepId | false)[] = [
    vehicles && "vehicles",
    course && "course",
    (many || story.medicine) && "on-request",
    (works.length > 0 || shows) && (serves || shows || works.length >= items.length / 2) && "works",
    serves && (/\bhora marcada|\bagend\w+/.test(t) || ["beauty", "pet", "health"].includes(trade)) && "agenda",
    /\bentreg\w+|\bdelivery\b/.test(t) && "delivery",
    // no combo que o cliente monta, as escolhas já vão no próprio item
    !serves && !(items.length > 0 && items.every((i) => i.fix.build)) && (/\badicion\w+|\bacrescimos?\b|\bextras?\b|\bborda\b|\bescolhe (?:a|o|os|as)\b/.test(t)) && "addons",
    (many || /\bcardapio\b/.test(t)) && !serves && "read-menu",
    /\bpromoc\w+|\bdesconto\b/.test(t) && "deals",
    /\bde (?:segunda|terca|quarta) a\b|\bdas \d+\w* as \d+/.test(t) && "hours",
  ];
  const allQuote = items.length > 0 && items.every((i) => i.fix.mode === "quote");
  const want: GuideLead = vehicles ? "vehicles" : course ? "course" : many && items.length < 3 ? "on-request" : works.length && (allQuote || shows) ? "works" : "items";
  // entrega, horário e desconto não dizem o que a loja vende: ainda falta perguntar
  const nothing = !items.length && !works.length && !wanted.some((id) => id && !["delivery", "hours", "deals", "agenda"].includes(id));
  const asks = nothing && !story.forbidden && askRounds(talk.turns) < MAX_ASK_ROUNDS && !talk.turns.some((x) => normalize(x.question) === normalize(START.question)) ? [START] : askRounds(talk.turns) < MAX_ASK_ROUNDS ? [...unsure, ...monthly.flatMap((m) => m.ask ?? [])].slice(0, MAX_ASKS) : [];
  // não entendeu nem depois de perguntar: ainda assim mostra por onde começar
  if (nothing && !asks.length) wanted.push(serves || /\bservicos?\b|\baulas?\b|\bencomendas?\b/.test(t) ? "works" : "read-menu");
  const { lead, steps } = settle(want, wanted.flatMap((id): GuideStep[] => (id ? [{ id, why: STEP_INFO[id].why }] : [])), { items: items.length, works: works.length, serves, vehicles, teaches });

  const advice = nothing ? "Conte com suas palavras o que você vende ou faz, por exemplo: faço bolo de festa e vendo fatia." : lead === "works" && items.some((i) => i.fix.mode !== "quote") ? PRICED_WORKS_ADVICE : lead === "items" ? itemsAdvice(items) : LEAD_ADVICE[lead];
  const out = [story.forbidden && NOT_ALLOWED, story.medicine && MEDICINE_OUT].filter(Boolean);
  const lost = items.length ? lostPrices(said, items, gone, new Set(drafts.flatMap((d) => d.build?.build.units ?? []))) : "";
  return {
    heard: nothing ? "Ainda não entendi o que você vende ou faz." : "Montei um começo com o que você escreveu.",
    lead,
    advice: [...out, advice, lost].filter(Boolean).join(" "),
    asks, items, works, steps, asService,
    source: "rules",
  };
}

/* ------------------------------ dúvida ou sugestão ------------------------------ */

/** "como cadastro coxinha a 6?": o que vem depois do verbo é o item */
const SELL_ASK = /^.*?\b(?:cadastr\p{L}+|coloc\p{L}+|vend\p{L}+|anunci\p{L}+|p[oô]r|ponho) /iu;
const HOW = /\b(?:como|onde|qual|quais|quanto|por que|porque|pq|cade)\b|\bo que (?:e|=|faco)\b/;
/** O que as regras respondem: a dúvida, quando a pessoa só perguntou; senão, a sugestão */
export function localReply(talk: GuideTalk, store: GuideStore): GuideReply {
  const last = talk.turns.at(-1);
  // resposta a uma pergunta do assistente não é dúvida ("Tem como, sim")
  const asking = !last ? talk.story : last.question.trim() ? "" : last.answer;
  const place = placeOf(store);
  const help = asking && (helpReply(asking) ?? (!talk.before && isChange(asking) ? lastResort(asking, place) : null));
  if (help) return help;
  const { before } = talk;
  if (before?.items.length && last?.answer.trim()) {
    // a loja pode virar serviço nesta sugestão: os itens da tela já estão nesse ramo
    const { asService } = localPlan({ story: talk.story, turns: talk.turns }, store);
    const trade: ChargeTrade = asService ?? store.trade;
    const health = store.health || asService === "health";
    const tools: EditTools = {
      plan: (t) => localPlan(t, asService ? { ...store, trade, service: true } : store),
      spell: speller(talk.turns.map((t) => t.answer).join(" ")),
      work: (title, item) => workOf(title, health, item),
      trade,
      known: knownItems(store),
      pharmacy: isPharmacy(store.category),
    };
    const at = { ...talk, before };
    if (!asking) return { ...answerPlan(at, tools), asService };
    const doubt = readDoubt(asking, place);
    // "como tiro um item?" é pergunta; "dá pra tirar a torta?" e "quero mudar o preço da coxinha" são pedidos
    const edited = doubt && HOW.test(plain(doubt.asked)) ? null : editPlan(at, tools);
    if (doubt && !edited?.changed) return answerDoubt(doubt, place);
    if (edited) return { ...edited.plan, asService };
  }
  const doubt = asking && readDoubt(asking, place);
  if (doubt) {
    const items = (story: string) => localPlan({ story, turns: [] }, store).items.length > 0;
    const told = plain(doubt.rest);
    // contou o que faz e perguntou no meio: monta a sugestão
    const [top] = rankTopics(doubt.asked, place);
    // "vendo feijoada só no sábado, como deixo só no sábado?": a história só explica a pergunta
    const story = (HAS_VERB.test(told) || /\d/.test(told)) && items(doubt.rest);
    const mixed = story && (/\d/.test(told) || !top || !answerDoubt(doubt, place).answer || !stems(doubt.asked).some((w) => stems(doubt.rest).includes(w)));
    if (!mixed && needsPerson(doubt.asked)) return answerDoubt(doubt, place);
    // "como faço para vender meus bolos?", "como cadastro coxinha a 6?": a pergunta diz o que ela vende
    if (!mixed && (!top || top.topic.id === "cadastrar-item")) {
      const tells = plain(doubt.asked);
      if ((HAS_VERB.test(tells) || SELL_ASK.test(doubt.asked) || /\d|\bmeus?\b|\bminhas?\b/.test(tells)) && items(doubt.asked)) return localPlan(talk, store);
      const story = doubt.asked.replace(SELL_ASK, "Vendo ");
      if (!last && story !== doubt.asked && readSaid({ story, turns: [] }).moneys.length && items(story)) return localPlan({ story, turns: [] }, store);
    }
    if (!mixed) return answerDoubt(doubt, place);
  }
  const plan = localPlan(talk, store);
  const nothing = asking && !plan.items.length && !plan.works.length && plan.asks.some((a) => a.id === START.id);
  return (nothing && lastResort(asking, place)) || plan;
}

type Scene = { trade: ChargeTrade; names: readonly string[]; said: Said; later: Said; spell: (s: string) => string; known: Known };
function itemOf(d: Draft, { trade, names, said, later, spell, known }: Scene) {
  const goods = isGoods(trade);
  const name = spell(d.name);
  const hint = suggestMode(name, trade);
  const others = names.filter((n) => n !== d.name);
  const packs = d.packs.filter((p) => p.units > 1);
  // "trufa 5 reais ou 6 por 25": uma também dá para pedir
  if (packs.length && packs.every((p) => p.price) && d.price && !d.price.confirm) packs.unshift({ units: 1, price: d.price.cents, ...(/\bsess/.test(packs[0].name ?? "") ? { name: "1 sessao" } : {}) });
  const quantity = packs.length > 0 || d.qty;
  // pintor fala "o metro" e quer dizer o metro quadrado
  const unit = d.unit === "m" && /\b(?:pintura|textura|grafiato|piso|azulejo|porcelanato|gesso|reboco|grama|parede|telhado|assentamento)\b/.test(d.name) ? "m2" : d.unit;
  const mine = unit && !(goods && (unit === "hora" || unit === "diaria")) ? unit : undefined;
  const fits = (per: Per | undefined) => (mine ? per === undefined || per === mine || per === d.unit : per === undefined || per === 1);
  // "fotos" está em toda frase de fotógrafo: quem diz de quem é o preço é "casamento"
  const subject = d.name.replace(/^(?:fotos|video|fotos e video) de /, "");
  // o que a pessoa respondeu depois vale mais que a história
  const heard = quantity ? undefined : (moneyFor(later, { name: subject, others, fits }) ?? d.price ?? moneyFor(said, { name: subject, others, fits }));
  // "alugo mesa por 40 o dia" numa loja de produto: não há preço por dia, e a loja confirma o valor
  const told = heard && goods && !mine && (d.unit === "hora" || d.unit === "diaria") ? { ...heard, confirm: true } : heard;
  const natural: ChargeMode = goods || trade === "beauty" || trade === "pet" || trade === "health" ? "fixed" : trade === "auto" ? "from" : "quote";
  const listed = Boolean(d.flavors?.prices || d.flavors?.each);
  const mode: ChargeMode = listed ? (d.flavors!.each && d.mode === "from" ? "from" : "fixed") : d.mode === "quote" ? (told ? "from" : "quote") : quantity ? "qty" : mine ? "measure" : (d.mode ?? (told ? "fixed" : hint && hint.mode !== "qty" ? hint.mode : natural));
  const flavors = d.flavors && {
    title: d.flavors.title,
    items: [...new Map(d.flavors.names.map((n) => [normalize(n), { name: d.flavors!.title === "Tamanho" && !d.flavors!.each ? n : spell(n), ...(d.flavors!.prices?.[n] ? { price: d.flavors!.prices[n] } : {}) }])).values()].slice(0, MAX_OPTION_CHOICES),
    max: 1,
    ...(d.flavors.each ? { each: true as const } : {}),
  };
  const lists = d.build?.choice ? choiceFix(d.build.choice, spell) : null;
  if (flavors && lists?.main && (pickMany(flavors.title) || lists.main.max > 1)) flavors.max = lists.main.max;
  else if (flavors && flavors.title === "Sabor") flavors.max = choiceMax(said.clauses.join("\n"), flavors.items.length, flavors.items.length);
  // "cento 75 coxinha": o valor está solto na frase, a loja confirma
  const loose = (units: number) => said.loose.find((m) => m.per === units && !unrelated(m.clause, d.name) && ownerOf(m, d.name, others) !== "other")?.cents;
  return makeItem({
    name,
    description: "",
    section: "",
    why: "",
    trade, mode,
    unit: mode === "measure" ? (mine ?? hint?.unit) : undefined,
    price: listed ? undefined : told,
    packs: packs.length
      ? packs.map((p) => {
          const price = p.price ?? moneyFor(later, { name: d.name, others, fits: (per) => per === p.units })?.cents;
          const guess = price ? undefined : loose(p.units);
          return { ...p, name: p.name && spell(p.name), price: price ?? guess, ...(guess ? { confirm: true } : {}) };
        })
      : undefined,
    flavors: flavors && flavors.items.length === 1 ? { ...flavors, items: [] } : flavors,
    ...(d.build?.choice ? { build: d.build.build, more: lists?.more } : {}),
    about: d.about,
    saysUnit: Boolean(mine),
    saysQty: d.qty,
    minutes: d.minutes,
    leadDays: d.days,
    known,
  });
}
