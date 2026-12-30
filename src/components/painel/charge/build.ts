import { BUILD_MIN, buildFits, guessBuild, hasAxis, parseBuild, soldByAmount, unitName, type Build, type BuildItem } from "@/lib/build";
import { priceRange } from "@/lib/build-care";
import type { OptionGroup } from "@/lib/cart";
import { cleanPriceType } from "@/lib/price-type";
import type { StoreKind } from "@/lib/verticals";

/* ==========================================================================
   "Vem mais de um?" no cadastro do item: o que a tela guarda, o que ela manda e
   por que não vale. As regras são as de lib/build.ts. Contas puras, sem React:
   o servidor usa a mesma explicação ao recusar.
   ========================================================================== */

/** Desligado, a quantidade e o nome ficam guardados: ligar de novo volta com eles */
export type BuildForm = { on: boolean; units: number; name: string };

export function readBuild(raw: unknown): BuildForm {
  const b = parseBuild(raw);
  return b ? { on: true, ...b } : { on: false, units: BUILD_MIN, name: "" };
}

/** O que é gravado; null = item comum */
export const buildWire = (f: BuildForm): Build | null => (f.on ? parseBuild(f) : null);

/** Ligar já preenche pelo nome do item; o que a loja escreveu antes fica */
export function turnBuild(f: BuildForm, item: Pick<BuildItem, "name" | "description" | "options">): BuildForm {
  if (f.name.trim()) return { ...f, on: true };
  const guess = guessBuild(item);
  const read = guess?.name || unitName({ name: "" }, item.name);
  return { on: true, units: guess?.units ?? f.units, name: read === "Unidade" ? "" : read };
}

export const NO_CHOICE = "Falta o que escolher: coloque um grupo em “Opções e adicionais”.";

/** Por que o cliente não monta cada um neste item; null = pode */
export function whyNoBuild(item: BuildItem, kind: StoreKind): string | null {
  if (buildFits(item, kind)) return null;
  if (item.course != null) return "Curso não é montado pelo cliente.";
  if (kind === "service") return "Serviço não é montado pelo cliente.";
  if (Array.isArray(item.comboItems) && item.comboItems.length) return "Num combo de produtos, o cliente já escolhe em cada produto.";
  if (item.requiresPrescription) return "Remédio com receita não é montado pelo cliente.";
  if (soldByAmount(item)) return "Vendido por medida ou por quantidade, o cliente já diz quanto quer.";
  if (cleanPriceType(item.priceType) === "QUOTE") return "Sob orçamento, o cliente conta o que quer nas perguntas.";
  if (hasAxis(item.options)) return "Com tamanho ou cor da peça, o cliente escolhe uma peça por vez.";
  return NO_CHOICE;
}

/** O preço muda numa escolha obrigatória (tamanho, sabor): de quanto a quanto fica com todos montados. null = o preço é um só */
export function dearest(base: number, options: readonly OptionGroup[], units: number): { /** a mais cara; "" = são várias */ name: string; low: number; total: number } | null {
  const need = options.filter((g) => g.min > 0 && g.role !== "pack" && g.choices.some((c) => c.price > 0));
  if (!need.length) return null;
  const { low, top } = priceRange({ price: base, options }, units);
  const name = need.length === 1 && need[0].min === 1 ? need[0].choices.reduce((a, b) => (b.price > a.price ? b : a)).name : "";
  return { name, low, total: top };
}
