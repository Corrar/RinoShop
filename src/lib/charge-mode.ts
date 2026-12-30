import { MAX_FLAVOR_CHOICES, choicePrice, parseOptionGroups, type OptionAxis, type OptionChoice, type OptionGroup } from "./cart";
import { MAX_MONEY_CENTS, money } from "./format";
import { UNIT, parseMeasure, type Measure, type MeasureUnit } from "./measure";
import { cleanPriceType } from "./price-type";
import { storeServiceKind, type ServiceKind } from "./service-kinds";
import { storeKindOf } from "./verticals";

/* ==========================================================================
   "Como você cobra?": os cinco jeitos do cadastro. O jeito não tem coluna no
   banco: sai do que está gravado (tipo de preço, medida e grupo de quantidade).
   Aqui também ficam as contas entre o que a loja digita (o preço cheio de cada
   combinação) e o que é gravado (o mais barato + as diferenças). Regras puras.
   Desenho: docs/superpowers/specs/2026-12-26-como-voce-cobra-design.md
   ========================================================================== */

export const CHARGE_MODES = ["qty", "measure", "fixed", "from", "quote"] as const;
export type ChargeMode = (typeof CHARGE_MODES)[number];

export const CHARGE_INFO: Record<ChargeMode, { name: string }> = {
  qty: { name: "Por quantidade" },
  measure: { name: "Por kg ou medida" },
  fixed: { name: "Preço fixo" },
  from: { name: "A partir de" },
  quote: { name: "Sob orçamento" },
};

/** Nome do jeito neste ramo: quem fotografa não pesa nada, cobra por hora */
export const chargeName = (mode: ChargeMode, trade: ChargeTrade): string => (mode === "measure" && trade === "photo" ? "Por hora ou diária" : CHARGE_INFO[mode].name);

const roleOf = (options: unknown, role: string) => Array.isArray(options) && options.some((g) => g?.role === role);

/** O jeito de cobrar de um item já salvo (aceita os campos como vêm do banco) */
export function chargeMode(p: { priceType?: string | null; measure?: unknown; options?: unknown }): ChargeMode {
  const type = cleanPriceType(p.priceType);
  if (type === "QUOTE") return "quote";
  if (parseMeasure(p.measure)) return "measure";
  if (roleOf(p.options, "pack")) return "qty";
  return type === "FROM" ? "from" : "fixed";
}

/* ------------------------------ por ramo da loja ------------------------------ */

/** Ramo para ordem e exemplos: serviço usa o dele; doces e padaria têm cento e kg */
export type ChargeTrade = "sweets" | "food" | "fashion" | "retail" | ServiceKind;

export function chargeTrade(s: { offersServices?: boolean | null } & Parameters<typeof storeServiceKind>[0]): ChargeTrade {
  const kind = storeKindOf(s);
  if (kind === "service") return storeServiceKind(s);
  if (kind === "food") return s.categorySlug === "acai-e-doces" || s.categorySlug === "padarias" ? "sweets" : "food";
  return kind;
}

type Examples = {
  order: readonly ChargeMode[];
  /** itens de exemplo de cada jeito */
  ex: Record<ChargeMode, string>;
  /** números da amostra */
  packs: readonly [string, number][];
  measure: readonly [MeasureUnit, number];
  fixed: number;
  from: number;
};

const SERVICE_ORDER = ["fixed", "from", "quote", "measure", "qty"] as const;

