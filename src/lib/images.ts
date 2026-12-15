/**
 * Endereços de imagem que o app aceita: só o nosso storage (upload pelo painel).
 * Usado na validação dos formulários, no otimizador de imagens e na CSP (`img-src`).
 */
export const BLOB_HOST_PATTERN = "https://*.public.blob.vercel-storage.com";

const OWN_UPLOAD = /^\/api\/uploads\/[a-f0-9-]{36}\.(png|jpg|webp|gif)$/;
const BLOB_UPLOAD = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/uploads\/[a-f0-9-]{36}\.(png|jpg|webp|gif)$/;

/**
 * Host do nosso Blob (ex.: abc123.public.blob.vercel-storage.com). Com ele definido, só
 * imagens do nosso storage passam: sem ele, qualquer store do Vercel Blob passaria (um
 * lojista poderia apontar para arquivo próprio, sem a limpeza de EXIF do upload).
 */
const pinnedBlobHost = () => (typeof process !== "undefined" ? process.env.BLOB_PUBLIC_HOST?.trim().toLowerCase() : "") || "";

function isOurBlob(url: string) {
  if (!BLOB_UPLOAD.test(url)) return false;
  const pinned = pinnedBlobHost();
  return !pinned || new URL(url).host === pinned;
}

/** Imagem enviada pelo próprio app (disco/banco ou Vercel Blob) */
export const isOwnImage = (url: string) => OWN_UPLOAD.test(url) || isOurBlob(url);

/** GIF não passa pelo otimizador (perderia a animação) */
export const isOptimizable = (url: string) => isOwnImage(url) && !url.endsWith(".gif");
