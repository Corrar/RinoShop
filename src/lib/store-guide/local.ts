import { isGoods } from "@/components/painel/charge/form";
import type { ChargeMode, ChargeTrade } from "@/lib/charge-mode";
import { MAX_OPTION_CHOICES } from "@/lib/cart";
import { packName } from "@/lib/item-check/build";
import { plain, suggestMode } from "@/lib/item-check/suggest";
import { daysText } from "@/lib/made-to-order";
import type { MeasureUnit } from "@/lib/measure";
import type { ServiceKind } from "@/lib/service-kinds";
import { cleanDuration } from "@/lib/service-questions";
import { hidesPrice } from "@/lib/trade-fill";
import type { TradePack } from "@/lib/trade-packs";
import { centsToInput, money, parseMoney } from "@/lib/format";
import { monthlyKit } from "@/lib/monthly";
import { normalize } from "@/lib/utils";
import { cleanReturnDays } from "@/lib/service-product";
import { carriedItem, type CarriedItem } from "./carried";
import { speller } from "./spell";
import { BUILD_ANSWERS, buildAsk, choiceFix, markBuilds, pickMany, readBuildAnswer, type Mark } from "./builds";
import { TIP_BEFORE_AFTER, askRounds, choiceMax, cleanPlan, settle } from "./clean";
import { sizesFor, takeSizes } from "./clothes";
import { MONTHLY_WHY, itemKey, knownItems, makeItem, uniqueItems, type Known } from "./item";
import { isMonthAsk, monthPacks, monthQuestion, monthlyOn, oddText, takeMonths, withMonthAnswers } from "./months";
import { MAX_ASKS, MAX_ASK_ROUNDS, MAX_GUIDE_ITEMS, MAX_GUIDE_WORKS, MAX_WORK_TEXT } from "./limits";
import { ORDER, hasNotice, lostPrices, lostText, usedIn, withLost, withoutNotice } from "./lost";
import { answerLost, askLost } from "./lost-ask";
import { isLostTap } from "./lost-tap";
import { fromLeast, PIECES, looseIn, moneyFor, moneyIn, ownerOf, rangeIn, readSaid, stem, stems, unrelated, whose, type Per, type Said } from "./said";
import { answerDoubt, helpReply, isChange, lastResort, needsPerson, placeOf, rankTopics, readDoubt, type Place } from "./doubt";
import { LOST, answerPlan, beforeOf, editPlan, type EditTools } from "./edit";
import type { DeedPlace } from "./deeds/types";
import { isDayTalk, moneyWritten, splitOrders } from "./deeds/read";
import { personAnswer, speaksOfPerson } from "./private";
import { shotsFor } from "./shots";
import { spokenList } from "./spoken";
import { LEAD_ADVICE, PRICED_WORKS_ADVICE, STEP_INFO, itemsLead, priceMissing } from "./steps";
import { answerItems, asksList, craftFor, droppedBy, fitsCraft, isCraftWord, QUOTE_WHY, quoteFor, listText, mindful, monthItem, nextAsk, offerList, readyItems, saidOnlyCraft, saidReturn, isTap, servedBy, serviceIn, servicesFor, sideOf, soldIn, toldCraft, wishOf, withCustom, withNote, withoutWish } from "./trade";
import type { GuideAnswer, GuideAsk, GuideItem, GuideLead, GuidePlan, GuideReply, GuideStep, GuideStepId, GuideStore, GuideTalk, GuideWork } from "./types";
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
  String.raw` ?\b(?:(?<=[a-z0-9)] )(?:agora|hoje|n?es[st]a semana)|por encomenda|sob encomenda|sob orcamento|depois de ver|(?:cobrad[oa]s? )?a parte|a partir d[eao]|(?:para|pra)(?! (?:bebe|crianca|cachorro|gato|carro|moto)s?\b)|pro|pros|\d+ (?:pedacos?|fatias|andares)|eu|dou|vejo|so vendo|em(?! (?:pote|tubo|barra|gel|gesso|po|pedaco|fatias?|acrilico|mdf|couro|croche|trico)\b)|n[oa]s?(?! (?:estrada|pote|brasa|palha|chapa|espeto|copo|palito|tesoura|maquina)\b)|(?<!cafe )(?:d[ea] |a |pela )?(?<!cafe da )(?:manha|tarde|noite|madrugada)|(?:de |toda )?(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)s?|\d+(?: ?[-/] ?| | (?:a|ate|ou) )\d+ ?(?:h|hs|horas?|min\w*)|\d{1,2} ?h? as \d|\d+ ?(?:h|hs|horas?|min\w*|fotos?|sessoes|aulas)|a combinar|d[oa]s? (?:pp?|m|g|gg|\d+)\b|quando|porque|pois|que|desde|ate|ha \d+|leva|demora|dura|sai|custa|sao|e|muda|varia|depende|conforme|dependendo|sob consulta|com (?:\d+|r|o|a|os|as|um|uma|hora|prazo|vari[oa]s|muit[oa]s?|mensalidade|entrega|frete|preco|desconto|dias|qualidade|carinho|sabor(?:es)?|turmas?)|tambem|todos?|toda|ja|la|aqui|mais barat\w+|a domicilio|so tem|ne|ai|como|onde|mesmo|esta|estao|estou|voces?|cobra|entreg\w+|nao(?! alcool)|(?<!x-)tudo|por (?!favor)[a-z]+)(?![a-z0-9]).*$| ?(?:r\$|:|=).*$`,
);
/** "marmita pequena, média e grande": só o que muda no nome do item de antes */
const ADJ = /^(?:(?:bem )?(?:pequen[oa]|medi[oa]|grande|gigante|mini|broto|simples|complet[oa]|basic[oa]|premium|inteir[oa]|masculin[oa]|feminin[oa]|infantil|adult[oa]|avuls[oa]|familia|individual|dupl[oa]|tripl[oa]|compost[oa]|curt[oa]|long[oa]|usad[oa]|nov[oa]|seminov[oa]|lata|latinha|garrafa|long neck)s?(?: |$)|\d+ ?(?:ml|gr?|kg|cm|l|litros?)(?: |$))+$/;
const LAST_ADJ = /(?: (?:pequen[oa]|medi[oa]|grande|gigante|mini|broto|simples|complet[oa]|basic[oa]|premium|inteir[oa]|masculin[oa]|feminin[oa]|infantil|adult[oa]|avuls[oa]|familia|individual|dupl[oa]|tripl[oa]|curt[oa]|long[oa]|usad[oa]|nov[oa]|seminov[oa]|lata|latinha|garrafa|long neck)s?| \d+ ?(?:ml|gr?|kg|cm|l|litros?))+$/;

/** o lugar, e não o que ele vende */
const PLACE = /^(?:loja|lojinha|hamburgueria|brecho|padaria|lanchonete|barbearia|salao|studio|estudio|mercado|mercadinho|mercearia|restaurante|pizzaria|confeitaria|doceria|oficina|borracharia|acougue|papelaria|farmacia|sorveteria|acaiteria|marcenaria|serralheria|tabacaria|peixaria|perfumaria|distribuidora|bar|cafeteria|floricultura|pet ?shop|escola|escolinha|consultorio|clinica|atelie|garagem|empresa|negocio|boutique|lava ?(?:jato|rapido)|chacara|casa de [a-z]+|deposito)\b(?: de (?!com\b)[a-z]+)?(?: (?:pequen[oa]|feminina|infantil|em casa|aqui))*(?: (?:e|com|de|onde|que))?(?: (?:vendo|faco|tem|temos))? ?/;

