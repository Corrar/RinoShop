import { cutText } from "./cut-text";
import { parseHours } from "./hours";
import { isMonthly, listPrice } from "./list-price";
import type { MeasureUnit } from "./measure";
import type { ShownPrice } from "./price-type";
import { onlyDigits } from "./utils";
import { storeSocialLinks } from "@/lib/socials";
import { FOOD_CATEGORIES } from "./verticals";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

type SeoProduct = {
  id: string;
  name: string;
  description: string;
  price: number;
  promoPrice: number | null;
  /** FIXED | FROM | QUOTE (sob orçamento não tem preço para anunciar) */
  priceType?: string | null;
  /** tamanho, sabor… como está no banco */
  options?: unknown;
  /** combo em que o cliente monta cada um, como está no banco (muda o menor preço) */
  build?: unknown;
  comboItems?: unknown;
  /** por kg ou medida, como está no banco */
  measure?: unknown;
  /** curso com mensalidade, como está no banco */
  course?: unknown;
  imageUrl: string | null;
  section: string;
  requiresPrescription: boolean;
};

export type SeoStore = {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  logoUrl: string | null;
  coverUrl: string | null;
  phone: string | null;
  whatsapp: string | null;
  address: string;
  neighborhood: string;
  city: string;
  state: string;
  openingHours: string;
  priceLevel: number;
  ratingAvg: number;
  ratingCount: number;
  latitude: number | null;
  longitude: number | null;
  instagram?: string | null;
  facebook?: string | null;
  tiktok?: string | null;
  youtube?: string | null;
  website?: string | null;
  category: { slug: string; name: string };
  /** garagem: revenda de veículos */
  sellsVehicles?: boolean;
  products: SeoProduct[];
};

const abs = (base: string, url: string | null) => (!url ? undefined : url.startsWith("http") ? url : `${base}${url}`);
const reais = (cents: number) => (cents / 100).toFixed(2);

/** De quanto é o preço, nos códigos que o schema.org pede (UN/CEFACT): 1 kg, 100 gramas, 1 hora… */
const UNIT_REF: Record<MeasureUnit, { value: number; unitCode: string }> = {
  kg: { value: 1, unitCode: "KGM" },
  "100g": { value: 100, unitCode: "GRM" },
  l: { value: 1, unitCode: "LTR" },
  m: { value: 1, unitCode: "MTR" },
  m2: { value: 1, unitCode: "MTK" },
  hora: { value: 1, unitCode: "HUR" },
  diaria: { value: 1, unitCode: "DAY" },
};

/** Preço da oferta. "a partir de" e por kg não vão em `price`, que o Google leria como o valor do item. */
function offerPrice(shown: ShownPrice) {
  const price = shown.promoPrice != null && shown.promoPrice < shown.price ? shown.promoPrice : shown.price;
  const from = shown.priceType === "FROM";
  const max = !from && shown.max != null && shown.max > price ? shown.max : null;
  if (isMonthly(shown)) {
    if (!shown.price) return {};
    return { priceSpecification: { "@type": "UnitPriceSpecification", price: reais(price), priceCurrency: "BRL", referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitCode: "MON" } } };
  }
  if (!shown.unit && !from) return { price: reais(price) };
  return {
    priceSpecification: {
      "@type": shown.unit ? "UnitPriceSpecification" : "PriceSpecification",
      ...(from || max ? { minPrice: reais(price) } : { price: reais(price) }),
      ...(max ? { maxPrice: reais(max) } : {}),
      priceCurrency: "BRL",
      ...(shown.unit ? { referenceQuantity: { "@type": "QuantitativeValue", ...UNIT_REF[shown.unit] } } : {}),
    },
  };
}

/**
 * Dados estruturados (schema.org) da loja: Restaurant/Pharmacy/Store com endereço,
 * horários, nota e cardápio (Menu → MenuSection → MenuItem → Offer).
 * Remédio de receita fica fora (regra da Anvisa sobre propaganda).
 */
