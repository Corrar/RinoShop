import { describe, expect, it } from "vitest";
import { keyFieldsChanged, liveRecheckNeeded, lookStepOpen, signupVerification } from "@/lib/store-verification/when";

describe("quando a verificação automática roda", () => {
  it("cadastro em análise com o agente ligado: espera o passo 3 (logo e frase)", () => {
    expect(signupVerification("PENDING", true)).toBe("after-look");
  });
  it("sem o agente: avisa o admin já no cadastro", () => {
    expect(signupVerification("PENDING", false)).toBe("now");
  });
  it("loja que já entra no ar: só avisa o admin", () => {
    expect(signupVerification("ACTIVE", true)).toBe("announce");
  });

  it("loja no ar: reconfere quando muda logo, capa, nome, frase ou descrição", () => {
    const base = { name: "Doceria", tagline: "Doces", description: "", logoUrl: "/a.png", coverUrl: null };
    expect(liveRecheckNeeded(base, { ...base })).toBe(false);
    // descrição antiga guardada com \r\n: salvar limpa a quebra de linha, e isso não é mudança
    expect(liveRecheckNeeded({ ...base, description: "a\r\nb" }, { ...base, description: "a\nb" })).toBe(false);
    expect(liveRecheckNeeded({ ...base, description: "a\r\nb" }, { ...base, description: "a\nc" })).toBe(true);
    expect(liveRecheckNeeded(base, { ...base, logoUrl: "/b.png" })).toBe(true);
    expect(liveRecheckNeeded(base, { ...base, coverUrl: "/c.png" })).toBe(true);
    expect(liveRecheckNeeded(base, { ...base, name: "Doceria da Ana" })).toBe(true);
    expect(liveRecheckNeeded(base, { ...base, description: "Bolos" })).toBe(true);
  });

  it("loja em análise: mudar qualquer dado que o agente confere pede nova conferência", () => {
    const base = {
      name: "Doceria", tagline: "", description: "", logoUrl: null, coverUrl: null, whatsapp: null, phone: null, instagram: null,
      facebook: null, website: null, address: "Rua A, 1", neighborhood: "Centro", categoryId: "c1",
    };
    expect(keyFieldsChanged(base, { ...base })).toBe(false);
    expect(keyFieldsChanged(base, { ...base, instagram: "doceria" })).toBe(true);
    expect(keyFieldsChanged(base, { ...base, categoryId: "c2" })).toBe(true);
    expect(keyFieldsChanged(base, { ...base, address: "Rua B, 2" })).toBe(true);
  });

  it("passo 3 do cadastro (logo e frase) só abre com a loja em análise", () => {
    expect(lookStepOpen("PENDING")).toBe(true);
    expect(lookStepOpen("ACTIVE")).toBe(false);
    expect(lookStepOpen("SUSPENDED")).toBe(false);
  });
});
