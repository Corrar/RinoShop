/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { StoreLogo } from "@/components/brand/store-visuals";
import type { EventSource } from "@/lib/constants";
import type { HeroSlide } from "@/lib/queries/public";
import { categoryEmoji } from "@/lib/visuals";
import { cn } from "@/lib/utils";
import { CategoryFigure } from "@/components/brand/category-figure";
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
  /** categoria da loja do anúncio: a figura 3D dela entra no lugar do emoji */
  category?: { slug: string; icon?: string | null };
  /** foto do anúncio (ocupa o lado direito com degradê, como nos banners do iFood) */
  imageUrl?: string | null;
  cta?: string;
  /** código do cupom ligado ao anúncio */
  couponCode?: string | null;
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
    category: { slug: s.store.categorySlug, icon: s.store.categoryIcon },
    imageUrl: s.imageUrl,
    cta: s.ctaLabel || "Ver loja",
    couponCode: s.couponCode,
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

const PRICE_AT_END = /^(.*?)R\$\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?[\s!.]*$/;
// sem lookbehind: iPhone antigo não carrega a página com ele
const PCT_AT_END = /^(|.*[^\d.,])(\d{1,3})\s?%(?:\s?OFF|\s+de desconto)[\s!.]*$/i;
/** "acima de R$ 30", "Pizza de R$ 50": depois destas palavras o valor é condição ou preço antigo, não a oferta */
const NOT_THE_OFFER = /(?:^|\s)(?:d[eoa]|at[eé]|com|sem|em|e|ou|mais|\+)$/i;
const count = (s: string, part: string) => s.split(part).length - 1;
/** tamanho do preço na tela: os centavos, menores, contam como um algarismo */
const priceWidth = (int: string, cents: string | null | undefined) => int.replace(/\D/g, "").length + (cents ? 1 : 0);
const tidy = (s: string) => s.replace(/[\s:,–—-]+$/, "");

/**
 * "Smash Duplo por R$ 24,90" → lead "Smash Duplo", big R$ 24,90.
 * Só separa quando o título TERMINA em uma única oferta. No resto ("10% OFF na primeira compra",
 * "Entrega grátis acima de R$ 30") aumentar o número mudaria a promessa: o título fica inteiro.
 */
export function splitPromoTitle(title: string): { lead: string; kicker: string | null; big: Big } {
  const whole = { lead: title, kicker: null, big: null };
  const prices = count(title, "R$");
  const pcts = count(title, "%");
  if (prices + pcts !== 1) return whole;

  const price = title.match(PRICE_AT_END);
  if (price) {
    // de um milhão para cima não cabe grande na coluna do texto
    if (priceWidth(price[2], price[3]) > 6) return whole;
    const before = price[1].trim();
    const word = before.match(/(?:^|\s)(?:(?:por\s+)?(?:apenas|somente|só)|por|a|(a partir de))$/i);
    if (!word && NOT_THE_OFFER.test(before)) return whole;
    const lead = tidy(word ? before.slice(0, word.index) : before);
    // "Entrega grátis a partir de R$ 50": o valor é o pedido mínimo
    if (word?.[1] && /gr[áa]tis|brinde|desconto|\boff\b/i.test(lead)) return whole;
    const kicker = word ? (word[1] ? "a partir de" : "por apenas") : null;
    return { lead, kicker, big: { kind: "price", int: price[2], cents: price[3] ?? null } };
  }

  const pct = title.match(PCT_AT_END);
  if (pct) {
    const before = pct[1].trim();
    const word = before.match(/(?:^|\s)((?:(?:com|de)\s+)?at[eé]|com|de)$/i);
    const lead = tidy(word ? before.slice(0, word.index) : before);
    return { lead, kicker: word ? word[1].toLowerCase() : null, big: { kind: "pct", n: pct[2] } };
  }
  return whole;
}

/* ---------------------------------- arte ---------------------------------- */

const longestWord = (s: string) => Math.max(...s.split(/\s+/).map((w) => w.length));

/**
 * Título inteiro: quanto mais longo, menor, para caber até a última palavra (40 letras) na coluna mais estreita.
 * Na tela larga a palavra mais comprida também conta: a coluna do cartão de 364px (tela de 1024) tem uns 160px.
 */
const wholeTitleSize = (title: string) => {
  const word = longestWord(title);
  const small = title.length > 30;
  return {
    base: small ? "text-[15.5px] leading-[1.1] tracking-[-0.02em]" : "text-[19px] leading-[1.05] tracking-[-0.03em]",
    wide: small || word > 11 ? "sm:text-[20px]" : title.length > 18 || word > 8 ? "sm:text-[24px]" : "sm:text-[30px]",
  };
};

