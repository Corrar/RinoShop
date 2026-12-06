/* eslint-disable @next/next/no-img-element */
import { ArrowRight } from "lucide-react";
import { cn, readableOn } from "@/lib/utils";

/** Prévia do banner de um destaque, como aparece no carrossel da página inicial */
export function BannerPreview({
  title,
  subtitle,
  bgColor,
  imageUrl,
  ctaLabel,
  storeName,
  className,
}: {
  title: string;
  subtitle?: string | null;
  bgColor: string;
  imageUrl?: string | null;
  ctaLabel?: string | null;
  storeName?: string;
  className?: string;
}) {
  const fg = readableOn(bgColor);
  return (
    <div
      className={cn("relative isolate flex aspect-[21/9] min-h-36 flex-col justify-end overflow-hidden rounded-[22px] p-5 shadow-vivid", className)}
      style={{ background: bgColor, color: fg }}
    >
      {imageUrl ? (
        <>
          <img src={imageUrl} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-t from-black/70 via-black/25 to-transparent" />
        </>
      ) : (
        <>
          <div className="absolute -right-10 -top-16 -z-10 size-48 rounded-full bg-white/20 blur-2xl" />
          <div className="absolute -bottom-20 left-1/3 -z-10 size-48 rounded-full bg-black/10 blur-2xl" />
        </>
      )}
      {storeName && (
        <span className="absolute left-5 top-4 font-mono text-[10px] font-medium uppercase tracking-[.14em] opacity-70" style={imageUrl ? { color: "#fff" } : undefined}>
          {storeName} · patrocinado
        </span>
      )}
      <div style={imageUrl ? { color: "#fff" } : undefined}>
        <div className="font-display text-[22px] font-bold leading-[1.02] tracking-[-0.04em] sm:text-[26px]">{title}</div>
        {subtitle && <div className="mt-1 text-[13px] opacity-80">{subtitle}</div>}
        <span
          className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold"
          style={{ background: imageUrl ? "#fff" : fg, color: imageUrl ? "#0B0B0B" : bgColor }}
        >
          {ctaLabel || "Ver loja"} <ArrowRight className="size-3.5" />
        </span>
      </div>
    </div>
  );
}
