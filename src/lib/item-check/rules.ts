import { isGoods } from "@/components/painel/charge/form";
import { choiceAsks } from "@/lib/choice-ask";
import { SYMBOLIC, careVerdict, quoteOnlyVerdict } from "./care";
import { itemText, minUnits, packsIn, pricesIn, verdictOf, type Finding } from "./build";
import { buildReason, mayBuild } from "./many";
import { CUSTOM, EVENT, bigJob, plain, suggestMode } from "./suggest";
import { OK, type ItemDraft, type ItemVerdict } from "./types";

/* ==========================================================================
   Conferência na hora, sem IA: só os casos claros viram aviso. O que parece
   estranho, mas pode ser de propósito, sai como `doubtful` e a IA olha.
   ========================================================================== */

export type RuleCheck = {
  verdict: ItemVerdict;
  /** as regras não acharam erro claro, mas vale a IA olhar */
  doubtful: boolean;
};

/** entre os produtos, só estes são trabalho grande. Balão de festa, adesivo personalizado e forminha decorada custam centavos mesmo */
const BIG_GOODS = /^(bolos?|tortas?|buffets?|coffee break|festas?|mesas?|kits? (de |para )?(festas?|eventos?)|casamentos?|eventos?|decorac\w+|cestas?|almocos?|jantar(es)?|churrascos?|vestidos?|ternos?|uniformes?|move(l|is))\b/;
const bigWork = (d: ItemDraft) => bigJob(d.name, d.trade) && (!isGoods(d.trade) || BIG_GOODS.test(plain(d.name)));
/** a loja diz que o preço depende de conversa */
const TALK = /\b(orcamentos?|sob consulta|consult(e|ar) (o |os )?(valor|valores|preco|precos)|(valor|preco)(es|s)? (a|sob) (combinar|consulta)|a combinar|combinamos o (valor|preco)|(valor|preco) (depende|varia))\b/;
/** sob orçamento com um destes, o preço depende mesmo do pedido: não é erro claro */
const VARIES = /\b(depende\w*|varia\w*|conforme|de acordo com|orcamos|combin(a|amos|ar)|negoci\w+)\b/;
const MADE = /\b(estamp\w+|silk\w*|bordamos|bordad[oa]s?|sublima\w+|logo(marca)?s?|sua (arte|marca|empresa|equipe|loja|ideia)|seu (jeito|time|evento)|do jeito que|alug\w+|locac(ao|oes)|mensa(l|is)|mensalidades?|assinatura|formandos|times?|equipes?|domiciliar(es)?|a domicilio)\b/;
/** para um grupo ou evento: só a quantidade escrita pela loja prova que tem preço certo */
const GROUP = /\b(empresas?|empresaria(l|is)|corporativ[oa]s?|obras?|escolas?|laudos?|frota|metro|\d+ pessoas)\b/;
/** "Docinhos de festa" é o nome do doce, não a festa */
const PARTY_NAME = /\b(docinhos?|doces?|salgados?|salgadinhos?|coxinhas?|brigadeiros?|bolinhas? de queijo)( finos?)? (de|para|pra) festas?\b/g;
const FREE = /\b(gratis|gratuit[oa]s?|cortesia|brinde|sem custo|free)\b/;
/** serviço de olhar ou orçar, que pode mesmo ser de graça */
const LOOK_FIRST = /^(visitas?|avaliac(ao|oes)|orcamentos?|consultas?|diagnosticos?|vistorias?|conversa)\b/;
/** "a partir de" no nome, ou na descrição com o preço do próprio item. "Entrega grátis a partir de R$ 50" fala de outra coisa */
const FROM_NAME = /\ba partir de\b\)?$/;
const FROM_PRICE = /^(.*)\ba partir de:? (r\$ ?[\d.,]+)/;
const OTHER_DEAL = /\b(entregas?|fretes?|gratis|descontos?|brindes?|compras?|pedidos?|parcel\w+|atacado|cupom)\b/;
function saysFrom(d: ItemDraft): boolean {
  if (FROM_NAME.test(plain(d.name))) return true;
  return plain(d.description)
    .split("\n")
    .some((line) => {
      const m = FROM_PRICE.exec(line);
      return Boolean(m) && !OTHER_DEAL.test(line) && pricesIn(m![2]).includes(d.price);
    });
}

