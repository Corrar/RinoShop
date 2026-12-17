import { describe, expect, it } from "vitest";
import { nextWithoutPhoto } from "@/lib/photo-queue";

const p = (id: string, imageUrl: string | null = null) => ({ id, imageUrl });

describe("fila de fotos: depois de salvar, o próximo produto sem foto", () => {
  it("vai para o próximo sem foto depois do atual, na ordem do cardápio", () => {
    expect(nextWithoutPhoto([p("a"), p("b", "x"), p("c"), p("d")], "a")).toBe("c");
  });
  it("chegando ao fim, volta para os que ficaram antes", () => {
    expect(nextWithoutPhoto([p("a"), p("b", "x"), p("c", "y"), p("d")], "d")).toBe("a");
  });
  it("não repete o produto que acabou de ser salvo (mesmo que tenha ficado sem foto)", () => {
    expect(nextWithoutPhoto([p("a"), p("b", "x")], "a")).toBeNull();
  });
  it("todos com foto: acabou", () => {
    expect(nextWithoutPhoto([p("a", "x"), p("b", "y")], "a")).toBeNull();
  });
  it("produto que não está na lista: o primeiro sem foto", () => {
    expect(nextWithoutPhoto([p("a", "x"), p("b")], "zz")).toBe("b");
  });
});
