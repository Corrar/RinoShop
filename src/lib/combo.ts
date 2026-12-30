import { goneChoices, saleOptions, shortGroups } from "./addons";
import { buildOf, hasAxis, soldByAmount, unitName, unitNames, type Build } from "./build";
import { OPTION_ID_MAX, parseOptionGroups, unitPrice, wasOf, type GoneChoice, type OptionChoice, type OptionGroup } from "./cart";
import { choiceAsks, type ChoiceAsk } from "./choice-ask";
import { brokenMeasure, parseMeasure, type Measure } from "./measure";
import { cleanPriceType } from "./price-type";
import { parseSaleHours, type SaleWindow } from "./sale-hours";
import { parseQuestions } from "./service-questions";
import type { StoreKind } from "./verticals";

/**
 * Combo: produtos da própria loja vendidos juntos por um preço só. O combo guarda só a lista
 * (produto e quantidade); nome, opções, sabor e estoque vêm dos produtos como estão agora.
 *
 * Os itens viram um grupo fixo de opções e as escolhas de cada um viram grupos do combo. Assim
 * chegam escritos na loja por todos os caminhos que já mostram as opções (painel, aviso, papel, WhatsApp).
 * Regras puras, usadas igual na página da loja e no servidor.
 */
export type ComboItem = { productId: string; qty: number };

export const COMBO_ITEMS_MAX = 6;
export const COMBO_QTY_MAX = 9;
export const COMBO_GROUP = "Vem com";

export function parseComboItems(raw: unknown): ComboItem[] {
  if (!Array.isArray(raw)) return [];
  const out = new Map<string, number>();
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const { productId, qty } = r as Record<string, unknown>;
    if (typeof productId !== "string" || !productId || productId.length > 40 || !Number.isInteger(qty) || (qty as number) < 1) continue;
    if (!out.has(productId) && out.size >= COMBO_ITEMS_MAX) continue;
    out.set(productId, Math.min(COMBO_QTY_MAX, (out.get(productId) ?? 0) + (qty as number)));
  }
  return [...out].map(([productId, qty]) => ({ productId, qty }));
}

/** Combo de verdade: pelo menos 2 unidades somadas */
export const comboUnits = (items: readonly ComboItem[]) => items.reduce((n, i) => n + i.qty, 0);

/** Produto como vem do banco (só o que a venda precisa) */
export type SaleRow = {
  id: string;
  name: string;
  description: string;
  price: number;
  promoPrice: number | null;
  priceType: string;
  available: boolean;
  stock: number | null;
  leadTimeDays: number | null;
  requiresPrescription: boolean;
  /** por kg ou medida (null/ausente = por item) */
  measure?: unknown;
  options: unknown;
  questions: unknown;
  comboItems: unknown;
  /** vem mais de um e o cliente monta cada um (null = item comum) */
  build: unknown;
  saleHours: unknown;
  /** curso com mensalidade (null/ausente = não é) */
  course?: unknown;
  /** serviço por mês (null/ausente = não é); as durações são as quantidades de `options` */
  monthly?: unknown;
};

/** campos do Prisma para montar um SaleRow */
export const saleRowSelect = {
  id: true,
  name: true,
  description: true,
  price: true,
  promoPrice: true,
  priceType: true,
  available: true,
  stock: true,
  leadTimeDays: true,
  requiresPrescription: true,
  measure: true,
  options: true,
  questions: true,
  comboItems: true,
  build: true,
  saleHours: true,
  course: true,
  monthly: true,
} as const;

export { soldByAmount };

/** Produto que pode entrar num combo: preço fechado, pronta entrega, sem receita, vendido por item e que não é curso, roupa com tamanhos nem outro combo */
export const comboEligible = (p: Pick<SaleRow, "priceType" | "leadTimeDays" | "requiresPrescription" | "measure" | "options" | "questions" | "comboItems" | "course">) =>
  p.course == null &&
  cleanPriceType(p.priceType) === "FIXED" &&
  !soldByAmount(p) &&
  !hasAxis(p.options) &&
  !p.leadTimeDays &&
  !p.requiresPrescription &&
  parseQuestions(p.questions).length === 0 &&
  parseComboItems(p.comboItems).length === 0;

export type ComboPart = { productId: string; name: string; qty: number };

