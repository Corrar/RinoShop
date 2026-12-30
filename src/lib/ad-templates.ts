/** Modelos prontos para o anúncio do destaque: o lojista toca e o anúncio se monta. */

import { money } from "@/lib/format";
import { isMonthly, listPrice, monthlyText, priceUnit } from "@/lib/list-price";
import { priceText, promoOf } from "@/lib/price-type";

export type TemplateProduct = {
  id: string;
  name: string;
  price: number;
  promoPrice: number | null;
  imageUrl: string | null;
  priceType: string;
  /** opções e medida como vêm do banco: o preço pode ser do tamanho, da quantidade ou do kg (listPrice) */
  options?: unknown;
  measure?: unknown;
  /** vem mais de um: o tamanho de cada um soma */
  build?: unknown;
  comboItems?: unknown;
  course?: unknown;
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

/** só o banner do topo do Início tem texto, foto, cor, botão e cupom; nos outros lugares o cliente vê o cartão normal da loja */
export const adHasArt = (type: string | undefined) => type === "HOME_HERO";

/** cores prontas para o fundo do banner: só as que o promoBg não troca (amarelo vira laranja; preto e cinza, vermelho) */
export const AD_SWATCHES = ["#EA1D2C", "#FF5A1F", "#50A773", "#2F80ED", "#8C3FE6", "#E0457B"];

const TITLE_MAX = 40;
const SUB_MAX = 70;
const MAX_PRODUCTS = 6;

const cut = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);
const about = (store: { tagline: string }) => cut(store.tagline.trim() || "Peça pelo app do Vitraa", SUB_MAX);
/** primeira opção que cabe; se nenhuma couber, corta a última */
const fit = (n: number, ...opts: string[]) => opts.find((o) => o.length <= n) ?? cut(opts[opts.length - 1], n);

function productTemplate(store: { tagline: string }, product: TemplateProduct): AdTemplate {
  const p = { ...product, ...listPrice(product) };
  const per = priceUnit(p);
  const promo = p.promoPrice != null && p.promoPrice < p.price ? p.promoPrice : null;
  const now = promo ?? p.price;
  const quote = p.priceType === "QUOTE";
  // curso: "R$ 250/mês" inteiro ou só o nome. O valor sozinho pareceria o do curso todo
  if (isMonthly(p)) return { id: `p:${p.id}`, kind: "product", label: p.name, title: fit(TITLE_MAX, ...(p.price > 0 ? [`${p.name} por ${monthlyText(p.price)}`] : []), p.name), subtitle: about(store), ctaLabel: "Ver loja", couponId: null, imageUrl: p.imageUrl };
  const text = priceText(p);
  const priced = quote ? p.name : p.priceType === "FROM" ? `${p.name} ${text}` : now === 0 ? `${p.name} grátis` : p.pack?.startsWith("por ") || p.max ? `${p.name} ${text}` : `${p.name} por ${text}`;
  // sem lugar para "o meio cento", o preço ainda é verdade; "R$ 60,00" sem "o kg" pareceria o do item inteiro
  const short = p.pack ? `${p.name} ${p.priceType === "FROM" ? "a partir de" : "por"} ${money(now)}` : p.name;
  return {
    id: `p:${p.id}`,
    kind: "product",
    label: p.name,
    title: fit(TITLE_MAX, priced, short, p.name),
    subtitle: promo && promoOf(p)?.pct === null ? fit(SUB_MAX, `Em promoção: antes ${promoOf(p)!.was}${per ? ` ${per}` : ""}`, "Em promoção") : promo ? `De ${money(p.price)} por ${money(promo)}${per ? ` ${per}` : ""}` : about(store),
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
    .map((p, i) => ({ p, i, score: (p.priceType !== "QUOTE" && p.promoPrice != null && p.promoPrice < p.price ? 2 : 0) + (p.imageUrl ? 1 : 0) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, MAX_PRODUCTS)
    .map(({ p }) => productTemplate(store, p));

  const fromCoupons = coupons.map<AdTemplate>((c) => ({
    id: `c:${c.id}`,
    kind: "coupon",
    label: `Cupom ${c.code}`,
    title: c.title.trim().length >= 3 ? cut(c.title.trim(), TITLE_MAX) : `Cupom ${c.code}`,
    // sem o código escrito: ele vem do cupom ligado e some do anúncio quando o cupom deixa de valer
    subtitle: about(store),
    ctaLabel: "Pegar cupom",
    couponId: c.id,
    imageUrl: null,
  }));

  const texts: AdTemplate[] = [
    {
      id: "t:novidade",
      kind: "text",
      label: "Novidade",
      title: fit(TITLE_MAX, `${store.name} tem novidade`, "Novidade na loja"),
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
