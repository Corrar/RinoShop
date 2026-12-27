/* ==========================================================================
   Visual do cartão fidelidade: estilo, cor, ícone do selo e nome. Regras puras
   usadas igual no app, no painel (prévia) e na faixa de selos do Google Wallet.

   Contraste: o texto troca entre branco e tinta sozinho. No visual "cor" segue
   a regra de sempre do cartão: branco só no título grande (≥ 3:1); texto pequeno
   e selos vão no que contrastar mais. Nos visuais de fundo fixo (claro e escuro),
   a cor da loja só pinta selos e detalhes, ajustada até ficar visível.
   ========================================================================== */

export const CARD_STYLES = ["color", "photo", "dark", "light"] as const;
export type CardStyle = (typeof CARD_STYLES)[number];

export const STAMP_ICONS = ["logo", "check", "star", "heart", "coffee", "pizza", "cake", "paw", "scissors"] as const;
export type StampIcon = (typeof STAMP_ICONS)[number];

export const CARD_NAME_MAX = 30;
export const DEFAULT_COLOR = "#EE5641";
export const INK = "#121211";
export const WHITE = "#FFFFFF";
export const DARK_BG = "#202124";
export const LIGHT_BG = "#FFFFFF";
const DEFAULT_TITLE = "Cartão fidelidade";

export type LookInput = {
  /** nome da loja: cartão com o mesmo nome vira "Cartão fidelidade" (senão o nome aparece duas vezes) */
  name?: string;
  loyaltyCardStyle: string | null;
  loyaltyCardColor: string | null;
  loyaltyStampIcon: string | null;
  loyaltyCardName: string | null;
  brandColor: string;
  coverUrl: string | null;
  logoUrl: string | null;
};

export type CardLook = {
  style: CardStyle;
  /** cor do cartão (a escolhida ou a da marca) */
  color: string;
  icon: StampIcon;
  /** nome do programa no cartão */
  title: string;
  background: string;
  /** título grande */
  text: string;
  /** textos pequenos */
  subtext: string;
  /** selo ganho: fundo e ícone */
  stampFill: string;
  stampGlyph: string;
  /** selo que falta: anel e número */
  stampEmpty: string;
  /** visual "cor": nem branco nem tinta chegam a 4,5:1 no texto pequeno */
  lowContrast: boolean;
};

export function isHexColor(v: unknown): v is string {
  return typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
}

