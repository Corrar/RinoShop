import { describe, expect, it } from "vitest";
import { liveRecheckNeeded, lookStepOpen, signupVerification } from "@/lib/store-verification/when";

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
    expect(liveRecheckNeeded(base, { ...base, logoUrl: "/b.png" })).toBe(true);
    expect(liveRecheckNeeded(base, { ...base, coverUrl: "/c.png" })).toBe(true);
    expect(liveRecheckNeeded(base, { ...base, name: "Doceria da Ana" })).toBe(true);
    expect(liveRecheckNeeded(base, { ...base, description: "Bolos" })).toBe(true);
  });

  it("passo 3 do cadastro (logo e frase) só abre com a loja em análise", () => {
    expect(lookStepOpen("PENDING")).toBe(true);
    expect(lookStepOpen("ACTIVE")).toBe(false);
    expect(lookStepOpen("SUSPENDED")).toBe(false);
  });
});
