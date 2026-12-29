/** IA do Assistente do lojista ligada: com a chave da Anthropic; GUIDE_AI=0 desliga só ela (as regras locais continuam) */
export function guideAiEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.ANTHROPIC_API_KEY?.trim()) && env.GUIDE_AI !== "0";
}
