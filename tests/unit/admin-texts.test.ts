/** Frases do admin: dizem o que foi contado e saem com a gramática certa. */
import { StoreStatus } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { profitDetail } from "@/components/admin/bits";
import { dateSpan, endAdQuestion, offAppReason, periodName, refundLine, resolutionLabel, SHOP_STATUS, storeAppHref, waitingCount } from "@/components/admin/texts";
import { PERIOD_KEYS } from "@/lib/finance";

describe("estornos no Caixa", () => {
  it("contam pelo dia do pagamento: sem nenhum, não diz que não houve estorno no período", () => {
    const line = refundLine({ refunded: 0, refundedCount: 0 }, "neste mês");
    expect(line).not.toMatch(/Nenhum estorno/);
    expect(line).toBe("Nenhum pagamento feito neste mês foi estornado.");
  });

  it("com estorno: diz de quais pagamentos", () => {
    expect(refundLine({ refunded: 7700, refundedCount: 2 }, "em 30 dias")).toMatch(/^Dos pagamentos feitos em 30 dias, 2 foram estornados: R\$\s77,00\.$/);
    expect(refundLine({ refunded: 1500, refundedCount: 1 }, "neste mês")).toMatch(/^Dos pagamentos feitos neste mês, 1 foi estornado: R\$\s15,00\.$/);
  });
});

describe("comparação do lucro", () => {
  const vs = "vs. mesmo período do mês anterior";
  it("período anterior zerado não é o primeiro com movimento: outro mês pode ter tido venda", () => {
    const text = profitDetail(0.5, null, vs);
    expect(text).not.toMatch(/primeiro período/);
    expect(text).toBe("Margem de 50%, sem resultado no período anterior para comparar.");
  });

  it("variação, estável e sem comparação", () => {
    expect(profitDetail(0.5, 0.12, vs)).toBe(`Margem de 50%, +12% ${vs}.`);
    // sem receita não há margem: a frase começa com maiúscula do mesmo jeito
    expect(profitDetail(null, 0, vs)).toBe(`Estável ${vs}.`);
    expect(profitDetail(null, null, null)).toBe("");
  });
});

describe("o que espera o admin", () => {
  it("denúncia ou foto aberta conta, mesmo com o resto em dia", () => {
    expect(waitingCount({ stores: 0, promos: 0, receivables: 0, reports: 1 })).toBe(1);
    expect(waitingCount({ stores: 0, promos: 0, receivables: 0, reports: 0 })).toBe(0);
  });

  it("cada loja e destaque é uma coisa; pagamentos e denúncias, uma cada assunto", () => {
    expect(waitingCount({ stores: 2, promos: 1, receivables: 5, reports: 3 })).toBe(5);
  });
});

describe("períodos por extenso", () => {
  it("o resumo vem com a preposição certa", () => {
    for (const k of PERIOD_KEYS) expect(`o resumo ${periodName(k)}`, k).not.toMatch(/\bde (este|os|o)\b/);
    expect(periodName("mes")).toBe("deste mês");
  });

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