const TRADES: Record<ChargeTrade, Examples> = {
  sweets: {
    order: ["qty", "measure", "fixed", "from", "quote"],
    ex: { qty: "Brigadeiro, salgado, lembrancinha", measure: "Bolo, torta, pão", fixed: "Fatia de bolo, copo da felicidade", from: "Bolo decorado, cesta", quote: "Mesa de festa, casamento" },
    packs: [["Meio cento", 7500], ["Cento", 13_000]], measure: ["kg", 6000], fixed: 1200, from: 9000,
  },
  food: {
    order: ["fixed", "qty", "measure", "from", "quote"],
    ex: { qty: "Salgado, esfiha, mini pizza", measure: "Marmita por kg, carne assada", fixed: "Lanche, pizza, refrigerante", from: "Prato montado, porção", quote: "Festa, evento, almoço de empresa" },
    packs: [["Meio cento", 5000], ["Cento", 9000]], measure: ["kg", 7000], fixed: 2500, from: 3000,
  },
  fashion: {
    order: ["fixed", "from", "qty", "measure", "quote"],
    ex: { qty: "Meia, cueca, camiseta lisa", measure: "Tecido, renda, elástico", fixed: "Camiseta, calça, tênis", from: "Ajuste, roupa sob medida", quote: "Uniforme, vestido de festa" },
    packs: [["Kit com 3", 4000], ["Kit com 6", 7000]], measure: ["m", 3500], fixed: 5990, from: 2000,
  },
  retail: {
    order: ["fixed", "qty", "measure", "from", "quote"],
    ex: { qty: "Convite, sacolinha, parafuso", measure: "Tecido, ração, piso", fixed: "Caneca, garrafa, brinquedo", from: "Cesta, kit montado", quote: "Personalizado, compra grande" },
    packs: [["Unidade", 350], ["Cento", 28_000]], measure: ["m", 3500], fixed: 3990, from: 6000,
  },
  beauty: {
    order: SERVICE_ORDER,
    ex: { qty: "Pacote de sessões, de escovas", measure: "Atendimento por hora", fixed: "Corte, barba, manicure", from: "Escova, luzes, progressiva", quote: "Noiva, penteado de festa" },
    packs: [["4 sessões", 18_000], ["10 sessões", 40_000]], measure: ["hora", 8000], fixed: 3500, from: 6000,
  },
  pet: {
    order: SERVICE_ORDER,
    ex: { qty: "Pacote de banhos", measure: "Passeio, hospedagem", fixed: "Corte de unhas, hidratação", from: "Banho, tosa", quote: "Adestramento, transporte" },
    packs: [["4 banhos", 15_000], ["8 banhos", 28_000]], measure: ["diaria", 7000], fixed: 1500, from: 4000,
  },
  auto: {
    order: SERVICE_ORDER,
    ex: { qty: "Pacote de lavagens", measure: "Aplicação de película", fixed: "Lavagem de moto, enceramento", from: "Lavagem completa, polimento", quote: "Pintura, funilaria" },
    packs: [["4 lavagens", 14_000], ["8 lavagens", 26_000]], measure: ["m2", 6000], fixed: 3000, from: 7000,
  },
  install: {
    order: ["from", "quote", "fixed", "measure", "qty"],
    ex: { qty: "Troca de várias tomadas", measure: "Pintura, piso, calha", fixed: "Visita técnica, chuveiro", from: "Ar-condicionado, tomada", quote: "Reforma, conserto" },
    packs: [["1 tomada", 4000], ["5 tomadas", 15_000]], measure: ["m2", 3500], fixed: 8000, from: 15_000,
  },
  health: {
    order: SERVICE_ORDER,
    ex: { qty: "Pacote de sessões", measure: "Acompanhamento, cuidador", fixed: "Consulta, retorno", from: "Exame, avaliação", quote: "Tratamento completo" },
    packs: [["5 sessões", 40_000], ["10 sessões", 70_000]], measure: ["hora", 9000], fixed: 15_000, from: 8000,
  },
  project: {
    order: ["quote", "measure", "from", "fixed", "qty"],
    ex: { qty: "Pacote de visitas, de horas", measure: "Projeto, regularização", fixed: "Consultoria, visita", from: "Planta baixa, laudo", quote: "Projeto de casa, reforma" },
    packs: [["2 visitas", 30_000], ["4 visitas", 55_000]], measure: ["m2", 4000], fixed: 20_000, from: 50_000,
  },
  photo: {
    order: ["qty", "from", "quote", "fixed", "measure"],
    ex: { qty: "Ensaio, fotos de produto", measure: "Cobertura de evento, filmagem", fixed: "Foto para documento", from: "Ensaio gestante, aniversário", quote: "Casamento, formatura, vídeo" },
    packs: [["10 fotos", 20_000], ["20 fotos", 32_000]], measure: ["hora", 20_000], fixed: 2500, from: 35_000,
  },
  other: {
    order: ["fixed", "from", "quote", "measure", "qty"],
    ex: { qty: "Pacote de aulas, de horas", measure: "Aula, frete, diária", fixed: "Conserto simples, aula", from: "Costura, carreto", quote: "Festa, mudança" },
    packs: [["4 aulas", 20_000], ["8 aulas", 36_000]], measure: ["hora", 6000], fixed: 5000, from: 15_000,
  },
};