/** Conteúdo visual do banner (sem link; o pai decide o elemento clicável) */
export function PromoBannerArt({
  banner: b,
  sponsored,
  tall,
  phone,
}: {
  banner: PromoBannerData;
  sponsored?: boolean;
  /** cartão alto do Início: a foto vira um quadro na proporção em que o lojista a recortou (DISPLAY_RATIOS.banner) */
  tall?: boolean;
  /** prévia do painel: fica com as medidas do celular mesmo aberta no computador */
  phone?: boolean;
}) {
  const { lead, kicker, big } = splitPromoTitle(b.title);
  const bg = promoBg(b.bg);
  const wide = (classes: string) => (phone ? "" : classes);
  const size = wholeTitleSize(lead);
  const longPrice = big?.kind === "price" && priceWidth(big.int, big.cents) > 4;
  // cartão baixo (categoria): o nome em duas linhas ou a linha "por apenas" empurraria o botão para a borda. No celular o subtítulo
  // fica em uma linha; na tela larga, onde a letra é maior e quebra antes, as letras diminuem
  const low = !tall && Boolean(big);
  const oneLineSub = low && (lead.length > 17 || Boolean(kicker));
  // nome comprido e "por apenas" juntos: nem assim cabe, e no celular o nome e o número diminuem
  const tight = low && lead.length > 17 && Boolean(kicker);
  const smallNumber = longPrice || tight;
  const smallWide = longPrice || (low && lead.length > 12);
  const smallLead = (low && lead.length > 12) || longestWord(lead) > 11;
  // na tela larga o prato tem no máximo 38% da largura (o texto fica com 58%) e 84% da altura do cartão
  const plate = tall ? "sm:[--prato:min(38%,252px)] lg:[--prato:min(38%,268px)]" : "sm:[--prato:min(38%,164px)] lg:[--prato:min(38%,178px)]";
  return (
    <span className={cn("@container relative isolate flex size-full overflow-hidden text-white", wide(plate))} style={{ background: bg }}>
      {b.imageUrl && tall ? (
        <img
          src={b.imageUrl}
          alt=""
          // no banner único da tela larga, 47% da largura passaria da altura do cartão
          className={cn("fade-in absolute right-3 top-1/2 -z-10 aspect-[183/172] w-[47%] -translate-y-1/2 rounded-[20px] object-cover", wide("sm:right-5 sm:w-[min(47%,277px)] sm:rounded-[24px] lg:w-[min(47%,298px)]"))}
        />
      ) : b.imageUrl ? (
        <>
          {/* foto à direita, fundindo com a cor do banner */}
          <img
            src={b.imageUrl}
            alt=""
            loading="lazy"
            className={cn(
              "fade-in absolute inset-y-0 right-0 -z-10 h-full w-[58%] object-cover transition-transform duration-700 ease-[cubic-bezier(.22,1,.36,1)] group-hover:scale-[1.04] motion-reduce:transition-none",
              wide("sm:w-[54%]"),
            )}
          />
          <span
            aria-hidden
            className={cn("absolute inset-y-0 right-0 -z-10 w-[58%]", wide("sm:w-[54%]"))}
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
            className={cn(
              "absolute -right-[12%] top-1/2 -z-10 aspect-square h-[86%] -translate-y-1/2 rounded-full bg-white shadow-[inset_0_-10px_24px_rgb(0_0_0/.10),0_14px_30px_-12px_rgb(0_0_0/.45)]",
              wide("sm:right-[2%] sm:h-auto sm:w-(--prato)"),
            )}
          >
            <span className="absolute inset-[9%] rounded-full border-2 border-black/[.04]" />
          </span>
          <span
            aria-hidden
            className={cn(
              "absolute right-[3%] top-1/2 -z-10 -translate-y-1/2 rotate-[-8deg] select-none text-[66px] leading-none drop-shadow-[0_10px_12px_rgb(0_0_0/.28)] transition-transform duration-500 ease-spring group-hover:rotate-0 group-hover:scale-105 motion-reduce:transition-none",
              // no centro do prato e do tamanho dele
              wide("sm:right-[calc(2%+var(--prato)/2)] sm:translate-x-1/2 sm:text-[min(22cqw,104px)]"),
            )}
          >
            {b.category ? <CategoryFigure category={b.category} /> : <Emoji char={b.emoji} />}
          </span>
        </>
      )}
      {b.couponCode && (
        // no canto livre da arte: na coluna do texto o código empurraria o botão para fora do cartão
        <span
          className={cn(
            "absolute right-3 top-3 grid justify-items-center rounded-[8px] bg-white px-1.5 py-[3px] text-[11px] font-bold leading-[1.15] shadow-[0_2px_8px_rgb(0_0_0/.25)]",
            b.imageUrl && tall ? "max-w-[46%]" : "max-w-[38%]",
            wide("sm:right-5 sm:top-4 sm:px-2.5 sm:py-1 sm:text-[14px]"),
          )}
          style={{ color: bg }}
        >
          <span className={cn("text-[10px] font-semibold", wide("sm:text-[11px]"))}>cupom </span>
          <span className="break-all text-center">{b.couponCode}</span>
        </span>
      )}
      {b.store && (
        <StoreLogo
          name={b.store.name}
          logoUrl={b.store.logoUrl}
          color={b.store.brandColor}
          size={30}
          className={cn("absolute bottom-3 right-3 -z-10 ring-2 ring-white", wide("sm:bottom-4 sm:right-4"))}
        />
      )}
      {sponsored && (
        <span
          className={cn(
            "absolute bottom-[19px] right-[50px] rounded-[4px] bg-black/45 px-1.5 py-px text-[11px] font-medium text-white",
            wide("sm:text-[10px] sm:bottom-[23px] sm:right-[54px]"),
          )}
        >
          Patrocinado
        </span>
      )}

      <span
        className={cn(
          "flex min-w-0 flex-col justify-center px-3.5 py-2",
          wide("sm:px-6 sm:py-3.5"),
          b.imageUrl && tall ? cn("max-w-[50%] pr-2", wide("sm:pr-3")) : cn("max-w-[62%]", wide("sm:max-w-[58%]")),
        )}
      >
        {b.subtitle && (
          <span
            className={cn(
              "mb-0.5 shrink-0 text-[11px] font-semibold uppercase leading-snug tracking-[.04em] text-white/85",
              oneLineSub ? cn("line-clamp-1", wide("sm:line-clamp-2")) : "line-clamp-2",
              wide("sm:mb-1 sm:text-[12px]"),
            )}
          >
            {b.subtitle}
          </span>
        )}
        {big ? (
          <>
            {lead && (
              // shrink-0: com line-clamp o item flex podia encolher e cortar a 2ª linha no meio
              <span
                className={cn(
                  "shrink-0 font-extrabold leading-[1.1] tracking-[-0.02em]",
                  tight ? "text-[14px]" : "text-[15.5px]",
                  low ? "line-clamp-2" : "line-clamp-3",
                  wide(cn("sm:break-words", smallLead ? "sm:text-[19px]" : "sm:text-[24px]")),
                )}
              >
                {lead}
              </span>
            )}
            {kicker && (
              <span className={cn("mt-1 flex items-center gap-1.5 text-[11px] font-semibold text-white/90", wide("sm:mt-1.5 sm:text-[12px]"))}>
                <i aria-hidden className="h-px w-3 bg-white/70" />
                {kicker}
                <i aria-hidden className="h-px w-3 bg-white/70" />
              </span>
            )}
            {big.kind === "price" ? (
              <span className="mt-0.5 flex items-start font-extrabold leading-none tracking-[-0.05em]">
                <span className={cn("mr-0.5 mt-[0.95em] text-[12px] tracking-normal", wide("sm:text-[18px]"))}>R$</span>
                <span className={cn(smallNumber ? "text-[27px]" : "text-[36px]", wide(smallWide ? "sm:text-[44px]" : "sm:text-[60px]"))}>{big.int}</span>
                {big.cents && (
                  <span className={cn("mt-[0.2em]", smallNumber ? "text-[14px]" : "text-[17px]", wide(smallWide ? "sm:text-[20px]" : "sm:text-[26px]"))}>
                    ,{big.cents}
                  </span>
                )}
              </span>
            ) : (
              <span className="mt-0.5 flex items-start font-extrabold leading-none tracking-[-0.05em]">
                <span className={cn(smallNumber ? "text-[27px]" : "text-[36px]", wide(smallWide ? "sm:text-[44px]" : "sm:text-[60px]"))}>{big.n}</span>
                <span className={cn("ml-0.5 mt-[0.22em] grid text-[15px] leading-[0.95]", wide(smallWide ? "sm:text-[18px]" : "sm:text-[24px]"))}>
                  <span>%</span>
                  <span className={cn("text-[12px] tracking-normal", wide(smallWide ? "sm:text-[14px]" : "sm:text-[18px]"))}>OFF</span>
                </span>
              </span>
            )}
          </>
        ) : (
          <span className={cn("line-clamp-4 shrink-0 font-extrabold", size.base, wide(cn("sm:break-words", size.wide)))}>{lead}</span>
        )}
        {b.cta && (
          <span
            className={cn(
              "mt-1.5 inline-flex h-6 shrink-0 items-center self-start rounded-[6px] bg-white px-2.5 text-[12px] font-bold",
              wide("sm:mt-2.5 sm:h-8 sm:px-3 sm:text-[13px]"),
            )}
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