export type SaleView = {
  /** por kg ou medida; sob orçamento não tem (o valor vem depois) */
  measure: Measure | null;
  /** como o cliente vê: sem os adicionais que acabaram (saleOptions) */
  options: OptionGroup[];
  asks: ChoiceAsk[];
  /** sem escolha bastante num grupo obrigatório não dá para pedir; combo: também depende de cada item estar à venda e ter estoque */
  available: boolean;
  /** nomes desses grupos obrigatórios, para o painel dizer o que falta (combo: "X-Burguer: Pão") */
  short: string[];
  /** adicionais que acabaram, para a sacola dizer o nome */
  gone: GoneChoice[];
  /** combo: quantos dá para montar com o estoque dos itens (null = sem controle) */
  stock: number | null;
  /** dias e horários de venda (combo: o dele e os dos itens) */
  windows: SaleWindow[];
  /** vem mais de um e o cliente monta cada um: as `options` já estão repetidas, com `unit` (null = não é, ou não vale aqui) */
  build: Build | null;
  /** itens do combo (vazio = produto comum) */
  parts: ComboPart[];
  /** quanto sairia comprando os itens separados, em centavos (0 = não é combo) */
  apart: number;
};

const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[^A-Za-z0-9]/g, "")
    .toLowerCase();

/** Sabores que a loja escreveu na descrição, como um grupo de escolha obrigatória da unidade */
function askGroup(a: ChoiceAsk, prefix: string, unit: string): OptionGroup {
  const seen = new Set<string>();
  const choices: OptionChoice[] = [];
  for (const name of a.choices) {
    // o id sai do nome: a loja mudar a ordem da lista não troca o sabor de quem está com a página aberta.
    // Vai o nome inteiro que couber: cortado cedo, "frango com catupiry e bacon" sumia com o "e milho"
    const id = `${prefix}-${slug(name)}`.slice(0, OPTION_ID_MAX);
    if (seen.has(id)) continue;
    seen.add(id);
    choices.push({ id, name, price: 0 });
  }
  return { id: prefix, name: `${unit}: ${a.key.toLowerCase()}`, unit, min: 1, max: Math.min(a.max, choices.length), choices };
}

/** A escolha com o prefixo da unidade no id e nos ids antigos */
const prefixed = <T extends GoneChoice>(pre: string, c: T): T => {
  const was = wasOf(c).map((old) => `${pre}-${old}`);
  return { ...c, id: `${pre}-${c.id}`, ...(was.length ? { was: was.length > 1 ? was : was[0] } : {}) };
};

/** O que se escolhe num produto: os grupos à venda, os sabores que ele lista na descrição e o que acabou */
type Pickable = { own: OptionGroup[]; listed: ChoiceAsk[]; gone: GoneChoice[] };
/** As escolhas de uma unidade ("Açaí 1"), com o prefixo dela nos ids. Serve ao combo e ao item que vem mais de um */
const unitGroups = ({ own, listed }: Pickable, pre: string, unit: string): OptionGroup[] => [
  // o papel (sabor) é do item vendido sozinho: aqui cada um é uma escolha comum
  ...own.map((g) => ({ ...g, role: undefined, id: `${pre}-${g.id}`, name: `${unit}: ${g.name}`, unit, choices: g.choices.map((c) => prefixed(pre, c)) })),
  ...listed.map((a, k) => askGroup(a, `${pre}a${k}`, unit)),
];
const isListed = (a: ChoiceAsk) => a.choices.length > 0;

/** Nomes das unidades do combo, sem repetir: "Açaí" e "Açaí" viram "Açaí 1" e "Açaí 2" */
function comboNames(parts: readonly { name: string; units: number }[]): string[][] {
  const key = (s: string) => s.trim().toLocaleLowerCase("pt-BR");
  const total = new Map<string, number>();
  for (const p of parts) total.set(key(p.name), (total.get(key(p.name)) ?? 0) + p.units);
  // quem é um só fica com o próprio nome: a conta dos outros pula ele
  const taken = new Set([...total].filter(([, n]) => n === 1).map(([k]) => k));
  return parts.map((p) =>
    Array.from({ length: p.units }, () => {
      const name = p.name.trim();
      if (total.get(key(name)) === 1) return name;
      let n = 1;
      while (taken.has(key(`${name} ${n}`))) n++;
      taken.add(key(`${name} ${n}`));
      return `${name} ${n}`;
    }),
  );
}

/** produtos com a medida estragada já anotados no log (a página chama isto a cada visita) */
const reported = new Set<string>();

/** Medida que não dá para ler: o item sai de venda até a loja salvar de novo, em vez de ir por unidade a preço de 1 kg */
function unsellable(p: SaleRow): boolean {
  if (cleanPriceType(p.priceType) === "QUOTE" || !brokenMeasure(p.measure)) return false;
  if (!reported.has(p.id)) {
    reported.add(p.id);
    console.error(`Medida estragada no produto ${p.id}: fora de venda até salvar de novo no painel`);
  }
  return true;
}

