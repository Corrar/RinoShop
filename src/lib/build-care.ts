import { priceOptions } from "./addons";
import { eachUnit } from "./build";
import { money } from "./format";
import { dearestPrice, requiredExtra } from "./price-type";

/* ==========================================================================
   Ligar "o cliente monta cada um" num item já pronto repete as escolhas dele:
   o tamanho com preço próprio passa a somar em cada um, e "escolha 2 sabores"
   vira 2 em cada. Aqui se diz isso antes, para a loja conferir.
   ========================================================================== */

type Priced = { price: number; promoPrice?: number | null; options: unknown };
export type PriceRange = { low: number; top: number };

/** Do mais barato ao mais caro com as escolhas obrigatórias; os adicionais opcionais ficam de fora. `units` 1 = item comum */
export function priceRange(p: Priced, units = 1): PriceRange {
  const options = priceOptions(p.options);
  const each = units > 1 ? eachUnit(options, units) : options;
  const base = dearestPrice({ ...p, options: [] });
  return { low: base + requiredExtra(each), top: dearestPrice({ ...p, options: each }) };
}

const rangeText = ({ low, top }: PriceRange, one: string, many: string) => (low === top ? `${one} ${money(low)}` : `${many} de ${money(low)} a ${money(top)}`);

/** O que a loja precisa conferir antes de ligar; null = só as escolhas se repetem, o preço e os limites não mudam */
export function buildCare(p: Priced, units: number): string | null {
  const [was, now] = [priceRange(p), priceRange(p, units)];
  const price = was.low !== now.low || was.top !== now.top ? `O preço muda: hoje ${rangeText(was, "é", "vai")} e ${rangeText(now, "passa a ser", "passa a ir")}.` : "";
  // "Sabores: escolha 2" no combo de 2 já era um para cada
  const twice = priceOptions(p.options).find((g) => g.min === units && g.max === units);
  return [price, twice ? `“${twice.name}” já pede ${units} escolhas e passa a pedir ${units} em cada um.` : ""].filter(Boolean).join(" ") || null;
}
