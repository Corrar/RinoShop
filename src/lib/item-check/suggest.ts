import { isGoods } from "@/components/painel/charge/form";
import type { ChargeMode, ChargeTrade } from "@/lib/charge-mode";
import type { MeasureUnit } from "@/lib/measure";
import type { ServiceKind } from "@/lib/service-kinds";

/* ==========================================================================
   Pelo nome do item, qual jeito de cobrar costuma ser o certo. Dicionário por
   ramo, sem IA. Em dúvida, null: um palpite errado atrapalha mais do que ajuda.
   ========================================================================== */

export type ModeHint = {
  mode: ChargeMode;
  /** uma frase curta, dita ao lojista embaixo do jeito indicado */
  why: string;
  /** no jeito "measure": a medida que combina */
  unit?: MeasureUnit;
  /** caso tão claro que o contrário é erro de cadastro (as regras usam; a tela não precisa) */
  sure?: true;
};

/** Texto sem acento, em minúsculas e com espaços simples. Pontuação fica: "(kg)" e "R$ 5,00" dizem coisas */
export const plain = (s: string) =>
  s
    .replace(/m²/gi, "m2")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\S\n]+/g, " ")
    .trim();

type Rule = readonly [RegExp, ModeHint];
const WHY = {
  fixed: "Tem um preço certo: o cliente vê e já pede.",
  qty: "Costuma sair por quantidade: o cliente escolhe quantas quer e já vê o preço.",
  from: "O preço muda com o que o cliente escolhe: mostre o menor valor.",
  quote: "Cada pedido é diferente: o cliente conta o que quer e você manda o preço.",
  size: "O preço muda com o tamanho: mostre o menor valor.",
  see: "Só dá para saber o preço depois de ver o serviço.",
} as const;
const fixed = (why: string = WHY.fixed): ModeHint => ({ mode: "fixed", why });
const from = (why: string = WHY.from): ModeHint => ({ mode: "from", why });
const quote = (why: string = WHY.quote): ModeHint => ({ mode: "quote", why });
const qty = (why: string = WHY.qty): ModeHint => ({ mode: "qty", why });
const by = (unit: MeasureUnit, why: string): ModeHint => ({ mode: "measure", unit, why });
const sure = (h: ModeHint): ModeHint => ({ ...h, sure: true });

/** Festa inteira, não um item para a festa */
export const EVENT = /\b(casamentos?|noivados?|formaturas?|buffets?|eventos?|coffee break|debutantes?|bodas|confraternizac\w+|festas?|festinhas?)\b/;
/** Feito do jeito do cliente */
export const CUSTOM = /\b(decorad[oa]s?|personalizad[oa]s?|tematic[oa]s?|confeitad[oa]s?|sob medida|sob encomenda|de andares?|pasta americana|(do|de) (seu|tema))\b/;

/* A medida escrita no nome vale para qualquer ramo. "Cimento 50 kg" é o tamanho do pacote: número antes não conta */
const UNITS: readonly Rule[] = [
  [/\((o |por |preco (do|por) )?(kg|kilo|quilo)\)|\b(por|o|do) (kg|kilo|quilo)\b|\/ ?(kg|kilo|quilo)\b|(?<![\d.,] ?)(?<!\b(meio|um|dois|tres|1\/2) )\b(kg|kilo|quilo)$/, sure(by("kg", "Você cobra pelo peso: o cliente escolhe quantos quilos quer."))],
  [/\((a cada |cada |por )?100 ?g(r|ramas)?\)|\b(por|cada) 100 ?g(r|ramas)?\b|\/ ?100 ?g\b/, sure(by("100g", "Você cobra pelo peso: o cliente escolhe quantos gramas quer."))],
  [/\((o |por )?(m2|metro quadrado)\)|\b(por|o) (m2|metro quadrado)\b|\/ ?m2\b/, sure(by("m2", "Você cobra pelo tamanho: o cliente diz quantos m² são."))],
  [/\((o |por )?metro( linear)?\)|\b(por|o) metro( linear)?\b(?! quadrado)|\/ ?metro\b/, sure(by("m", "Você cobra pelo tamanho: o cliente diz quantos metros quer."))],
  [/\((a |por )?hora\)|\bpor hora\b(?! marcada)|(?<!\b[pcs])\/ ?h(ora)?\b|\bhora (tecnica|trabalhada|aula)\b/, sure(by("hora", "Você cobra pelo tempo: o cliente diz quantas horas quer."))],
  [/\((a |por )?(diaria|dia)\)|\bpor dia\b|^diarias?\b|(?<!\b[pcs])\/ ?(dia|diaria)\b/, sure(by("diaria", "Você cobra por dia: o cliente diz quantas diárias quer."))],
];

