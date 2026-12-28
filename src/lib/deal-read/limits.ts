/** Limites da leitura da promoção, iguais na tela e no servidor. */

/** a frase da loja, em letras */
export const MAX_PHRASE = 500;
/** corpo do pedido (uma arte, já em texto); a Vercel recusa acima de 4,5 MB */
export const MAX_BODY = 4_000_000;
/** pedidos por hora de cada pessoa, com erro ou sem */
export const MAX_TRIES_PER_HOUR = 40;
/** o que do cardápio cabe no pedido ao modelo */
export const MAX_MENU_SECTIONS = 80;
export const MAX_MENU_ITEMS = 400;
