/**
 * "Produtos sob consulta": para loja com muitos itens (mercado, farmácia…), que não tem como
 * cadastrar o estoque inteiro. A página mostra como perguntar (WhatsApp, ir até a loja) e uma
 * caixa "Mande sua lista", que abre o WhatsApp da loja com a lista já escrita. Não vira pedido.
 */

/** Ramos em que o cadastro já sugere ligar "sob consulta" (o lojista pode desligar) */
export const ON_REQUEST_SUGGESTED: ReadonlySet<string> = new Set(["mercados", "farmacias", "casa-e-construcao", "agro"]);

export const LIST_MAX_ITEMS = 40;
const ITEM_MAX_CHARS = 120;

/**
 * Lista escrita pelo cliente → itens: separa por linha, ";" ou vírgula (menos a vírgula de
 * número, como "1,5 kg"), tira marcadores ("-", "•", "*") e espaços, ignora linhas vazias.
 */
export function listItems(text: string): string[] {
  return text
    .split(/\r?\n|;|,(?!\d)/)
    .map((s) => s.replace(/^\s*[-•*·]+\s*/, "").replace(/\s+/g, " ").trim().slice(0, ITEM_MAX_CHARS).trim())
    .filter(Boolean)
    .slice(0, LIST_MAX_ITEMS);
}

/** Mensagem do WhatsApp: cumprimenta a loja pelo nome e lista os itens (ou só pergunta) */
export function listMessage(storeName: string, list: string): string {
  const greeting = `Olá, ${storeName.trim()}! Vi vocês no Vitraa.`;
  const items = listItems(list);
  if (!items.length) return `${greeting} Gostaria de saber se vocês têm um produto.`;
  return `${greeting} Vocês têm estes itens?\n\n${items.map((i) => `• ${i}`).join("\n")}`;
}