/** preço por medida escrito na descrição: precisa falar de preço, porque "serve 3 por kg" não é cobrança */
const EXTRA_TIME = /\b(hora|diaria|dia|kg|metro)s? (extras?|adiciona(l|is)|excedentes?|a mais)\b/;
const PRICED_BY: readonly [RegExp, "kg" | "100g" | "m2" | "m" | "hora" | "diaria"][] = [
  [/\b(preco|valor|cobr\w+|vend\w+)( \w+){0,2} (por|do|o|a|pel[oa]|cada) 100 ?g(r|ramas)?\b|r\$ ?[\d.,]+ ?(por|cada|a cada|\/) ?100 ?g/, "100g"],
  [/\b(preco|valor|cobr\w+|vend\w+)( \w+){0,2} (por|do|o|pelo|no) (kg|kilo|quilo)\b|r\$ ?[\d.,]+ ?(o|por|\/|cada) ?(kg|kilo|quilo)\b/, "kg"],
  [/\b(preco|valor|cobr\w+|vend\w+)( \w+){0,2} (por|do|o|pelo) (m2|metro quadrado)\b|r\$ ?[\d.,]+ ?(o|por|\/|cada) ?(m2|metro quadrado)\b/, "m2"],
  [/\b(preco|valor|cobr\w+|vend\w+)( \w+){0,2} (por|do|o|pelo) metro\b|r\$ ?[\d.,]+ ?(o|por|\/|cada) ?metro\b/, "m"],
  [/\b(preco|valor|cobr\w+)( \w+){0,2} (por|da|a|pela) hora\b(?! marcada)|r\$ ?[\d.,]+ ?(a|por|\/|cada) ?(h|hora)\b/, "hora"],
  [/\b(preco|valor|cobr\w+)( \w+){0,2} (por|da|a|pela) (dia|diaria)\b|r\$ ?[\d.,]+ ?(a|por|\/|cada|o) ?(dia|diaria)\b/, "diaria"],
];
const BY_UNIT = {
  kg: "Este preço é do quilo. Por item, o cliente não consegue dizer quanto quer e o total sai errado.",
  "100g": "Este preço parece ser de 100 g. Por item, o cliente não consegue escolher quantos gramas quer.",
  m2: "Este preço é do m². Por item, o cliente não consegue dizer o tamanho e o total sai errado.",
  m: "Este preço é do metro. Por item, o cliente não consegue dizer quantos metros quer.",
  l: "Este preço é do litro. Por item, o cliente não consegue dizer quantos litros quer.",
  hora: "Este preço é da hora. Por item, o cliente não consegue dizer quantas horas quer.",
  diaria: "Este preço é da diária. Por item, o cliente não consegue dizer quantos dias quer.",
} as const;
/** a loja já resolveu o peso, o tamanho ou o tempo com opções: por medida perguntaria duas vezes */
const SIZED = /\b(pesos?|quantidades?|tamanhos?|metrage(m|ns)|medidas?|duracao|tempo|periodos?|horas?|diarias?|quilos?|kg)\b/;
const SIZED_CHOICE = /\d ?(g|gr|gramas|kg|ml|l|litros?|m|m2|cm|h|horas?|diarias?|dias?)\b|\b(quilos?|kg|horas?|diarias?)\b/;
const sized = (d: ItemDraft) => d.groups.some((g) => SIZED.test(plain(g.name)) || g.choices.some((c) => SIZED_CHOICE.test(plain(c))));
/** frios e a granel, que saem por peso: "Presunto 100 g" */
const BY_WEIGHT = /^(queijos?|mussarela|mucarela|muzzarella|presuntos?|mortadela|salames?|peito de peru|frios|castanhas?|amendoi(m|ns)|nozes|granola|amendoas?|balas? de goma)\b.*\b100 ?g(r|ramas)?$/;

