/** Frases do admin: dizem o que foi contado e saem com a gramática certa. */
import { StoreStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { dateSpan, endAdQuestion, offAppReason, resolutionLabel, SHOP_STATUS, storeAppHref } from "@/components/admin/texts";

describe("períodos por extenso", () => {
  it("só a data final: 'do início até', nunca 'de o início'", () => {
    const text = dateSpan(undefined, "2026-12-20");
    expect(text).toMatch(/^do início até 20 de dez/);
    expect(text).not.toContain("de o");
    expect(dateSpan("2026-12-01", undefined)).toMatch(/^de 01 de dez.* até hoje$/);
  });
});

describe("situação da loja no admin", () => {
  const shop = (over: object = {}) => ({ slug: "padaria", status: "ACTIVE", owner: { active: true }, category: { active: true }, ...over });

  it("toda situação tem nome em português, até a excluída", () => {
    for (const st of Object.values(StoreStatus)) expect(SHOP_STATUS[st], st).toMatch(/^[A-ZÀ-Ú][a-zà-ú ]+$/);
    expect(SHOP_STATUS.DELETED).toBe("Excluída");
  });

  it("só oferece abrir no app a loja que está no app (as outras dão 404 até para o admin)", () => {
    expect(storeAppHref(shop())).toBe("/loja/padaria");
    for (const status of Object.values(StoreStatus).filter((s) => s !== "ACTIVE")) expect(storeAppHref(shop({ status })), status).toBeNull();
    expect(storeAppHref(shop({ owner: { active: false } }))).toBeNull();
    expect(storeAppHref(shop({ category: { active: false } }))).toBeNull();
  });
});

describe("loja fora do app", () => {
  const shop = (over: object = {}) => ({ slug: "padaria", status: StoreStatus.ACTIVE, owner: { active: true }, category: { active: true }, ...over });

  it("diz o motivo, e só há link para o app quando não há motivo", () => {
    const cases = [
      [shop(), null],
      [shop({ status: "SUSPENDED" }), "loja suspensa"],
      [shop({ status: "DELETED" }), "loja excluída"],
      [shop({ status: "PENDING" }), "loja em análise"],
      [shop({ owner: { active: false } }), "conta do dono desativada"],
      [shop({ category: { active: false } }), "categoria oculta"],
    ] as const;
    for (const [s, reason] of cases) {
      expect(offAppReason(s)).toBe(reason);
      expect(storeAppHref(s) === null).toBe(reason !== null);
    }
  });
});

describe("tirar um destaque", () => {
  it("a pergunta diz se o dinheiro volta para a loja", () => {
    expect(endAdQuestion("SCHEDULED", 3500)).toMatch(/^Cancelar e estornar R\$\s35,00\?$/);
    expect(endAdQuestion("LIVE", 3500)).toBe("Tirar do ar agora, sem estorno?");
    // anúncio sem pagamento: não há o que estornar
    expect(endAdQuestion("SCHEDULED", undefined)).toBe("Cancelar agendamento?");
    expect(endAdQuestion("LIVE", undefined)).toBe("Tirar do ar agora?");
  });
});

describe("denúncia resolvida", () => {
  const report = (resolution: string | null, over: object = {}) => ({ resolution, review: null, store: { status: "ACTIVE" }, ...over });

  it("diz o que foi decidido e, se o admin voltou atrás, diz isso também", () => {
    expect(resolutionLabel(report("HIDE_REVIEW", { review: { hiddenAt: new Date() } }))).toBe("Avaliação oculta");
    expect(resolutionLabel(report("HIDE_REVIEW", { review: { hiddenAt: null } }))).toBe("Ocultada e devolvida");
    expect(resolutionLabel(report("SUSPEND_STORE", { store: { status: "SUSPENDED" } }))).toBe("Loja suspensa");
    expect(resolutionLabel(report("SUSPEND_STORE", { store: { status: "DELETED" } }))).toBe("Loja suspensa");
    expect(resolutionLabel(report("SUSPEND_STORE"))).toBe("Suspensa e reativada");
    expect(resolutionLabel(report("NONE"))).toBe("Sem ação");
  });
});
