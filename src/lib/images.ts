/**
 * Endereços de imagem que o app aceita: só o nosso storage (upload pelo painel).
 * Usado na validação dos formulários, no otimizador de imagens e na CSP (`img-src`).
 */
export const BLOB_HOST_PATTERN = "https://*.public.blob.vercel-storage.com";

const OWN_UPLOAD = /^\/api\/uploads\/[a-f0-9-]{36}\.(png|jpg|webp|gif)$/;
const BLOB_UPLOAD = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/uploads\/[a-f0-9-]{36}\.(png|jpg|webp|gif)$/;

/** Imagem enviada pelo próprio app (disco/banco ou Vercel Blob) */
export const isOwnImage = (url: string) => OWN_UPLOAD.test(url) || BLOB_UPLOAD.test(url);

/** GIF não passa pelo otimizador (perderia a animação) */
export const isOptimizable = (url: string) => isOwnImage(url) && !url.endsWith(".gif");
