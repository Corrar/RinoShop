import type { SaleWindow } from "./sale-hours";
import { money } from "./format";
import { normalize, phoneDigits } from "./utils";
import { rewardFor, type LoyaltyRules, type RewardProduct, type RewardStatus } from "@/lib/loyalty";
import { freeDeliveryName, type StoreKind } from "./verticals";
import { aboutText, choicePrice, cleanPriceType, priceEstimate, showsSubtotal, type Estimate, type LineType } from "./price-type";
import {
  AMOUNT_MAX, brokenMeasure, convertAmount, isMeasurePart, measureOption, measuredPrice, parseMeasure, snapAmount,
  type ItemMeasure, type Measure, type MeasureUnit,
} from "./measure";
import { parseSlot, slotText } from "./preferred-slot";
import type { StoreZone } from "@/lib/store-zone";
import { missingChoice, type ChoiceAsk } from "./choice-ask";
import { askDeal, bestDeal, type Deal, type DealAsk, type DealFee } from "./deal";
import type { Monthly, VisitWord } from "./monthly";
import { soldText, soldVariant } from "./variant-bag";
import type { Variant } from "./variants";
import { ANSWER_MAX, answerLabel, cleanAnswers, type Answered, type ServiceQuestion } from "./service-questions";

/* ==========================================================================
   Sacola (carrinho) — lógica pura: preços, cupons, totais e a mensagem do
   pedido enviada pelo WhatsApp. Sem React/DOM: testável com `npx tsx`.
   Valores SEMPRE em centavos.
   ========================================================================== */

export type FulfillmentMode = "DELIVERY" | "PICKUP";
export type PaymentMethod = "PIX" | "CARD" | "CASH";

/** nome curto, na ordem em que as formas aparecem */
export const PAYMENT_NAME: Record<PaymentMethod, string> = { PIX: "Pix", CARD: "Cartão", CASH: "Dinheiro" };
/** Onde o cartão é passado. Serviço não tem entrega: é na loja ou no atendimento, no endereço do cliente */
export const cardPlace = (mode: FulfillmentMode | null, kind?: StoreKind) =>
  kind === "service" ? (mode === "PICKUP" ? "no local" : "no atendimento") : mode === "PICKUP" ? "na retirada" : "na entrega";
const PAYMENTS = Object.keys(PAYMENT_NAME) as PaymentMethod[];

/** Formas de pagamento que a loja aceita ("PIX,CASH"), na ordem fixa. Vazio ou estragado = todas. */
export function parsePayments(raw: string | null | undefined): PaymentMethod[] {
  const has = new Set((raw ?? "").split(","));
  const list = PAYMENTS.filter((p) => has.has(p));
  return list.length ? list : [...PAYMENTS];
}

