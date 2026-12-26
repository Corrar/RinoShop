import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_PURCHASE_BLOCKED } from "@/lib/app-mode";
import { couponActiveOnSave, freePlanConfirm, planChangeRefusal, productLimitMessage, trialNotice } from "@/lib/plan-rules";

const base = { inApp: false, billingEnabled: true, storeStatus: "ACTIVE", priceMonthly: 4990 };

describe("planChangeRefusal", () => {
  it("loja no ar, no site: pode assinar o pago", () => {
    expect(planChangeRefusal(base)).toBeNull();
  });

  it("loja em análise não paga plano (os 30 dias correriam com a loja fora do ar)", () => {
    expect(planChangeRefusal({ ...base, storeStatus: "PENDING" })).toMatch(/análise/);
  });

  it("loja em análise pode ficar no plano grátis", () => {
    expect(planChangeRefusal({ ...base, storeStatus: "PENDING", priceMonthly: 0 })).toBeNull();
  });

  it("app Android: recusa o pago, mas deixa voltar para o grátis (não é compra)", () => {
    expect(planChangeRefusal({ ...base, inApp: true })).toBe(APP_PURCHASE_BLOCKED);
    expect(planChangeRefusal({ ...base, inApp: true, priceMonthly: 0 })).toBeNull();
  });

  it("suspensa ou recusada não troca de plano, nem para o grátis", () => {
    expect(planChangeRefusal({ ...base, storeStatus: "SUSPENDED", priceMonthly: 0 })).toMatch(/suporte/);
    expect(planChangeRefusal({ ...base, storeStatus: "REJECTED" })).toMatch(/suporte/);
  });

  it("cobrança desligada: nada para trocar (no app, sem falar de pagamento)", () => {
    expect(planChangeRefusal({ ...base, billingEnabled: false })).toMatch(/lançamento/);
    expect(planChangeRefusal({ ...base, billingEnabled: false, inApp: true })).toBe(APP_PURCHASE_BLOCKED);
  });
});

describe("trialNotice", () => {
  const now = new Date("2026-12-16T12:00:00Z");
  const days = (n: number) => new Date(now.getTime() + n * 86_400_000);
  const trial = (end: Date, priceMonthly: number) => ({ status: "TRIAL", currentPeriodEnd: end, plan: { priceMonthly } });

  it("teste de plano pago vencido: a loja saiu do ar", () => {
    expect(trialNotice(trial(days(-1), 4990), now)).toEqual({ kind: "over" });
  });

  it("teste de plano pago acabando: avisa os dias", () => {
    expect(trialNotice(trial(days(3), 4990), now)).toEqual({ kind: "ending", daysLeft: 3 });
    expect(trialNotice(trial(days(20), 4990), now)).toBeNull();
  });

  it("teste no plano grátis (preço zero): sem aviso, a loja segue no ar", () => {
    expect(trialNotice(trial(days(-5), 0), now)).toBeNull();
    expect(trialNotice(trial(days(3), 0), now)).toBeNull();
  });

  it("fora do teste: nada", () => {
    expect(trialNotice({ status: "ACTIVE", currentPeriodEnd: days(-1), plan: { priceMonthly: 4990 } }, now)).toBeNull();
  });
});

describe("limite do plano: cupons e produtos", () => {
  it("cupom novo com o limite cheio é salvo pausado (como a página promete)", () => {
    expect(couponActiveOnSave({ wantActive: true, stillValid: true, live: 1, max: 1 })).toEqual({ active: false, paused: true });
  });

  it("com vaga, ou sem limite, fica como o lojista marcou", () => {
    expect(couponActiveOnSave({ wantActive: true, stillValid: true, live: 0, max: 1 })).toEqual({ active: true, paused: false });
    expect(couponActiveOnSave({ wantActive: true, stillValid: true, live: 9, max: null })).toEqual({ active: true, paused: false });
    expect(couponActiveOnSave({ wantActive: false, stillValid: true, live: 5, max: 1 })).toEqual({ active: false, paused: false });
    // vencido não conta no limite
    expect(couponActiveOnSave({ wantActive: true, stillValid: false, live: 5, max: 1 })).toEqual({ active: true, paused: false });
  });

  it("aviso de limite de produtos: no app sem convite para upgrade", () => {
    expect(productLimitMessage(15, false)).toMatch(/upgrade/);
    expect(productLimitMessage(15, true)).not.toMatch(/upgrade|Plano/);
    expect(productLimitMessage(15, true)).toContain("15");
  });
});

describe("pergunta antes de voltar para o plano grátis", () => {
  const now = new Date("2026-12-27T15:00:00Z");
  const until = new Date("2027-01-26T15:00:00Z");
  const paid = { status: "ACTIVE", currentPeriodEnd: until as Date | null, plan: { priceMonthly: 9990 } };

  it("com dias pagos pela frente: diz até quando está pago e que eles se perdem", () => {
    expect(freePlanConfirm(paid, now)).toBe("Mudar para o plano grátis? Seu plano está pago até 26 de jan. de 2027, e esses dias se perdem.");
  });

  it("em teste: não fala em pago", () => {
    expect(freePlanConfirm({ ...paid, status: "TRIAL" }, now)).toBe("Mudar para o plano grátis? Seu teste vai até 26 de jan. de 2027 e acaba na hora.");
  });

  it("plano dado pelo Vitraa, sem data para vencer: também pergunta", () => {
    expect(freePlanConfirm({ ...paid, currentPeriodEnd: null }, now)).toBe("Mudar para o plano grátis? O seu não tem data para vencer, e só o suporte consegue devolver.");
  });

  it("nada a perder: troca sem perguntar", () => {
    expect(freePlanConfirm({ ...paid, currentPeriodEnd: now }, now)).toBeNull();
    expect(freePlanConfirm({ ...paid, status: "PAST_DUE" }, now)).toBeNull();
    expect(freePlanConfirm({ ...paid, status: "TRIAL", currentPeriodEnd: null }, now)).toBeNull();
    expect(freePlanConfirm({ ...paid, plan: { priceMonthly: 0 } }, now)).toBeNull();
    expect(freePlanConfirm(null, now)).toBeNull();
  });

  it("os dois botões que levam ao grátis fazem a pergunta, e o botão espera a resposta", () => {
    const page = readFileSync("src/app/painel/plano/page.tsx", "utf8");
    const buttons = page.match(/<SubscribeButton [^>]*>/g) ?? [];
    expect(buttons.filter((b) => b.includes("offerFree.id"))).toEqual([expect.stringContaining("confirm={freePlanConfirm(sub, now)}")]);
    expect(page.includes("confirm={plan.priceMonthly > 0 ? null : freePlanConfirm(sub, now)}")).toBe(true);
    const button = readFileSync("src/app/painel/plano/subscribe-button.tsx", "utf8");
    expect(/if \(confirm && !window\.confirm\(confirm\)\) return;\s*start\(/.test(button)).toBe(true);
  });
});
