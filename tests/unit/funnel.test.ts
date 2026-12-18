import { describe, expect, it } from "vitest";
import { BLOCK_REASONS, blockLabel, FUNNEL_SINCE, funnelSteps, funnelWindow, passText, worstDrop } from "@/lib/funnel";

describe("etapas do funil", () => {
  it("conta quanto passou de uma etapa para a outra", () => {
    const steps = funnelSteps({ views: 200, carts: 50, tries: 20, orders: 10 });
    expect(steps.map((s) => s.key)).toEqual(["views", "carts", "tries", "orders"]);
    expect(steps.map((s) => s.pass)).toEqual([null, 0.25, 0.4, 0.5]);
  });

  it("etapa anterior zerada: sem porcentagem; acima de 100% fica em 100%", () => {
    const steps = funnelSteps({ views: 0, carts: 3, tries: 5, orders: 0 });
    expect(steps[1].pass).toBeNull();
    expect(steps[2].pass).toBe(1);
    expect(steps[3].pass).toBe(0);
  });
});

describe("onde mais gente desiste", () => {
  it("é a passagem com mais pessoas perdidas", () => {
    const d = worstDrop(funnelSteps({ views: 200, carts: 50, tries: 20, orders: 10 }));
    expect(d).toEqual({ from: "views", to: "carts", lost: 150, pass: 0.25 });
  });

  it("sem visitas: nada a apontar", () => {
    expect(worstDrop(funnelSteps({ views: 0, carts: 0, tries: 0, orders: 0 }))).toBeNull();
  });
});

describe("o que travou o envio", () => {
  it("cada motivo gravado tem um texto", () => {
    for (const r of BLOCK_REASONS) expect(blockLabel(r)).not.toBe("Outro motivo");
    expect(blockLabel("campo:phone")).toBe("Faltou o telefone");
    expect(blockLabel("fechada")).toBe("Loja fechada");
  });

  it("motivo desconhecido: Outro motivo", () => {
    expect(blockLabel("qualquer")).toBe("Outro motivo");
    expect(blockLabel(null)).toBe("Outro motivo");
  });
});

describe("período do funil", () => {
  it("começa no dia em que a sacola passou a ser medida, para as etapas serem comparáveis", () => {
    const now = new Date(FUNNEL_SINCE.getTime() + 3 * 86_400_000);
    expect(funnelWindow(30, now)).toEqual({ since: FUNNEL_SINCE, clamped: true });
  });
  it("depois disso, é o período escolhido", () => {
    const now = new Date(FUNNEL_SINCE.getTime() + 60 * 86_400_000);
    expect(funnelWindow(7, now)).toEqual({ since: new Date(now.getTime() - 7 * 86_400_000), clamped: false });
  });
});

describe("texto da passagem", () => {
  it("menos de 1% não vira 0%", () => {
    expect(passText(1 / 4335)).toBe("menos de 1%");
    expect(passText(0)).toBe("0%");
    expect(passText(0.25)).toBe("25%");
  });
});
