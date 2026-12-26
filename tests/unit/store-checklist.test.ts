import { describe, expect, it } from "vitest";
import { activationMessage, checklistItems, isStalled, lastOrderLabel, STALLED_DAYS } from "@/lib/store-readiness";

const hours = JSON.stringify({ "1": [["08:00", "18:00"]] });
const complete = { logoUrl: "/l.png", coverUrl: "/c.png", description: "Farmácia com tudo para a sua saúde.", openingHours: hours, catalogOnRequest: false };
const all = { products: 5, withPhoto: 5, coupons: 1, shared: true };

describe("loja pronta para vender", () => {
  it("loja completa: todos os passos feitos", () => {
    const c = checklistItems(complete, all);
    expect(c.done).toBe(c.total);
    expect(c.items.map((i) => i.key)).toEqual(["logo", "capa", "horarios", "produtos", "fotos", "descricao", "cupom", "divulgar"]);
  });

  it("pede 5 produtos e 5 com foto", () => {
    const c = checklistItems(complete, { ...all, products: 4, withPhoto: 4 });
    expect(c.items.find((i) => i.key === "produtos")?.done).toBe(false);
    expect(c.items.find((i) => i.key === "fotos")?.done).toBe(false);
    const ok = checklistItems(complete, { ...all, products: 7, withPhoto: 5 });
    expect(ok.items.find((i) => i.key === "fotos")?.done).toBe(true);
  });

  it("divulgação: feita só depois de usar o kit ou receber visita pelo QR", () => {
    const c = checklistItems(complete, { ...all, shared: false });
    const d = c.items.find((i) => i.key === "divulgar");
    expect(d?.done).toBe(false);
    expect(d?.href).toBe("/painel/divulgar");
  });

  it("produtos sob consulta: não pede produtos nem fotos e a lista fecha", () => {
    const c = checklistItems({ ...complete, catalogOnRequest: true }, { ...all, products: 0, withPhoto: 0 });
    // sem produto não há sacola, e o cupom não teria onde valer
    expect(c.items.some((i) => ["produtos", "fotos", "cupom"].includes(i.key))).toBe(false);
    expect(c.done).toBe(c.total);
  });

  it("horário vazio não conta", () => {
    const c = checklistItems({ ...complete, openingHours: "{}" }, all);
    expect(c.items.find((i) => i.key === "horarios")?.done).toBe(false);
  });
});

describe("loja parada (admin)", () => {
  const now = new Date("2026-12-18T12:00:00Z");
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
  it("nunca recebeu pedido: parada", () => {
    expect(isStalled(null, now)).toBe(true);
  });
  it(`último pedido há mais de ${STALLED_DAYS} dias: parada`, () => {
    expect(isStalled(daysAgo(STALLED_DAYS + 1), now)).toBe(true);
    expect(isStalled(daysAgo(STALLED_DAYS - 1), now)).toBe(false);
  });
});

describe("mensagem para chamar o lojista", () => {
  it("lista o que falta", () => {
    const c = checklistItems({ ...complete, logoUrl: null }, { ...all, shared: false });
    const msg = activationMessage("Pet do Zé", c.items);
    expect(msg).toContain("Pet do Zé");
    expect(msg).toContain("logo");
    expect(msg).toContain("divulgar");
  });
  it("loja completa: fala da divulgação e do primeiro pedido", () => {
    const c = checklistItems(complete, all);
    expect(activationMessage("Pet do Zé", c.items)).toMatch(/primeiro pedido/i);
  });
});

describe("data do último pedido (admin)", () => {
  const now = new Date("2026-12-18T15:00:00Z");
  it("no ano corrente: só dia e mês", () => {
    expect(lastOrderLabel(new Date("2026-03-05T15:00:00Z"), now)).toBe("05/03");
  });
  it("em outro ano: mostra o ano, para não parecer recente", () => {
    expect(lastOrderLabel(new Date("2025-12-20T15:00:00Z"), now)).toBe("20/12/2025");
  });
});
