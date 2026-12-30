import { emptyCharge, isGoods } from "@/components/painel/charge/form";
import type { Build } from "@/lib/build";
import type { ChargeMode, ChargeTrade } from "@/lib/charge-mode";
import { packName, verdictOf, type Finding } from "@/lib/item-check/build";
import { checkRules } from "@/lib/item-check/rules";
import { plain, suggestMode } from "@/lib/item-check/suggest";
import { optionAsks, optionsPriced, packKey, type ItemAsk, type ItemDraft, type ItemFix, type MoreGroup } from "@/lib/item-check/types";
import { monthsName, type Monthly } from "@/lib/monthly";
import type { MeasureUnit } from "@/lib/measure";
import { LEAD_DAYS_MAX } from "@/lib/made-to-order";
import { cleanDuration } from "@/lib/service-questions";
import { normalize, slugify } from "@/lib/utils";
import { fitBuild, moreAsks } from "./builds";
import { glueSizes } from "./said";
import type { GuideItem, GuideStore } from "./types";

/* ==========================================================================
   Um item do Assistente a partir do que já foi conferido: escolhe o jeito que
   funciona no ramo e usa a conta do Conferente (verdictOf) para montar o
   conserto e as perguntas do que falta. A IA e as regras locais passam por aqui.
   ========================================================================== */

export type ItemParts = {
  name: string;
  description: string;
  section: string;
  why: string;
  trade: ChargeTrade;
  mode: ChargeMode;
  unit?: MeasureUnit;
  price?: Finding["price"];
  packs?: { units: number; name?: string; price?: number; confirm?: boolean }[];
  flavors?: Finding["flavors"];
  /** vem mais de um e o cliente monta cada um: só fica com o que escolher, no preço fixo ou no "a partir de" */
  build?: Build;
  /** as outras listas de cada um; só acompanham a montagem */
  more?: MoreGroup[];
  /** o que a loja escreveu sobre este item, sem acento */
  about: string;
  /** a loja disse que cobra por medida, ou por quantidade */
  saysUnit: boolean;
  saysQty: boolean;
  /** por mês: `packs` são as durações */
  monthly?: Monthly | null;
  minutes?: number;
  leadDays?: number;
  /** o jeito já está decidido pela lista da profissão: não troca */
  sure?: boolean;
  /** os itens que a loja já tem (knownItems) */
  known: Known;
};

/** "Arroz 5 kg" e "arroz 5kg" são o mesmo item */
export const itemKey = (name: string): string => normalize(glueSizes(name));

/** nome (itemKey) → id do item que já existe; null = existe, mas sem id para abrir */
export type Known = ReadonlyMap<string, string | null>;
export function knownItems({ existing, existingIds }: Pick<GuideStore, "existing" | "existingIds">): Known {
  const out = new Map<string, string | null>();
  // nome repetido na loja: vale o primeiro da lista
  existing.forEach((name, i) => !out.has(itemKey(name)) && out.set(itemKey(name), existingIds?.[i] ?? null));
  return out;
}

export const WHY: Record<ChargeMode, string> = {
  fixed: "Tem um preço certo: o cliente vê e já pede.",
  qty: "O cliente escolhe a quantidade e já vê o preço.",
  measure: "O cliente diz quanto quer e já vê o total.",
  from: "O preço muda com o pedido: mostre o menor valor.",
  quote: "Cada pedido é diferente: o cliente conta o que quer e você manda o preço.",
};

export const MONTHLY_WHY = "O cliente escolhe a duração e já vê o preço fechado.";

const blank = (name: string, trade: ChargeTrade, mode: ChargeMode, description = ""): ItemDraft => ({ name, description, trade, mode, price: 0, unit: null, packs: [], flavors: null, groups: [], questions: [] });

/** Festa inteira, reforma, projeto: as regras do Conferente já apontam se ficar com preço fixo de zero */
const bigWork = (name: string, trade: ChargeTrade) => {
  const { verdict } = checkRules(blank(name, trade, "fixed"));
  return !verdict.ok && verdict.fix.mode === "quote";
};

/** conserto pequeno, com preço de tabela no balcão */
const SMALL_FIX = /^(?:consertos?|reparos?|remendos?) (?:de |do |no |em )?(?:pneus?|furos?|camaras?|ziper(?:es)?|bicicletas?|botao|botoes)\b/;

