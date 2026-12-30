/** Leitura das fotos das peças novas: tamanhos do pedido, iguais na tela e no servidor. */

/** fotos num pedido só */
export const NAME_BATCH = 10;
/** lado maior da miniatura: o menor que ainda deixa ler o preço da etiqueta */
export const NAME_SIDE = 768;
/** texto de uma miniatura (JPEG 0,75 em base64): foto comum dá até 100 mil, e a mais cheia de detalhe, uns 360 mil */
export const MAX_NAME_IMAGE = 380_000;
/** as fotos e as seções. A Vercel recusa acima de 4,5 MB */
export const MAX_NAMES_BODY = NAME_BATCH * MAX_NAME_IMAGE + 16_384;
