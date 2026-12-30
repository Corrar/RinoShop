import { parseOptionGroups } from "@/lib/cart";
import { parseComboItems } from "@/lib/combo";
import { parseMeasure } from "@/lib/measure";
import { cleanPriceType } from "@/lib/price-type";

/* O preço com desconto, do jeito que se escreve numa vitrine. Puro: a tela mostra o mesmo valor que o servidor grava */

/** daqui para cima (centavos) o preço termina em 9,90 ou 0,00; abaixo, em ,90 */
const ROUND_TENS_FROM = 20_000;
/** o quanto o arredondamento pode se afastar do desconto exato, em pontos do preço */
const MAX_OFF = 0.03;
/** menor preço que sai daqui: R$ 1 */
const MIN = 100;

/** Os finais de vitrine em volta do valor, do menor para o maior */
function nice(exact: number): number[] {
  const step = exact < ROUND_TENS_FROM ? 100 : 1_000;
  const base = Math.floor(exact / step) * step;
  const at = [base - step, base, base + step];
  return exact < ROUND_TENS_FROM ? at.map((v) => v + 90) : at.flatMap((v) => [v - 10, v]);
}

/**
 * Preço (centavos) com `pct` por cento de desconto, arredondado para a vitrine. Sempre menor que o preço e nunca menor que
 * R$ 1; preço de até R$ 1 não tem desconto que caiba e volta igual (quem chama recusa).
 */
export function cutPrice(price: number, pct: number): number {
  if (price <= MIN) return price;
  const exact = (price * (100 - pct)) / 100;
  let best: number | null = null;
  for (const v of nice(exact)) {
    if (v < MIN || v >= price || Math.abs(v - exact) > price * MAX_OFF) continue;
    // empate fica com o menor: a loja prometeu pelo menos aquele desconto
    if (best === null || Math.abs(v - exact) < Math.abs(best - exact)) best = v;
  }
  return best ?? Math.max(MIN, Math.min(price - 1, Math.round(exact / 10) * 10));
}

type Priced = { priceType?: string | null; measure?: unknown; options?: unknown; comboItems?: unknown; course?: unknown };
/**
 * Por que um número só não resolve o preço desta peça (a frase manda abrir a peça); null = preço fechado, dá para mudar num
 * toque. Adicional que o cliente leva se quiser (embrulho) não conta: não muda o preço da peça.
 */
export function priceLock(p: Priced): string | null {
  const type = cleanPriceType(p.priceType);
  if (type === "QUOTE") return "Esta peça é sob orçamento. Abra a peça para mudar o preço.";
  if (type === "FROM") return "O preço desta peça é \"a partir de\". Abra a peça para mudar.";
  if (parseComboItems(p.comboItems).length) return "Esta peça é um combo. Abra a peça para mudar o preço.";
  if (p.course != null || parseMeasure(p.measure)) return "Esta peça é vendida por medida. Abra a peça para mudar o preço.";
  if (parseOptionGroups(p.options).some((g) => g.role || ((g.min > 0 || g.axis) && !g.fixed && g.choices.some((c) => c.price > 0 || c.by))))
    return "O preço desta peça muda conforme a escolha. Abra a peça para mudar.";
  return null;
}
