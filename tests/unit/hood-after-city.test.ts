import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { hoodAfterCity } from "@/components/painel/hood-after-city";

const MARTINOPOLIS = ["Centro", "Jardim Paulista", "Vila Alegrete"];

describe("bairro da loja depois de trocar a cidade no cadastro", () => {
  it("rascunho recuperado: o bairro digitado fora da lista continua", () => {
    expect(hoodAfterCity(MARTINOPOLIS, "Sitio Boa Vista", true)).toBe("Sitio Boa Vista");
    // a busca dos bairros falhou: a lista vem vazia, e o bairro também não pode sumir
    expect(hoodAfterCity([], "Centro", true)).toBe("Centro");
  });

  it("rascunho com bairro da lista: usa o nome certo dela", () => {
    expect(hoodAfterCity(MARTINOPOLIS, "jardim paulista", true)).toBe("Jardim Paulista");
  });

  it("descartou o rascunho: o campo continua vazio", () => {
    expect(hoodAfterCity(MARTINOPOLIS, "", true)).toBe("");
  });

  it("cidade trocada à mão: o bairro da outra cidade sai, a não ser que exista na nova", () => {
    expect(hoodAfterCity(MARTINOPOLIS, "Sitio Boa Vista")).toBe("");
    expect(hoodAfterCity(MARTINOPOLIS, "Centro")).toBe("Centro");
  });

  it("bairro do GPS fica mesmo fora da lista; se a pessoa trocou o texto no caminho, vale a regra de sempre", () => {
    expect(hoodAfterCity(MARTINOPOLIS, "Distrito de Teçaindá", "Distrito de Teçaindá")).toBe("Distrito de Teçaindá");
    expect(hoodAfterCity(MARTINOPOLIS, "Outro", "Distrito de Teçaindá")).toBe("");
  });

  it("bairro escrito depois de escolher a cidade, com a lista ainda chegando, fica", () => {
    expect(hoodAfterCity(MARTINOPOLIS, "Chácara Boa Vista", undefined, "Centro de Tupã")).toBe("Chácara Boa Vista");
    expect(hoodAfterCity(MARTINOPOLIS, "vila alegrete", undefined, "")).toBe("Vila Alegrete");
    // não mexeu: o bairro da cidade de antes sai
    expect(hoodAfterCity(MARTINOPOLIS, "Vila Nova", undefined, "Vila Nova")).toBe("");
  });

  it("no cadastro, só o rascunho pede para manter o que estiver lá", () => {
    const src = readFileSync("src/components/painel/onboarding-wizard.tsx", "utf8");
    expect(src.includes("city: (c) => (c ? chooseCity(c, true) : setCity(c)),")).toBe(true);
    expect(src.match(/chooseCity\([^)]*, true\)/g)).toHaveLength(1);
  });
});
