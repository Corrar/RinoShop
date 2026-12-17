/**
 * "Colocar fotos": depois de salvar um produto, abre o próximo sem foto, na ordem do cardápio
 * (dando a volta para os que ficaram antes). Nunca devolve o próprio produto salvo.
 */
export function nextWithoutPhoto(products: readonly { id: string; imageUrl: string | null }[], currentId: string): string | null {
  const i = products.findIndex((p) => p.id === currentId);
  const ordered = i < 0 ? products : [...products.slice(i + 1), ...products.slice(0, i)];
  return ordered.find((p) => !p.imageUrl && p.id !== currentId)?.id ?? null;
}
