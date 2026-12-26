import { describe, expect, it } from "vitest";
import { KIT_PIECES, cardShareText, cardUrl, fitFont, isKitPiece, kitCardCopy, kitCopy, kitDisplayUrl, kitFilename, kitShareText, kitUrl, reviewUrl, whatsappShareUrl } from "@/lib/promo-kit";
import { EVENT_SOURCES, EVENT_SOURCE_LABEL } from "@/lib/constants";
import { parseSource } from "@/lib/queries/public";

describe("link do kit", () => {
  it("leva a origem QR para o painel saber de onde veio a visita", () => {
    expect(kitUrl("https://vitraa.com.br", "lava-rapido")).toBe("https://vitraa.com.br/loja/lava-rapido?from=qr");
    expect(kitUrl("https://vitraa.com.br/", "lava-rapido")).toBe("https://vitraa.com.br/loja/lava-rapido?from=qr");
    expect(parseSource("qr")).toBe("QR");
    expect(EVENT_SOURCES).toContain("QR");
    expect(EVENT_SOURCE_LABEL.QR).toBe("Cartaz e QR code");
  });
  it("endereço curto para ler no cartaz, sem https nem parâmetros", () => {
    expect(kitDisplayUrl("https://vitraa.com.br", "lava-rapido")).toBe("vitraa.com.br/loja/lava-rapido");
    expect(kitDisplayUrl("http://localhost:3000/", "x")).toBe("localhost:3000/loja/x");
  });
  it("slug estranho não quebra o endereço", () => {
    expect(kitUrl("https://vitraa.com.br", "a b/../c")).toBe("https://vitraa.com.br/loja/a%20b%2F..%2Fc?from=qr");
  });
});

describe("textos por tipo de loja", () => {
  it("comida e varejo pedem; serviço agenda", () => {
    expect(kitCopy("food").title).toBe("Peça pelo celular");
    expect(kitCopy("retail").title).toBe("Peça pelo celular");
    expect(kitCopy("service").title).toBe("Agende pelo celular");
    for (const k of ["food", "fashion", "service", "retail"] as const) {
      expect(kitCopy(k).steps).toHaveLength(3);
      expect(kitCopy(k).subtitle.length).toBeGreaterThan(10);
    }
  });
  it("texto de compartilhar tem a loja e o link", () => {
    const t = kitShareText("Lava Rápido", "service", "https://vitraa.com.br/loja/lava-rapido?from=qr");
    expect(t).toContain("Lava Rápido");
    expect(t).toContain("https://vitraa.com.br/loja/lava-rapido?from=qr");
    expect(t).toMatch(/agend/i);
    expect(kitShareText("Burguer", "food", "u")).toMatch(/pe[çd]/i);
  });
  it("loja sob consulta sem produtos: nada de pedido, catálogo ou agendamento, em qualquer ramo", () => {
    for (const k of ["food", "fashion", "service", "retail"] as const) {
      const c = kitCopy(k, false, true);
      const all = [c.title, c.subtitle, ...c.steps, kitShareText("Casa do Parafuso", k, "u", false, true)].join(" ");
      expect(all).not.toMatch(/pedido|peça\b|peca\b|catálogo|cardápio|agend/i);
      expect(all).toMatch(/WhatsApp/);
      // no cartaz o título e o apoio ficam numa linha só
      expect(c.title.length).toBeLessThanOrEqual(kitCopy("retail").title.length);
      expect(c.subtitle.length).toBeLessThanOrEqual(kitCopy("service").subtitle.length);
    }
    // a garagem continua com o texto dela
    expect(kitCopy("retail", true, true)).toEqual(kitCopy("retail", true));
  });
  it("link de compartilhar no WhatsApp codifica o texto", () => {
    const u = new URL(whatsappShareUrl("Olá & tchau\nlinha 2"));
    expect(u.origin + u.pathname).toBe("https://wa.me/");
    expect(u.searchParams.get("text")).toBe("Olá & tchau\nlinha 2");
  });
});