function unitWritten(d: ItemDraft, text: string) {
  const hint = suggestMode(d.name, d.trade);
  if (hint?.sure && hint.unit) return hint.unit;
  if (EXTRA_TIME.test(text)) return undefined;
  const found = PRICED_BY.find(([re]) => re.test(text))?.[1];
  // "Frango inteiro R$ 45, R$ 30 o kg": o preço do item não é o da medida
  const written = pricesIn(text);
  if (found && d.price > 0 && written.length && !written.includes(d.price)) return undefined;
  // o pão tem o peso no nome ("Cimento 50 kg"): o preço é do pacote
  if (found && /\d ?(kg|g|ml|l|litros?)\b/.test(plain(d.name)) && found !== "100g") return undefined;
  return found && isGoods(d.trade) && (found === "hora" || found === "diaria") ? undefined : found;
}

/* ------------------------------ listas de escolha ------------------------------ */

const NUMBER: Record<string, number> = { um: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5 };
const N = String.raw`(\d{1,2}|um|dois|duas|tres|quatro|cinco)`;
/** "escolhe até 3 sabores" → 3 */
export function maxChoices(text: string): number {
  const m = new RegExp(String.raw`\b(?:ate|escolh\w*|com|de) ${N} (?:sabores|recheios|cores|opcoes|modelos)\b`).exec(text);
  return m ? Math.max(1, NUMBER[m[1]] ?? Number(m[1])) : 1;
}

/** "P R$ 10 / M R$ 15", "300 ml - R$ 12": nome e preço de cada um, na linha ou separados */
const ADDS = /\b(adiciona\w*|acrescim\w*|extras?|bordas?|taxa|entrega|frete|cada um a mais|promoc\w*|de r\$)\b|\+ ?r\$/;
export function pricedList(d: ItemDraft): { name: string; price: number }[] | null {
  if (ADDS.test(plain(d.description))) return null;
  const out: { name: string; price: number }[] = [];
  for (const raw of d.description.split(/\r?\n|;|\s\/\s|\s\|\s|,(?!\d)/)) {
    const m = /^[\s•*\-–]*([^:=\n]{1,40}?)\s*[:=\-–]?\s*R\$\s?(\d[\d.]*(?:,\d{1,2})?)\s*$/i.exec(raw);
    const price = m ? pricesIn(`r$ ${m[2]}`)[0] : undefined;
    if (m && price) out.push({ name: m[1].trim(), price });
  }
  if (out.some((x) => NOT_VERSION.test(plain(x.name)))) return null;
  const names = new Set(out.map((x) => plain(x.name)));
  return out.length >= 2 && names.size === out.length ? out : null;
}
/** jeito de pagar, dia e quantidade não são versões do item */
const NOT_VERSION = /\b(pix|dinheiro|cartao|debito|credito|vista|prazo|parcelad[oa]|\d+ ?x|segunda|terca|quarta|quinta|sexta|sabado|domingo|feriados?|semana|unidades?|unids?|uns?|duzia|cento|atacado|varejo)\b/;
const SIZE = /^(pp|p|m|g|gg|xg|pequen[oa]s?|medi[oa]s?|grandes?|famili\w+|broto|\d+([.,]\d+)? ?(ml|l|litros?|g|kg|cm|un|fatias))$/;
const sizeTitle = (names: readonly string[]) => (names.every((n) => SIZE.test(plain(n))) ? "Tamanho" : "Opção");

