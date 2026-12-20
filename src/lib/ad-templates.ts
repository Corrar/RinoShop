/** Modelos prontos para o anúncio do destaque: o lojista toca e o anúncio se monta. */

import { money } from "@/lib/format";

export type TemplateProduct = {
  id: string;
  name: string;
  price: number;
  promoPrice: number | null;
  imageUrl: string | null;
  priceType: string;
};
export type TemplateCoupon = { id: string; code: string; title: string };

export type AdTemplate = {
  id: string;
  kind: "product" | "coupon" | "text";
  label: string;
  title: string;
  subtitle: string;
  ctaLabel: string;
  couponId: string | null;
  imageUrl: string | null;
};

const TITLE_MAX = 40;
const SUB_MAX = 70;
const MAX_PRODUCTS = 6;

const cut = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);
/** primeira opção que cabe; se nenhuma couber, corta a última */
const fit = (n: number, ...opts: string[]) => opts.find((o) => o.length <= n) ?? cut(opts[opts.length - 1], n);

function productTemplate(store: { tagline: string }, p: TemplateProduct): AdTemplate {
  const promo = p.promoPrice != null && p.promoPrice < p.price ? p.promoPrice : null;
  const now = promo ?? p.price;
  const quote = p.priceType === "QUOTE";
  const priced = quote ? p.name : p.priceType === "FROM" ? `${p.name} a partir de ${money(now)}` : `${p.name} por ${money(now)}`;
  return {
    id: `p:${p.id}`,
    kind: "product",
    label: p.name,
    title: fit(TITLE_MAX, priced, p.name),
    subtitle: promo ? `De ${money(p.price)} por ${money(promo)}` : cut(store.tagline.trim() || "Peça pelo app do Vitraa", SUB_MAX),
    ctaLabel: quote ? "Ver loja" : "Pedir agora",
    couponId: null,
    imageUrl: p.imageUrl,
  };
}

export function adTemplates(
  store: { name: string; tagline: string },
  products: TemplateProduct[],
  coupons: TemplateCoupon[],
): AdTemplate[] {
  // em promoção rende o melhor anúncio; com foto, melhor que sem
  const picks = products
    .map((p, i) => ({ p, i, score: (p.promoPrice != null && p.promoPrice < p.price ? 2 : 0) + (p.imageUrl ? 1 : 0) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, MAX_PRODUCTS)
    .map(({ p }) => productTemplate(store, p));

  const fromCoupons = coupons.map<AdTemplate>((c) => ({
    id: `c:${c.id}`,
    kind: "coupon",
    label: `Cupom ${c.code}`,
    title: c.title.trim().length >= 3 ? cut(c.title.trim(), TITLE_MAX) : `Cupom ${c.code}`,
    subtitle: cut(`Use o código ${c.code} no app`, SUB_MAX),
    ctaLabel: "Pegar cupom",
    couponId: c.id,
    imageUrl: null,
  }));

  const texts: AdTemplate[] = [
    {
      id: "t:novidade",
      kind: "text",
      label: "Novidade",
      title: fit(TITLE_MAX, `Novidade na ${store.name}`, "Novidade na loja"),
      subtitle: "Venha conhecer o que acabou de chegar",
      ctaLabel: "Ver loja",
      couponId: null,
      imageUrl: null,
    },
    {
      id: "t:semana",
      kind: "text",
      label: "Promoção da semana",
      title: "Promoção da semana",
      subtitle: "Ofertas por tempo limitado. Aproveite!",
      ctaLabel: "Ver ofertas",
      couponId: null,
      imageUrl: null,
    },
  ];

  return [...picks, ...fromCoupons, ...texts];
}
