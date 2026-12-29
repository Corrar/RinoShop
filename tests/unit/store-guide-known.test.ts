import { describe, expect, it } from "vitest";
import { guideText } from "@/lib/store-guide/agent";
import { cleanPlan } from "@/lib/store-guide/clean";
import { localPlan } from "@/lib/store-guide/local";
import type { GuidePlan, GuideStore } from "@/lib/store-guide/types";

const store: GuideStore = { trade: "sweets", category: "Doces", service: false, health: false, sellsVehicles: false, existing: ["PUDIM", "Bolo de festa", "Pudim"], existingIds: ["p1", "p2", "p3"], charges: ["fixed", "measure", "qty"], sections: ["Doces"] };
const item = (name: string) => ({ name, description: "", section: "", why: "", mode: "fixed", unit: "", price: "", packs: [], choices: null, minutes: 0, leadDays: 0 });
const talk = { story: "Vendo pudim e torta", turns: [] };

describe("o que a loja já tem", () => {
  it("o item repetido leva ao que já existe, na IA e nas regras", () => {
    const ai = cleanPlan(talk, store, { possible: true, lead: "items", items: [item("Pudim"), item("Torta")] }) as GuidePlan;
    for (const plan of [ai, localPlan(talk, store)]) expect(plan.items.map((i) => [i.name, i.exists, i.existsId])).toEqual([["Pudim", true, "p1"], ["Torta", false, null]]);
  });
  it("sem o id, ainda avisa que existe", () => {
    expect(localPlan(talk, { ...store, existingIds: [] }).items[0]).toMatchObject({ exists: true, existsId: null });
  });
  it("a IA vê o jeito de cobrar que a loja usa, sem os ids", () => {
    const text = guideText(talk, store);
    const { loja } = JSON.parse(text.slice(text.indexOf("<caso>") + 6, text.indexOf("</caso>")));
    expect(loja.como_ja_cobra).toEqual({ fixed: ["PUDIM"], measure: ["Bolo de festa"], qty: ["Pudim"] });
    expect(text).not.toMatch(/p1|p2|p3/);
  });
});
