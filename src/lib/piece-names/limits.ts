/** Nome sugerido das peças: tamanhos do pedido, iguais na tela e no servidor. */

/** fotos num pedido só */
export const NAME_BATCH = 10;
/** lado maior da miniatura: dá para ver a peça e gasta pouco */
export const NAME_SIDE = 512;
/** texto de uma miniatura (JPEG em base64) */
export const MAX_NAME_IMAGE = 160_000;
export const MAX_NAMES_BODY = NAME_BATCH * MAX_NAME_IMAGE + 4096;