/** A escolha que o cliente precisa fazer e que não está no item como opção */
function missingChoice(d: ItemDraft, text: string): Finding["flavors"] | null {
  if (!isGoods(d.trade)) return null;
  const options = [...(d.flavors ? [{ name: d.flavors.title, role: "flavor" }] : []), ...d.groups.map((g) => ({ name: g.name }))];
  const kind = d.trade === "fashion" || d.trade === "retail" ? d.trade : "food";
  const ask = choiceAsks({ name: d.name, description: d.description, options }, kind).find((a) => ["Sabor", "Cor", "Tamanho", "Modelo", "Opção"].includes(a.key));
  // sem descrição, "Refrigerante lata" já é perguntado na ficha: não há o que arrumar com o que a loja escreveu
  if (!ask || (!ask.choices.length && !d.description)) return null;
  return { title: ask.key, items: ask.choices.map((name) => ({ name })), max: Math.max(ask.max, maxChoices(text)) };
}

const CHOICE_REASON = (f: NonNullable<Finding["flavors"]>) => {
  const what = f.title === "Opção" ? "a opção" : f.title === "Cor" ? "a cor" : `o ${f.title.toLowerCase()}`;
  return f.items.length ? `As opções estão só na descrição. Como lista, o cliente toca e escolhe ${what}.` : `O cliente precisa escolher ${what}, mas a lista ainda não está no item.`;
};

/** Sinais fracos, que sozinhos não provam nada: vale uma segunda opinião */
const ODD = /\b(sabores?|tamanhos?|cores|modelos|variad[oa]s|diversos|sortid[oa]s|kg|quilo|cento|duzia|hora|diaria|m2|metro)\b/;
/** tamanho da embalagem, tempo de entrega, duração: falam do item, não de como ele é cobrado */
const NOT_ODD = /\d[\d.,]* ?(kg|quilos?|litros?|horas?|h|diarias?|m2|metros?)\b|\b(na hora|hora marcada|horas? extras?|(tamanho|modelo) (unico|da foto|unica)|tamanho (pp|p|m|g|gg|xg|\d{2})\b(?! ?([,/-]|e|a|ao|ou)? ?(pp|p|m|g|gg|xg|\d+)\b)|cores (iguais|parecidas|da estacao)|metro extra)\b/g;

/** As regras de todos e, em serviço, as da profissão. O erro no jeito de cobrar vem antes: arrumado, aparece o próximo */
export function checkRules(d: ItemDraft): RuleCheck {
  const { care } = d;
  if (!care || d.name.length < 2) return baseRules(d);
  if (care.quoteOnly) return { verdict: quoteOnlyVerdict(d) ?? careVerdict(d) ?? OK, doubtful: false };
  const said = baseRules(d);
  const base: RuleCheck = usualHere(d, said) ? { verdict: OK, doubtful: false } : said;
  const own = base.verdict.ok ? careVerdict(d) : null;
  return own ? { verdict: own, doubtful: false } : base;
}

/** "Diária de 8 horas" com preço fechado é comum em quem cuida de idosos: a dúvida que vem só do nome não vale. O que a loja escreveu na descrição continua valendo */
function usualHere(d: ItemDraft, { verdict: v, doubtful }: RuleCheck): boolean {
  if (d.care?.usual !== d.mode || (d.mode !== "quote" && d.price <= SYMBOLIC)) return false;
  if (v.ok) return doubtful && d.mode === "quote";
  const byName = baseRules({ ...d, description: "" }).verdict;
  return v.fix.mode !== d.mode && !byName.ok && byName.fix.mode === v.fix.mode;
}

