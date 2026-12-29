import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { COUPON_TEMPLATES } from "@/components/painel/coupon-utils";
import { heroToBanner, promoBg, PromoBannerArt, splitPromoTitle } from "@/components/site/promo-banner";
import { AD_SWATCHES, adTemplates } from "@/lib/ad-templates";
import { money } from "@/lib/format";
import type { HeroSlide } from "@/lib/queries/public";

/** como o cliente lê o banner, de cima para baixo */
const read = (title: string) => {
  const { lead, kicker, big } = splitPromoTitle(title);
  const number = !big ? null : big.kind === "pct" ? `${big.n}% OFF` : `R$ ${big.int}${big.cents ? `,${big.cents}` : ""}`;
  return [lead, kicker, number].filter(Boolean).join(" | ");
};

describe("título do banner pago: o número só cresce quando é a oferta", () => {
  it.each([
    ["Smash Duplo por R$ 24,90", "Smash Duplo | por apenas | R$ 24,90"],
    [`Bolo de pote por ${money(1400)}`, "Bolo de pote | por apenas | R$ 14,00"],
    ["Marmita por só R$ 18!", "Marmita | por apenas | R$ 18"],
    ["Rodízio por apenas R$ 49,90", "Rodízio | por apenas | R$ 49,90"],
    ["Pizza grande a partir de R$ 39,90", "Pizza grande | a partir de | R$ 39,90"],
    ["Pastel a R$ 5", "Pastel | por apenas | R$ 5"],
    ["Cesta básica R$ 169,90", "Cesta básica | R$ 169,90"],
    ["Smash Duplo - R$ 24,90", "Smash Duplo | R$ 24,90"],
    ["Leve 3 e pague R$ 30", "Leve 3 e pague | R$ 30"],
    // "isopor" termina em "por", mas não é "por R$ 12"
    ["Caixa de isopor R$ 12,00", "Caixa de isopor | R$ 12,00"],
    ["Gol 2015 por R$ 45000", "Gol 2015 | por apenas | R$ 45000"],
    ["Gol 2015 por R$ 45.000", "Gol 2015 | por apenas | R$ 45.000"],
    ["Casa por R$ 250.000", "Casa | por apenas | R$ 250.000"],
    ["Açaí 700ml com 15% OFF", "Açaí 700ml | com | 15% OFF"],
    ["2ª pizza com 30% OFF", "2ª pizza | com | 30% OFF"],
    ["Rodízio com 20% de desconto", "Rodízio | com | 20% OFF"],
    ["Smash Duplo 15% OFF", "Smash Duplo | 15% OFF"],
    ["Cupons com 100% OFF", "Cupons | com | 100% OFF"],
    ["Cupons de até 20% OFF", "Cupons | de até | 20% OFF"],
    // só a oferta: não há o que perder
    ["15% OFF", "15% OFF"],
    ["Por apenas R$ 10", "por apenas | R$ 10"],
  ])("%s", (title, shown) => expect(read(title)).toBe(shown));

  it.each([
    // o preço grande seria o de antes
    "Pizza de R$ 50 por R$ 39,90",
    // a condição sumiria
    "10% OFF na primeira compra",
    "2 pizzas por R$ 70 na quinta",
    "Combo família R$ 59,90 com refri",
    "Cupons de até 20% OFF em Mercados",
    "10% em todo o cardápio",
    // o valor é a condição, não o preço
    "Entrega grátis acima de R$ 30",
    "Entrega grátis a partir de R$ 50",
    "Entrega grátis no pedido mínimo de R$ 40",
    "15% OFF acima de R$ 50",
    "R$ 20 OFF acima de R$ 200",
    // desconto não é preço
    "R$ 5 OFF no seu próximo pedido",
    "R$ 5 de desconto",
    "Desconto de R$ 20",
    "100% artesanal",
    // número que não dá para ler inteiro
    "Refri por R$ 1.50",
    "Rende 12,5% OFF",
    // não cabe grande na coluna do texto
    "Terreno por R$ 1.250.000,00",
    "Troca de tela em 1 hora",
  ])("%s fica inteiro", (title) => expect(splitPromoTitle(title)).toEqual({ lead: title, kicker: null, big: null }));

  it("nenhum modelo pronto do painel perde palavra ou número", () => {
    const product = { id: "p", name: "Bolo de pote", price: 1400, promoPrice: 1100, imageUrl: null, priceType: "FIXED" };
    const titles = adTemplates(
      { name: "Doceria da Ana", tagline: "" },
      [product, { ...product, priceType: "FROM", promoPrice: null }, { ...product, priceType: "QUOTE", price: 0 }],
      COUPON_TEMPLATES.map((t, i) => ({ id: String(i), code: "X", title: t.coupon.title })),
    ).map((t) => t.title);
    expect(titles.length).toBeGreaterThan(COUPON_TEMPLATES.length);
    const words = (s: string) => s.replace(/[|!]/g, " ").replace("por apenas", "por").split(/\s+/).filter(Boolean).join(" ");
    for (const t of titles) expect(words(read(t))).toBe(words(t));
  });
});

