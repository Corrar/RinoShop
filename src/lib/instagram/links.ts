/* ==========================================================================
   Posts do Instagram na página da loja, pelo link (opção 1).
   O lojista cola o link do post como o app copia ("Copiar link") e aqui vira
   { tipo, código }. Só o código vai para o banco: o endereço do quadro oficial
   é montado por nós, então nada que o lojista digite vai parar num <iframe>.
   Arquivo puro: usado no servidor (validação) e na tela (prévia).
   ========================================================================== */

/** quantos posts a loja mostra (cabe numa fileira sem pesar a página) */
export const INSTAGRAM_POSTS_MAX = 6;

/** "p" vale para foto, carrossel e vídeo antigo (/tv/); "reel" para Reels */
export type InstagramKind = "p" | "reel";

export type InstagramPostParse =
  | { ok: true; kind: InstagramKind; shortcode: string }
  | { ok: false; message: string };

const SHORTCODE = /^[A-Za-z0-9_-]{5,40}$/;
const KINDS: Record<string, InstagramKind> = { p: "p", tv: "p", reel: "reel", reels: "reel" };

const fail = (message: string): InstagramPostParse => ({ ok: false, message });

export function parseInstagramPost(raw: string | null | undefined): InstagramPostParse {
  const v = (raw ?? "").trim();
  if (!v) return fail("Cole o link de um post do Instagram.");
  if (v.length > 300) return fail("Link muito longo. Copie de novo pelo app do Instagram.");

  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
  } catch {
    return fail("Isso não parece um link. No Instagram, abra o post e toque em Compartilhar > Copiar link.");
  }
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.)/, "");
  if (host !== "instagram.com" && host !== "instagr.am") return fail("Esse link não é do Instagram.");

  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0]?.toLowerCase() === "stories") return fail("Stories somem em 24 horas. Use o link de um post ou de um Reels.");
  // /share/… só leva até o post: o código dele não é o do post, e o quadro abriria vazio
  if (parts[0]?.toLowerCase() === "share")
    return fail("Esse é um link curto de compartilhamento. Abra ele no navegador, espere o post carregar e copie o endereço que aparece.");

  // instagram.com/p/CODIGO, instagram.com/reel/CODIGO ou instagram.com/conta/p/CODIGO
  const at = parts.findIndex((p) => KINDS[p.toLowerCase()]);
  if (at === -1 || at > 1) return fail("Esse é o link do perfil. Abra o post, toque em Compartilhar e em Copiar link.");
  const shortcode = parts[at + 1] ?? "";
  if (!SHORTCODE.test(shortcode)) return fail("Link de post incompleto. Copie de novo pelo app do Instagram.");
  return { ok: true, kind: KINDS[parts[at].toLowerCase()], shortcode };
}

/** Recado depois de guardar um link. `fromAccount` = a página está mostrando os posts da conta conectada, não os links */
export function linkSavedMessage({ live, fromAccount }: { live: boolean; fromAccount: boolean }): string {
  if (fromAccount) return "Post guardado. Ele aparece se você desconectar a conta do Instagram.";
  return live ? "Post adicionado. Já aparece na sua página." : "Post adicionado. Aparece quando sua loja entrar no ar.";
}

export const isInstagramKind = (v: string): v is InstagramKind => v === "p" || v === "reel";

/** link público do post (abre no app do Instagram no celular) */
export const instagramPostUrl = (kind: InstagramKind, shortcode: string) => `https://www.instagram.com/${kind}/${shortcode}/`;

/** quadro oficial do Instagram para o post (o que o "Incorporar" do próprio Instagram usa) */
export const instagramEmbedUrl = (kind: InstagramKind, shortcode: string) => `${instagramPostUrl(kind, shortcode)}embed/`;

/** cabeçalho do quadro (conta e "Ver perfil") e rodapé (curtidas, comentário), medidos no quadro oficial */
export const EMBED_HEADER = 54;
export const EMBED_FOOTER = 154;

/**
 * Quanto do quadro aparece na página da loja: cabeçalho e foto, sem o rodapé. O Instagram avisa a
 * altura total; se tirando o rodapé não sobra uma foto (post apagado ou fora do ar), mostra tudo.
 */
export function embedVisibleHeight(total: number, width: number): number {
  const visible = total - EMBED_FOOTER;
  return visible >= EMBED_HEADER + width * 0.5 ? visible : total;
}
