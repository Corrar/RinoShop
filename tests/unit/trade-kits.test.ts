import { describe, expect, it } from "vitest";
import { cleanTrade, KITS, kitOf, tradeFromText, tradeOf } from "@/lib/trade-kits";

describe("profissão pelo texto", () => {
  it("reconhece a nutricionista escrita de vários jeitos", () => {
    for (const t of ["Nutricionista Ana Prado", "Ana Prado - Nutrição Esportiva", "Clínica de Nutrição Vida", "NUTRI Ana", "Ana, nutróloga"]) expect(tradeFromText(t), t).toBe("nutri");
  });
  it("quem vende para a área, cuida de bicho ou tem duas profissões não vira nutricionista", () => {
    for (const t of ["Loja de Nutrição", "Suplementos e nutrição", "Nutrição animal", "Curso de nutrição", "Clínica de Psicologia e Nutrição", "Academia Corpo e Nutrição", "Marmitas da Nutricionista", "Farmácia com nutricionista", "Whey e Nutrição", "Ana Souza", ""]) expect(tradeFromText(t), t).toBeNull();
  });
  it("a gravada vale mais que o texto; o texto só conta em Saúde e Serviços", () => {
    expect(tradeOf({ trade: "psico", name: "Nutricionista Ana", categorySlug: "saude" })).toBe("psico");
    expect(tradeOf({ name: "Nutricionista Ana", categorySlug: "servicos" })).toBe("nutri");
    expect(tradeOf({ trade: "other", name: "Nutricionista Ana", categorySlug: "saude" })).toBeNull();
    expect(tradeOf({ name: "Nutri Sucos", categorySlug: "lanches" })).toBeNull();
    expect(cleanTrade("qualquer")).toBeNull();
  });
});

describe("kit do painel", () => {
  it("nutricionista em Serviços ou em Saúde: Agenda e Pacientes na barra, sem propaganda", () => {
    for (const categorySlug of ["servicos", "saude"]) {
      const kit = kitOf({ name: "Nutricionista Ana", categorySlug });
      expect(kit.tabs).toEqual(["agenda", "clients"]);
      expect(kit.people?.many).toBe("Pacientes");
      expect(kit.quiet).toContain("coupons");
    }
  });
  it("quem já guarda fichas não perde a área quando muda a profissão ou o nome", () => {
    const kit = kitOf({ name: "Espaço Ana", categorySlug: "saude", clientsTermsAt: new Date(0) });
    expect(kit.id).not.toBe("nutri");
    expect(kit.people?.many).toBe("Pacientes");
  });
  it("cada tipo de loja cai no seu", () => {
    expect(kitOf({ categorySlug: "pizzarias" }).id).toBe("food");
    expect(kitOf({ categorySlug: "moda" }).id).toBe("fashion");
    expect(kitOf({ categorySlug: "automotivo", sellsVehicles: true }).id).toBe("garage");
    expect(kitOf({ categorySlug: "beleza", timed: true }).id).toBe("booking");
    expect(kitOf({ categorySlug: "pet", offersServices: true, timed: true }).id).toBe("booking");
    expect(kitOf({ categorySlug: "beleza" }).id).toBe("quote");
    expect(kitOf({ categorySlug: "mercados" }).id).toBe("standard");
    expect(kitOf({}).id).toBe("standard");
    // deixou de prestar serviço com a hora marcada ainda ligada: painel de loja
    expect(kitOf({ categorySlug: "pet", offersServices: false, timed: true }).id).toBe("standard");
  });
  it("seis atalhos em todos, sem repetir, e só quem tem ficha mostra pacientes", () => {
    for (const k of Object.values(KITS)) {
      expect(new Set(k.shortcuts).size, k.id).toBe(6);
      expect(k.tabs.includes("clients") || k.shortcuts.includes("clients"), k.id).toBe(k.people !== null);
    }
  });
});