export function storeJsonLd(store: SeoStore, base: string) {
  const url = `${base}/loja/${store.slug}`;
  const food = FOOD_CATEGORIES.has(store.category.slug);
  const type = food ? "Restaurant" : store.category.slug === "farmacias" ? "Pharmacy" : store.sellsVehicles ? "AutoDealer" : "Store";
  const phone = onlyDigits(store.whatsapp || store.phone);
  const sameAs = [...storeSocialLinks(store).map((l) => l.href), ...(store.website ? [store.website] : [])];

  const hours = parseHours(store.openingHours);
  const openingHoursSpecification = Object.entries(hours).flatMap(([d, slots]) =>
    // horas iguais = 24 horas: escritas assim, o Google leria "fechada"
    (slots ?? []).map(([opens, closes]) => (opens === closes ? ["00:00", "23:59"] : [opens, closes])).map(([opens, closes]) => ({
      "@type": "OpeningHoursSpecification",
      dayOfWeek: DAYS[Number(d)],
      opens,
      closes,
    })),
  );

  const sections = new Map<string, SeoProduct[]>();
  for (const p of store.products) {
    if (p.requiresPrescription) continue;
    const list = sections.get(p.section) ?? [];
    list.push(p);
    sections.set(p.section, list);
  }
  const menuItem = (p: SeoProduct) => {
    const shown = listPrice(p);
    return {
      "@type": food ? "MenuItem" : p.course != null ? "Course" : "Product",
      name: p.name,
      ...(p.course != null ? { provider: { "@type": "Organization", name: store.name, url } } : {}),
      ...(p.description ? { description: cutText(p.description, 300) } : {}),
      ...(p.imageUrl ? { image: abs(base, p.imageUrl) } : {}),
      // sob orçamento: sem preço para anunciar (R$ 0 pareceria grátis)
      ...(shown.priceType === "QUOTE"
        ? {}
        : {
            offers: {
              "@type": "Offer",
              ...offerPrice(shown),
              priceCurrency: "BRL",
              availability: "https://schema.org/InStock",
              url: `${url}?produto=${p.id}`,
            },
          }),
    };
  };

  const catalog = food
    ? {
        hasMenu: {
          "@type": "Menu",
          name: "Cardápio",
          url,
          hasMenuSection: [...sections].slice(0, 30).map(([name, items]) => ({
            "@type": "MenuSection",
            name,
            hasMenuItem: items.slice(0, 60).map(menuItem),
          })),
        },
        servesCuisine: store.category.name,
      }
    : {
        hasOfferCatalog: {
          "@type": "OfferCatalog",
          name: "Catálogo",
          itemListElement: [...sections].slice(0, 30).map(([name, items]) => ({
            "@type": "OfferCatalog",
            name,
            itemListElement: items.slice(0, 60).map((p) => {
              const { offers, ...product } = menuItem(p);
              // sob orçamento: Offer sem preço, só com o serviço dentro
              return { ...(offers ?? { "@type": "Offer", url: `${url}?produto=${p.id}` }), itemOffered: product };
            }),
          })),
        },
      };

  return {
    "@context": "https://schema.org",
    "@type": type,
    "@id": `${url}#loja`,
    name: store.name,
    url,
    description: cutText(store.tagline || store.description || `${store.category.name} em ${store.city}`, 300),
    ...(abs(base, store.coverUrl || store.logoUrl) ? { image: abs(base, store.coverUrl || store.logoUrl) } : {}),
    ...(store.logoUrl ? { logo: abs(base, store.logoUrl) } : {}),
    ...(phone ? { telephone: `+55${phone}` } : {}),
    priceRange: "$".repeat(Math.min(4, Math.max(1, store.priceLevel))),
    // perfis da própria loja (redes e site): o Google liga tudo à mesma empresa
    ...(sameAs.length ? { sameAs } : {}),
    address: {
      "@type": "PostalAddress",
      ...(store.address ? { streetAddress: store.address } : {}),
      addressLocality: store.city,
      addressRegion: store.state,
      addressCountry: "BR",
    },
    ...(store.latitude != null && store.longitude != null
      ? { geo: { "@type": "GeoCoordinates", latitude: store.latitude, longitude: store.longitude } }
      : {}),
    ...(openingHoursSpecification.length ? { openingHoursSpecification } : {}),
    ...(store.ratingCount > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: store.ratingAvg.toFixed(1),
            reviewCount: store.ratingCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    ...catalog,
  };
}

/** JSON para <script type="application/ld+json">: sem "<" cru (não fecha a tag) */
export const jsonLdText = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
