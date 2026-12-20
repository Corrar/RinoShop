import { createHmac, timingSafeEqual } from "node:crypto";
import { parseInstagramPost, type InstagramKind } from "./links";

/* ==========================================================================
   Conta do Instagram conectada (opção 2: API oficial da Meta, "Instagram API
   com login do Instagram"). Funções puras: o que vem da API vira post da loja,
   e os avisos assinados da Meta (desautorizar, apagar dados) são conferidos.
   As chamadas de rede ficam em ./api.ts.
   ========================================================================== */

/** item de GET /me/media (campos pedidos em api.ts) */
export type ApiMedia = {
  id: string;
  media_type?: string; // IMAGE | VIDEO | CAROUSEL_ALBUM
  media_url?: string;
  thumbnail_url?: string;
  permalink?: string;
  caption?: string;
  timestamp?: string;
};

export type PickedMedia = {
  mediaId: string;
  kind: InstagramKind;
  shortcode: string;
  /** foto no CDN do Instagram: expira, então é baixada e guardada no nosso armazenamento */
  imageSource: string;
  caption: string;
  postedAt: Date | null;
};

const CAPTION_MAX = 300;

/**
 * Foto vinda dos servidores de imagem do Instagram/Meta, em https. O servidor do Vitraa baixa
 * essas fotos: sem esta conferência, um endereço trocado faria o servidor buscar coisa interna.
 */
export function isInstagramCdn(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.port) return false;
    const h = u.hostname.toLowerCase();
    return h.endsWith(".cdninstagram.com") || h.endsWith(".fbcdn.net");
  } catch {
    return false;
  }
}

/** Posts mais recentes que dá para mostrar, na ordem da API (do mais novo ao mais antigo) */
export function pickApiMedia(items: ApiMedia[], max: number): PickedMedia[] {
  const out: PickedMedia[] = [];
  const seen = new Set<string>();
  for (const m of items) {
    if (out.length >= max) break;
    const link = parseInstagramPost(m.permalink);
    if (!link.ok || seen.has(link.shortcode)) continue;
    // vídeo/Reels: a API manda o arquivo de vídeo em media_url e a capa em thumbnail_url
    const image = m.media_type === "VIDEO" ? m.thumbnail_url : m.media_url;
    if (!image || !isInstagramCdn(image)) continue;
    const when = m.timestamp ? new Date(m.timestamp) : null;
    seen.add(link.shortcode);
    out.push({
      mediaId: String(m.id),
      kind: link.kind,
      shortcode: link.shortcode,
      imageSource: image,
      caption: (m.caption ?? "").trim().slice(0, CAPTION_MAX),
      postedAt: when && !Number.isNaN(when.getTime()) ? when : null,
    });
  }
  return out;
}

/**
 * "signed_request" que a Meta manda nos avisos de desautorizar e de apagar dados:
 * `<assinatura>.<dados>`, os dois em base64url, assinatura HMAC-SHA256 dos dados com o segredo do app.
 */
export function parseSignedRequest(signed: string, appSecret: string): { userId: string } | null {
  if (!appSecret) return null;
  const [sig, body] = signed.split(".");
  if (!sig || !body) return null;
  const expected = createHmac("sha256", appSecret).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as { algorithm?: string; user_id?: string | number };
    if (String(data.algorithm).toUpperCase() !== "HMAC-SHA256" || data.user_id == null) return null;
    return { userId: String(data.user_id) };
  } catch {
    return null;
  }
}
