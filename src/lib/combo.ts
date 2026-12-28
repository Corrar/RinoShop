import { goneChoices, saleOptions, shortGroups } from "./addons";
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
  saleHours: unknown;
  /** curso com mensalidade (null/ausente = não é) */
  course?: unknown;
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
  saleHours: true,
  course: true,
} as const;

/** Vendido por kg, medida ou quantidade: não entra em combo e não pode ser um */
export const soldByAmount = (p: { measure?: unknown; options: unknown }) =>
  p.measure != null || (Array.isArray(p.options) && p.options.some((g) => g?.role === "pack"));

/** Produto que pode entrar num combo: preço fechado, pronta entrega, sem receita, vendido por item e que não é curso nem outro combo */
export const comboEligible = (p: Pick<SaleRow, "priceType" | "leadTimeDays" | "requiresPrescription" | "measure" | "options" | "questions" | "comboItems" | "course">) =>
  p.course == null &&
  cleanPriceType(p.priceType) === "FIXED" &&
  !soldByAmount(p) &&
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

/** Sabores que a loja escreveu na descrição, como um grupo de escolha obrigatória do combo */
function askGroup(a: ChoiceAsk, prefix: string, title: string): OptionGroup {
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
  return { id: prefix, name: `${title}: ${a.key.toLowerCase()}`, min: 1, max: Math.min(a.max, choices.length), choices };
}

/** Os ids antigos da escolha, com o prefixo da parte do combo */
const prefixed = (pre: string, c: Pick<OptionChoice, "was">) => {
  const was = wasOf(c).map((old) => `${pre}-${old}`);
  return was.length ? { was: was.length > 1 ? was : was[0] } : {};
};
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
  if (!items.length) return { measure, options, asks, available: p.available && !short.length && !unsellable(p), short, gone, stock: measure ? null : p.stock, windows, parts: [], apart: 0 };

  let available = p.available && !short.length;
  let stock = p.stock;
  let apart = 0;
  const parts: ComboPart[] = [];
  const groups: OptionGroup[] = [];
  /** sabor que o cliente escreve: a observação guarda uma resposta por pergunta, então itens com a mesma dividem o campo */
  const written = new Map(asks.map((a) => [a.key, { ask: a, names: [] as string[] }]));
  items.forEach(({ productId, qty }, i) => {
    const c = byId.get(productId);
    if (!c || !comboEligible(c)) {
      available = false;
      return;
    }
    if (!c.available || (c.stock != null && c.stock < qty)) available = false;
    if (c.stock != null) stock = Math.min(stock ?? Infinity, Math.floor(c.stock / qty));
    const when = parseSaleHours(c.saleHours);
    if (when) windows.push(when);
    parts.push({ productId, name: c.name, qty });
    apart += unitPrice(c) * qty;
    groups.push({ id: `vem${i}`, name: COMBO_GROUP, min: 1, max: 1, fixed: true, choices: [{ id: `vem_${i}`, name: `${qty}× ${c.name}`, price: 0 }] });

    const part = parseOptionGroups(c.options);
    const own = saleOptions(part);
    const lacks = shortGroups(part);
    if (lacks.length) available = false;
    short.push(...lacks.map((g) => `${c.name}: ${g.name}`));
    const partAsks = choiceAsks({ name: c.name, description: c.description, options: part }, kind);
    const listed = partAsks.filter((a) => a.choices.length > 0);
    // cada unidade com a sua escolha: 2 refrigerantes podem ser de sabores diferentes
    const units = own.length || listed.length ? qty : 0;
    for (let u = 0; u < units; u++) {
      const title = units > 1 ? `${c.name} ${u + 1}` : c.name;
      const pre = `c${i}u${u}`;
      for (const g of own)
        // o papel (sabor) é do item vendido sozinho: no combo cada um é uma escolha comum
        groups.push({ ...g, role: undefined, id: `${pre}-${g.id}`, name: `${title}: ${g.name}`, choices: g.choices.map((x) => ({ ...x, id: `${pre}-${x.id}`, ...prefixed(pre, x) })) });
      gone.push(...goneChoices(part).map((x) => ({ ...x, id: `${pre}-${x.id}`, ...prefixed(pre, x) })));
      listed.forEach((a, k) => groups.push(askGroup(a, `${pre}a${k}`, title)));
    }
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
    stock: stock === Infinity ? null : stock,
    windows,
    parts,
    apart,
  };
}

/** Quanto o cliente economiza no combo, em centavos (0 = não é combo ou não sai mais barato) */
export const comboSaves = (p: { price: number; promoPrice: number | null; apart: number }) => (p.apart > 0 ? Math.max(0, p.apart - unitPrice(p)) : 0);
