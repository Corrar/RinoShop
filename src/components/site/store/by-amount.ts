import { choicePrice, unitPrice, type ChosenOption, type OptionChoice, type OptionGroup } from "@/lib/cart";
import { PACK_GROUP, flavorAsk, packUnits } from "@/lib/charge-mode";
import { money } from "@/lib/format";
import { UNIT, amountText, measuredPrice, perAmount, type ItemMeasure, type Measure, type MeasureUnit } from "@/lib/measure";
import { aboutText, cleanPriceType, packText } from "@/lib/price-type";

/* Ficha e sacola do item por quantidade, por kg (ou medida) e com preço por sabor: contas e textos, sem React.
   O item antigo (sem medida e sem grupo de quantidade ou sabor) não passa por aqui. */

type Item = {
  name: string;
  price: number;
  promoPrice: number | null;
  priceType?: string | null;
  measure: Measure | null;
  options: OptionGroup[];
};

export const usesNewSheet = (p: Pick<Item, "measure" | "options">) => Boolean(p.measure) || p.options.some((g) => g.role);

const isQuote = (p: Pick<Item, "priceType">) => cleanPriceType(p.priceType) === "QUOTE";
const baseOf = (p: Item) => (isQuote(p) ? 0 : unitPrice(p));
const packsOf = (p: Pick<Item, "options">) => p.options.find((g) => g.role === "pack")?.choices ?? [];
/** a escolha soma por kg (metro…) neste item? */
const isPer = (p: Item, c: OptionChoice) => Boolean(p.measure && c.per);

/* ----------------------------------- valor ----------------------------------- */

/**
 * Menor e maior valor com o que já foi escolhido e, no que falta e é obrigatório, com cada escolha possível.
 * Tudo escolhido: os dois são o total. `amount` só conta no item por medida.
 */
export function priceRange(p: Item, picked: readonly string[], amount: number): { lo: number; hi: number } {
  const want = new Set(picked);
  const value = (c: OptionChoice, price: number) => (isPer(p, c) ? perAmount(price, amount) : price);
  /** as escolhas possíveis: a marcada ou todas */
  const open = (g: OptionGroup | undefined) => {
    const on = g?.choices.filter((c) => want.has(c.id)) ?? [];
    return on.length ? on : (g?.choices ?? [null]);
  };
  const role = (r: string) => p.options.find((g) => g.role === r);
  const pairs = open(role("pack")).flatMap((q) => open(role("flavor")).map((f) => (q?.price ?? 0) + (f ? value(f, choicePrice(f, q?.id)) : 0)));
  const base = p.measure ? perAmount(baseOf(p), amount) : baseOf(p);
  let lo = base + Math.min(...pairs);
  let hi = base + Math.max(...pairs);
  for (const g of p.options) {
    if (g.role) continue;
    const on = g.choices.filter((c) => g.fixed || want.has(c.id));
    const sum = on.reduce((s, c) => s + value(c, c.price), 0);
    const left = Math.max(0, g.min - on.length);
    const rest = g.choices.filter((c) => !on.includes(c)).map((c) => value(c, c.price)).sort((a, b) => a - b);
    const add = (list: number[]) => list.reduce((a, b) => a + b, 0);
    lo += sum + add(rest.slice(0, left));
    hi += sum + (left ? add(rest.slice(-left)) : 0);
  }
  return { lo, hi };
}

/** À direita, no botão: "R$ 155,00", "≈ R$ 205,00" ou, faltando escolher, "R$ 75,00+". null = sem valor (orçamento) */
export function valueText(p: Item, { lo, hi }: { lo: number; hi: number }): string | null {
  if (isQuote(p)) return lo > 0 ? `${money(lo)} +` : null;
  if (hi > lo || cleanPriceType(p.priceType) === "FROM") return lo > 0 ? `${money(lo)}+` : null;
  if (p.measure?.weigh) return aboutText(lo);
  return lo === 0 ? "Grátis" : money(lo);
}

export type Bill = { rows: { label: string; value: number }[]; total: number };

