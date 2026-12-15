/**
 * Endereços de imagem que o app aceita: só o nosso storage (upload pelo painel).
 * Usado na validação dos formulários, no otimizador de imagens e na CSP (`img-src`).
 */
export const BLOB_HOST_PATTERN = "https://*.public.blob.vercel-storage.com";

/**
 * Host do nosso Vercel Blob, tirado do token como o próprio SDK faz
 * (`vercel_blob_rw_<id>_<segredo>` → `https://<id>.public.blob.vercel-storage.com`).
 * Só o id da store sai daqui, nunca o segredo. BLOB_PUBLIC_HOST, se existir, manda.
 * Fora do servidor (navegador) não há token: devolve null e nada é travado.
 */
export function ourBlobHost(env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {}) {
  const forced = env.BLOB_PUBLIC_HOST?.trim().toLowerCase();
  if (forced) return forced;
  const id = env.BLOB_READ_WRITE_TOKEN?.split("_")[3]?.trim();
  return id && /^[A-Za-z0-9]+$/.test(id) ? `${id.toLowerCase()}.public.blob.vercel-storage.com` : null;
}

/** img-src da CSP: o host exato quando conhecido, senão o curinga */
export const blobImgSrc = () => {
  const host = ourBlobHost();
  return host ? `https://${host}` : BLOB_HOST_PATTERN;
};

const OWN_UPLOAD = /^\/api\/uploads\/[a-f0-9-]{36}\.(png|jpg|webp|gif)$/;
const BLOB_UPLOAD = /^https:\/\/[a-z0-9]+\.public\.blob\.vercel-storage\.com\/uploads\/[a-f0-9-]{36}\.(png|jpg|webp|gif)$/;

/**
 * Só o nosso store do Blob: qualquer outro passaria a regex (um lojista poderia apontar
 * para arquivo próprio, que não passou pela redução e limpeza de EXIF do upload).
 * `strict` (validação no servidor): sem saber qual é o nosso store, nenhum Blob passa.
 * Na tela (navegador, sem o token) basta o formato, só para escolher o otimizador.
 */
function isOurBlob(url: string, strict: boolean) {
  if (!BLOB_UPLOAD.test(url)) return false;
  const ours = ourBlobHost();
  return ours ? new URL(url).host === ours : !strict;
}

/** Imagem enviada pelo próprio app (disco/banco ou Vercel Blob): valida o que o lojista salva */
export const isOwnImage = (url: string) => OWN_UPLOAD.test(url) || isOurBlob(url, true);

/** GIF não passa pelo otimizador (perderia a animação) */
export const isOptimizable = (url: string) => (OWN_UPLOAD.test(url) || isOurBlob(url, false)) && !url.endsWith(".gif");
