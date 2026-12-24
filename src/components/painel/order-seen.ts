/**
 * Maior número de pedido que esta aba já viu, por loja. O número só sobe, então serve para saber
 * o que é novo mesmo quando a quantidade de "novos" fica igual (um aceito, outro chegando). O
 * quadro e o aviso das outras telas dividem este valor. Só no navegador (chamado em efeitos).
 */
const seen = new Map<string, number>();

export const seenNumber = (store: string) => seen.get(store) ?? 0;

/** ponto de partida vindo do servidor: vale só se esta aba ainda não viu pedidos da loja */
export function seedSeen(store: string, number: number) {
  if (!seen.has(store)) seen.set(store, number);
}

/**
 * O que a tela mostrou. O quadro vazio também conta (fica 0): sem isso, o pedido que chegasse logo
 * antes de abrir outra tela viraria a semente do servidor e não tocaria.
 */
export function raiseSeen(store: string, numbers: readonly (number | null | undefined)[]) {
  seen.set(store, Math.max(seenNumber(store), ...numbers.map((n) => n ?? 0)));
}
