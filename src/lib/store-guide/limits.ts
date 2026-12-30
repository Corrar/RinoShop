/** Limites do Assistente do lojista, iguais na tela e no servidor. */

/** a história da loja, em letras */
export const MAX_STORY = 1200;
export const MIN_STORY = 8;
/** "leite 6" já diz o item e o preço: o mínimo só vale para quem conta a história sem nenhum número */
export const tooShort = (story: string): boolean => !/\p{L}{2}/u.test(story) || (story.trim().length < MIN_STORY && !/\d/.test(story));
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
/** descrição de um item da sugestão que volta da tela */
export const MAX_BEFORE_TEXT = 300;
/**
 * Corpo do pedido, em bytes (letra com acento ocupa 2). A maior conversa da tela: história 2,4 mil + 12 rodadas de 1 mil
 * + 12 itens de 5,5 mil (nome, descrição, seção e 20 sabores de 60 letras com preço) = 80 mil. O resto é folga.
 */
export const MAX_GUIDE_BODY = 100_000;
/** pedidos por hora de cada pessoa, com erro ou sem */
export const MAX_GUIDE_TRIES = 60;
/** resposta a uma dúvida, em letras, e quantos assuntos ela aponta */
export const MAX_REPLY = 420;
export const MAX_REPLY_TOPICS = 3;
/** fotos sugeridas por trabalho, letras de cada uma e da legenda */
export const MAX_SHOTS = 3;
export const MAX_SHOT = 90;
export const MAX_WORK_TEXT = 240;