export type ChargeOption = {
  mode: ChargeMode;
  name: string;
  /** "Bolo, torta, pão" */
  examples: string;
  /** como o cliente vê: "R$ 60,00 o kg" */
  sample: string;
};

/** Os cinco jeitos na ordem do ramo, com exemplos e como o cliente vê */
export function chargeOptions(trade: ChargeTrade): ChargeOption[] {
  const t = TRADES[trade];
  const sample: Record<ChargeMode, string> = {
    qty: t.packs.map(([n, v]) => `${n} ${money(v)}`).join(" · "),
    measure: `${money(t.measure[1])} ${UNIT[t.measure[0]].price}`,
    fixed: money(t.fixed),
    from: `a partir de ${money(t.from)}`,
    quote: "Pedir orçamento",
  };
  return t.order.map((mode) => ({ mode, name: chargeName(mode, trade), examples: t.ex[mode], sample: sample[mode] }));
}

const FLAVOR_WORD: Record<ChargeTrade, string> = {
  sweets: "sabor", food: "sabor", fashion: "tamanho", retail: "modelo", beauty: "tamanho", pet: "porte", auto: "tamanho",
  install: "tipo", health: "tipo", project: "tipo", photo: "tipo", other: "tipo",
};

/** O que muda o preço neste ramo, no masculino e minúsculo: "O preço muda pelo sabor?", "Outro tecido" */
export const flavorWord = (trade: ChargeTrade, unit?: MeasureUnit | null): string => (unit === "m" ? "tecido" : unit === "m2" ? "material" : FLAVOR_WORD[trade]);
export const flavorPlural = (word: string) => (/al$/.test(word) ? word.replace(/al$/, "ais") : /r$/.test(word) ? `${word}es` : `${word}s`);
/** Pergunta da ficha a partir do nome do grupo: "Sabor" → "Qual sabor?" */
export const flavorAsk = (name: string) => `Qual ${name.trim().toLocaleLowerCase("pt-BR")}?`;
export const flavorTitle = (word: string) => word.charAt(0).toLocaleUpperCase("pt-BR") + word.slice(1);

/* ------------------------------ quantidades prontas ------------------------------ */

export const PACK_GROUP = "Quantidade";
export const PACK_PRESETS: readonly { name: string; units: number }[] = [
  { name: "Unidade", units: 1 },
  { name: "Dúzia", units: 12 },
  { name: "Meio cento", units: 50 },
  { name: "Cento", units: 100 },
];

/** Quantas unidades vêm nesta quantidade: a gravada ou a que o nome diz; null = não dá para saber */
export function packUnits(p: { name: string; units?: number }): number | null {
  if (p.units) return p.units;
  const n = p.name.trim().toLocaleLowerCase("pt-BR");
  if (/^meia d[uú]zia$/.test(n)) return 6;
  const known = PACK_PRESETS.find((x) => x.name.toLocaleLowerCase("pt-BR") === n);
  if (known) return known.units;
  const m = /^(\d{1,5}) (?:un|unid|unidades?)\.?$/.exec(n);
  return m && Number(m[1]) > 0 ? Number(m[1]) : null;
}

/* --------------- o que a loja digita ⇄ o que fica gravado --------------- */

