/** Mensagem e imagem para divulgar a promoção. */
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { DEAL_PLAIN, dealNames, parseDeal, type Deal } from "@/lib/deal";
import { dealShareText } from "@/lib/deal-share";
import { dealImage } from "@/lib/promo-kit-image";

const deal = (over: Partial<Deal> = {}): Deal =>
  parseDeal({ id: "d", title: "Segunda da pizza", description: "", imageUrl: null, days: [1], startDay: null, endDay: null, from: "00:00", to: "00:00", sections: ["Pizzas"], productIds: [], minQty: 2, each: false, discountType: "FIXED", discountValue: 500, payQty: null, minTotal: 0, ...DEAL_PLAIN, ...over });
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
  const names = dealNames([{ id: "u", name: "Suco de uva 500 ml" }, { id: "l", name: "Suco de laranja 500ml" }]);
  const buy = (over: Partial<Deal> = {}) => deal({ title: "Terça do hambúrguer", days: [2], sections: ["Hambúrgueres"], minQty: 1, each: true, discountType: "BUY", discountValue: 299, getProductIds: ["u", "l"], ...over });
  it("compre e leve: diz o que compra, o que leva e por quanto, com o tamanho", () => {
    expect(dealShareText(buy(), "Lanche Bom", url, { names })).toBe(
      `*Terça do hambúrguer*\nLanche Bom\n\nCompre 1 de Hambúrgueres e leve 1 suco 500 ml por R$ 2,99.\nComprando 2, leva 2 na promoção. Adicionais são cobrados à parte.\nToda terça.\n\nPeça pelo app: ${url}`,
    );
    expect(dealShareText(buy({ getKind: "FREE", each: false }), "Lanche Bom", url, { names })).toContain("Compre 1 de Hambúrgueres e ganhe 1 suco 500 ml.\nPonha o brinde na sacola: ele sai de graça. Vale uma vez por pedido.");
  });
  it("segundo item, faixas, teto, Pix e retirada aparecem na frase", () => {
    expect(dealShareText(buy({ getProductIds: [], getKind: "PERCENT", discountValue: 50 }), "Lanche Bom", url)).toContain("2º item com 50% OFF em Hambúrgueres.");
    const tiers = [{ by: "QTY" as const, from: 2, kind: "PERCENT" as const, value: 10 }, { by: "QTY" as const, from: 3, kind: "PERCENT" as const, value: 15 }];
    expect(dealShareText(deal({ discountType: "TIERS", discountValue: 0, minQty: 1, tiers }), "Lanche Bom", url)).toContain("10% OFF levando 2 e 15% OFF levando 3 em Pizzas.");
    expect(dealShareText(deal({ discountType: "PERCENT", discountValue: 20, minQty: 1, sections: [], maxOff: 1500, payWith: ["PIX"], receive: "PICKUP" }), "Lanche Bom", url)).toContain("20% OFF até R$ 15 no Pix e na retirada.");
  });
  it("sem travessão", () => {
    for (const d of [deal(), buy(), buy({ getKind: "FREE" })]) expect(dealShareText(d, "Massa Boa", url, { names })).not.toMatch(/[—–]/);
  });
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
  it("a linha de baixo da oferta nunca é mais larga que o quadro", async () => {
    // colunas da beirada do quadro branco: se a letra passar, elas deixam de ser brancas
    const d = deal({ title: "20% OFF", days: [2], minQty: 1, sections: [], discountType: "PERCENT", discountValue: 20, maxOff: 123456, payWith: ["PIX"] });
    const { data, info } = await sharp(Buffer.from(await (await dealImage(store, d, { photo: null }, "https://vitraa.com.br")).arrayBuffer())).greyscale().raw().toBuffer({ resolveWithObject: true });
    let dark = 0;
    // o quadro vai de x = 70 a 1010; o texto fica com folga dos dois lados
    for (let y = 420; y < 1100; y++) for (const x of [84, 100, 980, 996]) if (data[y * info.width + x] < 200) dark++;
    expect(dark).toBe(0);
  }, 60_000);
  it("nome e regra compridos, e letra que a fonte não tem, não quebram", async () => {
    const long = deal({ title: "Super promoção de aniversário da casa com tudo em dobro 寿司", sections: ["Pizzas doces e especiais da casa", "Bebidas geladas e sucos naturais"], discountType: "PRICE", discountValue: 123456, minTotal: 9000, days: [1, 2, 3, 4], from: "18:00", to: "23:30" });
    expect(await size(await dealImage({ ...store, name: "مطعم الشام Panificadora e Confeitaria de Todo Dia" }, long, { photo: null }, "https://vitraa.com.br"))).toEqual([1080, 1920, "jpeg"]);
  }, 60_000);
});
