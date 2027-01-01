/** Aviso depois de salvar em Produtos: só diz que já aparece na página quando a página existe. */
import { describe, expect, it } from "vitest";
import { productSaved } from "@/app/painel/produtos/saved";

describe("productSaved", () => {
  it("loja de roupa fala em peça", () => {
    expect(productSaved("novo", "ACTIVE", "fashion")).toBe("Peça cadastrada! Ela já aparece na sua página.");
    expect(productSaved("editado", "ACTIVE", "fashion")).toBe("Peça atualizada.");
    expect(productSaved("ordem", "ACTIVE", "fashion")).toMatch(/^Catálogo salvo/);
    expect(productSaved("constructor", "ACTIVE", "fashion")).toBeNull();
  });
  it("quem presta serviço lê serviço", () => {
    expect(productSaved("novo", "ACTIVE", "service")).toBe("Serviço cadastrado! Ele já aparece na sua página.");
    expect(productSaved("novo", "PENDING", "service")).toBe("Serviço cadastrado! Ele aparece na sua página quando a loja estiver no ar.");
    expect(productSaved("editado", "ACTIVE", "service")).toBe("Serviço atualizado.");
    expect(productSaved("removido", "ACTIVE", "service")).toBe("Serviço excluído.");
    expect(productSaved("fotos", "ACTIVE", "service")).toBe("Pronto: todos os serviços estão com foto.");
  });
  it("loja no ar: já aparece", () => {
    expect(productSaved("novo", "ACTIVE", "food")).toBe("Produto cadastrado! Ele já aparece na sua página.");
    expect(productSaved("ordem", "ACTIVE", "food")).toBe("Cardápio salvo: ordem, seções e destaques. A sua página já mostra assim.");
  });
  it("em análise, recusada ou suspensa: a página não existe, e o texto não promete", () => {
    for (const status of ["PENDING", "REJECTED", "SUSPENDED"])
      for (const key of ["novo", "prontos", "editado", "removido", "fotos", "ordem"]) expect(productSaved(key, status, "food"), `${key} ${status}`).not.toMatch(/ já /);
    expect(productSaved("novo", "PENDING", "food")).toBe("Produto cadastrado! Ele aparece na sua página quando a loja estiver no ar.");
    expect(productSaved("ordem", "PENDING", "food")).toBe("Cardápio salvo: ordem, seções e destaques. A sua página mostra assim quando a loja estiver no ar.");
  });
  it("loja que não é de comida tem catálogo, não cardápio", () => {
    for (const kind of ["fashion", "service", "retail"] as const)
      expect(productSaved("ordem", "ACTIVE", kind)).toBe("Catálogo salvo: ordem, seções e destaques. A sua página já mostra assim.");
  });
  it("chave desconhecida no endereço não mostra nada", () => {
    for (const k of [undefined, "", "xyz", "constructor", ["novo", "ordem"]]) expect(productSaved(k, "ACTIVE", "food")).toBeNull();
  });
});