/** A conta aberta: "2 kg × R$ 90,00" (com o que soma por kg) e uma linha para o que soma uma vez só */
export function billOf(p: Item & { measure: Measure }, chosen: readonly ChosenOption[], amount: number): Bill {
  const rate = baseOf(p);
  const total = measuredPrice(rate, chosen, amount);
  const once = chosen.filter((c) => !c.per && c.price > 0);
  const each = chosen.reduce((s, c) => s + (c.per ? c.price : 0), rate);
  // "300 g × R$ 5,90" pareceria o preço do grama
  const of = p.measure.unit === "100g" ? ` ${UNIT["100g"].short}` : "";
  return {
    rows: [
      // a diferença, e não a multiplicação: cada parte é arredondada à parte, e a soma das linhas tem de fechar
      { label: `${amountText(p.measure.unit, amount)} × ${money(each)}${of}`, value: total - once.reduce((s, c) => s + c.price, 0) },
      ...once.map((c) => ({ label: c.name, value: c.price })),
    ],
    total,
  };
}

/* ---------------------------------- escolhas ---------------------------------- */

const short = (p: Item) => (p.measure ? ` ${UNIT[p.measure.unit].short}` : "");

/** Preço cheio do sabor na quantidade escolhida; sem ela, "a partir de" (null = o sabor não muda o preço por si) */
function flavorPrice(p: Item, c: OptionChoice, packId: string | null): string {
  if (isQuote(p) || (p.measure && !c.per && c.price > 0)) return c.price > 0 ? `+ ${money(c.price)}` : "";
  const all = packsOf(p);
  const packs = all.filter((q) => q.id === packId);
  const prices = (packs.length ? packs : all.length ? all : [null]).map((q) => baseOf(p) + (q?.price ?? 0) + choicePrice(c, q?.id));
  const lo = Math.min(...prices);
  return `${Math.max(...prices) > lo ? "a partir de " : ""}${money(lo)}${short(p)}`;
}

/** À direita de cada escolha: "R$ 75,00 /kg", "+ R$ 25,00", "Incluso" ou nada */
export function choicePriceText(p: Item, g: OptionGroup, c: OptionChoice, packId: string | null): string {
  if (g.role === "flavor") return flavorPrice(p, c, packId);
  // com sabor, o preço da quantidade só aparece junto dele
  if (g.role === "pack" && !isQuote(p)) return p.options.some((x) => x.role === "flavor") ? "" : money(baseOf(p) + c.price);
  if (c.price > 0) return `+ ${money(c.price)}${isPer(p, c) ? short(p) : ""}`;
  return g.choices.some((x) => x.price > 0) ? "Incluso" : "";
}

export type TierRow = { name: string; price: string; choices: OptionChoice[] };

/** Sabores juntos pelo grupo de preço da loja ("Tradicional R$ 130,00"); sem nome de grupo, cada um leva o seu preço */
export function tierRows(p: Item, g: OptionGroup, packId: string | null): TierRow[] {
  const rows = new Map<string, TierRow>();
  for (const c of g.choices) {
    const price = choicePriceText(p, g, c, packId);
    const key = c.tier ? JSON.stringify([c.tier, price]) : "";
    const row = rows.get(key) ?? { name: c.tier ?? "", price: c.tier ? price : "", choices: [] };
    row.choices.push(c);
    rows.set(key, row);
  }
  return [...rows.values()];
}

/** "50 unidades · R$ 1,50 cada" (com sabor o valor depende dele: só as unidades); "" = o nome já diz tudo */
export function packLine(p: Item, c: OptionChoice): string {
  const n = packUnits(c);
  if (!n) return "";
  const units = `${n.toLocaleString("pt-BR")} ${n === 1 ? "unidade" : "unidades"}`;
  const total = baseOf(p) + c.price;
  const known = !isQuote(p) && n > 1 && total > 0 && !p.options.some((g) => g.role === "flavor");
  // "25 unidades" já está escrito em cima
  const named = c.name.trim().toLocaleLowerCase("pt-BR").replace(/\.$/, "") === units || /^\d+ (?:un|unid|unidades?)\.?$/i.test(c.name.trim());
  return [named ? "" : units, known ? `${money(Math.round(total / n))} cada` : ""].filter(Boolean).join(" · ");
}

export const groupTitle = (g: OptionGroup) => (g.role === "flavor" ? flavorAsk(g.name) : g.role === "pack" && g.name === PACK_GROUP ? "Quantos você quer?" : g.name);

/** "o cento" → "do cento"; "a dúzia" → "da dúzia"; "por 50 unidades" → "por 50 unidades" */
const ofPack = (name: string) => packText(name).replace(/^([oa]) /, "d$1 ");

