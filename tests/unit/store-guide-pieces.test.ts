/** Assistente em loja de roupa: a sugestão vira peça com tamanho e cor, com 1 unidade de cada. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {}, back: () => {} }) }));
vi.mock("@/app/painel/assistente/actions", () => ({ addGuideItems: vi.fn(), turnOnGuideService: vi.fn() }));

import { DoneView } from "@/components/painel/guide/done";
import { START, takePlan } from "@/components/painel/guide/guide-state";
import { PlanView } from "@/components/painel/guide/plan";
import type { ChargeTrade } from "@/lib/charge-mode";
import { GUIDE_SYSTEM } from "@/lib/store-guide/agent";
import { cleanPlan } from "@/lib/store-guide/clean";
import { localReply } from "@/lib/store-guide/local";
import { pickProduct, readPick } from "@/lib/store-guide/pick";
import { entersCounted, pieceGrid } from "@/lib/store-guide/pieces";
import type { GuideItem, GuidePlan, GuideStore } from "@/lib/store-guide/types";
import { sizeSummary, variantAxes } from "@/lib/variants";

const CLOTHES = { trade: "fashion", service: false, health: false, sellsVehicles: false, category: "moda", sections: [], existing: [], existingIds: [] } as GuideStore;
const SHOP = { categorySlug: "moda", offersServices: false };
const place = { photoReading: true, vehicles: false, service: false };
const planOf = (story: string, s = CLOTHES) => localReply({ story, turns: [] }, s) as GuidePlan;
/** o mesmo caminho do "Colocar na loja" */
function product(i: GuideItem, answers: Record<string, string>, trade: ChargeTrade = "fashion") {
  const pick = readPick(JSON.parse(JSON.stringify({ name: i.name, description: i.description, section: i.section, fix: i.fix, asks: i.asks, answers, minutes: i.minutes, leadDays: i.leadDays })), trade)!;
  const made = pickProduct(pick, trade);
  if (!made.ok) throw new Error(JSON.stringify(made.errors));
  return made.data;
}

describe("da conversa à peça", () => {
  it("vestido, blusa e calça do P ao GG: três peças com tamanho e 1 de cada", () => {
    const plan = planOf("Vendo vestido, blusa e calça do P ao GG");
    expect(plan.items).toHaveLength(3);
    for (const i of plan.items) {
      const grid = pieceGrid(SHOP, product(i, { price: "89,90" }))!;
      expect(variantAxes(grid.options).size?.name).toBe("Tamanho");
      expect(sizeSummary(grid.options, grid.variants)).toEqual(["P", "M", "G", "GG"].map((name) => ({ name, qty: 1 })));
      expect(entersCounted(i, "fashion")).toBe(true);
    }
  });
  it("cada tamanho com o seu preço também conta 1 de cada", () => {
    const [i] = planOf("camiseta P 40, M 45 e G 50").items;
    const grid = pieceGrid(SHOP, product(i, {}))!;
    expect(sizeSummary(grid.options, grid.variants)).toEqual(["P", "M", "G"].map((name) => ({ name, qty: 1 })));
    expect(variantAxes(grid.options).size?.choices.map((c) => c.price)).toEqual([0, 500, 1000]);
  });
  it("lista de cores da IA vira cor, com 1 de cada", () => {
    const raw = { possible: true, kind: "sugestao", lead: "items", heard: "", advice: "", service: "", asks: [], works: [], steps: [], items: [{ name: "Boné", description: "", section: "", why: "", mode: "fixed", unit: "", price: "40", packs: [], choices: { title: "Cor", max: 1, items: [{ name: "Preto", price: "" }, { name: "Azul", price: "" }] }, minutes: 0, leadDays: 0 }] };
    const plan = cleanPlan({ story: "boné preto e azul 40", turns: [] }, CLOTHES, raw) as GuidePlan;
    const grid = pieceGrid(SHOP, product(plan.items[0], {}))!;
    expect(variantAxes(grid.options).color?.choices.map((c) => c.name)).toEqual(["Preto", "Azul"]);
    expect(grid.variants.map((v) => v.q)).toEqual([1, 1]);
  });
  it("sem tamanho, sob encomenda ou de outro ramo: fica como hoje", () => {
    const [bag] = planOf("Vendo bolsa 90").items;
    expect(pieceGrid(SHOP, product(bag, {}))).toBeNull();
    expect(entersCounted(bag, "fashion")).toBe(false);
    const [dress] = planOf("Vendo vestido do P ao GG 90").items;
    expect(pieceGrid({ categorySlug: "presentes" }, product(dress, {}, "retail"))).toBeNull();
    expect(entersCounted(dress, "retail")).toBe(false);
    expect(pieceGrid(SHOP, { ...product(dress, {}), leadTimeDays: 3 })).toBeNull();
    expect(entersCounted({ ...dress, leadDays: 3 }, "fashion")).toBe(false);
    expect(entersCounted({ ...dress, exists: true }, "fashion")).toBe(false);
  });
});

describe("a tela diz que entra 1 de cada tamanho", () => {
  const text = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
  const view = (plan: GuidePlan, trade: ChargeTrade = "fashion", off = false) => {
    const s = takePlan({ ...START, story: "x" }, { story: "x", turns: [] }, plan);
    if (off) for (const e of Object.values(s.edits)) e.on = false;
    return text(renderToStaticMarkup(createElement(PlanView, { s, plan, trade, place, errors: {}, round: 1, busy: false, onState: () => {}, onAsk: () => {}, onBack: () => {} })));
  };
  const SAYS = "Cada tamanho entra com 1 unidade.";
  it("na sugestão, uma vez só", () => {
    expect(view(planOf("Vendo vestido e blusa do P ao GG")).split(SAYS)).toHaveLength(2);
  });
  it("sem tamanho, desmarcada ou em outro ramo, não", () => {
    expect(view(planOf("Vendo bolsa 90"))).not.toContain(SAYS);
    expect(view(planOf("Vendo vestido do P ao GG"), "fashion", true)).not.toContain(SAYS);
    expect(view(planOf("Vendo vestido do P ao GG"), "retail")).not.toContain(SAYS);
  });
  it("depois de gravar, diz onde mudar", () => {
    const done = (counted: boolean, added = 2) => text(renderToStaticMarkup(createElement(DoneView, { saved: { added, skipped: added ? [] : ["Vestido"] }, plan: planOf("Vendo vestido e blusa do P ao GG"), place, publicHref: null, onAgain: () => {}, counted })));
    expect(done(true)).toContain("Cada tamanho entrou com 1 unidade. Tem mais? Mude em Produtos.");
    expect(done(false)).not.toContain("1 unidade");
    expect(done(true, 0)).not.toContain("1 unidade");
  });
});

describe("o que a IA sabe de roupa", () => {
  it("a orientação combinada está nas instruções", () => {
    expect(GUIDE_SYSTEM).toContain("# Loja de roupa e calçado");
    for (const x of ["1 unidade", "novidade", "um item por modelo", "conjunto"]) expect(GUIDE_SYSTEM.toLowerCase(), x).toContain(x);
  });
});

describe("tamanhos que a tela ainda vai perguntar", () => {
  it("a lista vazia também entra com 1 de cada: a tela avisa antes", () => {
    const [dress] = planOf("Vendo vestido do P ao GG 90").items;
    const empty = { ...dress, fix: { ...dress.fix, flavors: { ...dress.fix.flavors!, items: [] } } };
    expect(entersCounted(empty, "fashion")).toBe(true);
  });
});
