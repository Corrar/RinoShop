/** Marca e modelo em listas separadas; no banco continua um texto só ("Honda CG 160"). */
import { describe, expect, it } from "vitest";
import { BIKES, bikeText, isListed, modelsOf, splitBike } from "@/lib/courier/bike-models";

describe("marca e modelo", () => {
  it("tudo o que está na lista vai e volta igual", () => {
    for (const { brand, models } of BIKES) for (const [model] of models) expect(splitBike(bikeText(brand, model)), `${brand} ${model}`).toEqual({ brand, model });
  });
  it.each([
    ["Honda CG 160", { brand: "Honda", model: "CG 160" }],
    ["honda  cg 160", { brand: "Honda", model: "CG 160" }],
    ["Honda CG 160 Titan", { brand: "Honda", model: "CG 160 Titan" }],
    // cadastro antigo sem a marca: o modelo da lista diz qual é
    ["cg 160", { brand: "Honda", model: "CG 160" }],
    ["Royal Enfield Classic 350", { brand: "Royal Enfield", model: "Classic 350" }],
    ["Voltz EV1", { brand: "Voltz", model: "EV1" }],
    ["Marca Nova 200", { brand: "Marca", model: "Nova 200" }],
    // não dá para saber: a tela pede a marca
    ["Hondinha", { brand: "", model: "Hondinha" }],
    ["Honda", { brand: "Honda", model: "" }],
    ["", { brand: "", model: "" }],
  ])("lê o que já estava guardado: %s", (text, want) => expect(splitBike(text)).toEqual(want));
  it("marca repetida no modelo não sai duas vezes", () => {
    expect(bikeText("Honda", "Honda CG 160")).toBe("Honda CG 160");
    expect(bikeText(" Yamaha ", " Factor  150 ")).toBe("Yamaha Factor 150");
  });
  it("sabe o que é da lista e o que foi digitado", () => {
    expect(isListed("Honda", "CG 160")).toBe(true);
    expect(isListed("Honda", "Turuna")).toBe(false);
    expect(modelsOf("Marca")).toEqual([]);
    expect(new Set(BIKES.map((b) => b.brand)).size).toBe(BIKES.length);
  });
});