function baseRules(d: ItemDraft): RuleCheck {
  const text = itemText(d);
  const wrong = (f: Omit<Finding, "confidence">): RuleCheck => ({ verdict: verdictOf(d, { ...f, confidence: "high" }), doubtful: false });
  const fine = (doubtful = false): RuleCheck => ({ verdict: OK, doubtful });
  // trocar o jeito de cobrar de uma peça com grade apagaria a quantidade de cada tamanho
  if (d.name.length < 2 || d.sized) return fine();
  const hint = suggestMode(d.name, d.trade);
  const goods = isGoods(d.trade);
  const flavors = missingChoice(d, text) ?? undefined;
  const written = pricesIn(text);
  /** o preço que já existe no item; sob orçamento é só referência, então a loja confirma */
  const known = d.price > 0 ? d.price : written.length === 1 ? written[0] : undefined;

  if (d.mode === "quote") {
    if (bigJob(d.name, d.trade)) return fine();
    const packs = goods ? packsIn(text) : [];
    const said = text.replace(PARTY_NAME, "$1");
    // a loja disse que o preço depende de conversa ou é feito para cada um: pode ser de propósito
    if (TALK.test(text) || VARIES.test(said) || MADE.test(said) || CUSTOM.test(said)) return fine(goods);
    if (!packs.length && (EVENT.test(said) || GROUP.test(said))) return fine(goods);
    const unit = unitWritten(d, text);
    if (unit) return wrong({ mode: "measure", unit, reason: "Este item tem preço por medida. Sob orçamento, o cliente precisa esperar sua resposta para saber o valor.", price: known ? { cents: known, confirm: true } : undefined, flavors });
    if (hint?.sure && hint.mode === "fixed") {
      const slice = /^(mini )?(fatias?|pedacos?)\b/.test(plain(d.name));
      return wrong({ mode: "fixed", reason: `${slice ? "Fatia tem preço certo" : "Este item tem preço certo"}. Sob orçamento, o cliente precisa esperar sua resposta para comprar.`, price: known ? { cents: known, confirm: true } : undefined, flavors });
    }
    if (goods && (hint?.mode === "qty" || packs.length) && !(hint && hint.mode !== "qty"))
      return packs.length || hint?.sure
        ? wrong({ mode: "qty", reason: "Isto costuma sair por quantidade. Com os preços à vista, o cliente pede na hora, sem esperar resposta.", packs: withReference(d, packs), flavors })
        : fine(true);
    return fine(goods || d.price > 0);
  }

  // cobrado por medida, mas a medida gravada é outra
  if (d.mode === "measure") {
    if (d.unit === "kg" && !d.flavors && /\b(preco|valor) (de|da|por|cada) 100 ?g\b|\(100 ?g\)/.test(text)) return wrong({ mode: "measure", unit: "100g", reason: "A descrição fala em preço de 100 g, mas o item está por kg.", price: { cents: d.price, confirm: true } });
    return flavors ? wrong({ mode: d.mode, reason: CHOICE_REASON(flavors), flavors }) : fine();
  }

  // "Combo 2 açaís" vendido como a quantidade "2 açaís": o cliente escolhe uma vez só para os dois
  if (d.mode === "qty" && d.packs.length === 1 && !d.flavors && d.canBuild?.guess && [undefined, 1, d.canBuild.guess.units].includes(d.packs[0].units))
    return wrong({ mode: "fixed", reason: buildReason(d.canBuild.guess, d.trade), price: { cents: d.packs[0].price, confirm: false }, build: d.canBuild.guess });
  if (d.mode === "qty") return flavors ? wrong({ mode: d.mode, reason: CHOICE_REASON(flavors), flavors }) : fine();

  /* preço fixo ou "a partir de" */
  // zero com opções: o preço pode estar nelas
  if (d.mode === "fixed" && d.price <= SYMBOLIC && !FREE.test(text) && !LOOK_FIRST.test(plain(d.name)) && !d.flavors && !(d.price === 0 && d.groups.length)) {
    const big = bigWork(d);
    if (big || TALK.test(text)) {
      const now = d.price > 0 ? `Por R$ ${(d.price / 100).toFixed(2).replace(".", ",")}` : "Sem preço";
      return wrong({ mode: "quote", reason: `${now}, o cliente acha que é esse o valor. ${big ? "Este trabalho muda de um pedido para outro" : "Se o preço é combinado"}, então o certo é sob orçamento.` });
    }
    // bala de R$ 0,50 existe; serviço de R$ 1, não
    if (!goods || d.price === 0) return fine(true);
  }
  if (d.mode === "fixed" && d.price > 0 && !d.flavors && !sized(d)) {
    const unit = unitWritten(d, text);
    if (unit) return wrong({ mode: "measure", unit, reason: BY_UNIT[unit], price: { cents: d.price, confirm: unit === "100g" }, flavors });
    if (goods && BY_WEIGHT.test(plain(d.name))) return wrong({ mode: "measure", unit: "100g", reason: BY_UNIT["100g"], price: { cents: d.price, confirm: true }, flavors });
  }

  const priced = d.flavors || d.groups.length ? null : pricedList(d);
  if (priced) {
    const low = Math.min(...priced.map((x) => x.price));
    const title = sizeTitle(priced.map((x) => x.name));
    // o preço do item é um da lista: ela é mesmo de preços dele, e não de adicionais
    if (priced.some((x) => x.price === d.price) || d.price === 0) return wrong({ mode: "fixed", reason: `O preço muda ${title === "Tamanho" ? "pelo tamanho" : "pela opção"}, mas está só na descrição. Assim o cliente paga ${d.price > low ? "sempre o mesmo valor" : "sempre o menor valor"}.`, flavors: { title, items: priced, max: 1 } });
    if (!d.canBuild?.guess) return fine(true);
  }

  // com um preço por tamanho, o cliente já vê "a partir de"
  if (d.mode === "fixed" && d.price > 0 && !d.flavors && saysFrom(d)) return wrong({ mode: "from", reason: "Você escreveu “a partir de”, mas o item está com preço fixo. O cliente acha que é o valor final.", price: { cents: d.price, confirm: false }, flavors });

  const min = goods && !d.flavors ? minUnits(text) : null;
  if (d.mode === "fixed" && d.price > 0 && min && !new RegExp(`\\b${min}\\b`).test(plain(d.name)))
    return wrong({ mode: "qty", reason: `Seu pedido mínimo é de ${min} unidades, mas assim o cliente consegue pedir só uma.`, packs: packsIn(text), flavors });

  // "Combo 2 açaís" com os adicionais uma vez só: a loja não sabe o que vai no segundo
  const build = d.canBuild?.guess;
  if (build) return wrong({ mode: d.mode, reason: buildReason(build, d.trade), build, flavors });
  if (flavors) return wrong({ mode: d.mode, reason: CHOICE_REASON(flavors), flavors });

  const several = goods && !d.groups.length && (d.name.match(/,/g)?.length ?? 0) > 0;
  // "Kit festa" ou bolo decorado com preço de verdade é um item pronto; barato demais é que é estranho
  const big = d.mode === "fixed" && d.price < 5_000 && bigWork(d) && !/^(adiciona\w*|extras?|acrescimos?)\b/.test(plain(d.name));
  const talk = d.mode === "fixed" && TALK.test(text);
  // vários valores na descrição de um item de preço único: pode faltar opção
  const odd = !d.flavors && !d.groups.length && (ODD.test(plain(d.name).replace(/^(meio cento|cento|duzia|meia duzia) de\b/, "").concat("\n", plain(d.description)).replace(NOT_ODD, " ")) || (goods && written.length > 1));
  const hintsOther = d.mode === "fixed" && Boolean(hint?.sure) && hint!.mode !== "fixed";
  return fine(several || big || talk || odd || hintsOther || mayBuild(d, text));
}

/** "Cento de brigadeiro" sob orçamento com R$ 120 de referência: é o preço da única quantidade escrita */
function withReference(d: ItemDraft, packs: ReturnType<typeof packsIn>) {
  const n = plain(d.name);
  const named = packsIn(n);
  return d.price > 0 && packs.length === 1 && named.length === 1 && !packs[0].price ? [{ ...packs[0], price: d.price, confirm: true }] : packs;
}
