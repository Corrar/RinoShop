/** Rascunho do anúncio de destaque guardado no aparelho (não perde se sair no meio). */

export const DRAFT_TTL_MS = 14 * 86_400_000;
const DEFAULT_COLOR = "#EA1D2C";

export type AdDraft = {
  adType: string;
  title: string;
  subtitle: string;
  bgColor: string;
  ctaLabel: string;
  couponId: string;
  imageUrl: string;
  days: number;
  savedAt: number;
};

const str = (v: unknown) => (typeof v === "string" ? v : null);
/** imagem só do próprio site (/...) ou https; nada de javascript:, data: ou //outro */
const safeImage = (u: string) => (/^\/(?!\/)/.test(u) || /^https:\/\//.test(u) ? u : "");

export function parseAdDraft(v: unknown, now = Date.now()): AdDraft | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const adType = str(o.adType);
  const title = str(o.title);
  const subtitle = str(o.subtitle);
  const bgColor = str(o.bgColor);
  const ctaLabel = str(o.ctaLabel);
  const couponId = str(o.couponId);
  const imageUrl = str(o.imageUrl);
  const days = typeof o.days === "number" && Number.isFinite(o.days) ? o.days : null;
  const savedAt = typeof o.savedAt === "number" ? o.savedAt : null;
  if (adType == null || title == null || subtitle == null || ctaLabel == null || days == null || savedAt == null) return null;
  if (now - savedAt > DRAFT_TTL_MS) return null;
  return {
    adType,
    title: title.slice(0, 40),
    subtitle: subtitle.slice(0, 70),
    bgColor: bgColor && /^#[0-9a-fA-F]{6}$/.test(bgColor) ? bgColor : DEFAULT_COLOR,
    ctaLabel: ctaLabel.slice(0, 20),
    couponId: couponId ?? "",
    imageUrl: safeImage(imageUrl ?? ""),
    days: Math.max(1, Math.min(60, Math.round(days))),
    savedAt,
  };
}
