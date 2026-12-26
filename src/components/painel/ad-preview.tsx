import { ChevronLeft, Search } from "lucide-react";
import { SectionHeader } from "@/components/site/bits";
import { HomeHeading } from "@/components/site/home/heading";
import { heroToBanner, PromoBannerArt } from "@/components/site/promo-banner";
import { StoreCard, StoreListRow } from "@/components/site/store-card";
import type { StoreCardData } from "@/lib/queries/public";
import { cn } from "@/lib/utils";

/* O lojista paga pelo que vê aqui: a prévia usa as mesmas peças do app do cliente, nunca um desenho à parte */

export type AdCreative = {
  title: string;
  subtitle: string;
  bgColor: string;
  imageUrl: string | null;
  ctaLabel: string;
  couponCode?: string | null;
};

type BannerStore = Pick<StoreCardData, "name" | "logoUrl" | "brandColor"> & {
  /** decide a ilustração do banner sem foto */
  category?: Pick<StoreCardData["category"], "slug" | "name" | "icon">;
};

/** Banner do topo da página inicial (HOME_HERO), do tamanho que aparece no celular */
export function HeroBannerPreview({ creative, store, className }: { creative: AdCreative; store: BannerStore; className?: string }) {
  const banner = heroToBanner({
    ...creative,
    id: "previa",
    title: creative.title.trim() || "Título do seu destaque",
    couponCode: creative.couponCode ?? null,
    store: {
      id: "",
      slug: "",
      name: store.name,
      logoUrl: store.logoUrl,
      brandColor: store.brandColor,
      categoryName: store.category?.name ?? "",
      categorySlug: store.category?.slug ?? "",
      categoryIcon: store.category?.icon ?? "",
    },
  });
  return (
    // largura de celular também no computador: mais larga, a foto e o texto não ficariam como o cliente vê
    <div className={cn("group mx-auto h-[194px] w-full max-w-[358px] overflow-hidden rounded-[24px]", className)}>
      <PromoBannerArt banner={banner} sponsored tall phone />
    </div>
  );
}

/** Mostra o destaque dentro do lugar onde ele aparece */
export function PlacementPreview({ type, creative, store }: { type: string; creative: AdCreative; store: StoreCardData }) {
  if (type === "HOME_HERO") {
    return (
      <PhoneFrame label="Página inicial">
        <FakeSearch />
        <HeroBannerPreview creative={creative} store={store} />
        <div className="flex justify-center gap-1">
          <i className="h-1.5 w-4 rounded-full bg-ink" />
          <i className="size-1.5 rounded-full bg-line-2" />
          <i className="size-1.5 rounded-full bg-line-2" />
        </div>
        <SkeletonRows />
      </PhoneFrame>
    );
  }
  if (type === "SEARCH_TOP") {
    return (
      <PhoneFrame label="Resultado da busca">
        <FakeSearch value={store.tags[0] ?? store.category.name.toLowerCase()} />
        {/* inert: é só um desenho, o toque não abre a loja */}
        <div inert>
          <StoreListRow store={store} from="SEARCH" sponsored />
        </div>
        <SkeletonRows />
      </PhoneFrame>
    );
  }
  const home = type === "HOME_FEATURED";
  return (
    <PhoneFrame label={home ? "Página inicial" : "Página da categoria"}>
      {!home && (
        <span className="flex items-center gap-1 text-[17px] font-semibold text-ink">
          <ChevronLeft className="size-5 text-coral" /> {store.category.name}
        </span>
      )}
      <div inert>
        {home ? (
          <HomeHeading before="Lojas em" word="destaque" after={<small className="text-[12.5px] font-normal tracking-normal text-fg-2">patrocinadas</small>} />
        ) : (
          <SectionHeader title="Lojas em destaque" />
        )}
        <div className="grid grid-cols-[minmax(0,45%)_minmax(0,1fr)] gap-2 pb-3">
          <StoreCard store={store} from={home ? "HOME" : "CATEGORY"} sponsored />
          <span aria-hidden className="rounded-[20px] bg-sunken/60" />
        </div>
      </div>
      <SkeletonRows />
    </PhoneFrame>
  );
}

function PhoneFrame({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[380px] rounded-[20px] bg-card p-3 shadow-pop">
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
      {value ? <span className="text-ink">{value}</span> : "Buscar no Vitraa"}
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