/** trecho que começa assim fala da loja ou da pessoa, não de um item */
const NOT_START =
  /^(?:nao|nunca|ninguem|serve|servem|voces|estou|esta|faz|tem que|taxas?|moc[oa]|cheg(?:o|ou)|cancel\w+|perdi|apag\w+|esquec\w+|aparec\w+|cobra|sem|cade|precos?|valor(?:es)?|orcamentos?|cada|todos?|todas?|toda|minha|meu|meus|minhas|nossa|nosso|ele|ela|eles|voce|cliente|clientes|dono|gente|pessoal|obrigad[oa]|oi|ola|bom dia|boa|me|se|so|sou|somos|estou|ando|era|eram|foi|fui|vou|vai|ser|ja|ha|desde|ate|entre|durante|com|em|n[oa]s?|por|para|pra|d[eoa]s?|que|quem|como|onde|quando|qual|quais|quanto|porque|pois|isso|esse|essa|este|esta|aceito|aceitamos|financi\w+|entreg\w+|atend\w+|abr(?:o|e|em|imos)|abert[oa]s?|fech(?:o|a|am|amos|ado)|cobr(?:o|a|amos|ando)|busc(?:o|a|amos)|lev(?:o|a|amos)|retir(?:o|a|ada)|compr(?:o|a|amos)|envi(?:o|a|amos)|mand(?:o|a|amos)|alunos?|garantia|combin\w+|receb\w+|quer(?:o|ia|em|emos)?|gost(?:o|a|amos|aria)|precis\w+|consig\w+|pos(?:so|sivel)|acho|am[ao]|comecei|comec\w+|trabalh\w+|mor(?:o|a|amos|am)|fic(?:a|o|ou|am|amos)|funcion\w+|parcel\w+|atu(?:o|amos)|estud(?:o|ei|ante)|aprend\w+|ajud\w+|sei|deix\w+|tir[ae]\w*|remov\w+|mud(?:a|am|ar|ei|ou|e)|troc(?:a|ar) (?:o|a|os|as)|tudo|nada|algo|alguma?s?|outr\w+|vari[oa]s|muit[oa]s?|pouc[oa]s?|mais|menos|bem(?! casad)|hoje|ontem|agora|sempre|(?:as )?vezes|etc|acompanh\w+|melhor\w*|ingredientes?|custos?|gast\w+|nes?ces+\w+|minim\w+|pedidos? minim\w+|povo|fregues\w*|peg(?:o|a|amos)|peco|peca (?!de\b)|segunda|terca|quarta|quinta|sexta|sabado|domingo|feriados?|perto|longe|aqui|la)\b/;
/** palavra que sozinha não é item: ocasião, pessoa, pagamento, lugar, conversa */
const NOT_ITEM = new Set(
  "antecedencia dias prazos festa festas aniversario aniversarios evento eventos casamentos empresa empresas escola escolas noiva noivas madrinha madrinhas crianca criancas cliente clientes familia amigos lojas loja casa casas cidade regiao bairro centro rua praca escritorio consultorio obra tarde noite manha dia semana mes ano anos hora horas minutos pix cartao dinheiro credito debito boleto troca qualidade carinho amor preco precos valor valores orcamento prazo experiencia ajuda produto produtos item itens coisa coisas servico servicos trabalho trabalhos pronta prontos encomenda encomendas delivery entrega retirada promocao desconto unidade unidades quantidade quantidades tamanho tamanhos cor cores sabor sabores opcao opcoes modelo modelos estampa tema online presencial treino redes sociais tudo nada sexta sabado domingo segunda feira mae pai avo filha filho marido esposa funcionarios gente carro carros moto motos caminhao caminhonete meio litro quilo kg cento duzia estoque cardapio movimento agendamento pequeno medio porte turma mensalidade matricula foto fotos atendimento domicilio zap whatsapp telefone link instagram pagina conta aplicativo app tem caro barato preto preta branco branca azul verde vermelho vermelha amarelo amarela cinza marrom bege roxo roxa pedido pedidos resto".split(" "),
);
/** "faz aquilo lá", "ajeita o trem ali": aponta para alguma coisa sem dizer o nome dela */
const VAGUE = /\b(?:aquil[oa]|isso|disso|nisso|ali|bagulho|(?:trem|negocio|coisas?)(?! de\b))(?= |$)/;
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
  // "plano do mês 4 cortes 120": os 4 cortes são o que vem no plano
  const whole = /\b\d+ fotos?\b|\b(?:plano|assinatura|mensalidade)\b.*\b\d+ [a-z]{4,}/.test(part);
  const shoot = whole && byPack.length === 1 ? byPack[0] : undefined;
  const units = shoot || (whole && main && !byPack.length) ? [] : [...new Set([...byPack.map((m) => m.per as number), ...[...said.units].filter((n) => n > 1)])].sort((a, b) => a - b);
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
  if (p.length < 2 || p.length > 60 || words.length > 7 || NOT_START.test(p) || !/[a-z]{2}/.test(p) || /r\$|(?<![_\d])\d{3}(?! ?(?:ml|gr?|cm|mm|btus?|w|litros?|folhas|paginas)\b)/.test(p) || (p.replace(/\b\dx\d\b/, "").match(/\d+/g) ?? []).length > 1 || /\bmil (?:itens|produtos)|\bitens$/.test(p) || /\b(?:gratis|gratuit[oa]|inclus[oa])\b/.test(p) || /^(?:loja|lojinha|deposito|comercio|foto d[ao])\b/.test(p) || (!verbal && PLACE.exec(p)?.[0].trim() === p) || VAGUE.test(p)) return false;
  const main = words.filter((w) => !SMALL_WORD.test(w) && !/^\d/.test(w));
  return main.length > 0 && (verbal || /^fotos? de /.test(p) || !main.every((w) => NOT_ITEM.has(w))) && !VERBISH.test(words[0]) && main.every((w) => w.length < 4 || /[aeiouy]|_\d/.test(w)) && !/^(?:fotos?|trabalhos?) d[eoa]s? (?:trabalhos?|servicos?)/.test(p);
}

/** "corte, barba e sobrancelha 70": os nomes sem número, até o que traz o preço */
function together(first: string, parts: readonly string[], from: number): { names: string[]; part: string; at: number; cents: number } | null {
  const names = [nameOf(first)];
  for (let i = from + 2; i < parts.length && names.length < 3; i += 2) {
    const part = parts[i];
    const [end, sep] = [/r\$/.test(part), parts[i - 1].trim()];
    if (sep !== "e" && sep !== ",") return null;
    names.push(nameOf(part.replace(/~/g, "").trim()));
    if (end) return sep === "e" && names.every(Boolean) && new Set(names).size === names.length ? { names, part, at: i, cents: moneyIn(part)[0] ?? 0 } : null;
    if (hasFacts(factsOf(part))) return null;
  }
  return null;
}

const COUNT_LIST = new RegExp(String.raw`(?<![\d,.]|\$ )\b\d{1,5}(?:, \d{1,5})*(?: e \d{1,5})?(?= ?${PIECES}\b)`, "g");

/* ------------------------------ arrumar o texto ------------------------------ */