/* ---------------- comida e doces ---------------- */

const SLICE = /^(mini )?(fatias?|pedacos?)\b/;
const ONE_POT = /\b(no pote|de pote|copos?|canecas?|taca|marmitinha|palitos?|mini)\b/;
/** docinho de festa: vende por cento, dúzia ou caixa */
const PARTY_BITE = /^(mini )?(brigadeir[oa]s?|beijinhos?|cajuzinhos?|docinhos?|bem[ -]casados?|salgadinhos?|(doces?|salgados?|coxinhas?|bolinhas? de queijo) (finos?|(de|para|pra) festas?)|mini ?(salgados?|coxinhas?|esfihas?|esfirras?|pizzas?|pastel|pasteis|churros|quibes?|kibes?|hamburguer(es)?|empadas?|empadinhas?))\b/;
/** "docinho de festa" é o nome do doce; para casamento ou empresa pode ser um serviço à parte */
const BIG_EVENT = /\b(casamentos?|noivados?|formaturas?|buffets?|eventos?|debutantes?|empresas?)\b/;
const NOT_BITE = /\b(colher|pote|copos?|panela|caneca|travessa|barra|kg|bolos?|pizzas? de)\b/;
/** o que se pede pronto, por unidade ou por prato */
const MEAL =
  /^(x[ -]|hamburguer|burger|smash|lanches?\b|hot ?dogs?|cachorros?[ -]quentes?|pizzas? (de |da |do )?\w|pastel de|pasteis de|refri|refrigerantes?|sucos?\b|aguas?\b|cervejas?|energeticos?|cafes?\b(?! d[ae] (manha|tarde))|cappuccinos?|milk ?shakes?|vitaminas? de|marmit|pratos? feitos?|pf\b|espetinhos?|tapiocas?|picoles?|bolos? (de|no) pote|copos? da felicidade|pudim|pudins|caldo de cana|misto quente|batata frita)/;

const FOOD: readonly Rule[] = [
  [SLICE, sure(fixed("Fatia tem preço certo: o cliente vê o valor, escolhe o sabor e já pede."))],
  [/^(meio cento|centos?|centenas?|duzias?|meia duzia)\b|\b(meio cento|(o|por|no) cento)\b/, qty()],
  [/^(mesas?|kits?|cardapio|almocos?|jantar(es)?) (de |do |da |para |pra )?(doces? (de|para) )?(festas?|casamentos?|eventos?|empresas?|formaturas?|aniversarios?)\b|^(buffets?|coffee break|festas?|casamentos?|eventos?)\b/, quote()],
  [/^mesas? de (doces?|frios|salgados|guloseimas)\b/, quote()],
  [/^bolos?\b.*\b(casamento|noiva|noivado|bodas|15 anos|debutante|formatura|de andares?)\b/, sure(quote("Cada bolo desses é único: o cliente conta como quer e você manda o preço."))],
  [/^(lembranc\w+|lembrancinhas?)\b/, qty()],
];
const CAKE_FROM = from("O preço muda com o tamanho e a decoração: mostre o menor valor.");
const FOOD_LATE: readonly Rule[] = [
  [/^cestas?\b(?!.*\bbasicas?\b)/, from("O preço muda com o que vai na cesta: mostre o menor valor.")],
  [MEAL, sure(fixed())],
];

function food(n: string, trade: ChargeTrade): ModeHint | null {
  const early = FOOD.find(([re]) => re.test(n));
  // "Kit festa" pode ser um kit pronto, com preço
  if (early) return /^kits?\b/.test(n) ? null : early[1];
  if (PARTY_BITE.test(n)) return NOT_BITE.test(n.replace(/^mini pizzas?/, "")) ? null : BIG_EVENT.test(n) ? qty() : sure(qty());
  if (/^(bolos?|tortas?)\b/.test(n) && !ONE_POT.test(n)) {
    if (CUSTOM.test(n) || /\baniversarios?\b/.test(n)) return CAKE_FROM;
    // tamanho no nome ("Bolo 2 kg", "aro 20"): já é um preço por tamanho
    if (/\d/.test(n) || /\b(inteir[oa]|pequen[oa]|medi[oa]|grande|caseir[oa]s?|simples|p|m|g)\b/.test(n)) return null;
    return trade === "sweets" || /^bolos?\b/.test(n) ? by("kg", "Bolo inteiro costuma sair por kg: o cliente diz o tamanho e já vê o preço.") : null;
  }
  return CUSTOM.test(n) || EVENT.test(n) ? null : (FOOD_LATE.find(([re]) => re.test(n))?.[1] ?? null);
}

