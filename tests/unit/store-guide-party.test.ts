import { describe, expect, it } from "vitest";
import { localPlan } from "@/lib/store-guide/local";
import type { GuideStore } from "@/lib/store-guide/types";

const shop: GuideStore = { trade: "food", category: "Lanches", service: false, health: false, sellsVehicles: false, existing: [], existingIds: [], sections: [] };
const read = (story: string) => localPlan({ story, turns: [] }, shop).items.map((i) => [i.name, i.fix.mode, i.fix.price ?? null]);

// comida feita para um evento muda com o número de pessoas: não tem preço certo para pedir à loja
describe("comida para evento, sem preço", () => {
  it.each([
    ["faço churrasco para festa", "Churrasco para festa"],
    ["vendo marmita 15 e faço churrasco pra festas", "Churrasco para festa"],
    ["faço churrasco pra casamento e aniversário", "Churrasco para casamento"],
    ["vendo espetinho 8 reais e faço jantar em eventos", "Jantar para evento"],
  ])("%s", (story, name) => {
    expect(read(story).at(-1)).toEqual([name, "quote", null]);
  });
  it("com preço dito, ou comida que se vende por unidade, segue como antes", () => {
    expect(read("vendo churrasco para festa por 200 reais")[0]).toEqual(["Churrasco", "fixed", 20000]);
    expect(read("vendo salgado para festa 90 o cento")[0].slice(0, 2)).toEqual(["Salgado", "qty"]);
    expect(read("faço bolo para festa")[0][0]).toBe("Bolo");
  });
});
