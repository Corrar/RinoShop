import { describe, expect, it } from "vitest";
import { withTypedItem } from "@/lib/typed-item";
import { cleanFeatures, VEHICLE_MAX_FEATURES } from "@/lib/vehicles";

const options = ["Ar-condicionado", "Alarme", "Único dono"].map((v) => ({ value: v, label: v }));

describe("withTypedItem: item escrito e ainda não confirmado no +", () => {
  it("entra na lista que vai para o servidor", () => {
    const lista = withTypedItem(["Alarme"], "  Banco   de couro ", options, VEHICLE_MAX_FEATURES);
    expect(lista).toEqual(["Alarme", "Banco de couro"]);
    expect(cleanFeatures(lista)).toEqual(lista);
  });

  it("campo vazio: a lista fica a mesma", () => {
    const value = ["Alarme"];
    expect(withTypedItem(value, "   ", options, 30)).toBe(value);
  });

  it("já existe nas opções, com outro acento ou maiúscula: só marca, uma vez", () => {
    expect(withTypedItem([], "ar condicionado", options, 30)).toEqual(["Ar-condicionado"]);
    expect(withTypedItem(["Único dono"], "UNICO DONO", options, 30)).toEqual(["Único dono"]);
  });

  it("igual a um item que a pessoa já tinha escrito: não repete", () => {
    expect(withTypedItem(["Banco de couro"], "banco de couro", options, 30)).toEqual(["Banco de couro"]);
  });

  it("lista cheia não passa do limite", () => {
    expect(withTypedItem(["Alarme"], "Som", options, 1)).toEqual(["Alarme"]);
  });
});
