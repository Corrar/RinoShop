/** As outras fotos da peça: a regra ao salvar, a foto de cada cor, a troca da principal e as telas da ficha e do cadastro. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { chargeTrade } from "@/lib/charge-mode";
import { cleanPhotos, makeMain, photoOfColor, photoToShow, savedPhotos } from "@/lib/piece-photos";
import { menuPhotos } from "@/lib/store-menu";
import type { MenuProduct } from "@/components/site/store/types";

const { ctx } = vi.hoisted(() => ({ ctx: {} as Record<string, unknown> }));
vi.mock("@/components/site/cart/cart-context", () => ({ useStorePage: () => ctx }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/painel/produtos/x1", useSearchParams: () => new URLSearchParams() }));

const { SheetHero } = await import("@/components/site/store/sheet-top");
const { ProductForm } = await import("@/components/painel/product-form");

const url = (n: number) => `/api/uploads/00000000-0000-4000-8000-00000000000${n}.webp`;
const [A, B, C, D] = [1, 2, 3, 4].map(url);

describe("regras", () => {
  it("só imagem nossa, sem repetir a principal, até 5", () => {
    expect(cleanPhotos([{ url: A }, { url: B, c: "az" }, { url: B }, { url: "https://outro.site/x.jpg" }, null, "x"], A)).toEqual([{ url: B, c: "az" }]);
    expect(cleanPhotos([1, 2, 3, 4, 5, 6, 7].map((n) => ({ url: url(n) })))).toHaveLength(5);
    expect(cleanPhotos("lixo")).toEqual([]);
  });
  it("a cor leva à primeira foto dela; à principal, só quando é a única cor sem foto", () => {
    const list = [{ url: B }, { url: C, c: "az" }, { url: D, c: "az" }];
    expect(photoOfColor(list, "az", ["pr", "az"])).toBe(2);
    expect(photoOfColor(list, "pr", ["pr", "az"])).toBe(0);
  });
  it("não se sabe a foto da cor: a fila fica onde está", () => {
    // foto posta à mão, sem cor: a verde pode ser ela ou a principal
    expect(photoOfColor([{ url: B }, { url: C }], "vd", ["pr", "vd"])).toBeNull();
    expect(photoOfColor([{ url: B, c: "az" }, { url: C }], "vd", ["pr", "az", "vd"])).toBeNull();
    // uma cor só: todas as fotos são dela
    expect(photoOfColor([{ url: B }], "pr", ["pr"])).toBeNull();
    // cor que a peça não tem mais não conta
    expect(photoOfColor([{ url: B, c: "velha" }], "pr", ["pr", "az"])).toBeNull();
    expect(photoOfColor([{ url: B, c: "az" }], "velha", ["pr", "az"])).toBeNull();
  });
  it("usar como principal: as duas trocam de lugar; sem principal, a foto só sai da fila", () => {
    expect(makeMain([{ url: B }, { url: C }], B, A)).toEqual([{ url: A }, { url: C }]);
    expect(makeMain([{ url: B }, { url: C }], B, "")).toEqual([{ url: C }]);
  });
  it("a antiga principal leva a cor dela, e desfazer a troca volta ao que era", () => {
    const colors = ["pr", "br"];
    const first = [{ url: B }, { url: C, c: "br" }];
    const swapped = makeMain(first, C, A, colors);
    expect(swapped).toEqual([{ url: B }, { url: A, c: "pr" }]);
    expect(photoOfColor(swapped, "pr", colors)).toBe(2);
    expect(photoOfColor(swapped, "br", colors)).toBe(0);
    expect(makeMain(swapped, A, C, colors)).toEqual(first);
  });
  it("mais de uma cor pode ser a da antiga principal: fica sem cor, e a ficha não chuta", () => {
    const colors = ["pr", "br", "vd"];
    const swapped = makeMain([{ url: B, c: "br" }, { url: C }], B, A, colors);
    expect(swapped).toEqual([{ url: A }, { url: C }]);
    for (const c of colors) expect(photoOfColor(swapped, c, colors)).toBeNull();
  });
  it("escolheu uma cor sem foto conhecida: a foto de outra cor sai da frente; a que ninguém ligou a uma cor fica", () => {
    const [photos, colors] = [[{ url: B, c: "br" }, { url: C }], ["pr", "br", "az"]];
    expect(photoToShow(photos, "az", colors, 1)).toBe(0);
    expect(photoToShow(photos, "pr", colors, 1)).toBe(0);
    expect(photoToShow(photos, "az", colors, 2)).toBeNull();
    expect(photoToShow(photos, "az", colors, 0)).toBeNull();
    expect(photoToShow(photos, "br", colors, 2)).toBe(1);
  });
  it("a nova principal responde pela cor dela, mesmo com outra foto da mesma cor na fila", () => {
    const colors = ["pr", "br"];
    const swapped = makeMain([{ url: B, c: "br" }, { url: C, c: "br" }], B, A, colors);
    expect(photoOfColor(swapped, "br", colors)).toBe(0);
    expect(photoOfColor(swapped, "pr", colors)).toBe(1);
    // com outra cor sem foto não dá para saber da principal: a outra foto continua ligada
    expect(makeMain([{ url: B, c: "br" }, { url: C, c: "br" }], B, A, [...colors, "vd"])).toEqual([{ url: A }, { url: C, c: "br" }]);
  });
  it("a loja manda as fotos na roupa e no serviço, e só quando há", () => {
    expect(menuPhotos("fashion", { imageUrl: A, photos: [{ url: B }] })).toEqual({ photos: [{ url: B }] });
    expect(menuPhotos("fashion", { imageUrl: A, photos: [] })).toEqual({});
    expect(menuPhotos("fashion", { imageUrl: null, photos: [{ url: B }] })).toEqual({});
    expect(menuPhotos("service", { imageUrl: A, photos: [{ url: B }, { url: C }] })).toEqual({ photos: [{ url: B }, { url: C }] });
    expect(menuPhotos("service", { imageUrl: null, photos: [{ url: B }] })).toEqual({});
    expect(menuPhotos("retail", { imageUrl: A, photos: [{ url: B }] })).toEqual({});
    expect(menuPhotos("food", { imageUrl: A, photos: [{ url: B }] })).toEqual({});
  });
});

describe("ao salvar", () => {
  const now = [{ url: B, c: "az" }];
  it("sem o campo na tela, fica o que está no banco", () => {
    expect(savedPhotos({ sent: undefined, opened: undefined, now, main: A })).toEqual({ main: A, photos: now });
  });
  it("grava o que veio, sem a principal no meio", () => {
    expect(savedPhotos({ sent: [{ url: A }, { url: C }], opened: now, now, main: A })).toEqual({ main: A, photos: [{ url: C }] });
    expect(savedPhotos({ sent: [], opened: now, now, main: A })).toEqual({ main: A, photos: [] });
  });
  it("não mexeu nas fotos: vale o que outro aparelho pôs; mexeram os dois: não salva por cima", () => {
    const later = [...now, { url: C }];
    expect(savedPhotos({ sent: now, opened: now, now: later, main: A })).toEqual({ main: A, photos: later });
    expect(savedPhotos({ sent: [{ url: D }], opened: now, now: later, main: A })).toBeNull();
    // tocou em Salvar de novo sem saber que já tinha salvo
    expect(savedPhotos({ sent: later, opened: now, now: later, main: A })).toEqual({ main: A, photos: later });
  });
  it("tirou a principal: a próxima assume", () => {
    expect(savedPhotos({ sent: [{ url: B }, { url: C }], opened: now, now, main: null })).toEqual({ main: B, photos: [{ url: C }] });
    expect(savedPhotos({ sent: undefined, opened: undefined, now: [], main: null })).toEqual({ main: null, photos: [] });
  });
  it("tirou a principal de uma peça com cores: a cor que saiu não leva à foto da que assumiu", () => {
    const sent = [{ url: B, c: "branco" }, { url: C, c: "branco" }];
    const r = savedPhotos({ sent, opened: sent, now: sent, main: null })!;
    expect(r).toEqual({ main: B, photos: [{ url: C }] });
    expect(photoOfColor(r.photos, "preto", ["preto", "branco"])).toBeNull();
  });
});

describe("ficha", () => {
  const hero = (p: Partial<MenuProduct>) => {
    Object.assign(ctx, {
      store: { name: "Loja da Praça", kind: "fashion", ratingAvg: null, ratingCount: 0, brandColor: "#c8371f", logoUrl: null, deliveryZones: [], deliveryAvailable: true, pickupAvailable: true },
      closeProduct: vi.fn(), mode: "DELIVERY", neighborhood: "", deliveryServed: true, quoteFee: null, feeRange: { min: null, max: null },
    });
    return renderToStaticMarkup(createElement(SheetHero, { product: { name: "Vestido floral", imageUrl: A, emoji: "👗", ...p } as MenuProduct, artRef: { current: null }, pillRef: { current: null } }));
  };
  it("uma foto só: igual a sempre, sem carrossel", () => {
    const html = hero({});
    expect(html).toBe(hero({ photos: [] }));
    for (const x of ["snap-x", "Foto 1 de", "Próxima foto"]) expect(html).not.toContain(x);
    expect(html).toContain("absolute bottom-4 left-4 max-w-[calc(100%-32px)]");
  });
  it("com mais fotos: a principal primeiro, cada uma com o seu número, e só a primeira carrega na hora", () => {
    const html = hero({ photos: [{ url: B }, { url: C, c: "az" }] });
    for (const n of [1, 2, 3]) expect(html).toContain(`aria-label="Foto ${n} de 3"`);
    const real = [...html.matchAll(/<img[^>]*alt="Vestido floral"[^>]*>/g)].map((m) => m[0]);
    expect(real).toHaveLength(3);
    expect(real[0]).toContain("000000000001");
    expect(real[0]).not.toContain('loading="lazy"');
    expect(real.slice(1).every((x) => x.includes('loading="lazy"'))).toBe(true);
    expect(html).toContain('aria-label="Fotos de Vestido floral"');
    expect(html).toMatch(/tabindex="0"/i);
    expect(html).toContain('aria-label="Foto anterior"');
    expect(html).toContain("motion-reduce:transition-none");
  });
  it("sem a principal não há carrossel", () => {
    expect(hero({ imageUrl: null, photos: [{ url: B }] })).toBe(hero({ imageUrl: null }));
  });
});

describe("cadastro", () => {
  const slugs = { fashion: "moda", retail: "presentes", service: "beleza" };
  const form = (kind: "fashion" | "retail" | "service", p: Record<string, unknown>) =>
    renderToStaticMarkup(
      createElement(ProductForm, {
        product: { id: "x1", name: "Vestido", description: "", price: 9900, promoPrice: null, imageUrl: A, section: "Vestidos", tags: "", available: true, stock: null, leadTimeDays: null, featured: false, requiresPrescription: false, sortOrder: 0, options: [], ...p },
        sections: ["Vestidos"], category: { slug: slugs[kind], icon: "" }, kind, trade: chargeTrade({ categorySlug: slugs[kind], offersServices: false }), action: async () => null,
      }),
    );
  const sent = (html: string, name: string) => JSON.parse(new RegExp(`name="${name}" value="([^"]*)"`).exec(html)![1].replaceAll("&quot;", '"'));
  it("a fila manda as fotos e as de quando a tela abriu", () => {
    const html = form("fashion", { photos: [{ url: B, c: "az" }, { url: C }] });
    expect(sent(html, "photos")).toEqual([{ url: B, c: "az" }, { url: C }]);
    expect(sent(html, "photosBefore")).toEqual([{ url: B, c: "az" }, { url: C }]);
    expect(html).toContain('aria-label="Outra foto 2"');
    expect(html).toContain('aria-label="Pôr outra foto"');
  });
  it("sem foto principal, nem a fila aparece; cheia, não oferece mais", () => {
    expect(form("fashion", { imageUrl: null })).not.toContain("Pôr outra foto");
    expect(form("fashion", { photos: [2, 3, 4, 5, 6].map((n) => ({ url: url(n) })) })).not.toContain("Pôr outra foto");
  });
  it("serviço: a mesma fila, com o convite na fala dele", () => {
    const html = form("service", { name: "Design de sobrancelha", photos: [{ url: B }, { url: C }] });
    expect(sent(html, "photos")).toEqual([{ url: B }, { url: C }]);
    expect(html).toContain('aria-label="Outra foto 2"');
    const none = form("service", { name: "Design de sobrancelha" });
    expect(none).toContain("Pôr outra foto");
    expect(none).toContain("Mais fotos: o resultado, um detalhe");
    expect(none).not.toContain("costas");
  });
  it("outra loja: nada muda", () => {
    const html = form("retail", { photos: [{ url: B }] });
    expect(html).toBe(form("retail", {}));
    expect(html).not.toContain('name="photos"');
  });
});
