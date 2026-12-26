import { describe, expect, it } from "vitest";
import { quickAdd } from "@/lib/quick-add";

const simple = { available: true, requiresPrescription: false, options: [], questions: [], stock: null };

describe("adicionar direto pelo +", () => {
  it("produto simples entra na sacola sem abrir a ficha", () => {
    expect(quickAdd(simple, { storeKind: "food", inCart: 0 })).toBe("add");
  });

  it("com adicionais, perguntas, receita ou serviço: abre a ficha para escolher", () => {
    expect(quickAdd({ ...simple, options: [{ id: "g" }] }, { storeKind: "food", inCart: 0 })).toBe("open");
    expect(quickAdd({ ...simple, questions: [{ id: "q" }] }, { storeKind: "food", inCart: 0 })).toBe("open");
    expect(quickAdd({ ...simple, asks: [{ key: "Sabor" }] }, { storeKind: "food", inCart: 0 })).toBe("open");
    expect(quickAdd({ ...simple, measure: { unit: "kg" } }, { storeKind: "food", inCart: 0 })).toBe("open");
    expect(quickAdd({ ...simple, measure: null }, { storeKind: "food", inCart: 0 })).toBe("add");
    expect(quickAdd({ ...simple, requiresPrescription: true }, { storeKind: "retail", inCart: 0 })).toBe("open");
    expect(quickAdd(simple, { storeKind: "service", inCart: 0 })).toBe("open");
  });

  it("indisponível não tem +", () => {
    expect(quickAdd({ ...simple, available: false }, { storeKind: "food", inCart: 0 })).toBe("none");
  });

  it("estoque: todas as unidades já na sacola", () => {
    expect(quickAdd({ ...simple, stock: 2 }, { storeKind: "food", inCart: 1 })).toBe("add");
    expect(quickAdd({ ...simple, stock: 2 }, { storeKind: "food", inCart: 2 })).toBe("full");
  });
});
