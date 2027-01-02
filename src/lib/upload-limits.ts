/**
 * Limites do envio de imagens (/api/upload), usados no navegador e no servidor.
 * Na Vercel o corpo de uma requisição tem no máximo 4,5 MB: acima disso ela recusa antes do
 * nosso código rodar. O arquivo que sobe fica em 4 MB (sobra espaço para o multipart);
 * foto maior, sem recorte, é reduzida no navegador antes de subir.
 */
export const PLATFORM_BODY_LIMIT = 4.5 * 1024 * 1024;
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const MAX_UPLOAD_TEXT = "4 MB";
/** foto original escolhida no aparelho (ela é recortada ou reduzida antes de subir) */
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
/** lado maior da foto reduzida no navegador (o mesmo que o servidor guarda) */
export const SHRINK_SIDE = 1600;

export const UPLOAD_TOO_BIG = `Imagem grande demais — o limite é ${MAX_UPLOAD_TEXT}.`;

export type UploadPlan = { kind: "direct" } | { kind: "shrink" } | { kind: "crop" } | { kind: "error"; message: string };

/** O que fazer com a foto escolhida: subir como está, reduzir antes, recortar ou recusar */
export function uploadPlan(file: { size: number; type: string }, crop: boolean): UploadPlan {
  if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(file.type)) return { kind: "error", message: "Formato não aceito. Envie JPG, PNG, WEBP ou GIF." };
  // GIF não é recortado nem reduzido (perderia a animação): sobe como está, até o limite
  if (file.type === "image/gif") return file.size > MAX_UPLOAD_BYTES ? { kind: "error", message: UPLOAD_TOO_BIG } : { kind: "direct" };
  if (file.size > MAX_SOURCE_BYTES) return { kind: "error", message: "Imagem grande demais — o limite é 25 MB." };
  if (crop) return { kind: "crop" };
  // o servidor não abre AVIF: o navegador converte, de qualquer tamanho
  return file.size > MAX_UPLOAD_BYTES || file.type === "image/avif" ? { kind: "shrink" } : { kind: "direct" };
}

/** fotos que uma loja em análise guarda antes da aprovação, somando o envio e as trazidas de um site */
export const PENDING_UPLOADS = 8;
export const PENDING_UPLOADS_S = 30 * 24 * 60 * 60;
export const pendingUploadsKey = (storeId: string) => `upload:pending:${storeId}`;
export const PENDING_UPLOADS_TEXT = `Sua loja ainda está em análise: dá para enviar até ${PENDING_UPLOADS} fotos antes da aprovação. Assim que ela for aprovada, o envio fica liberado.`;
