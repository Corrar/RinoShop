import { describe, expect, it } from "vitest";
import { KIT_PIECES, isKitPiece, kitCopy, kitDisplayUrl, kitFilename, kitShareText, kitUrl, whatsappShareUrl } from "@/lib/promo-kit";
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
  it("link de compartilhar no WhatsApp codifica o texto", () => {
    const u = new URL(whatsappShareUrl("Olá & tchau\nlinha 2"));
    expect(u.origin + u.pathname).toBe("https://wa.me/");
    expect(u.searchParams.get("text")).toBe("Olá & tchau\nlinha 2");
  });
});

describe("peças", () => {
  it("só cartaz e status existem", () => {
    expect(KIT_PIECES.map((p) => p.id)).toEqual(["cartaz", "status"]);
    expect(isKitPiece("cartaz")).toBe(true);
    expect(isKitPiece("../etc")).toBe(false);
  });
  it("nome do arquivo seguro", () => {
    expect(kitFilename("lava-rapido", "cartaz")).toBe("vitraa-cartaz-lava-rapido.png");
    expect(kitFilename('a"b/c', "status")).toBe("vitraa-status-abc.png");
  });
});
