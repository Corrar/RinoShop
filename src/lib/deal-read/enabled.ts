/** Leitura da promoção pela arte ou pela frase ligada: com a chave da Anthropic; DEAL_READ_AI=0 desliga só ela */
export function dealReadEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.ANTHROPIC_API_KEY?.trim()) && env.DEAL_READ_AI !== "0";
}