/** "Pix, cartão ou dinheiro" */
export function paymentsText(list: PaymentMethod[]) {
  const names = list.map((p) => (p === "PIX" ? "Pix" : PAYMENT_NAME[p].toLowerCase()));
  const text = names.length > 1 ? `${names.slice(0, -1).join(", ")} ou ${names[names.length - 1]}` : (names[0] ?? "");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** a loja mudou o que aceita com a página aberta, ou o aparelho lembrou da forma usada em outra loja */
export const paymentRefused = (list: PaymentMethod[]) => {
  const text = paymentsText(list);
  return `Esta loja aceita ${list[0] === "PIX" ? text : text.toLowerCase()}. Escolha de novo.`;
};

/* ----------------------- opções do produto (adicionais) ----------------------- */

/** Uma opção: "Bacon" +R$ 4,00, "Ao ponto" (sem custo), "Grande" +R$ 10,00 */
export type OptionChoice = {
  id: string;
  name: string;
  price: number;
  /** serviço: minutos a mais na duração (porte grande, pelo longo); ausente = 0 */
  minutes?: number;
  /** item por medida: soma por unidade dela (por kg); ausente = soma uma vez só */
  per?: true;
  /** sabor: nome do grupo dos que têm o mesmo preço ("Tradicional") */
  tier?: string;
  /** sabor com quantidade: a diferença de preço em cada uma, por id da quantidade (vale no lugar de `price`) */
  by?: Record<string, number>;
  /** quantidade: quantas unidades vêm ("Cento" = 100) */
  units?: number;
  /** acabou: some para o cliente até a loja ligar de novo (quem tira é lib/addons.ts, saleOptions) */
  off?: true;
  /** id que a escolha tinha neste item antes de o grupo virar da loja (mais de um: do mais novo ao mais antigo): sacola e "pedir de novo" antigos continuam valendo */
  was?: string | string[];
};
/**
 * Grupo de opções: escolha entre `min` e `max` itens.
 * min 1 / max 1 = escolha obrigatória (ponto da carne, tamanho); min 0 = adicionais.
 */
export type OptionGroup = {
  id: string;
  name: string;
  min: number;
  max: number;
  choices: OptionChoice[];
  /** item que vem no combo: não é escolha, entra sempre (montado em lib/combo.ts) */
  fixed?: boolean;
  /** de qual unidade são estas escolhas ("Açaí 1"), no item que vem mais de um e no combo (montado em lib/combo.ts) */
  unit?: string;
  /** pack: a quantidade vendida (meio cento, cento); flavor: o sabor, tamanho… que muda o preço. Escolha de 1, sempre na frente */
  role?: OptionRole;
  /** roupa: é o tamanho ou a cor da peça, com quantidade em cada um (lib/variants.ts). Escolha de 1; nunca em grupo da loja */
  axis?: OptionAxis;
  /** cópia de um grupo da loja (id do AddonGroup): quem manda no conteúdo é a tabela (lib/addons-server.ts) */
  lib?: string;
};
export type OptionRole = "pack" | "flavor";
export type OptionAxis = "size" | "color";
/** O que foi escolhido, como fica gravado no pedido (`price` já é o da quantidade escolhida; `role` diz que ele é o preço do item, não um adicional; `unit`, de qual unidade é: "Açaí 1") */
export type ChosenOption = { id: string; group: string; name: string; price: number; minutes?: number; per?: true; role?: OptionRole; unit?: string };
export { choicePrice };

/** maior id de opção que a sacola e o servidor aceitam (as do combo levam o item na frente) */
export const OPTION_ID_MAX = 40;
/** item do combo gravado entre as opções do pedido ("1× X-Burguer") */
export const isComboPart = (optionId: string) => optionId.startsWith("vem_");

export const MAX_OPTION_GROUPS = 8;
export const MAX_OPTION_CHOICES = 20;
/** escolhas numa linha da sacola, igual no aparelho e no servidor: cabe o item que vem 6 (BUILD_MAX) com todos os grupos cheios */
export const MAX_LINE_OPTIONS = 1000;
/** sabores (ou tamanhos, materiais) com preço próprio */
export const MAX_FLAVOR_CHOICES = 40;
export const MAX_TIER_NAME = 40;
export const MAX_PACK_UNITS = 10_000;
/** o mesmo máximo do preço do produto (MAX_MONEY_CENTS) */
export const MAX_OPTION_PRICE = 1_000_000_00;
/** tempo extra de uma opção de serviço: até 4 h, de 15 em 15 */
export const MAX_OPTION_MINUTES = 240;

/** Minutos extras válidos (1 a 240, múltiplo de 15) ou undefined */
export function cleanOptionMinutes(v: unknown): number | undefined {
  return typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_OPTION_MINUTES && v % 15 === 0 ? v : undefined;
}
const OPTION_ID = /^[A-Za-z0-9_-]{1,24}$/;
export const isOptionId = (v: unknown): v is string => typeof v === "string" && OPTION_ID.test(v);

const okPrice = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= MAX_OPTION_PRICE;

/** Preço do sabor em cada quantidade que existe; null = tem preço que não dá para ler */
function parseBy(raw: unknown, packs: readonly OptionChoice[]): Record<string, number> | null | undefined {
  if (raw == null || !packs.length) return undefined;
  if (typeof raw !== "object") return null;
  const out: Record<string, number> = {};
  for (const { id } of packs) {
    const v = (raw as Record<string, unknown>)[id];
    if (v === undefined) continue;
    if (!okPrice(v)) return null;
    out[id] = v;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Grupos de opções vindos do banco/formulário: limpos e com limites coerentes. Quantidade e sabor vêm primeiro, um de cada */
export function parseOptionGroups(v: unknown): OptionGroup[] {
  if (!Array.isArray(v)) return [];
  const ids = new Set<string>();
  const out: OptionGroup[] = [];
  const withRole = (role: OptionRole) => v.find((g) => (g as Record<string, unknown> | null)?.role === role);
  const [pack, flavor] = [withRole("pack"), withRole("flavor")];
  for (const g of [pack, flavor, ...v.filter((x) => x !== pack && x !== flavor)]) {
    if (!g || typeof g !== "object") continue;
    const role: OptionRole | undefined = g === pack ? "pack" : g === flavor ? "flavor" : undefined;
    const packs = out[0]?.role === "pack" ? out[0].choices : [];
    const o = g as Record<string, unknown>;
    const id = typeof o.id === "string" && OPTION_ID.test(o.id) && !ids.has(o.id) ? o.id : null;
    const name = typeof o.name === "string" ? o.name.replace(/\s+/g, " ").trim().slice(0, 40) : "";
    if (!id || !name) continue;
    const choices: OptionChoice[] = [];
    for (const c of Array.isArray(o.choices) ? o.choices : []) {
      if (!c || typeof c !== "object") continue;
      const co = c as Record<string, unknown>;
      const cid = typeof co.id === "string" && OPTION_ID.test(co.id) && !ids.has(co.id) && co.id !== id ? co.id : null;
      const cname = typeof co.name === "string" ? co.name.replace(/\s+/g, " ").trim().slice(0, 60) : "";
      const price = Number(co.price ?? 0);
      if (!cid || !cname || !Number.isInteger(price) || price < 0 || price > MAX_OPTION_PRICE) continue;
      const by = role === "flavor" ? parseBy(co.by, packs) : undefined;
      if (by === null) continue;
      ids.add(cid);
      const minutes = cleanOptionMinutes(co.minutes);
      const tier = role === "flavor" && typeof co.tier === "string" ? co.tier.replace(/\s+/g, " ").trim().slice(0, MAX_TIER_NAME) : "";
      const units = role === "pack" && Number.isInteger(co.units) && (co.units as number) > 0 && (co.units as number) <= MAX_PACK_UNITS ? (co.units as number) : 0;
      choices.push({
        id: cid,
        name: cname,
        price,
        ...(minutes ? { minutes } : {}),
        ...(role !== "pack" && co.per === true ? { per: true } : {}),
        ...(tier ? { tier } : {}),
        ...(by ? { by } : {}),
        ...(units ? { units } : {}),
        // quantidade e sabor têm o preço preso a eles: não acabam por aqui
        ...(!role && co.off === true ? { off: true } : {}),
        ...(!role ? oldIds(cid, wasOf(co as Pick<OptionChoice, "was">)) : {}),
      });
      if (choices.length >= (role === "flavor" ? MAX_FLAVOR_CHOICES : MAX_OPTION_CHOICES)) break;
    }
    if (!choices.length) continue;
    ids.add(id);
    // um de cada; o grupo da loja muda pela tabela dele, então não pode ter quantidade
    const axis = (o.axis === "size" || o.axis === "color") && role !== "pack" && !isOptionId(o.lib) && !out.some((x) => x.axis === o.axis) ? o.axis : undefined;
    if (role || axis) {
      out.push({ id, name, min: 1, max: 1, choices, ...(role ? { role } : {}), ...(axis ? { axis } : {}) });
      if (!role && out.length >= MAX_OPTION_GROUPS) break;
      continue;
    }
    const max = Math.max(1, Math.min(choices.length, Math.floor(Number(o.max) || 1)));
    const min = Math.max(0, Math.min(max, Math.floor(Number(o.min) || 0)));
    out.push({ id, name, min, max, choices, ...(isOptionId(o.lib) ? { lib: o.lib } : {}) });
    if (out.length >= MAX_OPTION_GROUPS) break;
  }
  return out;
}

/** quantos ids antigos uma escolha guarda */
const MAX_WAS = 3;
/** Os ids antigos da escolha, do mais novo ao mais antigo */
export const wasOf = (c: Pick<OptionChoice, "was">): string[] => (Array.isArray(c.was) ? c.was : [c.was]).filter((x): x is string => typeof x === "string" && x !== "");
/** O campo `was` com estes ids: um só fica como texto; sem nenhum, nem aparece */
export function oldIds(id: string, was: readonly unknown[]): Pick<OptionChoice, "was"> {
  const list = [...new Set(was.filter(isOptionId))].filter((x) => x !== id).slice(0, MAX_WAS);
  return list.length ? { was: list.length > 1 ? list : list[0] } : {};
}

/** As escolhas com o id de agora: a que mudou de id quando o grupo virou da loja (`was`) continua a mesma */
export function currentIds(groups: readonly { choices: readonly GoneChoice[] }[], picked: readonly string[]): string[] {
  const all = groups.flatMap((g) => g.choices);
  if (!picked.length || !all.some((c) => c.was)) return [...picked];
  const known = new Set(all.map((c) => c.id));
  const moved = new Map(all.flatMap((c) => wasOf(c).flatMap((old) => (known.has(old) ? [] : [[old, c.id] as const]))));
  return [...new Set(picked.map((id) => moved.get(id) ?? id))];
}

/**
 * Confere as opções escolhidas contra os grupos do produto. `ok` falso quando falta
 * escolha obrigatória, passa do máximo ou tem opção que não existe mais. `extra` é o que soma uma
 * vez só: o que é por unidade da medida (`per`) fica de fora (measuredPrice faz a conta toda).
 */
export function resolveOptions(groups: OptionGroup[], picked: readonly string[] = []) {
  const want = new Set(currentIds(groups, picked));
  const chosen: ChosenOption[] = [];
  const packId = groups.find((g) => g.role === "pack")?.choices.find((c) => want.has(c.id))?.id;
  let ok = true;
  for (const g of groups) {
    const sel = g.fixed ? g.choices : g.choices.filter((c) => want.has(c.id));
    if (sel.length < g.min || sel.length > g.max) ok = false;
    for (const c of sel) {
      chosen.push({ id: c.id, group: g.name, name: c.name, price: choicePrice(c, packId), ...(c.minutes ? { minutes: c.minutes } : {}), ...(c.per ? { per: true } : {}), ...(g.role ? { role: g.role } : {}), ...(g.unit ? { unit: g.unit } : {}) });
      want.delete(c.id);
    }
  }
  if (want.size) ok = false;
  return { ok, chosen, extra: chosen.reduce((s, c) => s + (c.per ? 0 : c.price), 0), ids: chosen.map((c) => c.id) };
}

/** "Ao ponto, Bacon, Cheddar" */
export const optionsText = (chosen: readonly Pick<ChosenOption, "name">[]) => chosen.map((c) => c.name).join(", ");

/** Uma escolha gravada, como as telas recebem (pedido antigo não tem `unit`) */
type Written = { name: string; id?: unknown; unit?: unknown };
const unitOf = (c: { unit?: unknown }) => (typeof c.unit === "string" ? c.unit.trim() : "");

/** As escolhas separadas para mostrar: os itens do combo ("1× X-Burguer"), cada unidade ("Açaí 1") e o resto, na ordem gravada */
export function byUnit<T extends Written>(chosen: readonly T[]): { fixed: T[]; units: { name: string; options: T[] }[]; rest: T[] } {
  const fixed: T[] = [];
  const rest: T[] = [];
  const units = new Map<string, T[]>();
  for (const c of chosen) {
    const unit = unitOf(c);
    if (typeof c.id === "string" && isComboPart(c.id)) fixed.push(c);
    else if (!unit) rest.push(c);
    else units.set(unit, [...(units.get(unit) ?? []), c]);
  }
  return { fixed, units: [...units].map(([name, options]) => ({ name, options })), rest };
}

/** a unidade em que a pessoa não escolheu nada */
export const NO_CHOICE = "sem escolhas";

/** "Açaí 1" ou, com 2 combos iguais, "Açaí 1 (fazer 2)": quem prepara não faz só um de cada */
export const unitTitle = (name: string, qty = 1) => (qty > 1 ? `${name} (fazer ${qty})` : name);

/** Uma linha de texto para o que é do conjunto e uma por unidade ("Açaí 1: Tradicional, Granola"); sem unidades, uma linha só, igual a optionsText. `all`: os nomes de todas, para dizer também a que ficou sem escolha */
export function unitLines(chosen: readonly Written[], all: readonly string[] = [], qty = 1): string[] {
  const { fixed, units, rest } = byUnit(chosen);
  if (!units.length) return chosen.length ? [optionsText(chosen)] : [];
  const said = new Map(units.map((u) => [u.name, optionsText(u.options)]));
  return [optionsText([...fixed, ...rest]), ...[...new Set([...all, ...said.keys()])].map((name) => `${unitTitle(name, qty)}: ${said.get(name) || NO_CHOICE}`)].filter(Boolean);
}

/** Os nomes das unidades que o cliente monta neste item */
export const unitNames = (groups: readonly Pick<OptionGroup, "unit" | "fixed">[]): string[] => [...new Set(groups.flatMap((g) => (g.unit && !g.fixed ? [g.unit] : [])))];

/** Os nomes de todas quando o cliente montou só parte delas (null = cada escolha já diz a sua) */
export function unitsWithGap(groups: readonly Pick<OptionGroup, "unit" | "fixed">[], chosen: readonly Pick<ChosenOption, "unit">[]): string[] | null {
  const names = unitNames(groups);
  const got = new Set(chosen.map((c) => c.unit));
  return names.some((n) => got.has(n)) && names.some((n) => !got.has(n)) ? names : null;
}

/** O nome do grupo sem a unidade, para mostrar embaixo do nome dela: "Açaí 1: Sabor" → "Sabor" */
export function groupLabel(group: string, unit?: unknown): string {
  const pre = `${unitOf({ unit })}: `;
  if (pre === ": " || !group.startsWith(pre)) return group;
  const name = group.slice(pre.length);
  return name.charAt(0).toLocaleUpperCase("pt-BR") + name.slice(1);
}

/** Serviço por mês (lib/monthly.ts): quantas por mês e a palavra da profissão; o servidor não precisa da palavra */
export type MonthOffer = Monthly & { word?: VisitWord };

/** Produto mínimo necessário para precificar uma linha */
export type CartProduct = {
  id: string;
  name: string;
  price: number;
  promoPrice: number | null;
  available: boolean;
  /** grupos de opções (vazio/ausente = produto sem opções) */
  options?: OptionGroup[];
  /** FIXED | FROM ("a partir de") | QUOTE (sob orçamento); ausente = FIXED */
  priceType?: string | null;
  /** por kg ou medida: `price` é o de 1 unidade dela (null/ausente = por item) */
  measure?: Measure | null;
  /** serviço: perguntas ao cliente (vazio/ausente = sem perguntas) */
  questions?: ServiceQuestion[];
  /** escolhas que a loja descreveu mas não cadastrou (sabor, cor…): a resposta vai na observação */
  asks?: ChoiceAsk[];
  /** serviço: duração aproximada em minutos */
  durationMin?: number | null;
  /** remédio com receita: só por consulta na farmácia, nunca entra na sacola */
  requiresPrescription?: boolean;
  /** curso: tem pedido de matrícula, nunca entra na sacola */
  course?: unknown;
  /** serviço por mês (MonthOffer): a duração é a escolha, e vai um por linha. Ausente ou null = não é */
  monthly?: unknown;
  /** dias e horários de venda (ausente = sempre); combo soma os dos itens */
  windows?: SaleWindow[];
  /** adicionais que acabaram: já saíram de `options`, servem só para a sacola dizer o nome */
  gone?: GoneChoice[];
  /** seção do cardápio (a promoção do dia pode valer só para uma) */
  section?: string | null;
  /** roupa: unidades de cada tamanho e cor (ausente = a peça não controla por tamanho) */
  variants?: readonly Variant[];
};
export type GoneChoice = Pick<OptionChoice, "id" | "name" | "was">;

/** Nomes dos adicionais desta linha que acabaram */
export function goneNames(p: Pick<CartProduct, "gone"> | undefined, picked: readonly string[] = []): string[] {
  return [...new Set((p?.gone ?? []).filter((c) => [c.id, ...wasOf(c)].some((id) => picked.includes(id))).map((c) => c.name))];
}
/** "Bacon e Ovo acabaram" */
export const goneText = (names: readonly string[]) =>
  `${listText(names)} ${names.length > 1 ? "acabaram" : "acabou"}`;

/** Linha como é guardada no localStorage (sem preço: o preço vem sempre do catálogo atual) */
export type StoredLine = {
  key: string;
  productId: string;
  qty: number;
  note: string;
  options?: string[];
  /** serviço: respostas às perguntas, por id da pergunta */
  answers?: Record<string, string>;
  /** por kg ou medida: quanto, em milésimos da unidade (a `qty` fica em 1); sem ela vale o mínimo */
  amount?: number;
  /** a medida em que o `amount` foi escolhido (sacola antiga não tem): a loja pode trocar 100 g por kg depois */
  unit?: MeasureUnit;
  /** quantos havia para montar quando a pessoa escolheu ("Combo 2 açaís": 2); sacola antiga e item comum não têm */
  steps?: number;
};

/** Linha resolvida contra o catálogo atual */
export type CartLine = StoredLine & {
  name: string;
  unitPrice: number;
  listPrice: number;
  lineTotal: number;
  /** opções escolhidas (com nome e preço atuais) */
  chosen: ChosenOption[];
  /** FROM/QUOTE: o valor final a loja combina; ABOUT: sai quando a loja pesar (ausente = preço fechado) */
  priceType?: LineType;
  /** por kg ou medida, como vai gravada no pedido (só existe junto de `amount`) */
  measure?: ItemMeasure;
  /** serviço: perguntas e respostas já resolvidas */
  answered?: Answered[];
  /** serviço: falta responder (pergunta nova ou obrigatória): a sacola pede antes de enviar */
  needsAnswers?: boolean;
  /** a escolha obrigatória acabou ou a loja mudou quantos o cliente monta, depois de o item entrar na sacola: o que dizer ("Brioche acabou"). Não dá para enviar assim */
  needsOptions?: string;
  /** falta dizer o sabor, a cor…: a sacola pede antes de enviar (ex.: "Qual sabor?") */
  needsChoice?: string;
  /** a loja mudou o jeito de vender (por unidade, por kg): a quantidade mostrada não foi o cliente que escolheu, a sacola pede para conferir */
  needsAmount?: boolean;
  durationMin?: number | null;
  /** só vende em alguns dias ou horários */
  windows?: SaleWindow[];
  /** serviço por mês: fora de promoção por quantidade, e sem − e + */
  monthly?: MonthOffer;
  /** seção do cardápio, para a promoção do dia */
  section?: string;
  /** centavos por unidade que são de adicional opcional (já dentro de unitPrice): a promoção de preço especial não os cobre */
  extras?: number;
  /** os nomes de todas as unidades, quando alguma ficou sem escolha ("Açaí 1", "Açaí 2") */
  units?: string[];
};

export type CartCoupon = {
  id: string;
  code: string;
  title: string;
  discountType: string; // PERCENT | FIXED | FREE_DELIVERY | GIFT
  discountValue: number; // % (PERCENT) ou centavos (FIXED)
  minOrder: number | null;
  /** uso único por cliente: só com conta (o WhatsApp digitado é fácil de trocar) */
  oncePerCustomer?: boolean;
  /** boas-vindas: só no primeiro pedido do cliente nesta loja (também exige conta) */
  firstOrderOnly?: boolean;
};

export const MAX_QTY = 99;
export const NOTE_MAX = 140;
/** itens diferentes num pedido (a sacola avisa e o servidor recusa com o mesmo texto) */
export const MAX_LINES = 50;
export const TOO_MANY_LINES = `Um pedido aceita até ${MAX_LINES} itens diferentes. Tire alguns e envie o restante em outro pedido.`;
/** maior nota que dá para pedir troco: acima disso é erro de digitação */
export const CHANGE_FOR_MAX = 10_000_00;
export const CHANGE_FOR_WRONG = "Confira o valor do troco.";

/** Preço efetivo (promoção válida só quando menor que o preço cheio) */
export function unitPrice(p: Pick<CartProduct, "price" | "promoPrice">): number {
  return p.promoPrice != null && p.promoPrice >= 0 && p.promoPrice < p.price ? p.promoPrice : p.price;
}

export function discountPercent(p: Pick<CartProduct, "price" | "promoPrice">): number {
  const u = unitPrice(p);
  return u < p.price && p.price > 0 ? Math.round((1 - u / p.price) * 100) : 0;
}

export function cleanNote(note: string | null | undefined): string {
  return (note ?? "").replace(/\s+/g, " ").trim().slice(0, NOTE_MAX);
}

/** Respostas limpas (sem vazias, texto curto) — o que vai guardado na linha */
export function cleanLineAnswers(answers: Record<string, unknown> | null | undefined): Record<string, string> | undefined {
  if (!answers || typeof answers !== "object") return undefined;
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(answers).slice(0, 10)) {
    const a = typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, ANSWER_MAX) : "";
    if (a && /^[A-Za-z0-9_-]{1,24}$/.test(k)) out[k] = a;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Parte da chave da linha que vem das respostas ("car=gol;size=m") */
export function answersKey(answers: Record<string, string> | null | undefined): string {
  if (!answers) return "";
  return Object.keys(answers)
    .sort()
    .map((k) => `${k}=${normalize(answers[k])}`)
    .join(";");
}

/** Mesmo produto + mesmas opções + mesmas respostas + mesma observação = mesma linha (somam as quantidades) */
export function lineKey(productId: string, note: string, options: readonly string[] = [], answers = ""): string {
  const n = normalize(cleanNote(note));
  // a ordem das escolhas não muda o item: "bacon,ao ponto" = "ao ponto,bacon"
  let base = options.length ? `${productId}|${[...options].sort().join(",")}` : productId;
  if (answers) base = `${base}#${answers}`;
  return n ? `${base}::${n}` : base;
}

export const clampQty = (q: number) => Math.max(0, Math.min(MAX_QTY, Math.floor(Number.isFinite(q) ? q : 0)));

/** Duas quantidades por medida juntas; a conta final acerta o passo e o teto do item (resolveLines) */
const sumAmount = (a: number | undefined, b: number | undefined) => (a == null && b == null ? undefined : Math.min(AMOUNT_MAX, (a ?? 0) + (b ?? 0)));

/** A linha com a mesma chave recebe mais: por medida soma o `amount` e continua 1; senão soma a `qty` */
function growLine(l: StoredLine, qty: number, amount: number | undefined, unit: MeasureUnit | undefined): StoredLine {
  const { amount: kept, unit: keptUnit, ...line } = l;
  const now = unit ?? keptUnit;
  const had = kept != null && now ? (convertAmount(kept, keptUnit, now) ?? undefined) : kept;
  const sum = sumAmount(amount == null ? undefined : had, amount);
  return sum == null ? { ...line, qty: clampQty(l.qty + qty) } : { ...line, qty: 1, amount: sum, ...(now ? { unit: now } : {}) };
}

/** Adiciona (ou soma) uma linha; `amount` (e a medida dele, `unit`) só no item por medida; `steps`: quantos havia para montar. Retorna NOVA lista. */
export function addLine(
  lines: StoredLine[],
  productId: string,
  qty: number,
  note = "",
  options: readonly string[] = [],
  answers?: Record<string, string>,
  amount?: number | null,
  unit?: MeasureUnit,
  steps?: number,
): StoredLine[] {
  const n = cleanNote(note);
  // "pedir de novo" traz os itens do combo e a medida gravados no pedido: eles entram sozinhos
  const opts = options.filter((o) => !isComboPart(o) && !isMeasurePart(o)).slice(0, MAX_LINE_OPTIONS);
  const ans = cleanLineAnswers(answers);
  const key = lineKey(productId, n, opts, answersKey(ans));
  const q = clampQty(qty);
  if (q <= 0) return lines;
  const milli = amount != null && amount > 0 ? Math.min(AMOUNT_MAX, Math.round(amount)) : undefined;
  const i = lines.findIndex((l) => l.key === key);
  if (i === -1)
    return [
      ...lines,
      { key, productId, qty: milli ? 1 : q, note: n, ...(opts.length ? { options: [...opts] } : {}), ...(ans ? { answers: ans } : {}), ...(milli ? { amount: milli, ...(unit ? { unit } : {}) } : {}), ...(steps ? { steps } : {}) },
    ];
  // igual a uma que já estava: vale o que a pessoa viu agora
  return lines.map((l, k) => (k === i ? { ...growLine(l, q, milli, unit), ...(steps ? { steps } : {}) } : l));
}

/**
 * Serviço é um por pedido, mas o mesmo serviço com respostas diferentes (dois carros,
 * dois aparelhos) são atendimentos diferentes: só repete quando tudo é igual.
 */
export function serviceInCart(
  lines: readonly StoredLine[],
  productId: string,
  note = "",
  options: readonly string[] = [],
  answers?: Record<string, string>,
): boolean {
  const key = lineKey(productId, cleanNote(note), options, answersKey(cleanLineAnswers(answers)));
  return lines.some((l) => l.key === key);
}

/** Muda a quantidade de um item por unidade (o peso de quando ele era por kg sai: quem mandou agora foi o cliente) */
export function setLineQty(lines: StoredLine[], key: string, qty: number): StoredLine[] {
  const q = clampQty(qty);
  if (q <= 0) return lines.filter((l) => l.key !== key);
  return lines.map((l) => {
    if (l.key !== key) return l;
    const line = { ...l, qty: q };
    delete line.amount;
    delete line.unit;
    return line;
  });
}

/** Muda a quantidade de um item por medida; abaixo do mínimo ele sai (o "−" no mínimo tira da sacola) */
export function setLineAmount(lines: StoredLine[], key: string, measure: Pick<Measure, "min" | "step" | "unit">, amount: number): StoredLine[] {
  if (!(amount >= measure.min)) return lines.filter((l) => l.key !== key);
  return lines.map((l) => (l.key === key ? { ...l, qty: 1, amount: snapAmount(measure, amount), unit: measure.unit } : l));
}

/** Pedido enviado: tira só o que foi nele. O que entrou na sacola durante um envio lento fica. */
export function removeSent(lines: StoredLine[], sent: readonly StoredLine[]): StoredLine[] {
  return sent.reduce((acc, s) => {
    const now = acc.find((l) => l.key === s.key);
    if (s.amount == null) return setLineQty(acc, s.key, (now?.qty ?? 0) - s.qty);
    const left = (now?.amount ?? 0) - s.amount;
    return left > 0 ? acc.map((l) => (l.key === s.key ? { ...l, amount: left } : l)) : acc.filter((l) => l.key !== s.key);
  }, lines);
}

/** Troca a observação de uma linha (mesclando se já existir outra igual) */
export function setLineNote(lines: StoredLine[], key: string, note: string): StoredLine[] {
  const line = lines.find((l) => l.key === key);
  if (!line) return lines;
  const rest = lines.filter((l) => l.key !== key);
  const n = cleanNote(note);
  const newKey = lineKey(line.productId, n, line.options, answersKey(line.answers));
  const at = lines.findIndex((l) => l.key === key);
  const dup = rest.findIndex((l) => l.key === newKey);
  if (dup !== -1) return rest.map((l, k) => (k === dup ? growLine(l, line.qty, line.amount ?? (l.amount == null ? undefined : 0), line.unit) : l));
  const next = [...rest];
  next.splice(at, 0, { ...line, key: newKey, note: n });
  return next;
}

/** A linha guardada ainda pode ir no pedido? (à venda, com as mesmas opções e sem ter passado a exigir receita) */
export const lineStillSold = (line: Pick<StoredLine, "options">, p: CartProduct | undefined): boolean =>
  p !== undefined && p.available && !p.requiresPrescription && p.course == null && resolveOptions(p.options ?? [], line.options).ok;

/** Linha que não vale mais como está: `options` = o que ainda vale; `why` = o motivo; `again` = falta a pessoa escolher de novo */
type Settled = { options: string[]; why: string; again: boolean; /** roupa: o aviso inteiro deste tamanho ou cor */ say?: string };
/** null = nada mudou nesta linha, ou ela não vale mais por outro motivo */
function settleLine(l: Pick<StoredLine, "options" | "steps">, p: CartProduct | undefined): Settled | null {
  if (!p?.available || p.requiresPrescription) return null;
  return settleGone(l, p) ?? settleSold(l, p) ?? settleUnits(l, p);
}
/** roupa: o tamanho ou a cor que acabou espera outra escolha */
function settleSold(l: Pick<StoredLine, "options">, p: CartProduct): Settled | null {
  if (!p.variants?.length || !resolveOptions(p.options ?? [], l.options).ok) return null;
  const ids = currentIds(p.options ?? [], l.options ?? []);
  const sold = soldVariant(p, ids);
  return sold && { options: ids.filter((id) => !sold.ids.includes(id)), why: goneText([sold.what]), again: true, say: soldText(sold, p.name) };
}
function settleGone(l: Pick<StoredLine, "options">, p: CartProduct): Settled | null {
  const names = goneNames(p, l.options);
  if (!names.length) return null;
  const out = new Set(p.gone!.flatMap((c) => [c.id, ...wasOf(c)]));
  const options = (l.options ?? []).filter((id) => !out.has(id));
  if (resolveOptions(p.options ?? [], options).ok) return { options, why: goneText(names), again: false };
  // só falta a escolha obrigatória? (opção que mudou no cardápio tira a linha, como sempre)
  return fitsLoose(p, options) ? { options, why: goneText(names), again: true } : null;
}
/** As escolhas existem e cabem nos grupos, mesmo que falte alguma */
const fitsLoose = (p: CartProduct, options: readonly string[]) => resolveOptions((p.options ?? []).map((g) => ({ ...g, min: 0 })), options).ok;

/** escolha (ou grupo) de uma unidade do item que vem mais de um: "m2-granola"; sabor da descrição: "m2a0-uva" (os ids saem de lib/combo.ts) */
const IN_UNIT = /^m\d(?:-|a\d(?:-|$))/;
const DESCRIBED = /^m\da\d-/;
const REBUILD = "O jeito de montar mudou";
/**
 * A loja ligou, desligou ou mudou "vem mais de um" com o item na sacola: as escolhas são as mesmas, mas de outra unidade.
 * A linha espera a pessoa montar de novo, mesmo com tudo opcional; o que servir já fica marcado (o de antes vai para a primeira).
 */
function settleUnits(l: Pick<StoredLine, "options" | "steps">, p: CartProduct): Settled | null {
  const picked = l.options ?? [];
  const groups = p.options ?? [];
  // as escolhas ainda servem, mas agora são mais (ou menos) para montar
  if (l.steps && picked.length && p.course == null && l.steps !== unitNames(groups).length && resolveOptions(groups, picked).ok) return { options: picked, why: REBUILD, again: true };
  if (![...picked, ...groups.map((g) => g.id)].some((id) => IN_UNIT.test(id)) || p.course != null || resolveOptions(groups, picked).ok) return null;
  const now = new Set(groups.flatMap((g) => g.choices.flatMap((c) => [c.id, ...wasOf(c)])));
  const bare = (id: string) => id.replace(IN_UNIT, "");
  const known = new Set([...now, ...(p.gone ?? []).flatMap((c) => [c.id, ...wasOf(c)])].map(bare));
  // escolha que saiu do cardápio tira a linha, como sempre; o sabor da descrição não tem cadastro para conferir
  if (!picked.every((id) => DESCRIBED.test(id) || known.has(bare(id)))) return null;
  const same = picked.flatMap((id) => [id, ...(IN_UNIT.test(id) ? (id.startsWith("m1-") ? [bare(id)] : []) : [`m1-${id}`])].find((x) => now.has(x)) ?? []);
  return { options: fitsLoose(p, same) ? same : [], why: REBUILD, again: true };
}

const listText = (names: readonly string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : (names[0] ?? ""));

/**
 * Acerta a sacola com o cardápio de agora. Adicional opcional que acabou sai e o item continua; se era obrigatório, o
 * item fica esperando outra escolha; o que não vende mais sai. O pedido recusado diz o mesmo texto (lib/orders.ts):
 * a pessoa lê um aviso só. null = nada a fazer.
 */
export function settleBag(lines: readonly StoredLine[], products: ReadonlyMap<string, CartProduct>): { lines: StoredLine[]; text: string; /** nada saiu, só falta escolher de novo */ waiting: boolean } | null {
  const kept: StoredLine[] = [];
  const gone: StoredLine[] = [];
  const cut = new Map<string, Set<string>>();
  const again = new Map<string, Set<string>>();
  const sizes = new Set<string>();
  // sem o adicional a linha pode ficar igual a outra: as duas viram uma
  const keep = (l: StoredLine) => {
    const at = kept.findIndex((k) => k.key === l.key);
    if (at >= 0) kept[at] = growLine(kept[at], l.qty, l.amount, l.unit);
    else kept.push(l);
  };
  for (const l of lines) {
    const p = products.get(l.productId);
    const fix = settleLine(l, p);
    if (!fix) {
      if (lineStillSold(l, p)) keep(l);
      else gone.push(l);
      continue;
    }
    if (fix.say) {
      sizes.add(fix.say);
      keep(l);
      continue;
    }
    const said = fix.again ? again : cut;
    said.set(fix.why, (said.get(fix.why) ?? new Set()).add(p!.name));
    keep(fix.again ? l : { ...l, key: lineKey(l.productId, l.note, fix.options, answersKey(l.answers)), options: fix.options });
  }
  if (!gone.length && !cut.size && !again.size && !sizes.size) return null;
  const text = [
    ...[...cut].map(([why, on]) => `${why}: tiramos de ${listText([...on])}, que ${on.size > 1 ? "continuam" : "continua"} na sacola.`),
    ...[...again].map(([why, on]) => `${why}. Escolha de novo em ${listText([...on])}, na sacola.`),
    ...sizes,
    ...(gone.length ? [removedLinesText(gone, products)] : []),
  ];
  return { lines: kept, text: text.join(" "), waiting: !gone.length && !cut.size };
}

/** Aviso do que saiu da sacola sozinho. Escolha obrigatória que acabou e remédio que passou a exigir receita têm o motivo deles e o que fazer */
export function removedLinesText(gone: readonly StoredLine[], products: ReadonlyMap<string, CartProduct>): string {
  const rx = new Map<string, string>();
  for (const l of gone) {
    const p = products.get(l.productId);
    if (p?.requiresPrescription) rx.set(l.productId, p.name);
  }
  const out: string[] = [];
  // parou de vender porque acabou tudo num grupo obrigatório: diz o quê
  const addon = gone.flatMap((l) => {
    const p = products.get(l.productId);
    const names = rx.has(l.productId) ? [] : goneNames(p, l.options);
    return names.length ? [{ name: p!.name, names }] : [];
  });
  const rest = gone.filter((l) => !rx.has(l.productId) && !goneNames(products.get(l.productId), l.options).length);
  const others = rest.length;
  for (const a of addon) out.push(`${a.name} saiu da sacola porque ${goneText(a.names)}.`);
  if (others)
    out.push(
      others === 1
        ? `${products.get(rest[0].productId)?.name ?? "1 item"} saiu da sacola porque não está mais disponível como antes.`
        : `${others} itens saíram da sacola porque não estão mais disponíveis como antes.`,
    );
  if (rx.size)
    out.push(
      rx.size === 1
        ? `${[...rx.values()][0]} saiu da sacola porque agora precisa de receita. Fale com a farmácia pelo WhatsApp.`
        : `${rx.size} remédios saíram da sacola porque agora precisam de receita. Fale com a farmácia pelo WhatsApp.`,
    );
  return out.join(" ");
}

/**
 * Quanto do preço da unidade é adicional opcional: o que passa do mínimo de cada grupo. O obrigatório (tamanho, sabor,
 * quantidade, item do combo) é o preço do item; num "escolha de 1 a 3", os mais caros contam como os obrigatórios:
 * assim juntar um molho grátis não transforma em adicional o que já estava no preço do item.
 */
function extrasOf(groups: readonly OptionGroup[], chosen: readonly ChosenOption[]): number {
  const price = new Map(chosen.map((c) => [c.id, c.price]));
  return groups.reduce((sum, g) => {
    if (g.fixed) return sum;
    const picked = g.choices.flatMap((c) => price.get(c.id) ?? []).sort((a, b) => b - a);
    return sum + picked.slice(g.min).reduce((n, v) => n + v, 0);
  }, 0);
}

/** Resolve linhas guardadas contra o catálogo: descarta produtos removidos/indisponíveis (e remédio com receita) e aplica preço atual */
export function resolveLines(stored: StoredLine[], products: Map<string, CartProduct>): CartLine[] {
  const out: CartLine[] = [];
  for (const l of stored) {
    const p = products.get(l.productId);
    const qty = clampQty(l.qty);
    if (!p || !p.available || p.requiresPrescription || p.course != null || qty <= 0) continue;
    // opções mudaram no cardápio (escolha sumiu, virou obrigatória…): a linha sai
    const fix = settleLine(l, p);
    const opt = resolveOptions(p.options ?? [], fix ? fix.options : l.options);
    if (!opt.ok && !fix) continue;
    // sob orçamento: o item entra sem preço (só os adicionais, se houver)
    const priceType = cleanPriceType(p.priceType);
    const quote = priceType === "QUOTE";
    // medida estragada: `price` é o de 1 kg, e vender por unidade cobraria errado
    if (!quote && brokenMeasure(p.measure)) continue;
    const rate = quote ? 0 : unitPrice(p);
    const full = quote ? 0 : p.price;
    const m = quote ? null : parseMeasure(p.measure);
    const { amount: kept, unit: keptUnit, ...line } = l;
    // o grupo virou da loja: "editar" já acha marcado o que estava na sacola
    if (line.options) line.options = currentIds(p.options ?? [], fix ? fix.options : line.options);
    const same = m && kept != null ? convertAmount(kept, keptUnit, m.unit) : null;
    // fora da medida nada é "por kg": o adicional soma uma vez, nunca fica de graça
    const picked = m ? opt.chosen : opt.chosen.map((c) => (c.per ? { ...c, per: undefined } : c));
    const amount = m ? snapAmount(m, same) : null;
    // "3 un." não é "1 kg": se a loja trocou o jeito de vender, o cliente confere antes de enviar
    const changed = m ? same == null || (keptUnit !== undefined && keptUnit !== m.unit && amount !== same) : kept != null;
    const measure: ItemMeasure | null = m && amount != null ? { unit: m.unit, asked: amount, amount, rate, weigh: m.weigh } : null;
    const at = (base: number) => (amount == null ? base + picked.reduce((s, c) => s + c.price, 0) : measuredPrice(base, picked, amount));
    const u = at(rate);
    // 2 vezes "3 meses" não existe: quem quer mais tempo escolhe outra duração
    const count = measure || p.monthly ? 1 : qty;
    const lineType: LineType = measure?.weigh ? "ABOUT" : priceType;
    // perguntas do serviço: se mudaram e falta resposta, a linha fica e a sacola pede a resposta
    const ans = cleanAnswers(p.questions ?? [], l.answers);
    const choice = missingChoice(p.asks, l.note);
    const extras = measure ? 0 : extrasOf(p.options ?? [], picked);
    const units = unitsWithGap(p.options ?? [], picked);
    out.push({
      ...line,
      qty: count,
      ...(measure ? { amount: measure.amount, unit: measure.unit, measure } : {}),
      name: p.name,
      unitPrice: u,
      listPrice: at(full),
      lineTotal: u * count,
      chosen: measure ? [measureOption(measure), ...picked] : picked,
      ...(lineType === "FIXED" ? {} : { priceType: lineType }),
      answered: ans.ok ? ans.answers : [],
      ...(ans.ok ? {} : { needsAnswers: true }),
      ...(choice ? { needsChoice: choice.label } : {}),
      ...(fix?.again ? { needsOptions: fix.why } : {}),
      ...(changed ? { needsAmount: true } : {}),
      ...(p.durationMin ? { durationMin: p.durationMin } : {}),
      ...(p.windows?.length ? { windows: p.windows } : {}),
      ...(p.monthly ? { monthly: p.monthly as MonthOffer } : {}),
      ...(p.section?.trim() ? { section: p.section } : {}),
      ...(extras ? { extras } : {}),
      ...(units ? { units } : {}),
    });
  }
  return out;
}

export const itemCount = (lines: { qty: number }[]) => lines.reduce((s, l) => s + l.qty, 0);
export const subtotalOf = (lines: { lineTotal: number }[]) => lines.reduce((s, l) => s + l.lineTotal, 0);

/* --------------------------------- cupons --------------------------------- */

export const normalizeCode = (code: string | null | undefined) => (code ?? "").replace(/\s+/g, "").toUpperCase();

/** o cupom está na lista dos que a pessoa já usou (comparando códigos sem espaço/caixa) */
export const isUsedCoupon = (used: readonly string[] | null | undefined, code: string) =>
  Boolean(used?.some((c) => normalizeCode(c) === normalizeCode(code)));

export function findCoupon<T extends Pick<CartCoupon, "code">>(coupons: T[], code: string | null | undefined): T | null {
  const c = normalizeCode(code);
  if (!c) return null;
  return coupons.find((x) => normalizeCode(x.code) === c) ?? null;
}

export function couponHeadline(c: Pick<CartCoupon, "discountType" | "discountValue">, kind?: StoreKind): string {
  if (c.discountType === "PERCENT") return `${c.discountValue}% OFF`;
  if (c.discountType === "FIXED") return `${brl(c.discountValue).replace(",00", "")} OFF`;
  if (c.discountType === "FREE_DELIVERY") return freeDeliveryName(kind);
  return "Brinde";
}

/**
 * Onde o desconto vale, dito sempre no cartão do cupom: o título é texto livre da loja
 * (ex.: "R$ 5 OFF na marmitex"), mas o desconto vale para os itens do pedido todo.
 */
export function couponScope(discountType: string, kind: StoreKind): string | null {
  if (discountType === "PERCENT" || discountType === "FIXED") return "Vale no pedido todo";
  if (discountType === "FREE_DELIVERY") return kind === "service" ? "Na taxa de deslocamento" : "Na taxa de entrega";
  return null;
}

export type CouponResult = {
  code: string;
  valid: boolean;
  /** desconto sobre os itens */
  discount: number;
  /** desconto sobre a taxa de entrega */
  deliveryDiscount: number;
  /** brinde (GIFT): texto do brinde */
  gift: string | null;
  /** motivo de não valer (ainda) */
  reason: string | null;
  /** quanto falta para o pedido mínimo */
  missing: number;
  /** cupom de uso único e cliente sem conta: vale depois de entrar */
  needsLogin: boolean;
  /** cupom de boas-vindas e o cliente já comprou nesta loja */
  notFirst?: boolean;
  /** cupom de uso único que o cliente (com conta) já usou nesta loja */
  used?: boolean;
};

/**
 * Avalia um cupom contra o pedido atual.
 * - PERCENT: % sobre o subtotal dos itens (arredondado ao centavo)
 * - FIXED: valor fixo, limitado ao subtotal
 * - FREE_DELIVERY: zera a taxa de entrega (só na modalidade entrega)
 * - GIFT: não muda valores; registra o brinde
 * - minOrder: subtotal dos itens precisa atingir o mínimo
 * - oncePerCustomer: só vale para quem entrou na conta (guest = sem conta)
 */
/** recusa do cupom de boas-vindas para quem já comprou na loja (sacola e servidor dizem igual) */
export const FIRST_ORDER_ONLY_MESSAGE = "Este cupom é só para o primeiro pedido nesta loja.";

export function evaluateCoupon(
  coupon: CartCoupon,
  ctx: {
    subtotal: number;
    mode: FulfillmentMode | null;
    deliveryFee: number | null;
    guest?: boolean;
    /** o cliente já tem pedido (não cancelado) nesta loja */
    returning?: boolean;
    /** códigos que o cliente (com conta) já usou em pedidos não cancelados desta loja */
    usedCoupons?: readonly string[];
    /** a sacola tem item, mesmo que nenhum com preço (sob orçamento) */
    hasItems?: boolean;
    /** a taxa só não apareceu porque falta escolher o bairro (deliveryFeePending) */
    feePending?: boolean;
  },
): CouponResult {
  const base: CouponResult = {
    code: normalizeCode(coupon.code),
    valid: false,
    discount: 0,
    deliveryDiscount: 0,
    gift: null,
    reason: null,
    missing: 0,
    needsLogin: false,
  };
  if (ctx.subtotal <= 0)
    return { ...base, reason: ctx.hasItems ? "Este cupom precisa de um item com preço na sacola." : "Adicione itens à sacola para usar o cupom." };
  // boas-vindas: sem conta não dá para saber se é o primeiro pedido; quem já comprou não usa
  if (coupon.firstOrderOnly && ctx.guest)
    return { ...base, needsLogin: true, reason: "Este cupom é para o primeiro pedido na loja. Entre na sua conta para usar." };
  if (coupon.firstOrderOnly && ctx.returning) return { ...base, notFirst: true, reason: FIRST_ORDER_ONLY_MESSAGE };
  if (coupon.oncePerCustomer && ctx.guest)
    return { ...base, needsLogin: true, reason: "Este cupom vale uma vez por cliente. Entre na sua conta para usar." };
  // o envio também recusa; aqui a sacola já avisa, sem mostrar um desconto que não vai valer
  if (coupon.oncePerCustomer && isUsedCoupon(ctx.usedCoupons, base.code))
    return { ...base, used: true, reason: "Você já usou este cupom nesta loja (vale uma vez por cliente)." };
  if (coupon.minOrder && ctx.subtotal < coupon.minOrder) {
    const missing = coupon.minOrder - ctx.subtotal;
    return {
      ...base,
      missing,
      reason: `Faltam ${brl(missing)} para usar este cupom (pedido mínimo ${brl(coupon.minOrder)}).`,
    };
  }
  switch (coupon.discountType) {
    case "PERCENT": {
      const pct = Math.max(0, Math.min(100, coupon.discountValue));
      return { ...base, valid: true, discount: Math.min(ctx.subtotal, Math.round((ctx.subtotal * pct) / 100)) };
    }
    case "FIXED":
      return { ...base, valid: true, discount: Math.min(ctx.subtotal, Math.max(0, coupon.discountValue)) };
    case "FREE_DELIVERY":
      if (ctx.mode !== "DELIVERY") return { ...base, reason: "Este cupom vale só para pedidos com entrega." };
      // entrega já grátis: o cupom não muda nada e não deve gastar o uso do cliente
      if (ctx.deliveryFee === 0) return { ...base, reason: "A entrega deste pedido já é grátis." };
      if (ctx.deliveryFee == null && ctx.feePending) return { ...base, reason: "Escolha o bairro da entrega para usar este cupom." };
      // taxa a combinar: não há valor para zerar, e o pedido não diria que a entrega é grátis
      if (ctx.deliveryFee == null) return { ...base, reason: "A taxa de entrega aqui é combinada com a loja, então este cupom não vale." };
      return { ...base, valid: true, deliveryDiscount: Math.max(0, ctx.deliveryFee) };
    case "GIFT":
      return { ...base, valid: true, gift: coupon.title || "Brinde" };
    default:
      return { ...base, reason: "Cupom inválido." };
  }
}

/** Cupom que vai no pedido: com o prêmio do cartão ele não entra (não somam), e sem nada com preço não há o que descontar */
export const couponToSend = (coupon: string | null | undefined, o: { rewardApplied: boolean; unpriced: boolean }) =>
  o.rewardApplied || o.unpriced ? null : (coupon ?? null);

/** Cupom que fica na sacola depois do envio: só sai o que foi no pedido */
export const couponAfterSend = (current: string | null, sent: string | null | undefined) => (current === (sent ?? null) ? null : current);

/* --------------------------------- totais --------------------------------- */

export type CartTotals = {
  count: number;
  subtotal: number;
  /** desconto nos itens: do cupom ou da promoção do dia (nunca os dois) */
  discount: number;
  /** promoção do dia que entrou nesta sacola; `delivery`: é entrega grátis, e o valor está em deliveryDiscount, não em discount */
  deal: { id: string; title: string; discount: number; delivery?: true } | null;
  /** a taxa que uma promoção de entrega grátis pode tirar aqui: é o que bestDeal, dealSaves e dealHint pedem */
  dealFee?: DealFee;
  /** promoção que daria mais do que o desconto de agora, se a pessoa pagasse ou recebesse do jeito dela (null = nenhuma). Só dica (askText, em lib/deal.ts): não está no total */
  dealAsk?: DealAsk | null;
  /** cupom que ficou de fora porque a promoção desconta mais: não é gasto */
  heldCoupon: string | null;
  /** o cupom de fora ainda não vale (falta entrar na conta, o mínimo…): o motivo; null = a promoção desconta mais */
  heldReason: string | null;
  /** desconto do prêmio do cartão fidelidade (não soma com cupom) */
  loyaltyDiscount: number;
  /** prêmio pedido: OK = vale; NEEDS_PRODUCT = falta o produto na sacola; UNAVAILABLE = produto sumiu. null = sem prêmio */
  rewardStatus: RewardStatus | null;
  /** taxa cheia da loja (null = a combinar) — 0 quando retirada */
  deliveryFee: number | null;
  deliveryDiscount: number;
  /** taxa efetivamente cobrada (null = a combinar) */
  deliveryCharged: number | null;
  total: number;
  coupon: CouponResult | null;
  /** QUOTE: tem item sob orçamento; FROM: tem item "a partir de"; ABOUT: falta pesar; null: valor fechado */
  estimate: Estimate;
};

/* ------------------------------ taxa por bairro ------------------------------ */

export type DeliveryZone = { neighborhood: string; fee: number };
export type DeliveryRules = { deliveryFee: number | null; deliveryZones: DeliveryZone[]; deliveryZonesOnly: boolean };

export const MAX_ZONES = 80;
export const MAX_ZONE_FEE = 500_00;

/** "Jardim  São José" ≡ "jardim sao jose" */
export const hoodKey = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Lista de taxas por bairro vinda do banco/formulário: limpa, sem repetidos */
export function parseZones(v: unknown): DeliveryZone[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  const out: DeliveryZone[] = [];
  for (const z of v) {
    if (!z || typeof z !== "object") continue;
    const o = z as Record<string, unknown>;
    const neighborhood = typeof o.neighborhood === "string" ? o.neighborhood.replace(/\s+/g, " ").trim().slice(0, 60) : "";
    const fee = Number(o.fee);
    const key = hoodKey(neighborhood);
    if (!key || seen.has(key) || !Number.isInteger(fee) || fee < 0 || fee > MAX_ZONE_FEE) continue;
    seen.add(key);
    out.push({ neighborhood, fee });
    if (out.length >= MAX_ZONES) break;
  }
  return out;
}

export type DeliveryQuote = {
  /** taxa para este bairro (null = a combinar / bairro ainda não escolhido) */
  fee: number | null;
  /** false = a loja não entrega neste bairro */
  served: boolean;
};

/**
 * Bairro que conta no checkout. A lista da cidade nunca é completa (loteamento novo, sítio):
 * o bairro digitado em "Outro bairro" vale. Só a loja que entrega apenas nos bairros dela
 * (`onlyListed`) trata o que está fora da lista como "não escolhido".
 */
export function checkoutNeighborhood(value: string, list: string[], onlyListed: boolean): string {
  if (!list.length || !onlyListed) return value;
  return list.some((n) => hoodKey(n) === hoodKey(value)) ? value : "";
}

/** Taxa de entrega para o bairro escolhido */
export function deliveryQuote(rules: DeliveryRules, neighborhood: string): DeliveryQuote {
  const key = hoodKey(neighborhood);
  const zone = key ? rules.deliveryZones.find((z) => hoodKey(z.neighborhood) === key) : undefined;
  if (zone) return { fee: zone.fee, served: true };
  // só entrega nos bairros da lista: sem bairro escolhido ainda não dá para atender
  if (rules.deliveryZonesOnly) return { fee: null, served: false };
  return { fee: rules.deliveryFee, served: true };
}

/**
 * A taxa ainda depende do bairro (nenhum escolhido, ou o escolhido não é atendido)? Bairro fora da lista de quem
 * entrega em todos é mesmo "a combinar". `hoodRequired`: a sacola exige o bairro (a cidade tem lista); sem ele o
 * pedido pode ir sem bairro, e aí vale a taxa padrão da loja.
 */
export function deliveryFeePending(rules: DeliveryRules, neighborhood: string, hoodRequired = false): boolean {
  const noHood = rules.deliveryZones.length > 0 && !hoodKey(neighborhood);
  const range = deliveryFeeRange(rules);
  if (noHood && hoodRequired && range.min !== range.max) return true;
  return deliveryQuote(rules, neighborhood).fee == null && (rules.deliveryZonesOnly || noHood);
}

/** Menor e maior taxa possível (para "Entrega R$ 3 a R$ 8" na loja) */
export function deliveryFeeRange(rules: DeliveryRules): { min: number | null; max: number | null } {
  const fees = rules.deliveryZones.map((z) => z.fee);
  if (!rules.deliveryZonesOnly && rules.deliveryFee != null) fees.push(rules.deliveryFee);
  if (!fees.length) return { min: rules.deliveryZonesOnly ? null : rules.deliveryFee, max: rules.deliveryZonesOnly ? null : rules.deliveryFee };
  // bairro grátis na lista não vale para os outros, em que a taxa é a combinar
  if (!rules.deliveryZonesOnly && rules.deliveryFee == null && Math.max(...fees) === 0) return { min: null, max: null };
  return { min: Math.min(...fees), max: Math.max(...fees) };
}

/** A taxa que a promoção de entrega grátis pode tirar (ver DealFee, em lib/deal.ts) */
export function dealFee(o: { mode: FulfillmentMode | null; deliveryFee: number | null; feePending?: boolean }): DealFee {
  if (o.mode === "PICKUP") return 0;
  if (!o.mode || (o.deliveryFee == null && o.feePending)) return undefined;
  return o.deliveryFee;
}

export type TotalsInput = {
  lines: CartLine[];
  mode: FulfillmentMode | null;
  /** taxa de entrega da loja (centavos); null = a combinar */
  deliveryFee: number | null;
  /** a taxa só não apareceu porque falta escolher o bairro (deliveryFeePending) */
  feePending?: boolean;
  coupon: CartCoupon | null;
  /** prêmio do cartão fidelidade em uso: quando vale, o cupom sai e entra o desconto do prêmio */
  reward?: { rules: LoyaltyRules; product: RewardProduct | null } | null;
  /** cliente sem conta: cupom de uso único não vale */
  guest?: boolean;
  /** o cliente já comprou nesta loja: cupom de boas-vindas não vale */
  returning?: boolean;
  /** cupons de uso único que o cliente já usou nesta loja */
  usedCoupons?: readonly string[];
  /** promoções do dia que valem agora (dealLive); entra a que desconta mais */
  deals?: readonly Deal[];
  /** a forma de pagamento escolhida; sem ela, a promoção que só vale no Pix não entra */
  payment?: PaymentMethod | null;
};

export function computeTotals(input: TotalsInput): CartTotals {
  const count = itemCount(input.lines);
  const subtotal = subtotalOf(input.lines);
  const deliveryFee = input.mode === "DELIVERY" ? input.deliveryFee : 0;
  const prize = input.reward
    ? rewardFor(input.reward.rules, { subtotal, productIds: input.lines.map((l) => l.productId) }, input.reward.product)
    : null;
  const rewardStatus = prize?.status ?? null;
  // prêmio que não vale neste pedido (falta o produto, produto sumiu) não derruba o cupom
  const asked = input.coupon && rewardStatus !== "OK" ? evaluateCoupon(input.coupon, { subtotal, mode: input.mode, deliveryFee, guest: input.guest, returning: input.returning, usedCoupons: input.usedCoupons, hasItems: count > 0, feePending: input.feePending }) : null;
  const loyaltyDiscount = rewardStatus === "OK" ? (prize?.discount ?? 0) : 0;
  // a promoção não soma com prêmio nem com cupom. Cupom de brinde não tem valor para comparar: a pessoa escolheu, fica ele
  const fee = dealFee({ mode: input.mode, deliveryFee, feePending: input.feePending });
  const how = { payment: input.payment ?? null, mode: input.mode };
  const best = rewardStatus === "OK" || (asked?.valid && asked.gift) ? null : bestDeal(input.deals ?? [], input.lines, fee, how);
  const freeDelivery = best?.deal.discountType === "DELIVERY";
  const deal: CartTotals["deal"] =
    best && best.saves >= (asked?.valid ? asked.discount + asked.deliveryDiscount : 0)
      ? { id: best.deal.id, title: best.deal.title, discount: best.saves, ...(freeDelivery ? { delivery: true } : {}) }
      : null;
  const coupon = deal ? null : asked;
  const discount = deal ? (deal.delivery ? 0 : deal.discount) : coupon?.valid ? coupon.discount : 0;
  const deliveryDiscount = Math.min(deal?.delivery ? deal.discount : coupon?.valid ? coupon.deliveryDiscount : 0, deliveryFee ?? 0);
  const deliveryCharged = deliveryFee == null ? null : Math.max(0, deliveryFee - deliveryDiscount);
  const total = Math.max(0, subtotal - discount - loyaltyDiscount) + (deliveryCharged ?? 0);
  const estimate = priceEstimate(input.lines.map((l) => l.priceType));
  // com prêmio ou cupom de brinde a promoção não entra mesmo: não acena com ela
  const ask = rewardStatus === "OK" || (coupon?.valid && coupon.gift) ? null : askDeal(input.deals ?? [], input.lines, fee, how, discount + deliveryDiscount);
  return { count, subtotal, discount, deal, dealFee: fee, dealAsk: ask, heldCoupon: deal && asked ? asked.code : null, heldReason: deal && asked && !asked.valid ? asked.reason : null, loyaltyDiscount, rewardStatus, deliveryFee, deliveryDiscount, deliveryCharged, total, coupon, estimate };
}

/** O que desconta mais que o prêmio nesta sacola, sem ele; null = o prêmio é o melhor (ou empata), e a chave dele nasce ligada */
export function rewardRival(input: TotalsInput): "DEAL" | "COUPON" | null {
  const without = computeTotals({ ...input, reward: null });
  return computeTotals(input).total <= without.total ? null : without.deal ? "DEAL" : "COUPON";
}

/* ------------------------------ mensagem (WhatsApp) ------------------------------ */

/** R$ com espaço comum (o Intl usa NBSP, que atrapalha buscas/cópias no WhatsApp) */
export const brl = (cents: number) => money(cents).replace(/ /g, " ");

export type OrderCustomer = {
  name: string;
  address?: string;
  /** "Rinópolis, SP" (vazio = não se sabe de que cidade é a rua) */
  city?: string;
  reference?: string;
};

export type OrderMessageInput = {
  storeName: string;
  lines: CartLine[];
  totals: CartTotals;
  mode: FulfillmentMode | null;
  customer: OrderCustomer;
  payment: PaymentMethod | null;
  /** troco para (centavos) quando pagamento em dinheiro; 0/null = sem troco */
  changeFor?: number | null;
  /** loja fechada no momento do envio */
  storeClosed?: boolean;
  /** serviço: dia e período preferidos ("AAAA-MM-DD|PERÍODO") ou hora marcada ("AAAA-MM-DD|HH:MM") */
  preferredSlot?: string | null;
  /** hora marcada: duração do atendimento e profissional escolhida */
  slotExtra?: { minutes?: number | null; professional?: string | null };
  /** fuso da cidade da loja */
  tz?: StoreZone;
  /** pedido já registrado no app: número e link de acompanhamento */
  /** pedido já gravado: número, link de acompanhamento e link do painel da loja */
  placed?: { number: string; url: string; panelUrl?: string };
  /** tipo da loja: em serviço a "retirada" é o atendimento no local */
  kind?: StoreKind;
  /** ramo do serviço: em foto e vídeo o local é o combinado */
  serviceKind?: string | null;
};

const brlAbout = (cents: number) => aboutText(cents).replace(/\u00a0/g, " ");

/** "R$ 50,00", "a partir de R$ 50,00", "≈ R$ 205,00", "sob orçamento" ou "R$ 5,00 + orçamento" (adicionais) */
export function linePriceText(l: Pick<CartLine, "lineTotal" | "priceType">): string {
  if (l.priceType === "QUOTE") return l.lineTotal > 0 ? `${brl(l.lineTotal)} + orçamento` : "sob orçamento";
  if (l.priceType === "ABOUT") return brlAbout(l.lineTotal);
  return l.priceType === "FROM" ? `a partir de ${brl(l.lineTotal)}` : brl(l.lineTotal);
}

/** Total como o cliente lê: com item "a partir de" ou sob orçamento o valor ainda não é final */
export function totalText(t: Pick<CartTotals, "total" | "estimate">): string {
  if (t.estimate === "QUOTE") return t.total > 0 ? `${brl(t.total)} + orçamento` : "a combinar (orçamento)";
  if (t.estimate === "ABOUT") return brlAbout(t.total);
  return t.estimate === "FROM" ? `a partir de ${brl(t.total)}` : brl(t.total);
}

/** Texto digitado não pode virar negrito ou itálico no WhatsApp nem quebrar a formatação do pedido */
const plain = (s: string) => s.replace(/\*/g, "∗").replace(/_/g, "ˍ").replace(/~/g, "∼").replace(/`/g, "ˋ");

export function buildOrderMessage(input: OrderMessageInput): string {
  const o: OrderMessageInput = {
    ...input,
    storeName: plain(input.storeName),
    lines: input.lines.map((l) => ({
      ...l,
      name: plain(l.name),
      note: plain(l.note ?? ""),
      chosen: (l.chosen ?? []).map((c) => ({ ...c, name: plain(c.name), ...(c.unit ? { unit: plain(c.unit) } : {}) })),
      ...(l.units ? { units: l.units.map(plain) } : {}),
      answered: (l.answered ?? []).map((a) => ({ q: plain(a.q), a: plain(a.a) })),
    })),
    customer: {
      ...input.customer,
      name: plain(input.customer.name),
      address: input.customer.address ? plain(input.customer.address) : input.customer.address,
      reference: input.customer.reference ? plain(input.customer.reference) : input.customer.reference,
    },
  };
  const t = o.totals;
  const out: string[] = [];
  out.push(o.placed ? `*Pedido ${o.placed.number} — ${o.storeName}*` : `*Novo pedido — ${o.storeName}*`);
  out.push(o.placed ? "_Feito pelo Vitraa (já está no painel da loja)_" : "_Feito pelo Vitraa_");
  out.push("");
  out.push("*Itens*");
  for (const l of o.lines) {
    out.push(`${l.qty}x ${l.name} — ${linePriceText(l)}`);
    for (const text of unitLines(l.chosen ?? [], l.units, l.qty)) out.push(`   ${text}`);
    for (const a of l.answered ?? []) out.push(`   _${answerLabel(a.q)}_ ${a.a}`);
    if (l.note) out.push(`   _Obs.: ${l.note}_`);
  }
  out.push("");
  if (showsSubtotal(t.subtotal, t.estimate)) out.push(`Subtotal: ${brl(t.subtotal)}`);
  if (t.coupon?.valid && t.discount > 0) out.push(`Desconto (cupom ${t.coupon.code}): -${brl(t.discount)}`);
  if (t.deal && !t.deal.delivery) out.push(`Promoção ${plain(t.deal.title)}: -${brl(t.deal.discount)}`);
  if (t.loyaltyDiscount > 0) out.push(`Prêmio do cartão fidelidade: -${brl(t.loyaltyDiscount)}`);
  const feeLabel = o.kind === "service" ? "Taxa de deslocamento" : "Taxa de entrega";
  if (o.mode === "DELIVERY") {
    if (t.deliveryFee == null) out.push(`${feeLabel}: a combinar`);
    else if (t.deliveryCharged === 0)
      out.push(`${feeLabel}: ${t.deliveryDiscount > 0 ? freeFeeText({ dealTitle: t.deal && plain(t.deal.title), couponCode: t.coupon?.code }) : "grátis"}`);
    else out.push(`${feeLabel}: ${brl(t.deliveryCharged ?? 0)}`);
  }
  if (t.coupon?.valid && t.coupon.gift) out.push(`Brinde (cupom ${t.coupon.code}): ${t.coupon.gift}`);
  if (t.coupon?.valid && t.discount === 0 && t.deliveryDiscount === 0 && !t.coupon.gift)
    out.push(`Cupom: ${t.coupon.code}`);
  out.push(`*Total: ${totalText(t)}*${o.mode === "DELIVERY" && t.deliveryFee == null ? (o.kind === "service" ? " + deslocamento" : " + entrega") : ""}`);
  if (t.estimate) out.push(t.estimate === "ABOUT" ? "_Valor aproximado: o total certo sai quando a loja pesar ou medir._" : "_O valor final a loja confirma com você._");
  out.push("");

  if (o.mode === "DELIVERY") {
    out.push(o.kind === "service" ? "*Atendimento no seu endereço*" : "*Entrega*");
    out.push(o.customer.address?.trim() || "(endereço não informado)");
    if (o.customer.address?.trim() && o.customer.city) out.push(o.customer.city);
    if (o.customer.reference?.trim()) out.push(`Ref.: ${o.customer.reference.trim()}`);
  } else if (o.mode === "PICKUP") {
    out.push(o.kind !== "service" ? "*Retirada no local*" : o.serviceKind === "photo" ? "*Atendimento no estúdio ou no local combinado*" : "*Atendimento no local*");
  } else {
    out.push("*Recebimento:* combinar com a loja");
  }
  const when = slotText(o.preferredSlot, undefined, { ...o.slotExtra, tz: o.tz });
  if (when) out.push(`${parseSlot(o.preferredSlot)?.time ? (o.kind === "service" ? "*Horário marcado:*" : "*Agendado para:*") : "*Prefiro ser atendido:*"} ${when}`);
  out.push("");

  if (o.payment) {
    let pay = PAYMENT_NAME[o.payment];
    if (o.payment === "CARD") pay += ` ${cardPlace(o.mode, o.kind)}`;
    if (o.payment === "CASH") pay += o.changeFor && o.changeFor > 0 ? ` (troco para ${brl(o.changeFor)})` : " (sem troco)";
    out.push(`*Pagamento:* ${pay}`);
  } else if (quoteOnly(o.lines)) out.push("*Pagamento:* a combinar");
  out.push(`*Nome:* ${o.customer.name.trim()}`);
  if (o.storeClosed) {
    out.push("");
    out.push("_Enviado com a loja fechada — pode responder quando abrir._");
  }
  if (o.placed) {
    out.push("");
    out.push(`Acompanhe: ${o.placed.url}`);
    // o lojista que só responde pelo WhatsApp não muda o status: o cliente fica sem saber
    if (o.placed.panelUrl) out.push(`Loja, aceite o pedido no painel do Vitraa para eu acompanhar o andamento: ${o.placed.panelUrl}`);
  }
  return out.join("\n");
}

/** Pedido só de orçamento: todo item é "sob orçamento" (sem preço, não faz sentido escolher pagamento) */
export const quoteOnly = (lines: readonly { priceType?: string | null }[]) => lines.length > 0 && lines.every((l) => l.priceType === "QUOTE");

/** Só orçamento e nem um adicional pago: cupom e prêmio não têm o que descontar */
export const nothingPriced = (lines: readonly { priceType?: string | null; lineTotal: number }[]) =>
  quoteOnly(lines) && lines.every((l) => l.lineTotal <= 0);

/* --------------------------- validação do checkout --------------------------- */

export type CheckoutErrors = Partial<Record<"name" | "phone" | "address" | "neighborhood" | "mode" | "payment" | "changeFor" | "items", string>>;

export const PAYMENT_MISSING = "Escolha a forma de pagamento.";

export function validateCheckout(o: {
  lines: CartLine[];
  modes: FulfillmentMode[];
  mode: FulfillmentMode | null;
  name: string;
  /** WhatsApp do cliente (pedido pelo app); omitido = não valida */
  phone?: string;
  address: string;
  /** bairro escolhido; `neighborhoods` = lista da cidade (vazia = não exige) */
  neighborhood?: string;
  neighborhoods?: string[];
  /** false = a loja não entrega no bairro escolhido */
  served?: boolean;
  payment: PaymentMethod | null;
  /** formas que a loja aceita (omitido = todas) */
  payments?: PaymentMethod[];
  changeFor: number | null;
  total: number;
}): CheckoutErrors {
  const e: CheckoutErrors = {};
  if (!o.lines.length) e.items = "Sua sacola está vazia.";
  else if (o.lines.length > MAX_LINES) e.items = TOO_MANY_LINES;
  if (o.modes.length && (!o.mode || !o.modes.includes(o.mode))) e.mode = "Escolha entrega ou retirada.";
  if (o.name.trim().length < 2) e.name = "Informe seu nome.";
  if (o.phone !== undefined) {
    const d = phoneDigits(o.phone);
    if (d.length < 10 || d.length > 11) e.phone = "Informe seu WhatsApp com DDD.";
  }
  if (o.mode === "DELIVERY" && o.address.trim().length < 5) e.address = "Informe o endereço de entrega.";
  if (o.mode === "DELIVERY" && (o.neighborhoods?.length || o.served === false) && !o.neighborhood?.trim())
    e.neighborhood = "Escolha o bairro.";
  else if (o.mode === "DELIVERY" && o.served === false) e.neighborhood = "A loja não entrega nesse bairro. Escolha retirada ou outro endereço.";
  if (!o.payment && !quoteOnly(o.lines)) e.payment = PAYMENT_MISSING;
  else if (o.payment && o.payments && !o.payments.includes(o.payment)) e.payment = paymentRefused(o.payments);
  if (o.payment === "CASH" && o.changeFor && o.changeFor > 0 && o.changeFor < o.total)
    e.changeFor = `O troco precisa ser para um valor maior que ${brl(o.total)}.`;
  if (o.payment === "CASH" && o.changeFor && o.changeFor > CHANGE_FOR_MAX) e.changeFor = CHANGE_FOR_WRONG;
  return e;
}

/** Ordem em que a sacola leva a pessoa ao campo com problema (envio e linha "Falta: …") */
export const CHECKOUT_FIELDS = ["items", "mode", "name", "phone", "address", "neighborhood", "payment", "changeFor"] as const satisfies readonly (keyof CheckoutErrors)[];
/** slot: o horário, que a sacola confere à parte */
export type CheckoutGap = (typeof CHECKOUT_FIELDS)[number] | "slot";

const GAP_WORDS: [Exclude<CheckoutGap, "items">, string][] = [
  ["name", "seu nome"],
  ["phone", "seu WhatsApp"],
  ["address", "rua"],
  ["neighborhood", "bairro"],
  ["mode", "como receber"],
  ["slot", "horário"],
  ["payment", "forma de pagamento"],
  ["changeFor", "troco"],
];

/**
 * O que ainda impede o envio, numa linha: "Falta: seu nome e WhatsApp". Campo já preenchido (`filled`)
 * e recusado não "falta": vira "Confira: seu WhatsApp". null = nada a dizer.
 */
export function checkoutGapText(gaps: Partial<Record<CheckoutGap, unknown>>, filled: Partial<Record<CheckoutGap, boolean>> = {}, service = false): string | null {
  const list = (wrong: boolean) => {
    const keys = GAP_WORDS.filter(([k]) => gaps[k] && (k === "changeFor" || Boolean(filled[k])) === wrong);
    const words = keys.map(([k, word]) => (k === "mode" && service ? "local do atendimento" : k === "phone" && keys[0][0] === "name" ? "WhatsApp" : word));
    return words.length > 1 ? `${words.slice(0, -1).join(", ")} e ${words.at(-1)}` : (words[0] ?? "");
  };
  const [missing, wrong] = [list(false), list(true)];
  return [missing && `Falta: ${missing}`, wrong && `Confira: ${wrong}`].filter(Boolean).join(" · ") || null;
}

/** Etiqueta do bloco "Seus dados" (com o endereço, na entrega): diz o mesmo que a linha "Falta: … · Confira: …" */
export function checkoutDataTag(gaps: Partial<Record<CheckoutGap, unknown>>, filled: Partial<Record<CheckoutGap, boolean>>): "Falta preencher" | "Confira" | null {
  const bad = (["name", "phone", "address", "neighborhood"] as const).filter((k) => gaps[k]);
  if (!bad.length) return null;
  return bad.every((k) => filled[k]) ? "Confira" : "Falta preencher";
}

/**
 * Horário marcado ainda por escolher? Sem vaga nenhuma (ou atendimento longo demais) não há o que
 * escolher. canSwitch: só a profissional escolhida está lotada, e dá para trocar por outra.
 */
export const timeSlotGap = (o: { noTime: boolean; full: boolean; tooLong: boolean; canSwitch: boolean }): boolean =>
  o.noTime && !o.tooLong && (!o.full || o.canSwitch);

/**
 * Separa o desconto gravado no pedido: `discount` soma o desconto nos itens e o frete
 * que o cupom ou a promoção pagou (é o quanto o cliente economizou). Para mostrar a conta certa,
 * o desconto dos itens sai do total, e o resto foi a taxa de entrega.
 */
export function orderDiscounts(o: {
  subtotal: number;
  discount: number;
  deliveryCharged: number | null;
  total: number;
  /** parte do desconto nos itens que veio do prêmio do cartão fidelidade */
  loyaltyDiscount?: number | null;
}) {
  const onItems = Math.max(0, Math.min(o.discount, o.subtotal - (o.total - (o.deliveryCharged ?? 0))));
  const loyalty = Math.max(0, Math.min(o.loyaltyDiscount ?? 0, onItems));
  return { items: onItems - loyalty, loyalty, delivery: Math.max(0, o.discount - onItems) };
}

/** Nome da linha do desconto nos itens de um pedido já feito */
export const discountLabel = (o: { dealTitle?: string | null; couponCode?: string | null }) =>
  o.dealTitle ? `Promoção: ${o.dealTitle}` : o.couponCode ? `Desconto (${o.couponCode})` : "Desconto";

/** "grátis (promoção Sexta sem taxa)", "grátis (cupom FRETE)": quem pagou a taxa */
const freeFeeText = (o: { dealTitle?: string | null; couponCode?: string | null }) =>
  o.dealTitle ? `grátis (promoção ${o.dealTitle})` : `grátis${o.couponCode ? ` (cupom ${o.couponCode})` : ""}`;

/** Texto da linha de entrega de um pedido já feito */
export function orderDeliveryText(o: { deliveryCharged: number | null; dealTitle?: string | null }, deliveryDiscount: number, couponCode: string | null) {
  if (o.deliveryCharged == null) return "a combinar";
  if (o.deliveryCharged === 0 && deliveryDiscount > 0) return freeFeeText({ dealTitle: o.dealTitle, couponCode });
  if (o.deliveryCharged === 0) return "grátis";
  return brl(o.deliveryCharged);
}
