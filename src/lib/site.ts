/** Endereço público do site (para sitemap, robots e links absolutos). */
export function siteUrl() {
  const explicit = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel) return `https://${vercel}`;
  return "http://localhost:3000";
}

/**
 * Ficha do app na Google Play (NEXT_PUBLIC_PLAY_STORE_URL), para o link em /baixar.
 * null enquanto a ficha não estiver publicada ou se o endereço não for da Play.
 */
export function playStoreUrl(): string | null {
  const raw = process.env.NEXT_PUBLIC_PLAY_STORE_URL?.trim();
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return u.protocol === "https:" && u.hostname === "play.google.com" ? u.toString() : null;
  } catch {
    return null;
  }
}