const slide = (over: Partial<HeroSlide> = {}): HeroSlide => ({
  id: "p1",
  title: "Smash Duplo por R$ 24,90",
  subtitle: "Só esta semana",
  imageUrl: null,
  bgColor: "#2F80ED",
  ctaLabel: "Pegar cupom",
  couponCode: "BEMVINDO10",
  store: { id: "l1", slug: "loja", name: "Loja da Ana", logoUrl: null, brandColor: "#2F80ED", categoryName: "Lanches", categorySlug: "lanches", categoryIcon: "x" },
  ...over,
});
const shown = (s: HeroSlide) =>
  renderToStaticMarkup(createElement(PromoBannerArt, { banner: heroToBanner(s), sponsored: true, tall: true }))
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");

describe("banner pago: o cliente vê o que o lojista montou", () => {
  it("o código do cupom aparece no banner, com ou sem foto", () => {
    expect(heroToBanner(slide()).couponCode).toBe("BEMVINDO10");
    expect(shown(slide())).toContain("BEMVINDO10");
    expect(shown(slide({ imageUrl: "/foto.webp" }))).toContain("BEMVINDO10");
    expect(shown(slide({ couponCode: null }))).not.toMatch(/cupom [A-Z]/);
  });
});

describe("banner na tela larga: o texto branco nunca fica em cima do prato branco", () => {
  const html = (over: Partial<HeroSlide>, tall: boolean) => renderToStaticMarkup(createElement(PromoBannerArt, { banner: heroToBanner(slide(over)), sponsored: true, tall }));
  const pct = (s: string, re: RegExp) => Number(re.exec(s)?.[1]);

  it.each([true, false])("prato e texto cabem lado a lado (cartão alto: %s)", (tall) => {
    const s = html({ title: "Pastel de carne com 15% na primeira compra" }, tall);
    const plate = pct(s, /sm:\[--prato:min\((\d+)%/) + pct(s, /sm:right-\[(\d+)%\]/);
    expect(plate + pct(s, /sm:max-w-\[(\d+)%\]/)).toBeLessThanOrEqual(100);
  });

  it("palavra comprida diminui a letra em vez de sair da coluna", () => {
    expect(html({ title: "Pastel" }, true)).toContain("sm:text-[30px]");
    expect(html({ title: "Hambúrguer" }, true)).toContain("sm:text-[24px]");
    expect(html({ title: "Supermercadinho" }, true)).toContain("sm:text-[20px]");
    expect(html({ title: "Supermercadinho por R$ 5" }, true)).toContain("sm:text-[19px]");
  });
});

describe("cartão baixo da categoria no celular: o texto não encosta nas bordas", () => {
  const subtitle = "Só esta semana na loja da Ana";
  const sub = (title: string, tall = false) =>
    [...renderToStaticMarkup(createElement(PromoBannerArt, { banner: heroToBanner(slide({ title, subtitle })), sponsored: true, tall })).matchAll(/class="([^"]*)">([^<]*)</g)].find((m) => m[2] === subtitle)![1].split(" ");

  it("com a linha 'por apenas' o subtítulo fica em uma linha, e em duas na tela larga", () => {
    expect(sub("Smash Duplo por R$ 24,90")).toEqual(expect.arrayContaining(["line-clamp-1", "sm:line-clamp-2"]));
  });
  it("nome comprido com a linha 'por apenas': o número diminui no celular e continua grande na tela larga", () => {
    const art = (title: string, tall = false) => renderToStaticMarkup(createElement(PromoBannerArt, { banner: heroToBanner(slide({ title, subtitle })), sponsored: true, tall }));
    for (const offer of ["por R$ 24,90", "com 15% OFF"]) {
      expect(art(`Hambúrguer artesanal duplo ${offer}`)).toContain("text-[27px] sm:text-[44px]");
      expect(art(`Smash Duplo ${offer}`)).toContain("text-[36px] sm:text-[60px]");
      expect(art(`Hambúrguer artesanal duplo ${offer}`, true)).toContain("text-[36px]");
    }
  });
  it("onde cabem duas linhas, elas continuam", () => {
    expect(sub("Smash Duplo R$ 24,90")).toContain("line-clamp-2");
    expect(sub("Smash Duplo por R$ 24,90", true)).toContain("line-clamp-2");
  });
});

describe("cores oferecidas para o banner", () => {
  const hue = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    const h = d === 0 ? NaN : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return h * 60;
  };

  it.each(AD_SWATCHES)("%s continua a mesma cor no ar (só mais escura, para o texto branco)", (hex) => {
    const live = Number(/^hsl\((\d+) /.exec(promoBg(hex))?.[1]);
    expect(Math.abs(live - hue(hex))).toBeLessThanOrEqual(1);
  });
});
