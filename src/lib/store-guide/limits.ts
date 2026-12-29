/** Limites do Assistente do lojista, iguais na tela e no servidor. */

/** a história da loja, em letras */
export const MAX_STORY = 1200;
export const MIN_STORY = 8;
/** cada resposta ou pedido de mudança */
export const MAX_ANSWER = 300;
export const MAX_QUESTION = 160;
/** perguntas respondidas e mudanças pedidas, somadas */
export const MAX_TURNS = 12;
/** perguntas por rodada e rodadas de perguntas: depois disso, só sugestão */
export const MAX_ASKS = 3;
export const MAX_ASK_ROUNDS = 2;
export const MAX_GUIDE_ITEMS = 12;
export const MAX_GUIDE_WORKS = 4;
export const MAX_GUIDE_STEPS = 4;
/** nomes de itens da loja que vão junto, para não repetir */
export const MAX_GUIDE_KNOWN = 60;
/** corpo do pedido */
export const MAX_GUIDE_BODY = 30_000;
/** pedidos por hora de cada pessoa, com erro ou sem */
export const MAX_GUIDE_TRIES = 60;
