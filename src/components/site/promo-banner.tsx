/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { StoreLogo } from "@/components/brand/store-visuals";
import type { EventSource } from "@/lib/constants";
import type { HeroSlide } from "@/lib/queries/public";
import { categoryEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";
import { Emoji } from "@/components/brand/emoji";
import type { HeroPhoto } from "./home/photo-hero";

/* ==========================================================================
   Banners promocionais estilo iFood: fundo vivo, tipografia branca enorme
   para preço/porcentagem e a ilustração num "prato" branco à direita.
   Usados no carrossel da home (HOME_HERO pagos) e nos banners da categoria.
   ========================================================================== */

export type PromoBannerData = {
  id: string;
  href: string;
  title: string;
  subtitle?: string;
  /** cor do anunciante (é "aprofundada" para o texto branco ficar legível) */
  bg: string;
  emoji: string;
  /** foto do anúncio (ocupa o lado direito com degradê, como nos banners do iFood) */
  imageUrl?: string | null;
  cta?: string;
  store?: { name: string; logoUrl: string | null; brandColor: string };
  /** foto grande de um produto (topo do Início), no lugar da arte do banner */
  photo?: HeroPhoto;
  /** anúncio pago: registra impressão/clique */
  ad?: { storeId: string; promotionId: string; source: EventSource };
};

export function heroToBanner(s: HeroSlide, adSource: EventSource = "HOME"): PromoBannerData {
  return {
    id: s.id,
    href: `/loja/${s.store.slug}?from=AD`,
    title: s.title,
    subtitle: s.subtitle || s.store.name,
    bg: s.bgColor,
    emoji: categoryEmoji({ slug: s.store.categorySlug, icon: s.store.categoryIcon }),
    imageUrl: s.imageUrl,
    cta: s.ctaLabel || "Ver loja",
    store: { name: s.store.name, logoUrl: s.store.logoUrl, brandColor: s.store.brandColor },
    ad: { storeId: s.store.id, promotionId: s.id, source: adSource },
  };
}

/* ------------------------------- cor do fundo ------------------------------ */

function hexToHsl(hex: string): [number, number, number] | null {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  if (full.length !== 6 || Number.isNaN(n)) return null;
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let hue = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  hue *= 60;
  return [hue, s, l];
}

/** Versão viva e escura o bastante para texto branco (amarelos viram laranja; cinzas, o vermelho iFood) */
export function promoBg(hex: string): string {
  const hsl = hexToHsl(hex);
  if (!hsl || hsl[1] < 0.25) return "#E9452F";
  let [h, s, l] = hsl;
  if (h >= 28 && h <= 70) {
    h = 24; // amarelo/âmbar → laranja
    l = 0.5;
  } else {
    l = Math.min(Math.max(l, 0.36), 0.46);
  }
  s = Math.min(Math.max(s, 0.62), 0.88);
  return `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
}

/* ------------------------------ título promocional ------------------------- */

type Big = { kind: "price"; int: string; cents: string | null } | { kind: "pct"; n: string } | null;

/** "Smash Duplo por R$ 24,90" → lead "Smash Duplo", big R$ 24,90 */
export function splitPromoTitle(title: string): { lead: string; kicker: string | null; big: Big } {
  const price = title.match(/R\$\s?(\d{1,4}(?:\.\d{3})?)(?:,(\d{2}))?/);
  if (price && price.index != null) {
    const before = title.slice(0, price.index).trim();
    const from = /a partir de$/i.test(before);
    const lead = before.replace(/\s*(por|a partir de|apenas|só)$/i, "").trim();
    return { lead, kicker: from ? "a partir de" : "por apenas", big: { kind: "price", int: price[1], cents: price[2] ?? null } };
  }
  const pct = title.match(/(\d{1,2})\s?%(\s?OFF)?/i);
  if (pct && pct.index != null) {
    const before = title.slice(0, pct.index).trim();
    const lead = before.replace(/\s*(com|de|até|ate)$/i, "").trim();
    const kicker = /até|ate/i.test(before.split(" ").pop() ?? "") ? "até" : "com";
    return { lead, kicker, big: { kind: "pct", n: pct[1] } };
  }
  return { lead: title, kicker: null, big: null };
}

/* ---------------------------------- arte ---------------------------------- */

/** Conteúdo visual do banner (sem link; o pai decide o elemento clicável) */
export function PromoBannerArt({
  banner: b,
  sponsored,
  tall,
}: {
  banner: PromoBannerData;
  sponsored?: boolean;
  /** cartão alto do Início: a foto vira um quadro na proporção em que o lojista a recortou (DISPLAY_RATIOS.banner) */
  tall?: boolean;
}) {
  const { lead, kicker, big } = splitPromoTitle(b.title);
  const bg = promoBg(b.bg);
  return (
    <span className="relative isolate flex size-full overflow-hidden text-white" style={{ background: bg }}>
      {b.imageUrl && tall ? (
        <img
          src={b.imageUrl}
          alt=""
          className="fade-in absolute right-3 top-1/2 -z-10 aspect-[183/172] w-[47%] -translate-y-1/2 rounded-[20px] object-cover sm:right-5 sm:rounded-[24px]"
        />
      ) : b.imageUrl ? (
        <>
          {/* foto à direita, fundindo com a cor do banner */}
          <img
            src={b.imageUrl}
            alt=""
            loading="lazy"
            className="fade-in absolute inset-y-0 right-0 -z-10 h-full w-[58%] object-cover transition-transform duration-700 ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.04] motion-reduce:transition-none sm:w-[54%]"
          />
          <span
            aria-hidden
            className="absolute inset-y-0 right-0 -z-10 w-[58%] sm:w-[54%]"
            style={{ background: `linear-gradient(90deg, ${bg} 0%, color-mix(in srgb, ${bg} 55%, transparent) 30%, transparent 62%)` }}
          />
        </>
      ) : (
        <>
          {/* luz suave + "prato" branco com a ilustração */}
          <span
            aria-hidden
            className="absolute inset-0 -z-10"
            style={{ background: "radial-gradient(70% 120% at 85% 50%, rgb(255 255 255 / .22), transparent 70%)" }}
          />
          <span
            aria-hidden
            className="absolute -right-[12%] top-1/2 -z-10 aspect-square h-[86%] -translate-y-1/2 rounded-full bg-white shadow-[inset_0_-10px_24px_rgb(0_0_0/.10),0_14px_30px_-12px_rgb(0_0_0/.45)] sm:right-[2%] sm:h-[84%]"
          >
            <span className="absolute inset-[9%] rounded-full border-2 border-black/[.04]" />
          </span>
          <span
            aria-hidden
            className="absolute right-[3%] top-1/2 -z-10 -translate-y-1/2 rotate-[-8deg] select-none text-[66px] leading-none drop-shadow-[0_10px_12px_rgb(0_0_0/.28)] transition-transform duration-500 ease-spring group-hover:rotate-0 group-hover:scale-105 motion-reduce:transition-none sm:right-[10%] sm:text-[96px] lg:text-[104px]"
          >
            <Emoji char={b.emoji} />
          </span>
        </>
      )}
      {b.store && (
        <StoreLogo
          name={b.store.name}
          logoUrl={b.store.logoUrl}
          color={b.store.brandColor}
          size={30}
          className="absolute bottom-3 right-3 -z-10 ring-2 ring-white sm:bottom-4 sm:right-4"
        />
      )}
      {sponsored && (
        <span className="absolute bottom-[19px] right-[50px] rounded-[4px] bg-black/45 px-1.5 py-px text-[11px] font-medium text-white sm:text-[10px] sm:bottom-[23px] sm:right-[54px]">Patrocinado</span>
      )}

      <span className={cn("flex min-w-0 flex-col justify-center px-3.5 py-2 sm:px-6 sm:py-3.5", b.imageUrl && tall ? "max-w-[50%] pr-2 sm:pr-3" : "max-w-[62%] sm:max-w-[58%]")}>
        {b.subtitle && (
          <span className="mb-0.5 line-clamp-2 shrink-0 text-[11px] font-semibold uppercase leading-snug tracking-[.04em] text-white/85 sm:mb-1 sm:text-[12px]">
            {b.subtitle}
          </span>
        )}
        {big ? (
          <>
            {lead && (
              // shrink-0: com line-clamp o item flex podia encolher e cortar a 2ª linha no meio
              <span className="line-clamp-2 shrink-0 text-[15.5px] font-extrabold leading-[1.1] tracking-[-0.02em] sm:text-[24px]">
                {lead}
              </span>
            )}
            {kicker && (
              <span className="mt-1 flex items-center gap-1.5 text-[11px] font-semibold text-white/90 sm:mt-1.5 sm:text-[12px]">
                <i aria-hidden className="h-px w-3 bg-white/70" />
                {kicker}
                <i aria-hidden className="h-px w-3 bg-white/70" />
              </span>
            )}
            {big.kind === "price" ? (
              <span className="mt-0.5 flex items-start font-extrabold leading-none tracking-[-0.05em]">
                <span className="mr-0.5 mt-[0.95em] text-[12px] tracking-normal sm:text-[18px]">R$</span>
                <span className="text-[36px] sm:text-[60px]">{big.int}</span>
                {big.cents && <span className="mt-[0.2em] text-[17px] sm:text-[26px]">,{big.cents}</span>}
              </span>
            ) : (
              <span className="mt-0.5 flex items-start font-extrabold leading-none tracking-[-0.05em]">
                <span className="text-[36px] sm:text-[60px]">{big.n}</span>
                <span className="ml-0.5 mt-[0.22em] grid text-[15px] leading-[0.95] sm:text-[24px]">
                  <span>%</span>
                  <span className="text-[12px] tracking-normal sm:text-[18px]">OFF</span>
                </span>
              </span>
            )}
          </>
        ) : (
          <span className="line-clamp-3 shrink-0 text-[19px] font-extrabold leading-[1.05] tracking-[-0.03em] sm:text-[30px]">{lead}</span>
        )}
        {b.cta && (
          <span
            className="mt-1.5 inline-flex h-6 shrink-0 items-center self-start rounded-[6px] bg-white px-2.5 text-[12px] font-bold sm:mt-2.5 sm:h-8 sm:px-3 sm:text-[13px]"
            style={{ color: bg }}
          >
            {b.cta.toLowerCase()}
          </span>
        )}
      </span>
    </span>
  );
}

/** Banner estático (não pago), ex.: "Cupons de até 20% OFF em Mercados" */
export function PromoBanner({ banner, className }: { banner: PromoBannerData; className?: string }) {
  return (
    <Link href={banner.href} className={cn("group block overflow-hidden rounded-[12px]", className)}>
      <PromoBannerArt banner={banner} />
    </Link>
  );
}
