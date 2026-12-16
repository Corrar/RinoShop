import { describe, expect, it } from "vitest";
import { splitForBadge } from "@/lib/utils";

describe("splitForBadge: a última palavra do nome fica colada no selo", () => {
  it("separa o começo da última palavra", () => {
    expect(splitForBadge("MF PROJETOS - Engenharia e Arquitetura")).toEqual(["MF PROJETOS - Engenharia e ", "Arquitetura"]);
  });

  it("nome de uma palavra só vai inteiro para junto do selo", () => {
    expect(splitForBadge("Padaria")).toEqual(["", "Padaria"]);
  });

  it("ignora espaços sobrando nas pontas e no meio", () => {
    expect(splitForBadge("  Casa   do Pão  ")).toEqual(["Casa   do ", "Pão"]);
  });

  it("última palavra comprida demais não fica presa (deixa quebrar normalmente)", () => {
    const longo = "Loja Supercalifragilisticexpialidocious";
    expect(splitForBadge(longo)).toEqual([longo, ""]);
  });
});