/* ---------------- lojas ---------------- */

const CLOTHES =
  /^(camisetas?|camisas?|calcas?|shorts?|bermudas?|vestidos?|blusas?|blusinhas?|saias?|tenis|sapatos?|sapatilhas?|sandalias?|chinelos?|botas?|jaquetas?|casacos?|moletom|moletons|pijamas?|bolsas?|cintos?|bones?|biquinis?|maios?|cuecas?|calcinhas?|sutias?|meias?|cropped|conjuntos?|macacao|macacoes)\b/;
const SHOP: readonly Rule[] = [
  [/^(ajustes?|barras? de|consertos?|costuras?|reformas? de roupas?)\b/, from()],
  [/^uniformes?\b/, quote("O preço muda com a quantidade e os tamanhos: o cliente conta o que precisa e você manda o preço.")],
  [/^(vestidos?|ternos?|roupas?)\b.*\b(noivas?|debutantes?|sob medida)\b/, quote()],
  [/^(tecidos?|rendas?|elasticos?|vies|passamanarias?)\b/, by("m", "Costuma sair por metro: o cliente diz quantos metros quer.")],
  [/^(convites?|lembranc\w+|sacolinhas?|santinhos?)\b/, qty()],
  [/^cestas?\b(?!.*\bbasicas?\b)/, from("O preço muda com o que vai na cesta: mostre o menor valor.")],
];
const shop = (n: string): ModeHint | null => SHOP.find(([re]) => re.test(n))?.[1] ?? (CLOTHES.test(n) && !CUSTOM.test(n) && !EVENT.test(n) ? sure(fixed()) : null);

/* ---------------- serviços ---------------- */