/** O que a venda deste produto precisa: opções, perguntas, disponibilidade e estoque (abre o combo) */
export function saleView(p: SaleRow, byId: ReadonlyMap<string, SaleRow>, kind: StoreKind): SaleView {
  const all = parseOptionGroups(p.options);
  const options = saleOptions(all);
  const short = shortGroups(all).map((g) => g.name);
  const gone = goneChoices(all);
  // as perguntas olham o que está cadastrado: "Sabor" com tudo em falta não vira pergunta escrita
  const asks = choiceAsks({ name: p.name, description: p.description, options: all, requiresPrescription: p.requiresPrescription }, kind);
  // serviço tem a agenda dele, e encomenda tem prazo: o horário de venda não se aplica
  const own = kind === "service" || p.leadTimeDays ? null : parseSaleHours(p.saleHours);
  const windows = own ? [own] : [];
  const measure = cleanPriceType(p.priceType) === "QUOTE" ? null : parseMeasure(p.measure);
  const items = kind === "service" || soldByAmount(p) ? [] : parseComboItems(p.comboItems);
  // por medida não há controle de estoque
  if (!items.length) {
    const plain = { measure, available: p.available && !short.length && !unsellable(p), short, stock: measure ? null : p.stock, windows, parts: [], apart: 0 };
    const build = buildOf(p, kind);
    if (!build) return { ...plain, options, asks, gone, build: null };
    const pick = { own: options, listed: asks.filter(isListed), gone };
    const units = unitNames(build, p.name).map((unit, i) => ({ unit, pre: `m${i + 1}` }));
    return {
      ...plain,
      build,
      options: units.flatMap(({ unit, pre }) => unitGroups(pick, pre, unit)),
      gone: units.flatMap(({ pre }) => gone.map((c) => prefixed(pre, c))),
      // o sabor que o cliente escreve continua uma pergunta só: a observação guarda uma resposta
      asks: asks.filter((a) => !isListed(a)),
    };
  }

  let available = p.available && !short.length;
  let stock = p.stock;
  let apart = 0;
  const parts: ComboPart[] = [];
  const groups: OptionGroup[] = [];
  /** sabor que o cliente escreve: a observação guarda uma resposta por pergunta, então itens com a mesma dividem o campo */
  const written = new Map(asks.map((a) => [a.key, { ask: a, names: [] as string[] }]));
  const found = items.map(({ productId, qty }) => {
    const c = byId.get(productId);
    if (!c || !comboEligible(c)) return null;
    const part = parseOptionGroups(c.options);
    const partAsks = choiceAsks({ name: c.name, description: c.description, options: part }, kind);
    const pick: Pickable = { own: saleOptions(part), listed: partAsks.filter(isListed), gone: goneChoices(part) };
    const build = buildOf(c, kind);
    // cada unidade com a sua escolha: 2 refrigerantes podem ser de sabores diferentes. O item que já vem 2 conta 2
    const units = pick.own.length || pick.listed.length ? qty * (build?.units ?? 1) : 0;
    return { c, part, partAsks, pick, units, name: build ? unitName(build, c.name) : c.name };
  });
  const names = comboNames(found.map((f) => ({ name: f?.name ?? "", units: f?.units ?? 0 })));
  items.forEach(({ productId, qty }, i) => {
    const f = found[i];
    if (!f) {
      available = false;
      return;
    }
    const { c, part, partAsks, pick } = f;
    if (!c.available || (c.stock != null && c.stock < qty)) available = false;
    if (c.stock != null) stock = Math.min(stock ?? Infinity, Math.floor(c.stock / qty));
    const when = parseSaleHours(c.saleHours);
    if (when) windows.push(when);
    parts.push({ productId, name: c.name, qty });
    apart += unitPrice(c) * qty;
    groups.push({ id: `vem${i}`, name: COMBO_GROUP, min: 1, max: 1, fixed: true, choices: [{ id: `vem_${i}`, name: `${qty}× ${c.name}`, price: 0 }] });

    const lacks = shortGroups(part);
    if (lacks.length) available = false;
    short.push(...lacks.map((g) => `${c.name}: ${g.name}`));
    names[i].forEach((unit, u) => {
      const pre = `c${i}u${u}`;
      groups.push(...unitGroups(pick, pre, unit));
      gone.push(...pick.gone.map((x) => prefixed(pre, x)));
    });
    for (const a of partAsks)
      if (!a.choices.length) {
        const same = written.get(a.key);
        if (same) same.names.push(c.name);
        else written.set(a.key, { ask: a, names: [c.name] });
      }
  });
  return {
    measure: null,
    options: [...groups, ...options],
    asks: [...written.values()].map(({ ask, names }) => (names.length ? { ...ask, label: `${ask.label} (${names.join(" e ")})` } : ask)),
    available,
    short,
    gone,
    build: null,
    stock: stock === Infinity ? null : stock,
    windows,
    parts,
    apart,
  };
}

/** Quanto o cliente economiza no combo, em centavos (0 = não é combo ou não sai mais barato) */
export const comboSaves = (p: { price: number; promoPrice: number | null; apart: number }) => (p.apart > 0 ? Math.max(0, p.apart - unitPrice(p)) : 0);
