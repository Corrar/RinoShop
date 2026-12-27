/** Modelos da página Adicionais: todo ramo tem ao menos um, e todos passam na mesma conferência de quem digita. */
import { describe, expect, it } from "vitest";
import { addonExamples } from "@/lib/addon-examples";
import { checkAddonGroup } from "@/lib/addons";
import type { ServiceKind } from "@/lib/service-kinds";
import { storeKindOf } from "@/lib/verticals";

const goods = ["lanches", "pizzarias", "acai-e-doces", "restaurantes", "padarias", "moda", "calcados", "pet", "farmacias", "automotivo", "mercados", "outros", null];
const services: ServiceKind[] = ["beauty", "pet", "auto", "install", "health", "project", "other"];
const all = [
  ...goods.map((categorySlug) => [String(categorySlug), addonExamples({ kind: storeKindOf({ categorySlug }), categorySlug })] as const),
  ...services.map((serviceKind) => [`serviço ${serviceKind}`, addonExamples({ kind: "service", serviceKind })] as const),
];

describe("modelos de adicionais", () => {
  it.each(all)("%s: tem modelo, sem nome repetido, e o servidor aceita", (_, list) => {
    expect(list.length).toBeGreaterThan(0);
    expect(new Set(list.map((e) => e.name)).size).toBe(list.length);
    for (const e of list) expect(checkAddonGroup(e)).toMatchObject({ ok: true, value: { name: e.name, min: e.min, max: e.max } });
  });

  it("fala do ramo da loja e já traz preço no que se cobra", () => {
    expect(addonExamples({ kind: "food", categorySlug: "pizzarias" })[0]).toMatchObject({ name: "Borda recheada", min: 0, max: 1 });
    expect(addonExamples({ kind: "food", categorySlug: "acai-e-doces" })[0].name).toBe("Complementos");
    expect(addonExamples({ kind: "food", categorySlug: "lanches" })[0].choices.every((c) => c.price > 0)).toBe(true);
    // os minutos do banho por porte continuam no modelo
    expect(addonExamples({ kind: "service", serviceKind: "pet" })[0].choices[1]).toMatchObject({ minutes: 15, price: 1500 });
    // tamanho de roupa não herda preço do porte do veículo
    expect(addonExamples({ kind: "fashion", categorySlug: "moda" })[0].choices.every((c) => c.price === 0)).toBe(true);
  });
});
