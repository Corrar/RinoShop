/* eslint-disable @next/next/no-img-element */
import { ArrowRight, ChevronLeft, Search, TicketPercent } from "lucide-react";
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

/** Banner do carrossel principal da página inicial (HOME_HERO) — promo vermelha estilo iFood */
export function HeroBannerPreview({
  creative,
  store,
  className,
  aspect = "aspect-[16/9] sm:aspect-[21/9]",
}: {
  creative: AdCreative;
  store: { name: string; logoUrl: string | null; brandColor: string };
  className?: string;
  /** classes de proporção (padrão: 16/9 no celular, 21/9 a partir de sm) */
  aspect?: string;
}) {
  const fg = creative.imageUrl ? "#FFFFFF" : readableOn(creative.bgColor) === "#0B0B0B" ? "#1A1A1A" : "#FFFFFF";
  const light = fg === "#FFFFFF";
  return (
    <div
      className={cn("@container relative isolate w-full overflow-hidden rounded-2xl", aspect, className)}
      style={{ background: creative.bgColor, color: fg }}
    >
      {creative.imageUrl ? (
        <>
          <img src={creative.imageUrl} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-r from-black/70 via-black/30 to-transparent" />
        </>
      ) : (
        <>
          <div
            className={cn("absolute -right-[12%] -top-[35%] -z-10 aspect-square w-[55%] rounded-full", light ? "bg-white/12" : "bg-black/5")}
            aria-hidden
          />
          <div
            className={cn("absolute -bottom-[45%] right-[18%] -z-10 aspect-square w-[38%] rounded-full", light ? "bg-white/10" : "bg-black/5")}
            aria-hidden
          />
          <span className="absolute right-[6%] top-1/2 -z-10 hidden -translate-y-1/2 rounded-full ring-4 ring-white/70 @md:block">
            <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor} size={88} />
          </span>
        </>
      )}
      <div className="flex h-full flex-col justify-between p-3.5 @md:p-5">
        <div className="flex items-center gap-2">
          <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor} size={26} className="ring-2 ring-white/70" />
          <span className="truncate text-[12px] font-semibold">{store.name}</span>
          <span
            className={cn(
              "ml-auto rounded-full px-2 py-0.5 text-[10.5px] font-semibold",
              light ? "bg-white/20 text-white" : "bg-black/10",
            )}
          >
            Patrocinado
          </span>
        </div>
        <div className="grid max-w-[92%] gap-1 @md:max-w-[66%] @md:gap-1.5">
          <h3 className="line-clamp-2 text-[clamp(18px,6.5cqw,34px)] font-extrabold leading-[1.04] tracking-[-0.02em] [overflow-wrap:anywhere]">
            {creative.title || "Título do seu destaque"}
          </h3>
          {creative.subtitle && (
            <p className="line-clamp-1 text-[clamp(12px,3.4cqw,15px)] font-medium opacity-90 @md:line-clamp-2">{creative.subtitle}</p>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <span
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-[12.5px] font-bold"
              style={{ background: light ? "#FFFFFF" : "#1A1A1A", color: light ? creative.bgColor : "#FFFFFF" }}
            >
              {creative.ctaLabel || "Ver loja"} <ArrowRight className="size-3.5" />
            </span>
            {creative.couponCode && (
              <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-dashed border-current px-3 text-[12px] font-bold">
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
        <HeroBannerPreview creative={creative} store={store} aspect="aspect-[16/10]" />
        <div className="flex justify-center gap-1">
          <i className="h-1.5 w-4 rounded-full bg-coral" />
          <i className="size-1.5 rounded-full bg-line-2" />
          <i className="size-1.5 rounded-full bg-line-2" />
        </div>
        <SkeletonRows />
      </PhoneFrame>
    );
  }
  if (type === "HOME_FEATURED") {
    return (
      <PhoneFrame label="Página inicial · Lojas em destaque">
        <div className="flex items-center justify-between">
          <span className="text-[15px] font-semibold text-ink">Lojas em destaque</span>
          <span className="text-[12px] font-semibold text-coral">Ver mais</span>
        </div>
        <div className="relative">
          <StoreListingPreview store={store} />
          <span
            className="absolute -top-2 left-3 max-w-[70%] truncate rounded-md px-2 py-0.5 text-[11px] font-bold"
            style={{ background: creative.bgColor, color: readableOn(creative.bgColor) === "#0B0B0B" ? "#1A1A1A" : "#FFFFFF" }}
          >
            {creative.title || "Destaque"}
          </span>
        </div>
      </PhoneFrame>
    );
  }
  return (
    <PhoneFrame label={type === "SEARCH_TOP" ? "Resultado da busca" : "Página da categoria"}>
      {type === "SEARCH_TOP" ? (
        <FakeSearch value={store.tags[0] ?? store.categoryName.toLowerCase()} />
      ) : (
        <span className="flex items-center gap-1 text-[17px] font-semibold text-ink">
          <ChevronLeft className="size-5 text-coral" /> {store.categoryName}
        </span>
      )}
      <div className="flex border-b border-line text-[13px] font-medium">
        <span className="relative px-3 pb-2 text-coral">
          Lojas
          <i className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-coral" />
        </span>
        <span className="px-3 pb-2 text-fg-2">Itens</span>
      </div>
      <div
        className="flex items-center gap-3 rounded-xl border p-3"
        style={{
          background: `color-mix(in srgb, ${creative.bgColor} 7%, #ffffff)`,
          borderColor: `color-mix(in srgb, ${creative.bgColor} 35%, transparent)`,
        }}
      >
        <StoreLogo name={store.name} logoUrl={store.logoUrl} color={store.brandColor} size={48} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[14px] font-semibold text-ink">{store.name}</span>
          </div>
          <p className="truncate text-[12.5px] text-fg-2">{creative.subtitle || creative.title || store.tagline}</p>
          <span className="mt-1 inline-flex rounded bg-sunken px-1.5 py-px text-[10.5px] font-medium text-fg-2">
            Patrocinado
          </span>
        </div>
      </div>
      <SkeletonRows />
    </PhoneFrame>
  );
}

function PhoneFrame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[380px] rounded-[28px] border border-line-2 bg-white p-3 shadow-pop">
      <div className="mb-3 flex items-center justify-between px-2 pt-1 text-[11px] text-fg-2">
        <span className="font-medium">{label}</span>
        <span className="h-1.5 w-12 rounded-full bg-sunken" />
      </div>
      <div className="grid gap-3">{children}</div>
    </div>
  );
}

function FakeSearch({ value }: { value?: string }) {
  return (
    <div className="flex h-10 items-center gap-2 rounded-lg bg-sunken px-3.5 text-[13px] text-fg-3">
      <Search className="size-4 text-coral" />
      {value ? <span className="text-ink">{value}</span> : "Buscar em Rinópolis"}
    </div>
  );
}

function SkeletonRows() {
  return (
    <div className="grid gap-2">
      {[0, 1].map((i) => (
        <div key={i} className="flex items-center gap-3 p-2">
          <span className="size-11 rounded-full bg-sunken" />
          <span className="grid flex-1 gap-1.5">
            <i className="h-2.5 w-2/3 rounded-full bg-sunken" />
            <i className="h-2 w-1/3 rounded-full bg-sunken" />
          </span>
        </div>
      ))}
    </div>
  );
}
