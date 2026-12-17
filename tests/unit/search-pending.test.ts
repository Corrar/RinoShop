import { describe, expect, it } from "vitest";
import { pendingSearchTerm, settlePending } from "@/lib/search-pending";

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

describe("settlePending (aviso 'Buscando…' não volta no Voltar)", () => {
  it("limpa o aviso quando o resultado novo chega, e ele não reaparece ao voltar", () => {
    let s = settlePending({ key: "q=a", pending: null }, "q=a");
    s = { ...s, pending: { term: "b", from: "q=a" } }; // busca 'b' começou na página de 'a'
    expect(s.pending).not.toBeNull();
    s = settlePending(s, "q=b"); // chegou
    expect(s.pending).toBeNull();
    s = settlePending(s, "q=a"); // Voltar
    expect(s.pending).toBeNull();
  });
  it("mesmo endereço: devolve o mesmo estado (sem render a mais)", () => {
    const s = { key: "q=a", pending: { term: "b", from: "q=a" } };
    expect(settlePending(s, "q=a")).toBe(s);
  });
});