/** O jeito que funciona: o pedido, corrigido pelo que o ramo aceita e pelo que a loja escreveu */
function rightMode(p: ItemParts): Pick<ItemParts, "mode" | "unit" | "packs"> & { optional?: boolean } {
  // a duração que ela não vende fica em branco
  if (p.monthly) return { mode: "qty", packs: p.packs, optional: true };
  const hint = suggestMode(p.name, p.trade);
  const goods = isGoods(p.trade);
  let { mode, unit, packs } = p;
  // quantidade da lista da profissão é sugestão: a que ela não vende fica em branco
  if (p.sure && !(goods && (unit === "hora" || unit === "diaria"))) return { mode, ...(mode === "measure" ? { unit } : {}), ...(mode === "qty" ? { packs, optional: true } : {}) };
  const priced = Boolean(p.price && !p.price.confirm);
  // com um preço por tamanho ou por veículo, a loja já disse quanto custa
  const listed = Boolean(p.flavors?.items.length) && p.flavors!.items.every((i) => i.price != null);
  if (!listed && !SMALL_FIX.test(plain(p.name)) && bigWork(p.name, p.trade) && mode !== "quote" && mode !== "from" && !(mode === "measure" && p.saysUnit) && !(mode === "qty" && packs?.length)) mode = priced ? "from" : "quote";
  if (mode === "quote" && !p.price) {
    // fatia sob orçamento é o erro que o Conferente mais aponta: já nasce certo
    const { verdict } = checkRules(blank(p.name, p.trade, "quote", p.about));
    if (!verdict.ok) [mode, unit] = [verdict.fix.mode, verdict.fix.unit];
  }
  if (mode === "measure") {
    const own = unit ?? hint?.unit ?? emptyCharge(p.trade, "measure").measure.unit;
    // hora e diária são de quem presta serviço
    if (goods && (own === "hora" || own === "diaria")) mode = "from";
    else unit = own;
  }
  if (mode === "qty" && !packs?.length) {
    if (p.trade === "sweets" || p.trade === "food" || p.trade === "retail" ? p.saysQty || hint?.mode === "qty" : p.saysQty) {
      // sem dizer quais, o cento do Conferente ou as quantidades comuns do ramo, sem obrigar nenhuma
      if (goods && p.trade !== "fashion") return { mode };
      packs = emptyCharge(p.trade, "qty").qty.packs.flatMap((x) => (/\d+/.test(x.name) ? [{ units: Number(/\d+/.exec(x.name)![0]), name: x.name }] : []));
      return { mode, packs, optional: true };
    }
    mode = hint && hint.mode !== "qty" ? hint.mode : "fixed";
    if (mode === "measure") unit = hint!.unit;
  }
  return { mode, ...(mode === "measure" ? { unit } : {}), ...(mode === "qty" && packs ? { packs } : {}) };
}

const BLANK_OK = "Deixe em branco se você não vende assim.";
const packText = (name: string, units: number) =>
  units === 1 ? "uma unidade" : units === 100 ? "um cento" : units === 50 ? "meio cento" : units === 12 ? "uma dúzia" : units === 6 ? "meia dúzia" : name.charAt(0).toLocaleLowerCase("pt-BR") + name.slice(1);

/** As perguntas de build.ts falam de produto ("de um"); aqui servem também para serviço e pacote */
function askText(a: ItemAsk, fix: ItemFix, goods: boolean, optional: boolean, monthly = false): ItemAsk {
  const pack = fix.packs?.find((x) => packKey(x.units) === a.key);
  if (pack) return { ...a, label: `Qual é o preço de ${monthly ? monthsName(pack.units) : packText(pack.name, pack.units)}?`, ...(optional ? { required: false, hint: BLANK_OK } : {}) };
  return !goods && a.key === "price" ? { ...a, label: a.label.replace(/ de um\?$/, a.value != null ? " deste serviço?" : "?") } : a;
}

/** O cento mais barato que a unidade é valor trocado: melhor perguntar os dois do que preencher errado */
const sensible = (packs: NonNullable<ItemParts["packs"]>) => {
  const odd = new Set(packs.flatMap((a) => packs.flatMap((b) => (a.price && b.price && a.units < b.units && b.price < a.price ? [a, b] : []))));
  return odd.size ? packs.map((x) => (odd.has(x) ? { ...x, price: undefined, confirm: undefined } : x)) : packs;
};