describe("peças", () => {
  it("só cartaz, status, cartaz do cartão fidelidade e o de avaliação existem", () => {
    expect(KIT_PIECES.map((p) => p.id)).toEqual(["cartaz", "status", "fidelidade", "avaliacao"]);
    expect(isKitPiece("cartaz")).toBe(true);
    expect(isKitPiece("../etc")).toBe(false);
  });
  it("QR de avaliação leva só o código da loja (endereço curto, QR mais limpo)", () => {
    expect(reviewUrl("https://vitraa.com.br/", "abc23defgh")).toBe("https://vitraa.com.br/a/abc23defgh");
  });
  it("nome do arquivo seguro", () => {
    expect(kitFilename("lava-rapido", "cartaz")).toBe("vitraa-cartaz-lava-rapido.png");
    expect(kitFilename('a"b/c', "status")).toBe("vitraa-status-abc.png");
  });
});

describe("texto que precisa caber numa linha (cartaz)", () => {
  it("texto curto usa o tamanho cheio; texto longo encolhe até caber", () => {
    expect(fitFont("vitraa.com.br/loja/bela", 1080, 44, 22)).toBe(44);
    const long = "vitraa.com.br/loja/panificadora-e-confeitaria-pao-nosso-de-cada-dia";
    const size = fitFont(long, 1080, 44, 22);
    expect(size).toBeLessThan(44);
    // largura estimada (0,6 do tamanho por caractere, em negrito) não passa da área
    expect(long.length * size * 0.6).toBeLessThanOrEqual(1080);
  });
  it("nunca fica menor que o mínimo legível", () => {
    expect(fitFont("x".repeat(400), 1080, 44, 22)).toBe(22);
  });
});

describe("texto de compartilhar sem artigo fixo", () => {
  it("não diz 'na' nem 'com a' antes do nome da loja (Mercado do João, Lava Rápido do Zé…)", () => {
    for (const kind of ["food", "service", "retail"] as const) {
      const t = kitShareText("Mercado do João", kind, "u");
      expect(t).not.toMatch(/\b(na|no|com a|com o) Mercado/);
      expect(t.startsWith("Mercado do João")).toBe(true);
    }
  });
});

describe("cartaz do cartão fidelidade", () => {
  const money = (c: number) => `R$ ${(c / 100).toFixed(2).replace(".", ",")}`;
  const base = { enabled: true, goal: 10, rewardPercent: 20, maxDiscount: null, minOrder: null, rewardType: "PERCENT" as const, rewardAmount: null, rewardProductId: null, reviewStamp: true };

  it("o código abre direto o cartão da loja, contando como visita do QR", () => {
    expect(cardUrl("https://vitraa.com.br/", "lava-rapido")).toBe("https://vitraa.com.br/loja/lava-rapido/cartao?from=qr");
  });
  it("diz o prêmio por extenso e as regras que o cliente precisa saber", () => {
    expect(kitCardCopy(base, null, money)).toEqual({ prize: "20% de desconto", every: "A cada 10 compras", note: "1 selo por dia, em pedidos concluídos pelo app." });
    expect(kitCardCopy({ ...base, maxDiscount: 900, minOrder: 2000 }, null, money)!.note).toBe(
      "1 selo por dia, em pedidos a partir de R$ 20,00 concluídos pelo app. Desconto de até R$ 9,00.",
    );
    expect(kitCardCopy({ ...base, rewardType: "FIXED", rewardAmount: 1500 }, null, money)!.prize).toBe("R$ 15,00 de desconto");
    const product = { id: "p", name: "Refrigerante lata", price: 600, usable: true };
    expect(kitCardCopy({ ...base, rewardType: "PRODUCT", rewardProductId: "p" }, product, money)!.prize).toBe("1 Refrigerante lata");
  });
  it("sem cartão ligado ou com o prêmio fora do ar não há cartaz (não promete o que não existe)", () => {
    expect(kitCardCopy({ ...base, enabled: false }, null, money)).toBeNull();
    expect(kitCardCopy({ ...base, rewardType: "PRODUCT", rewardProductId: "p" }, null, money)).toBeNull();
  });
  it("texto para o WhatsApp tem a loja, o prêmio e o link", () => {
    expect(cardShareText("Mercado do João", kitCardCopy(base, null, money)!, "https://x/cartao")).toBe(
      "Mercado do João tem cartão fidelidade: a cada 10 compras pelo app, você ganha 20% de desconto. Pegue o seu:\nhttps://x/cartao",
    );
  });
});
