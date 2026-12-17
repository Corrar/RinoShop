/** Leitura de cardápio por foto ligada: com a chave da Anthropic; PRODUCT_PHOTO_AI=0 desliga só ela */
export function productPhotoEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(env.ANTHROPIC_API_KEY?.trim()) && env.PRODUCT_PHOTO_AI !== "0";
}
