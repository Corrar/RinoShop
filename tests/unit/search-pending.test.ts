import { describe, expect, it } from "vitest";
import { pendingSearchTerm } from "@/lib/search-pending";

describe("pendingSearchTerm", () => {
  it("busca nova a partir da própria busca devolve o termo", () => {
    expect(pendingSearchTerm("/buscar?q=pizza", "/buscar?q=xyz")).toBe("pizza");
  });
  it("mesmo endereço (ordem diferente) não conta: nada vai carregar", () => {
    expect(pendingSearchTerm("/buscar?aberto=1&q=pizza", "/buscar?q=pizza&aberto=1")).toBeNull();
  });
  it("filtro novo na mesma busca conta, mesmo sem mudar o termo", () => {
    expect(pendingSearchTerm("/buscar?q=pizza&aberto=1", "/buscar?q=pizza")).toBe("pizza");
  });
  it("fora da busca não conta", () => {
    expect(pendingSearchTerm("/loja/x", "/buscar?q=pizza")).toBeNull();
  });
  it("sem termo devolve texto vazio", () => {
    expect(pendingSearchTerm("/buscar?categoria=farmacia", "/")).toBe("");
  });
});