/** Embaixo do título do grupo */
export function groupHint(p: Item, g: OptionGroup, packId: string | null): string {
  if (g.role === "flavor" && !isQuote(p)) {
    const pack = packsOf(p).find((q) => q.id === packId);
    if (pack) return `Preço ${ofPack(pack.name)}`;
    if (packsOf(p).length) return "O preço muda com a quantidade";
    if (new Set(g.choices.map((c) => c.price)).size > 1) return `Cada ${g.name.trim().toLocaleLowerCase("pt-BR")} tem seu preço${p.measure ? ` por ${UNIT[p.measure.unit].short.slice(1)}` : ""}`;
  }
  if (g.min > 0) return g.min === g.max ? `Escolha ${g.min}` : `Escolha de ${g.min} a ${g.max}`;
  return g.max === 1 || g.max >= g.choices.length ? "Opcional" : `Opcional · até ${g.max}`;
}

/* ---------------------------------- pesagem ---------------------------------- */

/** começo do nome que dá para dizer na frase; o resto vira "o item" */
const THINGS: Record<string, "o" | "a"> = {
  bolo: "o", torta: "a", pao: "o", queijo: "o", frango: "o", peixe: "o", pernil: "o", leitao: "o", peru: "o", pudim: "o", salgado: "o", doce: "o", churrasco: "o",
  carne: "a", linguica: "a", costela: "a", picanha: "a", marmita: "a", rosca: "a", cuca: "a", lasanha: "a", fruta: "a", racao: "a", massa: "a",
};

function thingOf(name: string): { text: string; end: "o" | "a" } {
  const first = name.trim().split(/\s/)[0]?.toLocaleLowerCase("pt-BR") ?? "";
  const art = THINGS[first.normalize("NFD").replace(/[\u0300-\u036f]/g, "")];
  return art ? { text: `${art} ${first}`, end: art } : { text: "o item", end: "o" };
}

type How = "pesar" | "medir" | "fechar o tempo";
const HOW: Record<MeasureUnit, How> = { kg: "pesar", "100g": "pesar", l: "medir", m: "medir", m2: "medir", hora: "fechar o tempo", diaria: "fechar o tempo" };

/** "O total certo sai quando o bolo for pesado. A loja confirma com você antes de cobrar." */
export function totalNote(name: string, unit: MeasureUnit): string {
  const t = thingOf(name);
  const when = HOW[unit] === "pesar" ? `${t.text} for pesad${t.end}` : HOW[unit] === "medir" ? "a loja medir" : "o serviço terminar";
  return `O total certo sai quando ${when}. A loja confirma com você antes de cobrar.`;
}

/** Item sem escolhas: o aviso inteiro cabe numa frase ("O bolo é pesado quando fica pronto. A loja confirma…") */
export function aboutNote(name: string, unit: MeasureUnit): string {
  const t = thingOf(name);
  const how =
    HOW[unit] === "pesar"
      ? `${t.text.charAt(0).toLocaleUpperCase("pt-BR")}${t.text.slice(1)} é pesad${t.end} quando fica pront${t.end}.`
      : HOW[unit] === "medir"
        ? "A loja mede antes de fechar o valor."
        : "O valor fecha quando o serviço terminar.";
  return `${how} A loja confirma o total com você antes de cobrar.`;
}

/** O que a loja ainda faz para fechar o total desta sacola: "pesar", "medir"…; null = nada */
export function weighVerb(lines: readonly { measure?: ItemMeasure | null }[]): string | null {
  const how = new Set(lines.flatMap((l) => (l.measure?.weigh && !l.measure.done ? [HOW[l.measure.unit]] : [])));
  return how.size ? (["pesar", "medir", "fechar o tempo"] as const).filter((h) => how.has(h)).join(" ou ") : null;
}

/** Quanto deste item já está na sacola: "3,5 kg" ou "3" */
export function inBagText(lines: readonly { qty: number; measure?: ItemMeasure | null }[]): string {
  const unit = lines.find((l) => l.measure)?.measure?.unit;
  return unit ? amountText(unit, lines.reduce((s, l) => s + (l.measure?.amount ?? 0), 0)) : String(lines.reduce((s, l) => s + l.qty, 0));
}