/** Preço digitado, em centavos; null = ainda sem preço */
export type FormPrice = number | null;
const okTotal = (v: FormPrice | undefined): v is number => typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_MONEY_CENTS;
const priceError = (v: FormPrice | undefined, where = "") =>
  okTotal(v) ? null : typeof v === "number" && v > MAX_MONEY_CENTS ? `O preço${where} passa de ${money(MAX_MONEY_CENTS)}.` : `Coloque o preço${where}.`;
const first = (errors: (string | null)[]) => errors.find(Boolean) ?? null;
const extras = (c: Pick<OptionChoice, "minutes">) => (c.minutes ? { minutes: c.minutes } : {});

/** Um sabor (tamanho, tecido…) com o preço CHEIO dele */
export type FlavorItem = { id: string; name: string; price: FormPrice; tier?: string; minutes?: number };
export type FlavorForm = { id: string; name: string; /** o preço muda pelo tamanho da roupa */ axis?: OptionAxis; items: FlavorItem[] };

const flavorError = (f: FlavorForm, word: string) =>
  !f.items.length
    ? `Coloque pelo menos um ${word}.`
    : f.items.length > MAX_FLAVOR_CHOICES
      ? `São até ${MAX_FLAVOR_CHOICES} ${flavorPlural(word)} por item.`
      : first(f.items.map((i) => (i.name.trim() ? priceError(i.price, ` de ${i.name.trim()}`) : `Dê um nome a cada ${word}.`)));

function flavorGroup(f: FlavorForm, base: number, per: boolean): OptionGroup {
  return {
    id: f.id,
    name: f.name,
    role: "flavor",
    ...(f.axis ? { axis: f.axis } : {}),
    min: 1,
    max: 1,
    choices: f.items.map((i) => ({ id: i.id, name: i.name, price: i.price! - base, ...extras(i), ...(per ? { per: true as const } : {}), ...(i.tier ? { tier: i.tier } : {}) })),
  };
}
const readFlavor = (g: OptionGroup, base: number): FlavorForm => ({
  id: g.id,
  name: g.name,
  ...(g.axis ? { axis: g.axis } : {}),
  items: g.choices.map((c) => ({ id: c.id, name: c.name, price: base + c.price, ...(c.tier ? { tier: c.tier } : {}), ...extras(c) })),
});
const cheapest = (f: FlavorForm) => Math.min(...f.items.map((i) => i.price!));

/* ---- por quantidade ---- */

export type PackItem = {
  id: string;
  name: string;
  units?: number;
  minutes?: number;
  /** preço cheio desta quantidade; com sabores, o preço fica nos grupos deles */
  price?: FormPrice;
};
/** Sabores que têm o mesmo preço: "Tradicional", com o preço cheio de cada quantidade (por id) */
export type PackTier = { name: string; prices: Record<string, FormPrice>; items: { id: string; name: string; minutes?: number }[] };
export type PackForm = {
  /** id e nome do grupo de quantidades (nome padrão: PACK_GROUP) */
  id: string;
  name: string;
  packs: PackItem[];
  /** null = o preço não muda pelo sabor */
  flavor: { id: string; name: string; tiers: PackTier[] } | null;
  /** os outros grupos de opções do item, que passam direto */
  rest: OptionGroup[];
};

/** O primeiro problema do que foi digitado; null = dá para gravar */
export function packError(f: PackForm): string | null {
  if (!f.packs.length) return "Coloque pelo menos uma quantidade.";
  if (f.packs.some((q) => !q.name.trim())) return "Dê um nome a cada quantidade.";
  if (!f.flavor) return first(f.packs.map((q) => priceError(q.price, ` de ${q.name.trim()}`)));
  const word = f.flavor.name.trim().toLocaleLowerCase("pt-BR") || "sabor";
  const count = f.flavor.tiers.reduce((n, t) => n + t.items.length, 0);
  if (!count) return `Coloque pelo menos um ${word}.`;
  if (count > MAX_FLAVOR_CHOICES) return `São até ${MAX_FLAVOR_CHOICES} ${flavorPlural(word)} por item.`;
  return first(
    f.flavor.tiers.flatMap((t) => [
      t.items.length ? null : `Coloque pelo menos um ${word}${t.name.trim() ? ` em ${t.name.trim()}` : " em cada grupo"}.`,
      t.items.some((i) => !i.name.trim()) ? `Dê um nome a cada ${word}.` : null,
      ...f.packs.map((q) => priceError(t.prices[q.id], ` de ${q.name.trim()}${t.name.trim() ? ` em ${t.name.trim()}` : ""}`)),
    ]),
  );
}

