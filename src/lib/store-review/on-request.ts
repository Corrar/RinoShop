import { ON_REQUEST_SUGGESTED } from "@/lib/catalog-mode";

/* ==========================================================================
   Loja com "Produtos sob consulta" ligado: o que o cliente vê primeiro, e
   quando a chave parece ter ficado ligada sem precisar. A página da loja, a
   revisão do Assistente e o Início do painel usam a mesma conta.
   ========================================================================== */

/** a partir de quantos itens à venda a loja já tem um cardápio de verdade */
export const MENU_READY = 10;
/** mercado, material de construção…: ligam de propósito e cadastram só ofertas. Aí só muita coisa cadastrada diz outra coisa */
export const MENU_READY_BIG = 50;

export type OnRequestStore = { catalogOnRequest: boolean; /** categoria principal e segunda categoria */ categories: readonly (string | null | undefined)[] };

/** Itens que o cliente pode pedir. Remédio com receita é só por conversa: não forma cardápio */
export const countForSale = (items: readonly { available: boolean; requiresPrescription: boolean }[]) => items.filter((p) => p.available && !p.requiresPrescription).length;

/** Farmácia vende por conversa: a página e os avisos dela não mudam com a quantidade de itens */
const pharmacy = (s: OnRequestStore) => s.categories.includes("farmacias");

/** Na página da loja: o cardápio vem antes da caixa de perguntar */
export const menuFirst = (s: OnRequestStore, forSale: number): boolean => s.catalogOnRequest && !pharmacy(s) && forSale >= MENU_READY;

/** No painel: vale perguntar se a loja ainda precisa da chave */
export const onRequestLeft = (s: OnRequestStore, forSale: number): boolean =>
  menuFirst(s, forSale) && forSale >= (s.categories.some((c) => c && ON_REQUEST_SUGGESTED.has(c)) ? MENU_READY_BIG : MENU_READY);
