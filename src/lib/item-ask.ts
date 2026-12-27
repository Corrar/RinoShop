/** "Perguntar sobre este item": o link do item e a mensagem pronta do WhatsApp da loja */

/** O mesmo link do botão de compartilhar: abre a loja com a ficha do item */
export const itemPath = (slug: string, id: string) => `/loja/${slug}?produto=${encodeURIComponent(id)}`;

export function itemAskText(itemName: string, storeName: string, url: string): string {
  return `Olá, ${storeName}! Tenho uma pergunta sobre este item no Vitraa: ${itemName}.\n\n${url}`;
}
