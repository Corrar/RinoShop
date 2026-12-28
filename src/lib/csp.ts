import { blobImgSrc } from "./images";
import { WINDOWS_APP_ORIGINS } from "./printer/windows-app";

/**
 * Política de conteúdo das páginas (montada a cada requisição, com nonce novo).
 * - script-src: só scripts com o nonce desta resposta; os que eles carregam
 *   (chunks do Next, Analytics da Vercel) herdam a confiança via 'strict-dynamic'.
 *   Nada de 'unsafe-inline': um <script> injetado não roda.
 * - style-src mantém 'unsafe-inline': o React usa style="" (cor da marca da loja,
 *   barras de progresso), e nonce não cobre atributos de estilo.
 * - img-src: só o próprio site, o nosso storage e os mapas do OpenStreetMap.
 * - connect-src: os blocos do mapa de quem entrega (OpenFreeMap), que o MapLibre baixa. O worker dele sai do próprio site.
 * - frame-src: só o quadro oficial do Instagram (posts na página da loja).
 * - connect-src: o Vitraa Impressora, programa que a loja instala no Windows (só dentro do próprio computador). Vale em
 *   todas as páginas porque quem entra na conta chega ao painel sem carregar a página de novo, com a política da primeira.
 * - meta (só no painel): o SDK do Facebook do Cadastro Incorporado do WhatsApp. O script entra
 *   pelo 'strict-dynamic' (criado por um script nosso); os quadros e chamadas dele precisam
 *   destes endereços.
 */
const META_FRAMES = " https://www.facebook.com https://web.facebook.com https://staticxx.facebook.com";
const META_CONNECT = " https://graph.facebook.com https://www.facebook.com https://web.facebook.com";

export function buildCsp(nonce: string, dev = process.env.NODE_ENV !== "production", opts: { meta?: boolean } = {}) {
  const meta = Boolean(opts.meta);
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${blobImgSrc()} https://tile.openstreetmap.org${meta ? " https://www.facebook.com" : ""}`,
    "font-src 'self' data:",
    `connect-src 'self' ${WINDOWS_APP_ORIGINS.join(" ")} https://tiles.openfreemap.org${meta ? META_CONNECT : ""}${dev ? " ws: wss:" : ""}`,
    `frame-src https://www.instagram.com${meta ? META_FRAMES : ""}`,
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
