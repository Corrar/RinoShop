import { blobImgSrc } from "./images";

/**
 * Política de conteúdo das páginas (montada a cada requisição, com nonce novo).
 * - script-src: só scripts com o nonce desta resposta; os que eles carregam
 *   (chunks do Next, Analytics da Vercel) herdam a confiança via 'strict-dynamic'.
 *   Nada de 'unsafe-inline': um <script> injetado não roda.
 * - style-src mantém 'unsafe-inline': o React usa style="" (cor da marca da loja,
 *   barras de progresso), e nonce não cobre atributos de estilo.
 * - img-src: só o próprio site, o nosso storage e os mapas do OpenStreetMap.
 * - frame-src: só o quadro oficial do Instagram (posts na página da loja).
 */
export function buildCsp(nonce: string, dev = process.env.NODE_ENV !== "production") {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${blobImgSrc()} https://tile.openstreetmap.org`,
    "font-src 'self' data:",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "frame-src https://www.instagram.com",
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
}

/** Para respostas que não são página (API, arquivos): não executam nada */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";

export function newNonce() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}
