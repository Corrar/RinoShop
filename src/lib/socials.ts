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

/** tira protocolo, "www." e "m." do começo */
const bare = (s: string) => s.trim().replace(/^https?:\/\//i, "").replace(/^(www\.|m\.|mobile\.)/i, "");

/** primeiro trecho do caminho, sem ?query, #hash nem barra final */
const firstSegment = (s: string) => s.split(/[/?#]/)[0];

function instagram(raw: string): SocialParse {
  let v = bare(raw);
  if (/^(instagram\.com|instagr\.am)\//i.test(v)) v = v.replace(/^[^/]+\//, "");
  v = firstSegment(v.replace(/^@/, ""));
  if (!/^[A-Za-z0-9._]{1,30}$/.test(v)) return { ok: false, message: "Use só o @ do Instagram (letras, números, ponto e _)." };
  return { ok: true, value: v };
}

function facebook(raw: string): SocialParse {
  let v = bare(raw);
  if (/^(facebook\.com|fb\.com|fb\.me)\//i.test(v)) v = v.replace(/^[^/]+\//, "");
  // perfil sem nome de usuário: facebook.com/profile.php?id=1000…
  const id = /^profile\.php\?(?:.*&)?id=(\d{5,20})/i.exec(v);
  if (id) return { ok: true, value: `profile.php?id=${id[1]}` };
  v = firstSegment(v.replace(/^@/, ""));
  if (!/^[A-Za-z0-9.-]{3,80}$/.test(v)) return { ok: false, message: "Cole o link da página do Facebook ou o nome dela." };
  return { ok: true, value: v };
}

function tiktok(raw: string): SocialParse {
  let v = bare(raw);
  if (/^(tiktok\.com|vm\.tiktok\.com)\//i.test(v)) v = v.replace(/^[^/]+\//, "");
  v = firstSegment(v.replace(/^@/, ""));
  if (!/^[A-Za-z0-9._]{2,24}$/.test(v)) return { ok: false, message: "Use só o @ do TikTok (letras, números, ponto e _)." };
  return { ok: true, value: v };
}

function youtube(raw: string): SocialParse {
  let v = bare(raw);
  if (/^(youtube\.com|youtu\.be)\//i.test(v)) v = v.replace(/^[^/]+\//, "");
  v = v.split(/[?#]/)[0].replace(/\/+$/, "");
  const channel = /^channel\/(UC[\w-]{22})/.exec(v);
  if (channel) return { ok: true, value: `channel/${channel[1]}` };
  const custom = /^(c|user)\/([\w.-]{1,100})/.exec(v);
  if (custom) return { ok: true, value: `${custom[1]}/${custom[2]}` };
  v = firstSegment(v).replace(/^@?/, "@");
  if (!/^@[A-Za-z0-9._-]{3,30}$/.test(v)) return { ok: false, message: "Cole o link do canal ou o @ do YouTube." };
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
      return p.value.startsWith("profile.php") ? "Página no Facebook" : p.value;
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