/** ordem para o assistente, no meio da história: não fala de item nenhum */
const CONTACT = /\b(?:zap|whats\w*|telefone|link|instagram|ligue|liga|chama(?:r|m)?)\b/;
const OPENING = /^(?:abert[oa]s?|abr(?:o|e|imos)|fech(?:o|a|amos)|funciona\w*)\b/;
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
  const maybe = looseIn(chunk);
  const loose = maybe.map((m) => ({ at: m.at, end: m.end, text: `r$ ${centsToInput(m.cents)}~` }));
  // sem nenhum preço certo, dois números seguidos já parecem uma lista: a loja confirma cada um
  if (written.length + loose.length < 2 && !maybe.some((m) => m.timed)) return chunk;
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
/** "quero vender X", "gostaria de oferecer X", "vou começar a vender X": o jeito de pedir não é nome. "Quero vender mais" e "vender pelo app" não dizem o quê */
const WISH = /\b(?:eu )?(?:quero|queria|queremos|gostaria de|vou|vamos|pretendo|preciso|desejo|penso em|pensando em) (?:(?:tambem|so) )?(?:(?:comecar|passar|voltar) a )?(vender|oferecer|cadastrar|anunciar|(?:colocar|botar|por) (?:a|na) (?:venda|loja|lista)) (?=[a-z\d])(?!(?:mais|menos|muito|tudo|bem|melhor|rapido|sempre|hoje|agora|isso|pel[ao]s?|por|n?[oa]s? (?:app|aplicativo|internet|site|loja|whatsapp|instagram|cidade)|n[oa]s?|em|com|para|pra|pro|sem|e|ou|a (?:prazo|vista)|fiado|online|parcelado|de (?:novo|noite|dia))\b)/g;
/** o que se vende por peso. Numa lista só disso, "por quilo" no fim é de todos */
const WEIGHED = "(?:banana|maca|laranja|mamao|melancia|melao|uva|manga|limao|goiaba|abacate|abacaxi|morango|pera|maracuja|tomate|batata(?: doce)?|cebola|cenoura|alho|abobora|abobrinha|mandioca|pepino|pimentao|beterraba|chuchu|inhame|berinjela|quiabo|repolho|vagem|legumes?|verduras?|frutas?|carnes?(?: moida)?|frango|linguica|costela|picanha|acem|patinho|alcatra|contrafile|bacon|toucinho|peixe|tilapia|camarao|queijo|presunto|mussarela|mucarela|mortadela|salame|feijao|arroz|milho|amendoim|castanhas?|racao|graos|temperos?)s?";
const ALL_WEIGHED = new RegExp(String.raw`(?<![a-z])(${WEIGHED}(?:, ${WEIGHED})*,? e ${WEIGHED}) (por (?:quilo|kg|kilo))(?![a-z])`, "g");
function tidyText(text: string, taste: boolean): string {
  const party = /fotograf|film[oa]|festa|decor|vestido|convite|buffet/.test(text);
  return text
    // "meu produto é bolo caseiro"
    .replace(/\bmeus? (?:produtos?|servicos?|trabalhos?|negocio|forte) (?:principa(?:l|is) )?(?:=|e|sao) /g, "vendo ")
    .replace(WISH, "vendo ")
    .replace(ALL_WEIGHED, (_x, names: string, by: string) => `${names.replace(/, | e /g, (sep) => ` ${by}${sep}`)} ${by}`)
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
    .replace(/\bbanho e tosa (?=(?:pequen|medi|grande|r\$ ))/g, "banho_e_tosa ")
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
/* ------------------------------ o que ela explica embaixo do item do cadastro ------------------------------ */

const SIZE_NAMES = "pequen[oa]s?|medi[oa]s?|grandes?|gigantes?|curt[oa]s?|long[oa]s?|brot(?:o|inho)s?";
const SIZE_WORD = `(?:pp|p|m|gg|g|xg|${SIZE_NAMES})`;
/** "40 pequeno, 50 médio, 60 grande", sem R$ e sem artigo: ao lado do tamanho, o número é o preço */
const BARE_SIZE = new RegExp(String.raw`(?<![\w,.]|\$ )(\d{1,4})(,\d{2})?(?![\d%]|,\d)(?:(?= (?:(?:cabelos?|portes?|tamanhos?) )?(?:${SIZE_NAMES})\b)|(?<=\b(?:${SIZE_NAMES}) \d{1,4}(?:,\d{2})?)(?= (?:(?:e|cabelos?|portes?|tamanhos?) )*(?:${SIZE_NAMES})\b))`, "g");
/** "P é 40", "pequeno por 40", "médio: 50" */
const SIZE_THEN = new RegExp(String.raw`\b(${SIZE_WORD})(?::|,)?(?: (?:e|=|por|a|custa|sai|sai por|fica|fica por))? r\$ (\d+,\d{2})`, "g");
/** "R$ 40 o pequeno", "40 reais para o porte médio" */
const THEN_SIZE = new RegExp(String.raw`r\$ (\d+,\d{2})(?: (?:e|=|o|a|no|na|pro|para|pra|do|da|de|cada|porte|tamanho|cabelo))* (${SIZE_WORD})\b`, "g");
const SIZE_ONLY = /^(?:pp|p|m|g|gg|xg|pequen[oa]s?|medi[oa]s?|grandes?|gigantes?|curt[oa]s?|long[oa]s?|brot(?:o|inho)s?|tamanhos?|cabelos?|quero|por|para)$/;
/** O que se diz em volta de um tamanho e do preço dele. Preço numa frase só disso é de algum tamanho */
const SIZE_TALK = new RegExp(String.raw`^(?:${SIZE_WORD}|r|e|o|a|os|as|no|na|pro|do|da|de|porte|tamanhos?|cabelos?|quero|cobr\w+|por|para|pra|custa|sai|saem|fica|cada|reais|agora|tem|sao|preco|\d+)$`);
/** "pequeno r$ 40", "40 grande": um tamanho e o preço dele, e mais nada */
const SIZE_PRICED = new RegExp(String.raw`^(?:${SIZE_WORD} r\$ [\d,]+|(?:r\$ )?[\d,]+ (?:o |a )?${SIZE_WORD})$`);
const saysSize = new RegExp(String.raw`\b${SIZE_WORD}\b`, "g");
/** "P é 40, M é 50 e G é 60", "40 o pequeno, 50 o médio e 60 o grande": o item é o do cadastro, com um preço para cada tamanho.
    Quem começa pelo preço diz o tamanho depois. "unclear": ela falou de tamanhos, mas sobra um preço ou um tamanho, e ninguém chuta */
function toldSizes(typed: string): NonNullable<Draft["flavors"]> | "unclear" | undefined {
  const text = typed.replace(BARE_SIZE, (_x: string, n: string, c = ",00") => `r$ ${n}${c}`);
  // "com bebida 30" e "entrega 5" são de outra coisa
  const talk = text.split(/[,;\n.](?!\d)| e /).filter((c) => (c.match(/[a-z]+|\d+/g) ?? []).every((w) => SIZE_TALK.test(w)));
  const told = new Set((text.match(saysSize) ?? []).map(sizeName));
  if (told.size < 2 || !/r\$/.test(text)) return undefined;
  const sizeFirst = text.search(new RegExp(String.raw`\b${SIZE_WORD}\b`)) < text.indexOf("r$");
  const found = sizeFirst ? [...text.matchAll(SIZE_THEN)].map((m) => [sizeName(m[1]), parseMoney(m[2])] as const) : [...text.matchAll(THEN_SIZE)].map((m) => [sizeName(m[2]), parseMoney(m[1])] as const);
  const spare = talk.flatMap((c) => [...c.matchAll(/r\$ (\d+,\d{2})/g)].map((m) => parseMoney(m[1]))).filter((cents) => !found.some((f) => f[1] === cents));
  if (found.length !== told.size || new Set(found.map((f) => f[0])).size !== told.size || spare.length) return "unclear";
  return { title: "Tamanho", names: found.map((f) => f[0]), prices: Object.fromEntries(found) };
}
/** "medio" → "Médio", "gg" → "GG" */
const sizeName = (w: string) => (w.length < 3 ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1)).replace(/^Medi/, "Médi");
/** a frase do preço só fala do preço: "agora é 60", "vou cobrar 45". "No sábado 60", "criança 30" e "entrega 10" são de outra coisa */
const JUST_PRICE = /^(?:agora|pass\w+|nov[oa]|quero|vou|para|pra|com|por|ess[ea]|est[ea]|isso|ele|ela|item|servico|produto|cobr\w+|coloc\w+|mud\w+|corrig\w+|cust\w+|saem?|fica|val\w+|precos?|certo|corret[oa]|era|antes|partir|tempo|leva\w*|demora\w*|dura\w*|min\w*|horas?|diarias?|quilos?|kilos?|metros?|quadrad\w+|litros?|cada|unidades?|reais|real|sob|orcamentos?)$/;
/** "P 40" é de um tamanho só */
const ONE_SIZE = /\b(?:pp|p|m|g|gg|xg)\b/;
const UNDECIDED = /\b(?:nao sei|duvida|sera que|nao tenho certeza)\b/;
/** "sem preço", "tira o preço", "não quero que o preço apareça" */
const NO_PRICE = new RegExp(
  [
    String.raw`\bsem (?:(?:mostrar|por|colocar|divulgar) )?(?:o |os )?(?:precos?|valor(?:es)?)\b`,
    String.raw`\bnao (?:(?:quero|vou|gosto de|gostaria de|pode|posso|precisa) )?(?:que (?:apareca|mostre\w*|divulgue\w*|coloque\w*) |(?:mostr|divulg|coloc|coloq|aparec|exib)\w+ |por |diz\w+ )(?:o |os |meu |nenhum )?(?:precos?|valor(?:es)?)\b`,
    String.raw`\bnao quero (?:(?:que )?(?:o |os |meu |nenhum )?(?:precos?|valor(?:es)?) (?:aparec\w+|a mostra|mostrand\w+|expost\w+|public\w+|n[oa]\b)|(?:o |os |nenhum )?(?:precos?|valor(?:es)?)(?= *(?:$|[,.;!\n])))`,
    String.raw`\b(?:que o |que os |meu |o )?(?:precos?|valor(?:es)?) nao (?:apareca\w*|(?:pode\w*|deve\w*|precisa\w*|e para|e pra) (?:aparecer|mostrar))\b`,
    // "não tira o preço" e "não quero esconder o preço" dizem o contrário
    String.raw`(?<!\bnao (?:\w+ ){0,3})\b(?:tir|remov|apag|escond|ocult|omit)\w+ (?:o |os |meu |esse |este )?(?:precos?|valor(?:es)?)\b`,
  ].join("|"),
);
const QUOTE_WORDS = String.raw`(?:sob|por|faco|peca|pede|pedir|mando|passo) (?:um |o )?orcamento\b|sob consulta\b|a combinar\b`;
/** "quero deixar sob orçamento", em qualquer lugar da frase */
const QUOTED = new RegExp(String.raw`\b(?:${QUOTE_WORDS})`);
/** "não é sob orçamento", "tira o sob orçamento": ela quer o preço à vista */
const NOT_QUOTED = new RegExp(String.raw`\b(?:nao|nem) (?:\w+ |= ){0,4}(?:${QUOTE_WORDS})|\b(?:tir|remov)\w+ (?:o |esse |isso de )?(?:${QUOTE_WORDS})`);
/** pergunta sobre o jeito de cobrar, com ou sem o ponto: "como deixo sob orçamento", "dá pra deixar...?" */
const ASKS_WAY = /\?|^(?:\W*(?:oi|ola|e|mas) )*(?:como|onde|o que|qual|quais|quanto|quando|por que|porque|pq|da (?:pra|para)|tem como|posso|devo|sera|compensa|vale a pena|existe)\b/;
/** O jeito de cobrar que ela escreveu sem valor nenhum: "hide" = o preço não aparece; "show" = ela não quer sob orçamento */
function wayIn(text: string, name = ""): "hide" | "show" | undefined {
  if (UNDECIDED.test(text) || ASKS_WAY.test(text.trim())) return undefined;
  if (NOT_QUOTED.test(text)) return "show";
  // o pedaço precisa falar só do preço, ou do item. "Entrega a combinar" e "os outros são sob orçamento" são de outra coisa: na dúvida, o preço fica
  const own = stems(name);
  return text.split(/[;\n!]|[.,](?!\d)| e | mas | porque | pois /).some((c) => (NO_PRICE.test(c) || QUOTED.test(c)) && (c.match(/[a-z]{3,}/g) ?? []).every((w) => WAY_TALK.test(w) || own.includes(stem(w)))) ? "hide" : undefined;
}
/** o que se diz para esconder o preço, sem falar de mais nada */
const WAY_TALK = /^(?:tem|quero|queria|prefiro|gost\w+|pode\w*|vou|precis\w+|deix\w+|fic\w+|coloc\w+|coloqu\w+|bot\w+|mud\w+|troc\w+|pass\w+|faz\w*|faco|ser|sou|sao|sob|por|para|pra|com|sem|nao|nem|que|como|so|somente|apenas|sempre|mesmo|agora|aqui|favor|melhor|orcamentos?|consulta|combinar|peca|pede|pedir|mando|mandar|passar|dou|dar|precos?|valor(?:es)?|meu|esse|este|isso|dele|dela|nenhum|item|servico|produto|loja|site|app|tir\w+|remov\w+|apag\w+|escond\w+|ocult\w+|omit\w+|mostr\w+|divulg\w+|exib\w+|aparec\w+|apareca\w*|expost\w+|public\w+|diz\w+|dev\w+|cobr\w+|trabalh\w+|tudo|cada|caso|antes|depois|ver)$/;
/** o que se diz em volta de uma faixa de preço. "No sábado" e "para criança" são de outra coisa */
const RANGE_TALK = /^(?:vari\w+|entre|faixa|minimo|maximo|mais|menos|media|geral\w*|normal\w*|depend\w+|ate|tudo)$/;
const WHY_VARIES = /[ ,]*\b(?:depend\w+|conforme|de acordo|varia\w* (?:com|conforme|de acordo|pel[oa])).*$/;
type Told = Partial<Facts> & { flavors?: Draft["flavors"]; /** "sob orçamento", "não quero mostrar o preço" */ hides?: boolean; /** "não quero sob orçamento" */ shows?: boolean; /** a faixa de preço que ela disse: os dois valores já foram lidos */ range?: readonly number[] };
/** O que a explicação muda no item. Na dúvida, fica o que ela já tinha escrito no cadastro */
function toldOf(c: CarriedItem, said: Said): Told {
  const f = factsOf(said.text);
  const flavors = toldSizes(said.text);
  // falou de tamanhos e não deu para casar cada preço com o seu: fica o do cadastro, e o aviso diz os que sobraram
  if (flavors === "unclear") return { minutes: f.minutes, days: f.days, cents: c.cents ?? undefined };
  if (flavors) return { flavors, minutes: f.minutes, days: f.days };
  const way = said.moneys.length ? undefined : wayIn(said.text, c.name);
  if (way === "hide") return { hides: true, minutes: f.minutes };
  if (way === "show") return { ...f, mode: undefined, shows: true, cents: c.cents ?? undefined };
  // "horário a combinar": fala de outra coisa, e o jeito de cobrar fica
  if (f.mode === "quote" && (QUOTED.test(said.text) || NO_PRICE.test(said.text))) f.mode = undefined;
  const name = stems(c.name);
  const news = [...new Set(said.moneys.filter((m) => m.cents !== c.cents && (typeof m.per !== "number" || m.per === 1) && m.per !== "mes" && !unrelated(m.clause, c.name) && !ONE_SIZE.test(m.clause) && (m.clause.replace(/r\$ [\d.,]+/g, " ").match(/[a-z]{3,}/g) ?? []).every((w) => JUST_PRICE.test(w) || name.includes(stems(w)[0]))).map((m) => m.cents))];
  const unsure = UNDECIDED.test(said.text);
  // "entre 40 e 80", "varia de 40 a 80": o menor vira o "a partir de", e o maior nunca é o preço
  const range = rangeIn(said.text);
  if (range) {
    const about = (said.text.split(/[;\n.](?!\d)|,(?!\d)/).find((x) => x.includes(range.said)) ?? "").replace(range.said, " ").replace(WHY_VARIES, " ");
    // "de 8 a 12" num corte de 45 é horário, e não preço
    const hours = Boolean(c.cents && range.max <= 2400 && range.max * 2 < c.cents);
    const own = !unsure && !hours && !unrelated(about.replace(/\b(?:minimo|maximo)\b/g, " "), c.name) && (about.replace(/r\$ [\d.,]+/g, " ").match(/[a-z]{3,}/g) ?? []).every((w) => JUST_PRICE.test(w) || RANGE_TALK.test(w) || name.includes(stems(w)[0]));
    return own ? { ...f, mode: "from", cents: range.min, range: [range.min, range.max] } : { ...f, mode: undefined, cents: c.cents ?? undefined };
  }
  return { ...f, ...(unsure ? { unit: undefined, mode: undefined } : {}),
    // "quero mudar o preço para 22" muda o preço, e não o jeito
    ...((news.length === 1 || /\bnao (?:\w+ ){0,2}(?:mud|alter)\w+/.test(said.text)) && f.mode === "from" && !/\ba partir\b/.test(said.text) ? { mode: undefined } : {}),
    cents: c.cents ? (news.length === 1 ? news[0] : c.cents) : f.cents };
}

