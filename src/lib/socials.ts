/* ==========================================================================
   Redes sociais da loja. O lojista cola o que tiver (link, @ ou só o nome)
   e aqui vira um valor limpo para gravar, o link certo e o rótulo da página.
   Arquivo puro: usado no servidor (validação) e na tela (prévia).
   ========================================================================== */

export const SOCIAL_KEYS = ["instagram", "facebook", "tiktok", "youtube"] as const;
export type SocialKey = (typeof SOCIAL_KEYS)[number];

export const SOCIAL_NAMES: Record<SocialKey, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  youtube: "YouTube",
};

export type SocialParse = { ok: true; value: string | null } | { ok: false; message: string };

/** tira o protocolo do começo. O "www." e o "m." saem com o endereço da rede: sozinho, "m.padaria" é um nome de usuário */
const bare = (s: string) => s.trim().replace(/^https?:\/\//i, "");

/** primeiro trecho do caminho, sem ?query, #hash nem barra final */
const firstSegment = (s: string) => s.split(/[/?#]/)[0];

/** tira o endereço da rede do começo do link ("pt-br.facebook.com/loja" → "loja"); sem link, devolve igual */
const withoutHost = (v: string, hosts: string) => v.replace(new RegExp(`^(?:[\\w-]+\\.)*(?:${hosts})(?:/|$)`, "i"), "");

/**
 * Link de outro site ("https://linktr.ee/loja", "kwai.com/@loja"): o domínio viraria o usuário e a página levaria ao
 * perfil de outra pessoa. "loja.com" sozinho não é link: ponto vale no nome de usuário.
 */
function otherSite(raw: string, hosts: string): boolean {
  const link = bare(raw);
  if (withoutHost(link, hosts) !== link) return false;
  if (!/^[\w-]+(?:\.[\w-]+)+(?:[/?#]|$)/.test(link)) return false;
  return /^https?:\/\//i.test(raw.trim()) || /^www\./i.test(link) || /^[^/?#]+\/[^/?#]/.test(link);
}

const HOSTS: Record<SocialKey, string> = {
  instagram: "instagram\\.com|instagr\\.am",
  facebook: "facebook\\.com|fb\\.com|fb\\.me",
  tiktok: "tiktok\\.com",
  youtube: "youtube\\.com",
};

/** endereço de rede no lugar do nome (link de outra rede, ou de vídeo): não é o nome da loja */
const isHost = (v: string) => /(?:^|\.)(?:facebook\.com|fb\.com|fb\.me|fb\.watch|instagram\.com|instagr\.am|tiktok\.com|youtube\.com|youtu\.be)$/i.test(v);

function instagram(raw: string): SocialParse {
  let v = withoutHost(bare(raw), HOSTS.instagram);
  // link de stories e o que o aplicativo abre: o @ vem depois
  v = firstSegment(v.replace(/^(?:stories|_u)\//i, "").replace(/^@/, ""));
  const post = /^(?:p|reels?|tv|explore|share|stories|accounts)$/i.test(v);
  if (post || otherSite(raw, HOSTS.instagram) || isHost(v) || !/^[A-Za-z0-9._]{1,30}$/.test(v)) return { ok: false, message: "Use só o @ do Instagram (letras, números, ponto e _)." };
  return { ok: true, value: v };
}

/** começos de link do Facebook que não são o nome de uma página */
const FACEBOOK_PATHS = /^(?:share|people|pages|p|groups|watch|reels?|events|marketplace|photos?|stories|hashtag|search|login|.*\.php)$/i;

function facebook(raw: string): SocialParse {
  let v = withoutHost(bare(raw), HOSTS.facebook);
  // página sem nome de usuário: profile.php?id=1000…, people/Nome/1000…, pages/Nome/1000… e p/Nome-1000…
  const id = /^profile\.php\?(?:.*&)?id=(\d{5,20})/i.exec(v) ?? /^(?:(?:people|pages)\/(?:[^/?#]+\/)+|p\/)(?:[^/?#]*-)?(\d{5,20})(?:[/?#]|$)/i.exec(v);
  if (id) return { ok: true, value: `profile.php?id=${id[1]}` };
  // botão Compartilhar do aplicativo: o código é o endereço (share/p/… e share/v/… são publicação)
  const share = /^share\/([\w-]{5,40})(?:[/?#]|$)/i.exec(v);
  if (share) return { ok: true, value: `share/${share[1]}` };
  v = firstSegment(v.replace(/^@/, ""));
  if (FACEBOOK_PATHS.test(v) || otherSite(raw, HOSTS.facebook) || isHost(v) || !/^[A-Za-z0-9.-]{3,80}$/.test(v)) return { ok: false, message: "Cole o link da página do Facebook ou o nome dela." };
  return { ok: true, value: v };
}

function tiktok(raw: string): SocialParse {
  // vm. e vt. são o link curto do botão Compartilhar: o código não é o @
  const link = bare(raw);
  const short = /^v[mt]\.tiktok\.com/i.test(link);
  const v = firstSegment(withoutHost(link, HOSTS.tiktok).replace(/^@/, ""));
  if (short || otherSite(raw, HOSTS.tiktok) || isHost(v) || !/^[A-Za-z0-9._]{2,24}$/.test(v)) return { ok: false, message: "Use só o @ do TikTok (letras, números, ponto e _)." };
  return { ok: true, value: v };
}

function youtube(raw: string): SocialParse {
  let v = withoutHost(bare(raw), HOSTS.youtube);
  v = v.split(/[?#]/)[0].replace(/\/+$/, "");
  const channel = /^channel\/(UC[\w-]{22})/.exec(v);
  if (channel) return { ok: true, value: `channel/${channel[1]}` };
  const custom = /^(c|user)\/([\w.-]{1,100})/.exec(v);
  if (custom) return { ok: true, value: `${custom[1]}/${custom[2]}` };
  const video = /^(?:watch|shorts|live|playlist|embed|feed|results|channel)$/i.test(firstSegment(v));
  v = firstSegment(v).replace(/^@?/, "@");
  if (video || otherSite(raw, HOSTS.youtube) || isHost(v.slice(1)) || !/^@[A-Za-z0-9._-]{3,30}$/.test(v)) return { ok: false, message: "Cole o link do canal ou o @ do YouTube." };
  return { ok: true, value: v };
}

const PARSERS: Record<SocialKey, (raw: string) => SocialParse> = { instagram, facebook, tiktok, youtube };

/** Valor limpo para gravar (vazio = null) ou a mensagem do erro */
export function parseSocial(key: SocialKey, raw: string | null | undefined): SocialParse {
  const v = (raw ?? "").trim();
  if (!v) return { ok: true, value: null };
  if (v.length > 200) return { ok: false, message: "Endereço muito longo." };
  return PARSERS[key](v);
}

/** Link público do perfil a partir do valor gravado (ou de um link/@ antigo) */
export function socialUrl(key: SocialKey, stored: string | null | undefined): string | null {
  const p = parseSocial(key, stored);
  if (!p.ok || !p.value) return null;
  switch (key) {
    case "instagram":
      return `https://instagram.com/${p.value}`;
    case "facebook":
      return `https://facebook.com/${p.value}`;
    case "tiktok":
      return `https://www.tiktok.com/@${p.value}`;
    case "youtube":
      return `https://www.youtube.com/${p.value}`;
  }
}

/** Como aparece na página da loja: "@padaria", "Página no Facebook"… */
export function socialLabel(key: SocialKey, stored: string | null | undefined): string | null {
  const p = parseSocial(key, stored);
  if (!p.ok || !p.value) return null;
  switch (key) {
    case "instagram":
    case "tiktok":
      return `@${p.value}`;
    case "facebook":
      return /^(profile\.php|share\/)/.test(p.value) ? "Página no Facebook" : p.value;
    case "youtube":
      return p.value.startsWith("@") ? p.value : "Canal no YouTube";
  }
}

/** Valor gravado → o que aparece no campo do formulário */
export function socialInputValue(key: SocialKey, stored: string | null | undefined): string {
  if (!stored) return "";
  if (key === "instagram" || key === "tiktok") return `@${stored.replace(/^@/, "")}`;
  return stored;
}

export type StoreSocialLink = { key: SocialKey; name: string; label: string; href: string };

/** Redes preenchidas da loja, na ordem fixa */
export function storeSocialLinks(s: Partial<Record<SocialKey, string | null>>): StoreSocialLink[] {
  const out: StoreSocialLink[] = [];
  for (const key of SOCIAL_KEYS) {
    const href = socialUrl(key, s[key]);
    const label = socialLabel(key, s[key]);
    if (href && label) out.push({ key, name: SOCIAL_NAMES[key], label, href });
  }
  return out;
}
