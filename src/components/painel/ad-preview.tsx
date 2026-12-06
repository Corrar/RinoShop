/* eslint-disable @next/next/no-img-element */
import { ArrowRight, Megaphone, Search, TicketPercent } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { cn, readableOn } from "@/lib/utils";
import { StoreListingPreview, type PreviewStore } from "./store-preview";

export type AdCreative = {
  title: string;
  subtitle: string;
  bgColor: string;
  imageUrl: string | null;
  ctaLabel: string;
  couponCode?: string | null;
};

/** Banner do carrossel principal da página inicial (HOME_HERO) */
export function HeroBannerPreview({
  creative,
  store,
  className,
}: {
  creative: AdCreative;
  store: { name: string; logoUrl: string | null; brandColor: string };
  className?: string;
}) {
  const fg = creative.imageUrl ? "#F5F5F5" : readableOn(creative.bgColor);
  return (
    <div
      className={cn("relative isolate aspect-[16/9] w-full overflow-hidden rounded-[26px] shadow-vivid sm:aspect-[21/9]", className)}
      style={{ background: creative.bgColor, color: fg }}
    >
      {creative.imageUrl ? (
        <>
          <img src={creative.imageUrl} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/75 via-black/35 to-transparent" />
        </>
      ) : (
        <div
          className="absolute inset-0 -z-10 opacity-30"
          style={{
            backgroundImage: "radial-gradient(rgb(255 255 255 / .7) 1px, transparent 1.5px)",
            backgroundSize: "16px 16px",
            maskImage: "linear-gradient(115deg, transparent 35%, #000)",
          }}
        />
      )}
      <div className="flex h-full flex-col justify-between p-4 sm:p-6">
        <div className="flex items-center gap-2">
          <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor} size={26} />
          <span className="truncate text-[12px] font-semibold opacity-85">{store.name}</span>
          <span className="ml-auto rounded-full bg-black/25 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/90">
            Patrocinado
          </span>
        </div>
        <div className="grid max-w-[85%] gap-1.5">
          <h3 className="font-display text-[clamp(20px,5.2vw,34px)] font-bold leading-[0.98] tracking-[-0.04em] [overflow-wrap:anywhere]">
            {creative.title || "Título do seu destaque"}
          </h3>
          {creative.subtitle && (
            <p className="line-clamp-2 text-[clamp(12px,2.8vw,15px)] font-medium opacity-80">{creative.subtitle}</p>
          )}
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex h-8 items-center gap-1.5 rounded-full bg-black/85 px-3.5 text-[12.5px] font-semibold text-white">
              {creative.ctaLabel || "Ver loja"} <ArrowRight className="size-3.5" />
            </span>
            {creative.couponCode && (
              <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-dashed border-current px-3 font-mono text-[12px] font-bold">
                <TicketPercent className="size-3.5" /> {creative.couponCode}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Mostra o criativo dentro do contexto do lugar onde ele aparece */
export function PlacementPreview({
  type,
  creative,
  store,
}: {
  type: string;
  creative: AdCreative;
  store: PreviewStore & { logoUrl: string | null };
}) {
  if (type === "HOME_HERO") {
    return (
      <PhoneFrame label="Página inicial">
        <FakeSearch />
        <HeroBannerPreview creative={creative} store={store} className="sm:aspect-[16/9]" />
        <div className="flex justify-center gap-1">
          <i className="h-1.5 w-4 rounded-full bg-fg" />
          <i className="size-1.5 rounded-full bg-fg-3" />
          <i className="size-1.5 rounded-full bg-fg-3" />
        </div>
        <SkeletonRows />
      </PhoneFrame>
    );
  }
  if (type === "HOME_FEATURED") {
    return (
      <PhoneFrame label="Página inicial · Em destaque">
        <div className="flex items-center justify-between">
          <span className="font-display text-[15px] font-semibold">Em destaque</span>
          <span className="text-[11px] text-fg-3">Patrocinado</span>
        </div>
        <div className="relative">
          <StoreListingPreview store={store} />
          <span
            className="absolute right-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-bold"
            style={{ background: creative.bgColor, color: readableOn(creative.bgColor) }}
          >
            {creative.title || "Destaque"}
          </span>
        </div>
      </PhoneFrame>
    );
  }
  return (
    <PhoneFrame label={type === "SEARCH_TOP" ? "Resultado da busca" : "Página da categoria"}>
      {type === "SEARCH_TOP" ? <FakeSearch value={store.tags[0] ?? store.categoryName.toLowerCase()} /> : (
        <span className="font-display text-[17px] font-semibold">{store.categoryName}</span>
      )}
      <div
        className="flex items-center gap-3 rounded-2xl border p-3"
        style={{
          background: `color-mix(in srgb, ${creative.bgColor} 14%, #141413)`,
          borderColor: `color-mix(in srgb, ${creative.bgColor} 55%, transparent)`,
        }}
      >
        <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor} size={46} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[14px] font-semibold">{store.name}</span>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber/15 px-1.5 py-px text-[10px] font-semibold text-amber">
              <Megaphone className="size-2.5" /> Patrocinado
            </span>
          </div>
          <p className="truncate text-[12px] text-fg-3">{creative.subtitle || creative.title || store.tagline}</p>
        </div>
      </div>
      <SkeletonRows />
    </PhoneFrame>
  );
}

function PhoneFrame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[380px] rounded-[34px] border-[.5px] border-line-2 bg-bg p-3 shadow-pop">
      <div className="mb-3 flex items-center justify-between px-2 pt-1 text-[10.5px] text-fg-3">
        <span className="font-mono uppercase tracking-[.12em]">{label}</span>
        <span className="h-1.5 w-12 rounded-full bg-raised" />
      </div>
      <div className="grid gap-3">{children}</div>
    </div>
  );
}

function FakeSearch({ value }: { value?: string }) {
  return (
    <div className="flex h-10 items-center gap-2 rounded-full bg-sunken px-3.5 text-[13px] text-fg-3">
      <Search className="size-4" />
      {value ? <span className="text-fg">{value}</span> : "Buscar em Rinópolis…"}
    </div>
  );
}

function SkeletonRows() {
  return (
    <div className="grid gap-2 opacity-50">
      {[0, 1].map((i) => (
        <div key={i} className="flex items-center gap-3 rounded-2xl bg-card p-3">
          <span className="size-10 rounded-xl bg-raised" />
          <span className="grid flex-1 gap-1.5">
            <i className="h-2.5 w-2/3 rounded-full bg-raised" />
            <i className="h-2 w-1/3 rounded-full bg-raised" />
          </span>
        </div>
      ))}
    </div>
  );
}
