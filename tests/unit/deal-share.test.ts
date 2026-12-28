/** Mensagem e imagem para divulgar a promoção. */
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { parseDeal, type Deal } from "@/lib/deal";
import { dealShareText } from "@/lib/deal-share";
import { dealImage } from "@/lib/promo-kit-image";

const deal = (over: Partial<Deal> = {}): Deal =>
  parseDeal({ id: "d", title: "Segunda da pizza", description: "", imageUrl: null, days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00", sections: ["Pizzas"], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500, payQty: null, minTotal: 0, ...over });
const url = "https://vitraa.com.br/loja/massa-boa?from=qr";

describe("mensagem", () => {
  it("traz nome, regra, quando vale e o link", () => {
    expect(dealShareText(deal(), "Massa Boa", url)).toBe(`*Segunda da pizza*\nMassa Boa\n\nLeve 2 de Pizzas e ganhe R$ 5 OFF.\nToda segunda.\n\nPeça pelo app: ${url}`);
  });
  it("diz a observação da loja, o detalhe do leve e pague e os itens escolhidos", () => {
    const t = dealShareText(deal({ discountType: "PAY", payQty: 1, sections: [], productIds: ["a"], description: "Qualquer sabor\nEnquanto durar" }), "Massa Boa", url, { items: ["Esfiha de carne"] });
    expect(t).toContain("Leve 2, pague 1 nos itens da promoção: Esfiha de carne.");
    expect(t).toContain("A cada 2, o item de menor valor sai de graça.");
    expect(t).toContain("Qualquer sabor · Enquanto durar.");
  });
  it("serviço agenda, e o deslocamento tem o nome certo", () => {
    const t = dealShareText(deal({ discountType: "DELIVERY", discountValue: 0, minQty: 1, sections: [], minTotal: 5000 }), "Corte Certo", url, { kind: "service" });
    expect(t).toContain("Deslocamento grátis em pedidos a partir de R$ 50.");
    expect(t).toContain(`Agende pelo app: ${url}`);
  });
  it("sem travessão", () => expect(dealShareText(deal(), "Massa Boa", url)).not.toMatch(/[—–]/));
});

describe("imagem gerada", () => {
  const store = { name: "Massa Boa", slug: "massa-boa", brandColor: "#1D4ED8", logoUrl: null, kind: "food" as const };
  const size = async (r: Response) => {
    const m = await sharp(Buffer.from(await r.arrayBuffer())).metadata();
    return [m.width, m.height, m.format];
  };
  it("sai em tamanho de status, sem foto e sem logo", async () => {
    const r = await dealImage(store, deal(), { photo: null }, "https://vitraa.com.br");
    expect(r.headers.get("Content-Disposition")).toContain('filename="vitraa-promocao-massa-boa.');
    expect(await size(r)).toEqual([1080, 1920, "jpeg"]);
  }, 30_000);
  it("nome e regra compridos, e letra que a fonte não tem, não quebram", async () => {
    const long = deal({ title: "Super promoção de aniversário da casa com tudo em dobro 寿司", sections: ["Pizzas doces e especiais da casa", "Bebidas geladas e sucos naturais"], discountType: "PRICE", discountValue: 123456, minTotal: 9000, days: [1, 2, 3, 4], from: "18:00", to: "23:30" });
    expect(await size(await dealImage({ ...store, name: "مطعم الشام Panificadora e Confeitaria de Todo Dia" }, long, { photo: null }, "https://vitraa.com.br"))).toEqual([1080, 1920, "jpeg"]);
  }, 60_000);
});