const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste WCAG entre duas cores #RRGGBB (1 a 21) */
export function contrastRatio(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function mix(a: string, b: string, t: number) {
  const ca = channels(a);
  const cb = channels(b);
  return `#${ca.map((v, i) => Math.round(v * (1 - t) + cb[i] * t).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/** Puxa `color` na direção de `toward` (5% por passo) até contrastar `min` com `bg` */
function pushUntil(color: string, toward: string, bg: string, min: number) {
  for (let t = 0; t <= 1; t += 0.05) {
    const c = t === 0 ? color : mix(color, toward, t);
    if (contrastRatio(c, bg) >= min) return c;
  }
  return toward;
}

const better = (bg: string) => (contrastRatio(WHITE, bg) >= contrastRatio(INK, bg) ? WHITE : INK);

/** Desenho dentro do selo (não é texto): branco sempre que chega a 3:1, preto pesa em cima de vermelho */
export const iconOn = (bg: string) => (contrastRatio(WHITE, bg) >= 3 ? WHITE : better(bg));

/** Letra no círculo branco do logo: a cor do cartão escurecida até ler no branco */
export const initialOnWhite = (color: string) => pushUntil(color, INK, WHITE, 4.5);

/** Cartão branco ou quase: borda, bandeja e círculo do logo precisam de contorno cinza */
export const isPale = (look: Pick<CardLook, "background">) => contrastRatio(look.background, WHITE) < 1.2;

const plain = (s: string) => s.normalize("NFD").replace(/[^\p{L}\p{N}]/gu, "").toLowerCase();

function cleanName(name: string | null, storeName = "") {
  const n = (name ?? "").replace(/\s+/g, " ").trim().slice(0, CARD_NAME_MAX).trim();
  return n && plain(n) !== plain(storeName) ? n : DEFAULT_TITLE;
}

export function resolveLook(s: LookInput): CardLook {
  const color = isHexColor(s.loyaltyCardColor) ? s.loyaltyCardColor.toUpperCase() : isHexColor(s.brandColor) ? s.brandColor.toUpperCase() : DEFAULT_COLOR;
  let style: CardStyle = (CARD_STYLES as readonly string[]).includes(s.loyaltyCardStyle ?? "") ? (s.loyaltyCardStyle as CardStyle) : "color";
  if (style === "photo" && !s.coverUrl) style = "color";
  const asked = (STAMP_ICONS as readonly string[]).includes(s.loyaltyStampIcon ?? "") ? (s.loyaltyStampIcon as StampIcon) : null;
  const want: StampIcon = asked ?? (s.logoUrl ? "logo" : "check");
  const icon: StampIcon = want === "logo" && !s.logoUrl ? "check" : want;
  const title = cleanName(s.loyaltyCardName, s.name);

  if (style === "light") {
    const stampFill = pushUntil(color, INK, LIGHT_BG, 2);
    return { style, color, icon, title, background: LIGHT_BG, text: INK, subtext: "#5F6368", stampFill, stampGlyph: better(stampFill), stampEmpty: "#9AA0A6", lowContrast: false };
  }
  if (style === "dark") {
    const stampFill = pushUntil(color, WHITE, DARK_BG, 2);
    return { style, color, icon, title, background: DARK_BG, text: "#E8EAED", subtext: "#BDC1C6", stampFill, stampGlyph: better(stampFill), stampEmpty: "#9AA0A6", lowContrast: false };
  }
  // "color" e "photo": fundo na cor do cartão
  const small = better(color);
  const text = contrastRatio(WHITE, color) >= 3 ? WHITE : INK;
  const stampFill = contrastRatio(WHITE, color) >= 2.5 ? WHITE : INK;
  return {
    style,
    color,
    icon,
    title,
    background: color,
    text,
    subtext: small,
    stampFill,
    stampGlyph: contrastRatio(color, stampFill) >= 2 ? color : better(stampFill),
    stampEmpty: small,
    lowContrast: contrastRatio(small, color) < 4.5,
  };
}

/** altura máxima da bandeja dos selos, no cartão de 560 × 353 */
const TRAY_HEIGHT = 164;

/** Medidas (cartão de 560 de largura) da bandeja que segura os selos: o menor número de linhas em que o selo quase não encolhe */
export function stampBox(goal: number, style: CardStyle) {
  // no visual foto a direita é da capa da loja
  const width = style === "photo" ? 302 : 504;
  const pad = 14;
  const gap = 8;
  const fit = (total: number, n: number) => (total - 2 * pad - gap * (n - 1)) / n;
  const options = [1, 2, 3, 4].map((rows) => {
    const perRow = Math.ceil(goal / rows);
    return { rows, perRow, size: Math.min(56, fit(width, perRow), fit(TRAY_HEIGHT, rows)) };
  });
  const best = Math.max(...options.map((o) => o.size));
  const pick = options.find((o) => o.size >= best * 0.85)!;
  const rowGap = pick.rows === 1 ? gap : Math.min(12, (TRAY_HEIGHT - 2 * pad - pick.rows * pick.size) / (pick.rows - 1));
  return { ...pick, width, pad, gap, rowGap };
}

/** círculos claros de enfeite do visual Cor */
export const CIRCLE = 0.08;

/** Bandeja e cor dos números: selo branco pede bandeja escura com número branco; selo escuro, bandeja clara */
export function trayLook(look: CardLook): { tint: string; ink: string } {
  if (isPale(look)) return { tint: "rgb(18 18 17 / 0.04)", ink: look.subtext };
  if (look.style === "dark") return { tint: "rgb(0 0 0 / 0.16)", ink: look.subtext };
  if (look.stampFill !== WHITE) return { tint: "rgb(255 255 255 / 0.34)", ink: INK };
  // o círculo claro passa por baixo da bandeja
  const under = mix(look.color, WHITE, CIRCLE);
  let t = 0.16;
  while (t < 0.6 && contrastRatio(WHITE, mix(under, "#000000", t)) < 4.5) t += 0.02;
  return { tint: `rgb(0 0 0 / ${t.toFixed(2)})`, ink: WHITE };
}

/** Selo cheio sobre fundo claro (sacola, perfil em lista, painel): a cor do cartão escurecida até aparecer no branco */
export function accentOnLight(look: Pick<CardLook, "color">): { fill: string; glyph: string } {
  const fill = pushUntil(look.color, INK, LIGHT_BG, 2);
  return { fill, glyph: iconOn(fill) };
}

/**
 * Círculo de enfeite do visual Escuro: a cor do cartão puxada para o fundo escuro até o texto
 * (e o anel dos selos que faltam) continuar legível em cima dele. Sem isso, cor clara (#FFFFFF,
 * amarelo) apagava o número "5/8" no canto.
 */
export function darkGlow(look: Pick<CardLook, "color" | "text" | "stampEmpty">): string {
  for (let t = 0; t <= 1; t += 0.05) {
    const c = t === 0 ? look.color : mix(look.color, DARK_BG, t);
    if (contrastRatio(c, look.text) >= 4.5 && contrastRatio(c, look.stampEmpty) >= 3) return c;
  }
  return DARK_BG;
}

function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = channels(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const l = max - d / 2;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1)), l];
}

function fromHsl(h: number, s: number, l: number) {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return `#${[f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/**
 * Cores na Carteira do Google. Lá quem escolhe a cor do texto é o Google, e em cima de cor média
 * (azul claro, rosa) ele põe branco: difícil de ler. Então a cor do cartão desce no mesmo tom até o
 * branco contrastar 4,5:1. Branco e cinza claro ficam como estão, com selos escuros.
 */
export function walletLook(look: CardLook): CardLook {
  if (look.style === "light" || look.style === "dark") return look;
  const [h, s, l] = toHsl(look.color);
  // quanto há de cor de verdade: perto do branco a saturação engana (creme viraria marrom)
  const c = channels(look.color);
  if (Math.max(...c) - Math.min(...c) < 32 && luminance(look.color) > 0.6)
    return { ...look, background: look.color, text: INK, subtext: INK, stampFill: INK, stampGlyph: WHITE, stampEmpty: INK };
  let background = look.color;
  for (let t = l; contrastRatio(WHITE, background) < 4.5 && t > 0; t -= 0.01) background = fromHsl(h, Math.min(s, 0.85), t);
  return { ...look, background, text: WHITE, subtext: WHITE, stampFill: WHITE, stampGlyph: background, stampEmpty: WHITE };
}

/** Selos da faixa da Carteira, por linha: poucos e grandes */
export function walletStampGrid(goal: number): { rows: number; perRow: number } {
  const perRow = goal <= 5 ? goal : goal <= 8 ? Math.ceil(goal / 2) : goal <= 15 ? 5 : goal <= 24 ? 6 : 8;
  return { rows: Math.ceil(goal / perRow), perRow };
}
