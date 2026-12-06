import { HeroBannerPreview } from "@/components/painel/ad-preview";

/**
 * Prévia do banner de um destaque, como aparece no carrossel da página inicial.
 * Reaproveita o mesmo componente da prévia do lojista para o admin aprovar
 * exatamente o que vai ao ar.
 */
export function BannerPreview({
  title,
  subtitle,
  bgColor,
  imageUrl,
  ctaLabel,
  storeName,
  storeLogoUrl,
  storeColor,
  className,
}: {
  title: string;
  subtitle?: string | null;
  bgColor: string;
  imageUrl?: string | null;
  ctaLabel?: string | null;
  storeName?: string;
  storeLogoUrl?: string | null;
  storeColor?: string;
  className?: string;
}) {
  return (
    <HeroBannerPreview
      className={className}
      creative={{
        title,
        subtitle: subtitle ?? "",
        bgColor,
        imageUrl: imageUrl ?? null,
        ctaLabel: ctaLabel || "Ver loja",
      }}
      store={{ name: storeName ?? "Loja", logoUrl: storeLogoUrl ?? null, brandColor: storeColor ?? bgColor }}
    />
  );
}