const PACKAGE = /^(pacotes?|combo) (de |com )?(\d+ )?(sessoes|sessao|banhos?|aulas?|escovas?|lavagens?|massagens?|visitas?|horas|fotos?)\b|^\d+ (sessoes|banhos|aulas|lavagens|visitas|fotos)\b/;
const CHAT = "Você combina o tamanho do trabalho com o cliente e manda o preço.";
const VISIT: Rule = [/^visitas?( tecnicas?)?$/, sure(fixed())];
const SERVICES: Record<ServiceKind, readonly Rule[]> = {
  beauty: [
    [/\bnoivas?\b/, sure(quote())],
    [/\b(luzes|mechas?|progressivas?|coloracao|tinturas?|alisamentos?|botox|morena iluminada|balayage|relaxamento|selagem)\b/, from("O preço muda com o tamanho do cabelo: mostre o menor valor.")],
    [/^(cortes?( (de cabelo|masculinos?|femininos?|infantil|infantis|simples|social|degrade))*|barbas?|cortes? ?(\+|e) ?barbas?|barbas? ?(\+|e) ?cabelos?|bigodes?|pezinho|manicures?|pedicures?|(manicure|pe) ?(\+|e) ?(pedicure|mao)|(design (de |com henna )?)?sobrancelhas?|buco|depilacao de buco|spa dos pes)$/, sure(fixed())],
    [/^escovas?\b/, from("O preço muda com o tamanho do cabelo: mostre o menor valor.")],
  ],
  pet: [
    [/^(cortes? de unhas?|limpeza de ouvidos?|escovacao de dentes)$/, sure(fixed())],
    [/^(banhos?|tosas?)\b/, from("O preço muda com o porte do bicho: mostre o menor valor.")],
    [/^(hospedage(m|ns)|hotel|hotelzinho|creche|day ?care)\b/, by("diaria", "Costuma sair por diária: o cliente diz quantos dias quer.")],
    [/^(passeios?|dog ?walker)\b/, by("hora", "Costuma sair por hora: o cliente diz quanto tempo quer.")],
    [/^adestramentos?\b/, quote()],
  ],
  auto: [
    [/^(funilaria|pinturas?|martelinho|lanternagem|retifica|restauracao)\b/, quote(WHY.see)],
    [/^(lavage(m|ns) (simples|de motos?|rapidas?)|enceramentos?|alinhamentos?|balanceamentos?|alinhamento (\+|e) balanceamento)$/, sure(fixed())],
    [/^(lavage(m|ns) completas?|polimentos?|higienizac(ao|oes)|vitrificac(ao|oes)|cristalizac(ao|oes)|trocas? de oleo)\b/, from("O preço muda com o carro: mostre o menor valor.")],
  ],
  install: [
    VISIT,
    [/^(reformas?|construc(ao|oes)|obras?|consertos?|reparos?|manutenc(ao|oes)|projetos?|marcenaria|moveis planejados)\b/, quote(WHY.see)],
    [/^pinturas?\b/, by("m2", "Costuma sair por m²: o cliente diz o tamanho e já vê o preço.")],
    [/^(assentamento|colocacao|instalacao) de (pisos?|porcelanatos?|azulejos?|revestimentos?|gramas?)\b/, by("m2", "Costuma sair por m²: o cliente diz o tamanho e já vê o preço.")],
    [/^instalac(ao|oes)\b/, from("O preço muda com o local e o aparelho: mostre o menor valor.")],
    [/^(diaristas?|pedreiros?|ajudantes?|serventes?)\b/, by("diaria", "Costuma sair por diária: o cliente diz quantos dias precisa.")],
  ],
  health: [
    [/^(consultas?|retornos?)( \w+)?$/, sure(fixed())],
    [/^(tratamentos?|implantes?|aparelho ortodontico|proteses?)\b/, quote(WHY.see)],
    [/^(cuidador(a|es)?|acompanhantes?)\b/, by("hora", "Costuma sair por hora: o cliente diz quanto tempo precisa.")],
  ],
  project: [
    VISIT,
    [/^(projetos?|reformas?|construc(ao|oes)|obras?|paisagismo|design de interiores|interiores)\b/, sure(quote(CHAT))],
    [/^(laudos?|plantas? baixas?|art\b)/, from("O preço muda com o tamanho do imóvel: mostre o menor valor.")],
  ],
  photo: [
    [/^fotos? (3 ?x ?4|5 ?x ?7|para documentos?|de documentos?)\b/, sure(fixed())],
    [/\b(casamentos?|formaturas?|eventos?|debutantes?|15 anos|festas?|empresas?)\b/, quote("Cada evento é diferente: o cliente conta a data e o local, e você manda o preço.")],
    [/^ensaios?\b/, from("O preço muda com o tempo e as fotos: mostre o menor valor.")],
  ],
  other: [
    // "Corte" sozinho pode ser a laser, de grama, de árvore
    [/^(cortes?( (de cabelo|masculinos?|femininos?|infantil))+|barbas?|manicures?|pedicures?)$/, sure(fixed())],
    [/^aulas? (particular(es)?|avulsas?|individua(l|is))\b/, by("hora", "Costuma sair por hora: o cliente diz quantas horas quer.")],
    [/^(diaristas?|faxineiras?)\b/, by("diaria", "Costuma sair por diária: o cliente diz quantos dias precisa.")],
    [/^(fretes?|carretos?)\b/, from("O preço muda com a distância: mostre o menor valor.")],
    [/^(mudancas?|festas?|buffets?|casamentos?|eventos?|decorac(ao|oes)|assessoria|cerimonial|reformas?)\b/, quote()],
    [/^(ajustes?|barras? de|costuras?)\b/, from()],
  ],
};

/** O jeito que costuma ser o certo para este nome, com o motivo; null = não dá para dizer */
export function suggestMode(name: string, trade: ChargeTrade): ModeHint | null {
  const n = plain(name);
  if (n.length < 3) return null;
  const unit = UNITS.find(([re]) => re.test(n));
  // hora e diária são de quem presta serviço ("Combo do dia" não é por dia)
  if (unit && !(isGoods(trade) && (unit[1].unit === "hora" || unit[1].unit === "diaria"))) return unit[1];
  if (trade === "sweets" || trade === "food") return food(n, trade);
  if (trade === "fashion" || trade === "retail") return shop(n);
  if (PACKAGE.test(n)) return qty("Pacote sai melhor por quantidade: o cliente escolhe quantas quer e já vê o preço.");
  return SERVICES[trade].find(([re]) => re.test(n))?.[1] ?? null;
}

/** Trabalho grande ou feito sob medida, em que orçamento (ou "a partir de") é o normal */
export function bigJob(name: string, trade: ChargeTrade): boolean {
  const n = plain(name);
  const hint = suggestMode(name, trade);
  if (hint) return hint.mode === "quote" || (hint.mode === "from" && CUSTOM.test(n));
  if (EVENT.test(n) || CUSTOM.test(n)) return true;
  return !isGoods(trade) && /\b(reformas?|projetos?|obras?|construc(ao|oes)|consertos?|reparos?|mudancas?|moveis planejados|tratamentos?)\b/.test(n);
}
