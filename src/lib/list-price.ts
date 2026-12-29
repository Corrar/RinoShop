import { customerOptions, priceOptions } from "./addons";
import { pricedOptions } from "./build";
import { parseOptionGroups } from "./cart";
import { money } from "./format";
import { UNIT, parseMeasure } from "./measure";
import { requiredExtra, shownPrice, type ShownPrice } from "./price-type";

/*
 * Preço de um produto fora da página da loja: Início, busca, anúncio, prévia do link e Google.
 * Recebe o produto como vem do banco; toda consulta que usa isto precisa trazer `options`, `measure` e `build`.
 */

type Row = { price: number; promoPrice?: number | null; priceType?: string | null; options?: unknown; measure?: unknown; /** curso: o preço é por mês */ course?: unknown; /** vem mais de um: cada um soma o seu tamanho */ build?: unknown; comboItems?: unknown };

/** O que acompanha o preço: "o kg", "a R$ 90,00", "o meio cento" */
export type PriceExtra = Pick<ShownPrice, "unit" | "max" | "pack" | "about">;

export const PER_MONTH = "por mês";
/** Curso com mensalidade: não vai para a sacola, e preço zero é "a combinar" (não "Grátis") */
export const isMonthly = (p: PriceExtra): boolean => p.pack === PER_MONTH;
/** "R$ 250/mês" */
export const monthlyText = (price: number): string => (price > 0 ? `${money(price).replace(/,00$/, "")}/mês` : "A combinar");

/** Preço para mostrar. O valor de referência do sob orçamento vai à parte (`about`): em `price` pareceria preço de venda (e o mais barato). */
export function listPrice(p: Row): ShownPrice {
  if (p.course != null) return { price: p.price, promoPrice: null, priceType: "FIXED", pack: PER_MONTH };
  const shown = shownPrice({ ...p, options: pricedOptions(p, priceOptions(p.options)) });
  return shown.priceType === "QUOTE" ? { price: 0, promoPrice: null, priceType: "QUOTE", ...(p.price > 0 ? { about: p.price } : {}) } : shown;
}

/** De que quantidade é o preço: "o kg", "o meio cento"; null = do item inteiro */
export const priceUnit = (p: PriceExtra): string | null => (p.unit ? UNIT[p.unit].price : (p.pack ?? null));

const roles = (options: unknown): string[] => (Array.isArray(options) ? options.map((g) => g?.role) : []);

/**
 * Item com o preço por kg, quantidade ou sabor: um número solto da planilha ou da foto não diz qual deles é,
 * e trocar o preço base mudaria todos. Importar não mexe no preço desses. Com preço zero e o valor no tamanho obrigatório
 * (P, M, G) é igual: o preço lido somaria com o do tamanho. E o do curso é a mensalidade.
 */
export const keepsOwnPrice = (p: { price?: number; measure?: unknown; options?: unknown; course?: unknown }) =>
  p.course != null || parseMeasure(p.measure) != null || roles(p.options).some((r) => r === "pack" || r === "flavor") || (p.price === 0 && requiredExtra(parseOptionGroups(p.options)) > 0);

const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** "P", "Grande" e "Porte médio" não são o que se procura */
const SIZES = /\b(tamanhos?|portes?|medidas?|numero|numeracao)\b/;

/** Sabores, tecidos e modelos à venda dentro do item: "bolo de ninho" acha o Bolo que tem Ninho */
export function flavorTerms(options: unknown): string[] {
  return customerOptions(options)
    .filter((g) => (g.role === "flavor" ? !SIZES.test(fold(g.name)) : !g.role && /\bsabor(es)?\b/.test(fold(g.name))))
    .flatMap((g) => g.choices.map((c) => c.name));
}

const UNIT_WORDS: Partial<Record<string, string[]>> = { kg: ["kg", "quilo"], "100g": ["kg", "quilo"], l: ["litro"], m: ["metro"], m2: ["m2", "metro"] };

/** "cento de brigadeiro", "bolo por kg": as quantidades em que o item é vendido */
export function packTerms(options: unknown, measure: unknown): string[] {
  const unit = parseMeasure(measure)?.unit;
  if (unit) return UNIT_WORDS[unit] ?? [];
  return parseOptionGroups(options).flatMap((g) => (g.role === "pack" ? g.choices.map((c) => c.name) : []));
}
