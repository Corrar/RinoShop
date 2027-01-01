/** Limites das fotos trazidas pelo link, iguais na tela e no servidor. */

/** fotos de itens por importação */
export const MAX_LINK_PHOTOS = 120;
/** quantas cada pedido ao servidor traz: cabe no tempo da função, e fechar no meio perde pouco */
export const PHOTOS_PER_TURN = 4;
/** miniaturas dos trabalhos: por pedido, e quantas aparecem a cada "Ver mais fotos" */
export const THUMBS_PER_TURN = 6;
export const THUMBS_PER_PAGE = 24;
/** por hora, de cada loja */
export const PHOTOS_PER_HOUR = 300;
export const THUMBS_PER_HOUR = 300;
/** endereço de foto maior que isto não é foto de verdade */
export const MAX_PHOTO_URL = 2_000;
