import { describe, expect, it } from "vitest";
import { STOCK_ALERTS_PER_DEVICE, stockAlertPush } from "@/lib/stock-alert-rules";

describe("stockAlertPush", () => {
  it("diz qual produto voltou e leva direto a ele na loja", () => {
    const p = stockAlertPush({ productId: "p1", productName: "Bolo de pote", storeName: "Doces da Ana", storeSlug: "doces-da-ana", discreet: false });
    expect(p.title).toBe("Bolo de pote voltou!");
    expect(p.body).toBe("Já dá para pedir na Doces da Ana.");
    expect(p.url).toBe("/loja/doces-da-ana?produto=p1");
    // cabe inteiro no "topic" de 32 letras do push: dois produtos nunca se substituem
    expect(p.tag).toBe("volta-p1");
  });

  it("farmácia e saúde: a tela bloqueada não mostra o nome do produto nem da loja", () => {
    const p = stockAlertPush({ productId: "p2", productName: "Remédio X", storeName: "Farmácia Y", storeSlug: "farmacia-y", discreet: true });
    expect(`${p.title} ${p.body}`).not.toMatch(/Remédio X|Farmácia Y/);
    expect(p.title).toBe("Um produto que você esperava voltou");
    expect(p.url).toBe("/loja/farmacia-y?produto=p2");
  });

  it("um aparelho espera no máximo alguns produtos ao mesmo tempo", () => {
    expect(STOCK_ALERTS_PER_DEVICE).toBe(30);
  });
});
