import { MAX_ZONE_FEE } from "./cart";
import { money, parseMoney } from "./format";

const problem = (cents: number, max: number) =>
  !Number.isInteger(cents) || cents < 0
    ? "Valor inválido. Use o formato 12,50."
    : cents > max
      ? `Valor alto demais (máximo ${money(max)}).`
      : null;

/** O que está errado no valor digitado (null = certo). Vazio não é erro: quem usa decide se faz falta */
export const typedMoneyError = (text: string, max: number): string | null => (text.trim() ? problem(parseMoney(text), max) : null);

/**
 * Primeiro bairro com uma taxa que o app não aceita. Sem este aviso, parseZones tirava o bairro da lista,
 * ou lia a taxa vazia como entrega grátis, e a loja via "salvo".
 */
export function zoneFeeError(zones: unknown): string | null {
  for (const z of Array.isArray(zones) ? (zones as (Record<string, unknown> | null)[]) : []) {
    const name = typeof z?.neighborhood === "string" ? z.neighborhood.trim() : "";
    if (!name) continue;
    // a tela manda vazio quando não entende o que foi digitado
    const wrong = problem(typeof z?.fee === "number" ? z.fee : Number.NaN, MAX_ZONE_FEE);
    if (wrong) return `Taxa de ${name}: ${wrong}`;
  }
  return null;
}
