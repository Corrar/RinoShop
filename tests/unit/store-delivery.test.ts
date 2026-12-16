import { describe, expect, it } from "vitest";
import { deliveryFieldsOnSave } from "@/lib/store-delivery";

const form = { deliveryFee: 500, deliveryTimeMin: 30, deliveryTimeMax: 45 };
const zones = [{ neighborhood: "Centro", fee: 400 }];

describe("deliveryFieldsOnSave", () => {
  it("entrega ligada: grava taxa, bairros e tempos do formulário", () => {
    expect(deliveryFieldsOnSave(true, form, zones, true)).toEqual({
      deliveryAvailable: true,
      deliveryFee: 500,
      deliveryZones: zones,
      deliveryZonesOnly: true,
      deliveryTimeMin: 30,
      deliveryTimeMax: 45,
    });
  });

  it("só atende os bairros da lista quando há lista", () => {
    expect(deliveryFieldsOnSave(true, form, [], true).deliveryZonesOnly).toBe(false);
  });

  it("entrega desligada: não apaga bairros, taxa nem tempos (volta igual ao religar)", () => {
    // com a entrega desmarcada o formulário nem manda esses campos
    expect(deliveryFieldsOnSave(false, { deliveryFee: null, deliveryTimeMin: null, deliveryTimeMax: null }, [], false)).toEqual({
      deliveryAvailable: false,
    });
  });
});