/** Preços cheios → o que é gravado; null = falta alguma coisa (packError diz o quê) */
export function buildPacks(f: PackForm): { price: number; options: OptionGroup[] } | null {
  if (packError(f)) return null;
  const { flavor } = f;
  const price = Math.min(...(flavor ? flavor.tiers.flatMap((t) => f.packs.map((q) => t.prices[q.id]!)) : f.packs.map((q) => q.price!)));
  const pack: OptionGroup = {
    id: f.id,
    name: f.name,
    role: "pack",
    min: 1,
    max: 1,
    choices: f.packs.map((q) => ({ id: q.id, name: q.name, price: flavor ? 0 : q.price! - price, ...extras(q), ...(q.units ? { units: q.units } : {}) })),
  };
  if (!flavor) return { price, options: [pack, ...f.rest] };
  const choices = flavor.tiers.flatMap((t) =>
    t.items.map((i) => ({
      id: i.id,
      name: i.name,
      price: 0,
      ...extras(i),
      ...(t.name ? { tier: t.name } : {}),
      by: Object.fromEntries(f.packs.map((q) => [q.id, t.prices[q.id]! - price])),
    })),
  );
  return { price, options: [pack, { id: flavor.id, name: flavor.name, role: "flavor", min: 1, max: 1, choices }, ...f.rest] };
}

/** O que está gravado → o formulário; null = o item não é por quantidade */
export function readPacks(p: { price: number; options: unknown }): PackForm | null {
  const options = parseOptionGroups(p.options);
  const pack = options.find((g) => g.role === "pack");
  if (!pack) return null;
  const flavor = options.find((g) => g.role === "flavor");
  const tiers = new Map<string, PackTier>();
  for (const c of flavor?.choices ?? []) {
    const prices = Object.fromEntries(pack.choices.map((q) => [q.id, p.price + q.price + choicePrice(c, q.id)]));
    // mesmo nome com preço diferente é outro grupo
    const key = JSON.stringify([c.tier ?? "", prices]);
    const tier = tiers.get(key) ?? { name: c.tier ?? "", prices, items: [] };
    tier.items.push({ id: c.id, name: c.name, ...extras(c) });
    tiers.set(key, tier);
  }
  return {
    id: pack.id,
    name: pack.name,
    packs: pack.choices.map((q) => ({ id: q.id, name: q.name, ...(q.units ? { units: q.units } : {}), ...extras(q), ...(flavor ? {} : { price: p.price + q.price }) })),
    flavor: flavor ? { id: flavor.id, name: flavor.name, tiers: [...tiers.values()] } : null,
    rest: options.filter((g) => !g.role),
  };
}

/* ---- preço fixo ou "a partir de", com sabor ou sem ---- */

export type FixedForm = {
  /** preço único; null quando o preço é de cada sabor */
  price: FormPrice;
  flavor: FlavorForm | null;
  rest: OptionGroup[];
};

export const fixedError = (f: FixedForm): string | null => (f.flavor ? flavorError(f.flavor, f.flavor.name.trim().toLocaleLowerCase("pt-BR") || "sabor") : priceError(f.price));

export function buildFlavors(f: FixedForm): { price: number; options: OptionGroup[] } | null {
  if (fixedError(f)) return null;
  if (!f.flavor) return { price: f.price!, options: f.rest };
  const price = cheapest(f.flavor);
  return { price, options: [flavorGroup(f.flavor, price, false), ...f.rest] };
}

export function readFlavors(p: { price: number; options: unknown }): FixedForm {
  const options = parseOptionGroups(p.options);
  const flavor = options.find((g) => g.role === "flavor");
  return { price: flavor ? null : p.price, flavor: flavor ? readFlavor(flavor, p.price) : null, rest: options.filter((g) => g !== flavor) };
}