/** "leva 45 min. também faço barba por 30": o que fala do item do cadastro, sem os pedaços de outro item. Depois do outro, só volta a ser dele quando diz o nome, ou um tamanho com preço ("tosa 30, pequeno 40, grande 60") */
function aboutItem(text: string, name: string, others: readonly Pick<Draft, "name" | "price">[]): string {
  const says = (piece: string, n: string) => stems(n).length > 0 && stems(n).every((w) => stems(piece).includes(w));
  let other: Pick<Draft, "name" | "price"> | undefined;
  return text.split(/([\n;!?]+|[.,](?!\d)| e )/).map((piece, i) => {
    if (i % 2) return other ? "\n" : piece;
    const next = others.find((o) => says(piece, o.name));
    if (next) other = next;
    else if (says(piece, name) || (other?.price && SIZE_PRICED.test(piece.trim()))) other = undefined;
    return other ? "" : piece;
  }).join("");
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
/** "meu horário é 10 às 18", "meu sinal é 20": é dela, e não é o que ela vende */
const NOT_MINE = /^(?:nome|loja|preco|valor|pedido|entrega|taxa|minimo|mensalidade|hora|aluguel|custo|gasto|meta|lucro|horario|expediente|sinal|equipe|idade|telefone|celular|whatsapp|zap|numero|endereco|intervalo|desconto|agenda|comiss(?:ao|oes)|senha|media|ponto|cadeira|tempo|porcentagem|limite|salao|prazo|salario|filh[oa]|experiencia|atendimento|pix|conta|salario|bairro|cidade|rua)s?$/;
/** "cobro 40 no sábado", "10 no pix": o dia e o jeito de pagar não são itens */
const NOT_CHARGED = /^(?:pix|cartao|cartoes|dinheiro|boleto|credito|debito|entrega|sinal|total|final|inicio|comeco|minimo|maximo|media|mes|semana|dia|hora|segunda|terca|quarta|quinta|sexta|sabado|domingo|feriado|fim|retorno|atacado|varejo|loja|salao|domicilio|casa|pequen\w+|medi\w+|grande|curt\w+|long\w+|primeir\w+|segund\w+|ultim\w+|pacote|kit|combo|unidade|cento|duzia|quilo|kg|metro|maior|menor|preco|valor|taxa|agenda)\b/;
const CHARGED = String.raw`r\$ (\d+,\d{2}) (?:n[oa]s?|pel[oa]s?) ([a-z]{2,}(?: (?!e\b|r\$)[a-z]+){0,3})(?=,|$| e )`;
const CHARGED_ONE = new RegExp(CHARGED, "g");
const CHARGED_FOR = new RegExp(String.raw`(?:^|, )(?:(?:eu )?cobr(?:o|amos) |(?<!, ))${CHARGED}(?:(?:, | e )${CHARGED})*`);
const LIST_TITLE = new RegExp(String.raw`^(?:(?:${PLAIN_VERBS}) )?(?:(?:os|as|meus|minhas|nossos|nossas) )*(?:lanches|doces|salgados|bebidas|produtos|porcoes|pratos|sobremesas|roupas|servicos|itens|precos|valores|cardapio): ?(?=[a-z].*r\$)`);
/** [1] = só vale como foto em quem presta serviço: a loja de roupa que quer mostrar vestido quer vender */
const SHOWN = /^(?:e |tambem |eu |a gente )*(?:(quero mostrar|queria mostrar|mostro)|(?:quero |queria )?(?:mostrar )?(?:tenho )?(?:as |algumas |muitas )?fotos d[eoa]s?|ja (?:fiz|fizemos|trabalhei em)) (?!fotos?\b)/;
const NOT_SHOWN = /^(?:trabalhos?|servicos?|cursos?|facul\w+|coisas?|isso|tudo|clientes?|produtos?|prontas?|prontos?|vend\w+|entreg\w+|loja|cardapio)\b/;
const VEHICLE_WORD = "carros?|motos?|caminhao|caminhoes|caminhonetes?|camionetes?|bicicletas?";

/* ------------------------------ ler a história ------------------------------ */

type Story = { drafts: Draft[]; /** trabalhos para mostrar, sem preço */ shown: string[]; course: boolean; forbidden: boolean; medicine: boolean; kind: ServiceKind | null; /** o que o ofício dela mostra em foto (JOBS) */ shows?: readonly string[] };

function readStory(raw: string, { taste, serves, grid, joint, carried }: { /** comida e doce */ taste: boolean; serves: boolean; /** loja de roupa */ grid: boolean; /** a profissão vende os dois juntos ("manicure e pedicure")? */ joint: (name: string) => boolean; /** o item do cadastro */ carried: { name: string; cents: number } | null }): Story {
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
      // "fica entre 40 e 80", "no mínimo 40 e no máximo 80": vale o menor
      .replace(/\b(?:(?:fica|varia|custa|sai|cobro|=|no) )*(?:entre|minimo) .*$/, (x: string) => (/^(?:entre|minimo)/.test(rangeIn(x)?.said ?? "") ? fromLeast(x) : x))
      .replace(/\bvaria (?=de (?:r\$ )?\d)/g, "")
      // "de 50 a 120 reais": vale o menor
      .replace(/(?:(?<!\b(?:kits?|pacotes?|caixas?|combos?) )\bde |(?<=[a-z]{3} )(?<!\b(?:com|de|kits?|pacotes?|leve|das|as) ))(?:r\$ )?(\d+)(?:,(\d{2}))? (?:a|ate) r\$ \d+,\d{2}/g, (_m, n: string, c?: string) => `a partir de r$ ${n},${c ?? "00"}`)
      .replace(/\s+/g, " ")
      .replace(/ ,/g, ",")
      .trim();
    s = s.replace(/\bmeia hora\b/g, "30 minutos");
    // "corte 30 45min barba 20 30min": sem a vírgula, a barba sumiria atrás do tempo do corte
    s = s.replace(/(\d ?(?:min(?:utos?)?|h(?:oras?)?)) (?=(?!(?:e|ou|a|ate|mais|de|por|cobr\w+) )[a-z]{3,}(?: [a-z]+){0,3} \d+(?: ?[-/] ?| )\d+ ?(?:min|h))/g, "$1, ");
    // "corto grama podo arvore limpo terreno"
    // "meu corte é 40": o item é o corte
    s = s.replace(/(^|, | e )(?:[oa]s? )?(?:meu|minha)s? (?=([a-z]{3,})(?: [a-z=]+){0,4} r\$)/g, (x: string, start: string, word: string) => (NOT_MINE.test(word) || (!taste && /^(?:almoco|jantar|cafe|lanche)s?$/.test(word)) ? x : start));
    // "cobro 40 no corte e 30 na barba". Em "entrega 5 no centro e 8 na vila", quem manda é a entrega
    s = s.replace(CHARGED_FOR, (run: string) => run.replace(/^(?:, )?(?:eu )?(?:cobr(?:o|amos) )?/, (x: string) => (x.startsWith(",") ? ", " : "")).replace(CHARGED_ONE, (x: string, price: string, name: string) => (NOT_CHARGED.test(name) ? x : `${name} r$ ${price}`)));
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
        // embaixo do item do cadastro, "suco 5, P 18, M 22": o suco já tem o seu preço, e os tamanhos são do item
        if (target && !(carried && target.price)) target.flavors ??= priced;
      }
      // "aberto a partir de 10h" é o horário da loja, e não o jeito de cobrar do corte
      if (!p || CONTACT.test(p) || (OPENING.test(p) && !/r\$/.test(p))) continue;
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
      /* "corte 35, barba 25, corte e barba 55", na mesma linha ou em outra: o preço é dos dois juntos */
      const set = hasFacts(f) ? null : together(p, parts, i);
      if (set) {
        const old = set.names.map((n) => (n === carried?.name ? carried.cents : all().find((d) => d.name === n)?.price?.cents));
        const most = Math.max(0, ...old.map((c) => c ?? 0));
        const name = `${set.names.slice(0, -1).join(", ")} e ${set.names.at(-1)}`;
        // "coxinha 6. Coxinha e refrigerante 5": os dois não saem por menos que um, então o preço é do refrigerante
        if (old.every(Boolean) || (set.names.length === 2 && (joint(name) || (most > 0 && set.cents > most)))) {
          last = add(name);
          attach([last], factsOf(set.part.replace(/~/g, "").trim()), p, set.part.includes("~"));
          i = set.at;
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
/** O conselho do caso: por que os itens que não têm preço simples ficaram assim. Até dois, para caber. O que a loja já tem não entra de novo */
function itemsAdvice(all: readonly GuideItem[]): string {
  const items = all.filter((i) => !i.exists);
  if (!items.length && all.length) return "Confira o preço e mude se precisar.";
  const of = (mode: ChargeMode) => items.find((i) => i.fix.mode === mode && i.name.length <= 40);
  const each = items.find((i) => i.fix.build && i.name.length <= 40);
  const [measure, qty, from, quote] = [of("measure"), of("qty"), of("from"), of("quote")];
  const tips = [
    each && `Em ${each.name}, o cliente monta cada um, e o preço é do conjunto.`,
    measure?.fix.unit && `${measure.name} sai ${SOLD_BY[measure.fix.unit]}: o cliente diz quanto quer e já vê o total.`,
    qty && `Em ${qty.name}, o cliente escolhe a ${monthlyOn(qty) ? "duração" : "quantidade"} e já vê o preço.`,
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

/** quer mostrar o que já fez */
const SHOWS = /\b(?:mostrar|trabalhos prontos|ja fiz|portfolio|v(?:e|er|eem) (?:as? )?fotos?)\b/;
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

/** `goods`: o ramo da loja de produto quando a sugestão já virou serviço. `sold` false: o "vendo" do texto não é dela. `list` false: a lista da tela já existe, e o item novo entra com o nome que ela escreveu */
type PlanAs = { goods?: ChargeTrade; sold?: boolean; list?: boolean };
/** A sugestão sem IA. Nunca falha: sem entender, faz uma pergunta */
export function localPlan(full: GuideTalk, store: GuideStore, { goods = store.trade, sold = true, list = true }: PlanAs = {}): GuidePlan {
  // o item que veio do cadastro já está pronto: só a explicação dela é lida como história
  const carried = carriedItem(full.story);
  const told = carried ? { ...full, story: carried.extra } : full;
  // roupa: as grades saem do texto antes, e cada peça recebe a dela no fim
  const grids = store.trade === "fashion" ? takeSizes(told.story, store.service ? undefined : kitParts) : { text: told.story, runs: [] };
  const mine = craftFor(told, store);
  // o que sai por mês também: "3 meses 600" não é preço nem quantidade de outro item. Aula é curso, e tem o caminho dela
  const byMonth = store.service && monthlyKit(mine?.id ?? store.pack) && (mine || !TEACHES.test(plain(told.story))) ? takeMonths(readSaid({ story: told.story, turns: [] }).text) : null;
  const months = byMonth?.items ?? [];
  // a resposta "3 meses por R$ 600,00" é da duração, e não preço de outro item
  const talk = { ...told, turns: told.turns.filter((t) => !isMonthAsk(t.question)), story: months.length ? byMonth!.text : grids.text };
  const free = talk.turns.filter((t) => !t.question.trim() && t.answer.trim());
  const answers: GuideTalk = { story: "", turns: talk.turns.filter((t) => t.answer.trim()) };
  const more = [...free.filter((t) => HAS_VERB.test(plain(t.answer))).map((t) => t.answer), ...talk.turns.filter((t) => ASKS_ITEMS.test(plain(t.question))).map((t) => t.answer)];
  const read = readSaid(talk);
  // "40 45 min" embaixo do item: pode ser o preço e o tempo, e o aviso diz o número
  const first = carried && looseIn(`item ${plain(talk.story)}`).find((m) => m.timed && m.at === 5);
  if (first) read.loose.push({ cents: first.cents, clause: "" });
  // o que sobrou perto do que é por mês e não tem dono aparece no aviso
  if (months.length) read.loose.push(...looseIn(talk.story).filter((m) => !read.loose.some((x) => x.cents === m.cents)).map((m) => ({ cents: m.cents, clause: "" })));
  // "na páscoa vendo ovo de colher a 45": a data não diz de quem é o preço
  const said: Said = { ...read, moneys: read.moneys.map((m) => ({ ...m, clause: m.clause.replace(WHEN_START, ""), near: m.near?.replace(WHEN_START, "") })) };
  const later = readSaid(answers);
  const wish = carried ? null : wishOf(talk, mine);
  // "o logotipo começa em 400" é "a partir de"
  const starts = (t: string) => t.replace(/\b(?:comec(?:a|am)|part(?:e|em)) (?:em|de|com|d[oa]s?) (?=r\$)/g, "a partir de ");
  const story = readStory(starts(readSaid({ story: [mine ? withoutWish(talk.story, mine) : talk.story, ...more].join("\n"), turns: [] }).text), { taste: store.trade === "food" || store.trade === "sweets", serves: store.service, grid: store.trade === "fashion", joint: (name) => Boolean(mine && / (?:e|\+) /.test(serviceIn(mine, name)?.name ?? "")), carried: carried && { name: plain(carried.name), cents: carried.cents ?? 0 } });
  const spell = speller([told.story, ...talk.turns.map((t) => t.answer)].join(" "));

  const vehicles = saysVehicles(said.clauses) || (store.sellsVehicles && isVehicle(said.text));
  const teaches = TEACHES.test(said.text) && store.month?.course !== false;
  const course = story.course && teaches;
  // loja de comida ou de roupa segue pelo ramo dela, a não ser que a profissão contada seja de atendimento
  const craft = mine && !course && (store.service || ((story.kind || (store.trade === "retail" && !vehicles)) && fitsCraft(mine, story.drafts.map((d) => d.name)))) ? mine : null;
  const asService = store.service ? null : (story.kind ?? craft?.kind ?? (course ? "other" : null));
  const trade: ChargeTrade = asService ?? store.trade;
  /* "vendo móveis e faço frete": só o frete é serviço */
  const sells = sold ? soldIn(talk) : () => false;
  const side = sideOf(goods, store.service && goods !== store.trade ? (store.trade as ServiceKind) : asService, { pack: craft, sells, told: store.service || story.kind !== null });
  const health = store.health || asService === "health";
  const serves = store.service || asService !== null;

  /* "tira a torta", "não faço torta" */
  const gone = free.flatMap((t) => [...plain(t.answer).matchAll(/\b(?:tir[ae]r?|remov[ae]r?|nao (?:faco|vendo|quero|tenho|trabalho com))(?: mais)? ([^,.;\n]+?)(?= e (?:coloc|poe\b|bot|adicion|inclu|acrescent|mud|troc|deix)|[,.;\n]|$)/g)].map((m) => stems(m[1])));
  const pharmacy = isPharmacy(store.category);
  if (carried && FORBIDDEN.test(plain(carried.name))) story.forbidden = true;
  if (carried && isMedicine(plain(carried.name), pharmacy)) story.medicine = true;
  const sized = carried ? toldSizes(read.text) : undefined;
  const kept = story.drafts.filter((d) => {
    // embaixo do item do cadastro, só o que tem nome e preço é outro item. "Pequeno 40" é o tamanho dele
    if (carried && (d.guess || !(d.price || d.flavors?.prices))) return false;
    if (carried && d.name.split(" ").every((w) => SIZE_ONLY.test(w))) {
      // com os tamanhos lidos, ou quando não deu para casar preço e tamanho, nada disso é outro item
      if (sized) return false;
      d.name = `${plain(carried.name)} ${d.name}`;
    }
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
  // só disse o ofício, ou pediu a lista: entra o que a profissão costuma oferecer. Quem contou os serviços fica com os seus
  const bare = (d: Draft) => !d.price && !d.unit && !d.packs.length && !d.mode && !d.flavors && !d.minutes && !d.days && !priceOf(d);
  const onlyCraft = kept.length ? kept.every((d) => bare(d) && (d.guess || (craft && isCraftWord(craft, d.name)))) : !story.drafts.length && !story.forbidden && !story.medicine && !SHOWS.test(said.text) && toldCraft(talk);
  // "monta minha lista com botox capilar e selagem": pediu a lista e disse os serviços, então valem os dela
  const wished = wish && (!kept.length || onlyCraft || isTap(talk, mine)) ? wish : null;
  // disse o ofício e o que cobra por mês: já contou o serviço dela
  const craftOnly = onlyCraft && !months.length;
  const ready = craft && !carried && (wished ?? (list && (craftOnly || (!kept.length && !months.length && !story.forbidden && !story.medicine && asksList(talk, craft))) ? servicesFor(craft, talk) : null));
  const drafts = ready || (onlyCraft && months.length) ? [] : joinSizes(kept, priceOf);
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
  const back = craft && saidReturn(talk.story);
  const own = (ready ? readyItems(ready, { trade, known }) : drafts.map((d) => {
    const mine = side(spell(d.name));
    return withCustom(monthlyItem(itemOf(d, { trade: mine, names, said, later, spell, known }), monthly.find((m) => m.draft === d)), craft, mine, sells(d.name));
  }))
    .filter((i) => !ready || !gone.some((g) => g.length > 0 && g.every((w) => stems(i.name).includes(w))))
    .map((i) => (back && i.returnDays ? { ...i, returnDays: back } : i));
  /** a lista é da profissão, e falta só o preço: é a hora das perguntas dela */
  const explained = carried ? toldOf(carried, drafts.length ? readSaid({ story: aboutItem(read.text, carried.name, drafts), turns: [] }) : read) : null;
  const listed = craft !== null && own.some((i) => i.common) && (ready !== null || (!said.moneys.length && !said.loose.length));
  if (carried && !story.forbidden && !story.medicine) own.unshift(carriedOf(carried, explained, craft, { trade, names, said, later, spell, known }));
  const where = { trade, known, spell };
  const which: GuideAsk[] = [];
  for (const told of withMonthAnswers(months, full.turns, (m) => monthItem(m, craft ?? mine, where).name)) {
    const item = monthItem(told, craft ?? mine, where);
    // o item que veio do cadastro é que é por mês
    const here = carried && (!told.name || normalize(told.name) === normalize(carried.name));
    for (const d of told.doubts ?? []) which.push({ id: `ask-duracao-${which.length + 1}`, ...monthQuestion(here ? carried.name : item.name, d) });
    if (here && own.length) {
      const first = { ...told, prices: { ...told.prices } };
      const { fix, asks, monthly } = monthItem(first, null, where);
      // o preço que já estava no cadastro aparece no campo de 1 mês, para ela conferir
      const old = told.prices[1] === undefined && carried.cents ? makeItem({ name: carried.name, description: "", section: "", why: "", trade, mode: "qty", packs: [{ units: 1, name: "1 mês", price: carried.cents, confirm: true }, ...monthPacks(told.prices, told.check)], monthly, about: "", saysUnit: true, saysQty: true, known }) : { fix, asks };
      Object.assign(own[0], { fix: old.fix, asks: old.asks, monthly, why: MONTHLY_WHY, description: own[0].description || item.description });
      continue;
    }
    // "pilates 80 e pilates 3 meses 450": os dois ficam
    own.push(own.some((i) => normalize(i.name) === normalize(item.name)) ? { ...item, name: `${item.name} por mês` } : item);
  }
  const items = uniqueItems(craft ? answerItems(own, craft, talk.turns, { trade, known }) : own, MAX_GUIDE_ITEMS);

  // o tempo da lista da profissão não é da loja: não entra na legenda
  const timed = (i: GuideItem): GuideItem => (i.common && !drafts.some((d) => d.minutes && normalize(spell(d.name)) === normalize(i.name)) ? { ...i, minutes: null } : i);
  const works: GuideWork[] = items
    .filter((i) => !(ready && (i.off || story.shows)) && (SHOWABLE.test(plain(i.name)) || (story.shows && !/^(?:visita|diaria)\b/.test(plain(i.name)))) && !/^pacote/i.test(i.name))
    .slice(0, MAX_GUIDE_WORKS)
    .map((i) => workOf(i.name, health, timed(i)));

  // só disse a profissão, a visita ou a diária: ideias do que esse ofício costuma mostrar
  for (const name of [...story.shown, ...(works.length || story.shown.length ? [] : (story.shows ?? []))]) {
    if (works.length >= MAX_GUIDE_WORKS) break;
    const title = spell(name);
    if (gone.some((g) => g.length > 0 && g.every((w) => stems(name).includes(w))) || works.some((w) => normalize(w.title) === normalize(title))) continue;
    works.push(workOf(title, health));
  }

  const t = said.text;
  const many = (MANY.test(t) || story.medicine) && !serves;
  const shows = story.shown.length > 0 || SHOWS.test(t);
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
  const want: GuideLead = ready ? "items" : vehicles ? "vehicles" : course ? "course" : many && items.length < 3 ? "on-request" : works.length && (allQuote || shows) ? "works" : "items";
  // entrega, horário e desconto não dizem o que a loja vende: ainda falta perguntar
  const nothing = !items.length && !works.length && !wanted.some((id) => id && !["delivery", "hours", "deals", "agenda"].includes(id));
  const start = craft ? offerList(craft) : START;
  const asks = nothing && !story.forbidden && askRounds(full.turns) < MAX_ASK_ROUNDS && !talk.turns.some((x) => normalize(x.question) === normalize(start.question)) ? [start] : askRounds(full.turns) < MAX_ASK_ROUNDS ? [...which, ...unsure, ...monthly.flatMap((m) => m.ask ?? []), ...(listed ? nextAsk(craft, items, talk) : [])].slice(0, MAX_ASKS) : [];
  // não entendeu nem depois de perguntar: ainda assim mostra por onde começar
  if (nothing && !asks.length) wanted.push(serves || /\bservicos?\b|\baulas?\b|\bencomendas?\b/.test(t) ? "works" : "read-menu");
  const { lead, steps } = settle(want, wanted.flatMap((id): GuideStep[] => (id ? [{ id, why: STEP_INFO[id].why }] : [])), { items: items.length, works: works.length, serves, vehicles, teaches });

  // quem não divulga valor vê o atendimento sob orçamento: a frase fala do que vai para a loja
  const served = craft && hidesPrice(craft) ? servedBy(craft, talk, asService !== null) : () => false;
  const shown = items.map((i) => (served(i) ? quoteFor(i, craft) : i));
  const advice = nothing && craft ? "Ou conte com suas palavras como você atende." : nothing ? "Conte com suas palavras o que você vende ou faz, por exemplo: faço bolo de festa e vendo fatia." : lead === "works" && items.some((i) => i.fix.mode !== "quote") ? PRICED_WORKS_ADVICE : lead === "items" ? itemsAdvice(shown) : LEAD_ADVICE[lead];
  const out = [story.forbidden && NOT_ALLOWED, story.medicine && MEDICINE_OUT].filter(Boolean);
  // "entre 40 e 80": o maior já foi lido, e não ficou perdido
  const most = carried ? [] : said.text.split(/[;\n!?]|\.(?!\d)/).flatMap((x) => rangeIn(x)?.max ?? []);
  const lost = items.length ? lostText(lostPrices(carried ? { ...said, moneys: said.moneys.filter((m) => m.cents !== carried.cents && !explained?.range?.includes(m.cents)) } : { ...said, moneys: said.moneys.filter((m) => !most.includes(m.cents)) }, usedIn(items), { gone, units: new Set(drafts.flatMap((d) => d.build?.build.units ?? [])), steps: steps.map((x) => x.id) })) : "";
  // ela pediu para não mostrar: o preço do cadastro sai, e a gente diz
  const hid = explained?.hides && carried?.cents && !(craft && hidesPrice(craft)) ? `O preço de ${money(carried.cents)} não vai aparecer. Se quiser mostrar um valor, escreva “a partir de ${money(carried.cents)}”.` : "";
  // quem não divulga valor não tem onde pôr o preço: vale a regra da profissão, que mindful já pode ter escrito
  const priceNote = lost && craft && hidesPrice(craft) ? (craft.careful.note ?? "") : lost;
  const text = ready && items.length ? listText(craft, items) : { heard: nothing ? "Ainda não entendi o que você vende ou faz." : lead === "items" && shown.length && shown.every((i) => i.exists) ? "Isso já está na sua loja." : "Montei um começo com o que você escreveu.", advice };
  return mindful({
    heard: text.heard,
    lead,
    advice: [...out, text.advice, hid, priceNote, oddText(byMonth?.odd ?? [])].filter(Boolean).join(" "),
    asks, items, works, steps, asService,
    source: "rules",
  }, craft, talk);
}

/* ------------------------------ dúvida ou sugestão ------------------------------ */

/** "como cadastro coxinha a 6?": o que vem depois do verbo é o item */
const SELL_ASK = /^.*?\b(?:cadastr\p{L}+|coloc\p{L}+|vend\p{L}+|anunci\p{L}+|p[oô]r|ponho) /iu;
const HOW = /\b(?:como|onde|qual|quais|quanto|por que|porque|pq|cade)\b|\bo que (?:e|=|faco)\b/;
/** com preço no meio, ela pode estar contando um serviço */
const CHARGES = /r\$ ?\d|\d ?(?:reais|real)\b|\bcobr\w+|\bcusta/;
/** Loja de saúde, e o que ela escreveu agora é de um paciente: vale a resposta certa do painel ou o lugar da ficha, e nada disso vira item */
function patientReply(talk: GuideTalk, store: GuideStore): GuideReply | null {
  const last = talk.turns.at(-1);
  const now = last ? (last.question.trim() ? "" : last.answer) : talk.story;
  if (!store.discreet || !now || !speaksOfPerson(now) || CHARGES.test(plain(now))) return null;
  const place = placeOf(store);
  const doubt = readDoubt(now, place);
  if (doubt && !needsPerson(doubt.asked)) {
    const reply = answerDoubt(doubt, place);
    if (reply.answer) return reply;
  }
  return personAnswer(store.clients === true);
}
/** O que as regras respondem: a dúvida, quando a pessoa só perguntou; senão, a sugestão */
export function localReply(talk: GuideTalk, store: GuideStore): GuideReply {
  const patient = patientReply(talk, store);
  if (patient) return patient;
  const craft = craftFor(talk, store);
  const place = placeOf(store);
  // "monta minha lista, mas como mudo a cor da loja?": a dúvida vem primeiro
  const doubt = readDoubt(withoutWish(talk.story, craft, true), place);
  const listed = !talk.turns.length && wishOf(talk, craft) && !(doubt && rankTopics(doubt.asked, place).length);
  const reply = listed ? localPlan(talk, store) : replyTo(talk, store, craft);
  if ("answer" in reply) return withNote(reply, talk, store);
  if (!("items" in reply)) return reply;
  // número escrito nunca some calado. Quem não divulga valor já lê o motivo no aviso da profissão, e o item do cadastro tem a conta dele
  const full = (craft && hidesPrice(craft)) || (carriedItem(talk.story) && !talk.before) ? reply : lostAsk(withLost(reply, talk), talk, store, true);
  return craft && (store.service || (reply.asService && fitsCraft(craft, reply.items.map((i) => i.name)))) ? mindful(full, craft, talk) : full;
}
/** No meio da conversa, o aviso de valor sem lugar vira pergunta de um toque, quando dá para perguntar */
function lostAsk(plan: GuidePlan, talk: GuideTalk, store: GuideStore, sure: boolean): GuidePlan {
  const { before } = talk;
  if (!before?.items.length || !(hasNotice(plan) || (sure && plan.advice.includes(LOST)))) return plan;
  return askLost({ ...talk, before }, withoutNotice(plan), { tools: toolsFor(talk, store).tools, keep: beforeOf }, sure) ?? plan;
}
/** A resposta da IA, conferida, com a mesma pergunta de um toque das regras */
export function cleanReply(talk: GuideTalk, store: GuideStore, raw: unknown, place?: DeedPlace): GuideReply | null {
  const reply = cleanPlan(talk, store, raw, place);
  return reply && "items" in reply ? lostAsk(reply, talk, store, false) : reply;
}
/** Embaixo do item do cadastro, só é dúvida a pergunta que tem resposta certa ("como coloco foto?"). "Não sei como cobrar", "sob orçamento" e o que traz preço devolvem o item */
function carriedAsk(extra: string, place: Place): string {
  const said = readSaid({ story: extra, turns: [] });
  // "coloca como sob orçamento" diz o jeito de cobrar deste item, e não é pergunta
  if (said.moneys.length || wayIn(said.text)) return "";
  const doubt = readDoubt(extra, place);
  const asks = /\?/.test(extra) || HOW.test(plain(extra));
  return doubt && (needsPerson(doubt.asked) || (asks && rankTopics(doubt.asked, place).length && answerDoubt(doubt, place).answer)) ? extra : "";
}
/** "Não entendi essa mudança (R$ 5,00)": o valor escrito aparece, e o exemplo é da loja dela */
function notUnderstood(orders: readonly string[], craft: TradePack | null, store: GuideStore): string {
  const values = [...new Set(orders.flatMap((o) => (isDayTalk(o) ? [] : moneyWritten(o))))].map((c) => money(c));
  const name = store.existing[0] ?? craft?.services.find((s) => s.priceType !== "QUOTE")?.name;
  const example = orders.some((o) => isDayTalk(o)) && store.service ? "Fecho sexta à tarde" : name ? `Mude ${name} para R$ 50` : "Mude o preço do bolo para R$ 50";
  return `Não entendi essa mudança${values.length ? ` (${values.join(" e ")})` : ""}. Escreva assim: “${example}”.`;
}
/** Loja montada e frase sem item nem pedido: dois jeitos de escrever que funcionam aqui */
function lostHere(store: GuideStore): GuideAnswer {
  const [name, other] = store.existing;
  const [a, b] = store.examples?.length ? store.examples : [`Mude ${name} para R$ 50`];
  return { answer: `Não entendi o pedido. Escreva assim: “${a}” ou “${b ?? (store.service && !store.examples?.length ? "Fecho sexta à tarde" : `Esconda ${other ?? name}`)}”.`, topics: [], support: false, source: "rules" };
}
/** O que edit.ts precisa para mexer na sugestão da tela */
function toolsFor(talk: GuideTalk, store: GuideStore): { tools: EditTools; asService: GuidePlan["asService"] } {
  const craft = craftFor(talk, store);
  // a loja pode virar serviço nesta sugestão: os itens da tela já estão nesse ramo
  const { asService } = localPlan({ story: talk.story, turns: talk.turns }, store);
  const trade: ChargeTrade = asService ?? store.trade;
  const health = store.health || asService === "health";
  const tools: EditTools = {
    plan: (t, as) => localPlan(t, asService ? { ...store, trade, service: true } : store, { goods: store.trade, ...as }),
    spell: speller(talk.turns.map((t) => t.answer).join(" ")),
    work: (title, item) => workOf(title, health, item),
    trade,
    known: knownItems(store),
    months: store.service && monthlyKit(craft?.id ?? store.pack) ? (told, spell) => monthItem(told, craft, { trade, known: knownItems(store), spell }) : null,
    pharmacy: isPharmacy(store.category),
    hides: craft && hidesPrice(craft) && (store.service || asService) ? servedBy(craft, talk, Boolean(asService)) : () => false,
    drops: (round) => droppedBy(craft, round),
  };
  return { tools, asService };
}
function replyTo(talk: GuideTalk, store: GuideStore, craft: TradePack | null): GuideReply {
  const last = talk.turns.at(-1);
  // resposta a uma pergunta do assistente não é dúvida ("Tem como, sim")
  const carried = carriedItem(talk.story);
  const asking = !last ? (carried ? carriedAsk(carried.extra, placeOf(store)) : talk.story) : last.question.trim() ? "" : last.answer;
  const place = placeOf(store);
  const help = asking && !(carried && !last) && (helpReply(asking) ?? (!talk.before && isChange(asking) ? lastResort(asking, place) : null));
  if (help) return help;
  const { before } = talk;
  if (before?.items.length && last?.answer.trim()) {
    const { tools, asService } = toolsFor(talk, store);
    const at = { ...talk, before };
    if (isLostTap(talk)) return { ...answerLost(at, { tools, keep: beforeOf }), asService };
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
    // "faço unha, como coloco foto?": só disse o ofício, então viria a lista pronta. A pergunta tem resposta
    const onlyCraft = Boolean(top && craft && saidOnlyCraft(doubt.rest, craft)) && localPlan({ story: doubt.rest, turns: [] }, store).items.every((i) => i.common);
    const mixed = story && !onlyCraft && (/\d/.test(told) || !top || !answerDoubt(doubt, place).answer || !stems(doubt.asked).some((w) => stems(doubt.rest).includes(w)));
    if (!mixed && needsPerson(doubt.asked)) return answerDoubt(doubt, place);
    // "como faço para vender meus bolos?", "como cadastro coxinha a 6?": a pergunta diz o que ela vende
    if (!mixed && (!top || top.topic.id === "cadastrar-item")) {
      const tells = plain(doubt.asked);
      if ((HAS_VERB.test(tells) || SELL_ASK.test(doubt.asked) || /\d|\bmeus?\b|\bminhas?\b/.test(tells)) && items(doubt.asked)) return localPlan(talk, store);
      const story = doubt.asked.replace(SELL_ASK, "Vendo ");
      if (!last && story !== doubt.asked && readSaid({ story, turns: [] }).moneys.length && items(story)) return localPlan({ story, turns: [] }, store, { sold: false });
    }
    if (!mixed) return answerDoubt(doubt, place);
  }
  // quis mudar a loja e as ordens não leram: isto não é item, e a resposta mostra o jeito de escrever
  const { orders, rest } = !last && !carried ? splitOrders(talk.story) : last && !before && asking ? splitOrders(asking) : { orders: [], rest: "" };
  if (orders.length) {
    const mine = rest.length > 2 ? localPlan(last ? { ...talk, turns: [...talk.turns.slice(0, -1), { question: "", answer: rest }] } : { ...talk, story: rest }, store) : null;
    const note = notUnderstood(orders, craft, store);
    // "tira a coxinha da loja", "muda o nome da loja": a resposta certa existe. Com valor escrito, o aviso mostra o valor
    const known = mine?.items.length || /\d/.test(asking) ? null : lastResort(asking, place);
    if (known?.answer || known?.topics.length) return known;
    if (!mine?.items.length) return { answer: note, topics: [], support: false, source: "rules" };
    return { ...mine, advice: `${note} ${mine.advice}` };
  }
  const plan = localPlan(talk, store);
  const nothing = asking && !plan.items.length && !plan.works.length && plan.asks.some((a) => a.id === START.id);
  // quem já tem itens está pedindo alguma coisa, e não contando o que vende
  const hasItems = !talk.turns.length && !talk.before && store.existing.length > 0;
  return (nothing && (lastResort(asking, place) || (hasItems && lostHere(store)))) || plan;
}

/** O item do cadastro como veio, com o que ela explicou embaixo. O nome não é lido como frase: "Corte + barba" é um item só */
function carriedOf(c: CarriedItem, f: Told | null, craft: TradePack | null, scene: Scene): Omit<GuideItem, "id"> {
  const { trade, known } = scene;
  const s = craft && !isGoods(trade) ? serviceIn(craft, c.name) : null;
  const cents = f?.flavors || f?.hides ? null : (f?.cents ?? c.cents);
  // sem preço e sem jeito dito, o serviço da lista já tem o dele
  const listed = s && !cents && !f?.mode && !f?.unit && !f?.packs?.length && !f?.flavors && !f?.hides && normalize(s.name) === normalize(c.name) && c.mode !== "quote";
  const made = listed
    ? readyItems([s], scene)[0]
    : itemOf({ name: plain(c.name), sentence: 0, qty: false, about: "", ...f, packs: f?.packs ?? [], mode: f?.hides ? "quote" : (f?.mode ?? (c.mode === "fixed" || f?.shows ? undefined : (c.mode ?? undefined))), price: cents ? { cents, confirm: false } : undefined }, { ...scene, names: [] });
  // ela disse sob orçamento, aqui ou no cadastro: vale o que ela disse, e não o preço que o nome costuma ter
  const quote = f?.hides || (c.mode === "quote" && !cents && !f?.shows && !f?.mode && !f?.unit && !f?.packs?.length && !f?.flavors);
  if (quote && made.fix.mode !== "quote") Object.assign(made, { fix: { mode: "quote" }, asks: [], why: QUOTE_WHY });
  const minutes = f?.minutes ? Math.ceil(f.minutes / 15) * 15 : c.minutes;
  const byTime = made.fix.unit === "hora" || made.fix.unit === "diaria";
  return {
    ...made,
    name: c.name,
    description: c.description,
    section: s?.section ?? "",
    minutes: isGoods(trade) || byTime ? null : cleanDuration(minutes),
    returnDays: isGoods(trade) ? null : (saidReturn(c.extra) ?? cleanReturnDays(c.returns)),
    common: undefined,
    exists: known.has(itemKey(c.name)),
    existsId: known.get(itemKey(c.name)) ?? null,
  };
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
