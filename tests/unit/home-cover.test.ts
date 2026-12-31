import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CoverArt } from "@/components/site/home/cover-art";
import { photoToBanner } from "@/components/site/home/photo-hero";
import { heroToBanner } from "@/components/site/promo-banner";
import { openStores } from "@/lib/open-stores";
import type { HeroSlide, PhotoTile } from "@/lib/queries/public";

const store = (name: string, over: object = {}) => ({ name, logoUrl: null as string | null, open: true, openLabel: "Aberto até 22:00", paused: false, ...over });
const closed = (name: string, openLabel: string, over: object = {}) => store(name, { open: false, openLabel, ...over });

describe("faixa das lojas abertas", () => {
  it("conta só quem recebe pedido agora, com quem tem logo na frente", () => {
    const s = openStores([store("A"), store("B", { logoUrl: "/b.webp" }), store("C", { paused: true }), closed("D", "Abre hoje às 18:00"), closed("E", "Horário não informado")], "Vila Nova");
    expect(s).toMatchObject({ open: 2, title: "2 lojas abertas", sub: "agora em Vila Nova" });
    expect(s!.faces.map((f) => f.name)).toEqual(["B", "A"]);
    expect(openStores([store("A")], "Vila Nova")!.title).toBe("1 loja aberta");
  });
  it("mostra no máximo 4 logos", () => {
    expect(openStores(["A", "B", "C", "D", "E", "F"].map((n) => store(n)), "Vila Nova")!.faces).toHaveLength(4);
  });
  it("com tudo fechado, diz quando a primeira abre", () => {
    const later = [closed("A", "Abre segunda às 08:00"), closed("B", "Abre amanhã às 09:00"), closed("C", "Abre hoje às 19:00"), closed("D", "Abre hoje às 18:30")];
    expect(openStores(later, "Vila Nova")).toMatchObject({ open: 0, title: "4 lojas em Vila Nova", sub: "A primeira abre hoje às 18:30" });
    expect(openStores(later.slice(0, 2), "Vila Nova")!.sub).toBe("A primeira abre amanhã às 09:00");
    expect(openStores([later[0]], "Vila Nova")).toMatchObject({ title: "1 loja em Vila Nova", sub: "Abre segunda às 08:00" });
    expect(openStores([closed("A", "Horário não informado"), closed("B", "Sem previsão para abrir")], "Vila Nova")!.sub).toBe("Veja quem atende na cidade");
  });
  it("com dias diferentes, vale o mais perto de hoje", () => {
    // hoje é sexta (5): segunda vem antes de quarta, e "sexta" é só na semana que vem
    const days = [closed("A", "Abre quarta às 08:00"), closed("B", "Abre segunda às 10:00"), closed("C", "Abre sexta às 07:00")];
    expect(openStores(days, "Vila Nova", 5)!.sub).toBe("A primeira abre segunda às 10:00");
  });
  it("cidade sem loja não tem faixa", () => {
    expect(openStores([], "Vila Nova")).toBeNull();
  });
});

const item = (over: Partial<PhotoTile> = {}, shop: object = {}): PhotoTile =>
  ({
    id: "p1", name: "Pastel de queijo", section: "Pastéis", tags: "", imageUrl: "/f/p1.webp", price: 1290, promoPrice: null, priceType: "FIXED", offPct: 0, orders: 0, featured: false, off: null,
    store: { id: "l1", slug: "banca", name: "Banca da Praça", logoUrl: null, brandColor: "#884400", open: true, openLabel: "Aberto até 22:00", paused: false, deliveryAvailable: true, deliveryTimeMin: null, deliveryTimeMax: null, category: { slug: "lanches", name: "Lanches", color: "#000", icon: "x" }, ...shop },
    ...over,
  }) as PhotoTile;
const art = (p: PhotoTile) => renderToStaticMarkup(createElement(CoverArt, { banner: photoToBanner(p) })).replace(/\u00a0/g, " ").replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

describe("foto do topo", () => {
  it("aberta: diz que está aberta, o produto, a loja e Pedir com o preço", () => {
    expect(art(item())).toBe("|Aberta agora|Pastel de queijo|BP|Banca da Praça|Pedir|R$ 12,90|");
  });
  it("fechada, pausada ou fora do horário do produto: não promete pedido agora", () => {
    expect(art(item({}, { open: false, openLabel: "Abre hoje às 18:00" }))).toContain("|Abre hoje, 18:00|");
    for (const p of [item({}, { open: false, openLabel: "Abre hoje às 18:00" }), item({}, { paused: true }), item({ off: "só no almoço" } as Partial<PhotoTile>)]) {
      expect(art(p)).toContain("|Ver|R$ 12,90|");
      expect(art(p)).not.toContain("Aberta agora");
    }
  });
  it("sem horário informado, não repete o nome da loja no selo", () => {
    expect(art(item({}, { open: false, openLabel: "Horário não informado" })).match(/Banca da Praça/g)).toHaveLength(1);
  });
  it("preço que varia vira A partir de; sob orçamento e grátis ficam numa linha", () => {
    expect(art(item({ priceType: "FROM" }))).toContain("|A partir de|R$ 12,90|");
    expect(art(item({ name: "Beijinho - meio cento" }))).toContain("|Pedir|R$ 12,90|meio cento|");
    expect(art(item({ priceType: "QUOTE", price: 0 }))).toContain("|Ver|Sob orçamento|");
  });
});

const slide = (over: Partial<HeroSlide> = {}): HeroSlide => ({
  id: "a1", title: "Combo da casa por R$ 24,90", subtitle: "Só esta semana", imageUrl: "/f/combo.webp", bgColor: "#2F80ED", ctaLabel: "Pedir agora", couponCode: "BEMVINDO10",
  store: { id: "l1", slug: "loja-da-ana", name: "Loja da Ana", logoUrl: null, brandColor: "#2F80ED", categoryName: "Lanches", categorySlug: "lanches", categoryIcon: "x" },
  ...over,
});
describe("anúncio no topo", () => {
  const html = (over?: Partial<HeroSlide>) => renderToStaticMarkup(createElement(CoverArt, { banner: heroToBanner(slide(over)) })).replace(/\u00a0/g, " ");
  it("diz Patrocinado e mantém tudo o que o lojista escreveu", () => {
    for (const t of ["Patrocinado", "Combo da casa por R$ 24,90", "Só esta semana", "Pedir agora", "BEMVINDO10", "Loja da Ana"]) expect(html()).toContain(t);
  });
  it("sem foto, a figura do ramo entra no lugar", () => {
    expect(html({ imageUrl: null })).toContain("categoria-lanches");
  });
});