/* ---- por kg ou medida ---- */

/** Material ou acabamento: já incluso, soma por kg (ou metro…) ou soma uma vez só */
export type Finish = { id: string; name: string; how: "included" | "per" | "once"; price: number };
export type MeasureForm = {
  measure: Measure;
  /** preço de 1 unidade da medida; null quando o preço é de cada sabor */
  price: FormPrice;
  flavor: FlavorForm | null;
  finishes: Finish[];
  rest: OptionGroup[];
};

const FINISH = { id: "acabamento", name: "Acabamento" };
const FINISH_ONCE = { id: "acabamento_mais", name: "Quer adicionar?" };

/** Inclusos e por kg: com algum incluso é escolha de 1 (chantilly OU pasta americana); uma vez só: quantos quiser */
function finishGroups(list: readonly Finish[]): OptionGroup[] {
  const base = list.filter((f) => f.how !== "once");
  const once = list.filter((f) => f.how === "once");
  const pick = base.some((f) => f.how === "included");
  const out: OptionGroup[] = [];
  if (base.length)
    out.push({
      ...FINISH,
      min: pick ? 1 : 0,
      max: pick ? 1 : base.length,
      choices: base.map((f) => ({ id: f.id, name: f.name, price: f.how === "per" ? f.price : 0, ...(f.how === "per" ? { per: true as const } : {}) })),
    });
  if (once.length) out.push({ ...FINISH_ONCE, min: 0, max: once.length, choices: once.map((f) => ({ id: f.id, name: f.name, price: f.price })) });
  return out;
}

/** Os acabamentos de um grupo montado aqui; null = a loja mudou o grupo por fora, e ele fica como opção comum */
function readFinishes(g: OptionGroup): Finish[] | null {
  if (g.lib || (g.id !== FINISH.id && g.id !== FINISH_ONCE.id)) return null;
  const list = g.choices.map((c): Finish => ({ id: c.id, name: c.name, how: g.id === FINISH_ONCE.id ? "once" : c.per ? "per" : "included", price: c.price }));
  return JSON.stringify(finishGroups(list)) === JSON.stringify([{ id: g.id, name: g.name, min: g.min, max: g.max, choices: g.choices }]) ? list : null;
}

export function measureError(f: MeasureForm): string | null {
  const bad = f.flavor ? flavorError(f.flavor, f.flavor.name.trim().toLocaleLowerCase("pt-BR") || "sabor") : priceError(f.price);
  return bad ?? first(f.finishes.map((x) => (!x.name.trim() ? "Dê um nome a cada acabamento." : x.how === "included" ? null : priceError(x.price, ` de ${x.name.trim()}`))));
}

export function buildMeasure(f: MeasureForm): { price: number; measure: Measure; options: OptionGroup[] } | null {
  const measure = parseMeasure(f.measure);
  if (!measure || measureError(f)) return null;
  const price = f.flavor ? cheapest(f.flavor) : f.price!;
  return { price, measure, options: [...(f.flavor ? [flavorGroup(f.flavor, price, true)] : []), ...finishGroups(f.finishes), ...f.rest] };
}

/** O que está gravado → o formulário; null = o item não é por medida */
export function readMeasure(p: { price: number; measure: unknown; options: unknown }): MeasureForm | null {
  const measure = parseMeasure(p.measure);
  if (!measure) return null;
  const options = parseOptionGroups(p.options);
  // sabor que soma uma vez só não é preço por kg: fica como opção comum
  const flavor = options.find((g) => g.role === "flavor" && g.choices.every((c) => c.per || !c.price));
  const finishes: Finish[] = [];
  const rest: OptionGroup[] = [];
  for (const g of options) {
    if (g === flavor) continue;
    const list = readFinishes(g);
    if (list) finishes.push(...list);
    else rest.push(g);
  }
  return { measure, price: flavor ? null : p.price, flavor: flavor ? readFlavor(flavor, p.price) : null, finishes, rest };
}
