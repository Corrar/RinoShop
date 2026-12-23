import { describe, expect, it } from "vitest";
import { itemHref } from "@/components/site/item-href";
import { isGarageNiche } from "@/lib/niche-search";
import { painelCreateActions } from "@/lib/painel-app-mode";
import { checklistItems, type ReadinessStore } from "@/lib/store-readiness";

describe("garagem: ramo no cadastro", () => {
  it("reconhece quem vende veículos", () => {
    for (const q of ["garagem", "Garagista", "seminovos", "semi novos", "Concessionária", "revenda de carros", "loja de motos", "venda de veículos", "carros usados"]) expect(isGarageNiche(q), q).toBe(true);
  });
  it("não confunde com quem cuida de carros ou revende outra coisa", () => {
    for (const q of ["", "oficina", "lavagem de carros", "som automotivo", "auto peças", "revenda de cosméticos", "moto peças", "conserto de motos"]) expect(isGarageNiche(q), q).toBe(false);
  });
});

describe("garagem: painel", () => {
  it("Criar começa por Novo veículo só na garagem", () => {
    expect(painelCreateActions(false, true)[0].href).toBe("/painel/veiculos/novo");
    expect(painelCreateActions(false).map((a) => a.href)).not.toContain("/painel/veiculos/novo");
  });

  it("checklist pede veículos no lugar de produtos, fotos e cupom", () => {
    const store = { logoUrl: null, coverUrl: null, openingHours: "{}", description: "", catalogOnRequest: false, sellsVehicles: true } as ReadinessStore;
    const counts = { products: 0, withPhoto: 0, coupons: 0, shared: false };
    const keys = checklistItems(store, counts).items.map((i) => i.href);
    expect(keys).toContain("/painel/veiculos");
    expect(keys.some((h) => h.startsWith("/painel/produtos") || h.startsWith("/painel/cupons"))).toBe(false);
    const done = (vehicles: number) => checklistItems(store, { ...counts, vehicles }).items.find((i) => i.href === "/painel/veiculos")?.done;
    expect([done(0), done(1)]).toEqual([false, true]);
    expect(checklistItems({ ...store, sellsVehicles: false }, counts).items.map((i) => i.href)).not.toContain("/painel/veiculos");
  });
});

describe("garagem: links da busca", () => {
  it("veículo abre a ficha; produto continua abrindo no cardápio", () => {
    expect(itemHref("auto", "SEARCH", { id: "v1", vehicle: true })).toBe("/loja/auto?from=SEARCH&veiculo=v1");
    expect(itemHref("auto", "SEARCH", { id: "p1" })).toBe("/loja/auto?from=SEARCH#p-p1");
  });
});