/** O item pronto para conferir, com só as perguntas do que falta */
export function makeItem(raw: ItemParts): Omit<GuideItem, "id"> {
  const all = raw.packs ? { ...raw, packs: sensible(raw.packs) } : raw;
  const goods = isGoods(all.trade);
  // loja de produto não vende por mês: as durações viram quantidade comum
  const p = goods && all.monthly ? { ...all, monthly: null } : all;
  const { mode, unit, packs, optional = false } = rightMode(p);
  const same = mode === p.mode;
  const priced = mode === "fixed" || mode === "from";
  const flavors = p.flavors && { ...p.flavors, items: priced ? p.flavors.items : p.flavors.items.map(({ name }) => ({ name })) };
  // o rascunho nasce no jeito oposto: assim o conserto sai inteiro, como num item novo
  const verdict = verdictOf(blank(p.name, p.trade, mode === "quote" ? "fixed" : "quote"), {
    mode, reason: "", confidence: "high", ...(unit ? { unit } : {}),
    // o preço dito para outra medida não serve para a nova
    ...(p.price && (same || (priced && p.mode !== "measure" && p.mode !== "qty")) ? { price: p.price } : {}),
    ...(packs?.length ? { packs: packs.map(({ units, price, confirm }) => ({ units, price, confirm })) } : {}),
    ...(flavors ? { flavors } : {}),
  });
  const fix: ItemFix = fitBuild({ ...(verdict.ok ? { mode: "quote" as const } : verdict.fix), ...(p.build ? { build: p.build, ...(p.more?.length ? { more: p.more } : {}) } : {}) }, goods);
  // "4 sessões", "Kit com 3": o nome que a loja usa
  for (const x of fix.packs ?? []) x.name = packs?.find((o) => o.units === x.units)?.name ?? packName(x.units);
  // cada tamanho com o seu preço, e falta algum: um campo para cada um, no lugar do preço único
  const each = priced && Boolean(flavors?.each && fix.flavors?.items.length) && !optionsPriced(fix);
  if (each) fix.flavors = { ...fix.flavors!, max: 1, each };
  const asks = verdict.ok ? [] : [...(each ? optionAsks(fix) : []), ...verdict.asks.filter((a) => !each || a.key !== "price").map((a) => askText(a, fix, goods, optional, Boolean(p.monthly))), ...moreAsks(fix)];
  const hint = suggestMode(p.name, p.trade);
  const byHour = fix.mode === "measure" && (fix.unit === "hora" || fix.unit === "diaria");
  return {
    name: p.name,
    description: p.description,
    section: p.section,
    ...(p.monthly ? { monthly: p.monthly } : {}),
    why: p.monthly ? MONTHLY_WHY : fix.mode === p.mode && p.why ? p.why : hint?.mode === fix.mode ? hint.why : WHY[fix.mode],
    fix,
    asks: mustPrice(fix, asks),
    // por hora, o tempo é o que o cliente pede
    minutes: goods || byHour || !p.minutes ? null : cleanDuration(Math.ceil(p.minutes / 15) * 15),
    // serviço não tem encomenda, e o prazo do orçamento sai na resposta da loja
    leadDays: goods && fix.mode !== "quote" && p.leadDays && p.leadDays <= LEAD_DAYS_MAX ? p.leadDays : null,
    exists: p.known.has(itemKey(p.name)),
    existsId: p.known.get(itemKey(p.name)) ?? null,
  };
}

/** Uma quantidade só, e nenhuma com preço: em branco o item não entra, então o campo não se chama opcional */
function mustPrice(fix: ItemFix, asks: ItemAsk[]): ItemAsk[] {
  const packs = asks.filter((a) => a.key.startsWith("pack:"));
  if (packs.length !== 1 || packs[0].required || fix.packs?.some((p) => p.price != null)) return asks;
  return asks.map((a) => (a === packs[0] ? { ...a, required: true, hint: undefined } : a));
}

/** Ids pelo nome: a sugestão refeita mantém o que a pessoa já preencheu. Nome repetido sai (fica o primeiro) */
export function uniqueItems(items: readonly Omit<GuideItem, "id">[], max: number): GuideItem[] {
  const names = new Set<string>();
  const ids = new Set<string>();
  const out: GuideItem[] = [];
  for (const i of items) {
    const key = normalize(i.name);
    if (!key || names.has(key) || out.length >= max) continue;
    names.add(key);
    const base = `item-${slugify(i.name)}`;
    let id = base;
    for (let n = 2; ids.has(id); n++) id = `${base}-${n}`;
    ids.add(id);
    out.push({ id, ...i });
  }
  return out;
}
