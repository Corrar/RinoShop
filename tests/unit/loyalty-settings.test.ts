import { describe, expect, it } from "vitest";
import { loyaltySettingsSchema } from "@/lib/loyalty-settings";

const ok = { goal: "8", rewardType: "PERCENT", rewardPercent: "40", cardStyle: "color", stampIcon: "check" };
const errorOf = (raw: Record<string, unknown>) => {
  const r = loyaltySettingsSchema.safeParse(raw);
  return r.success ? null : r.error.issues.map((i) => i.message).join(" | ");
};

describe("loyaltySettingsSchema", () => {
  it("produto grátis com visual foto e cor vazia (= cor da marca)", () => {
    const r = loyaltySettingsSchema.parse({
      goal: "8",
      rewardType: "PRODUCT",
      rewardProductId: "p1",
      cardStyle: "photo",
      cardColor: "",
      stampIcon: "logo",
      cardName: "  Clube da Doceria ",
    });
    expect(r).toMatchObject({ goal: 8, rewardType: "PRODUCT", rewardProductId: "p1", cardStyle: "photo", cardColor: null, stampIcon: "logo", cardName: "Clube da Doceria" });
  });
  it("desconto em R$", () => {
    const r = loyaltySettingsSchema.parse({ ...ok, rewardType: "FIXED", rewardPercent: "", rewardAmount: "20,00" });
    expect(r).toMatchObject({ rewardType: "FIXED", rewardAmount: 2000 });
  });
  it("cor em maiúsculas", () => expect(loyaltySettingsSchema.parse({ ...ok, cardColor: "#1e8e3e" }).cardColor).toBe("#1E8E3E"));
  it("nome vazio vira null", () => expect(loyaltySettingsSchema.parse({ ...ok, cardName: "  " }).cardName).toBeNull());

  it("meta fora da faixa", () => expect(errorOf({ ...ok, goal: "31" })).toContain("Escolha de 3 a 30 compras."));
  it("FIXED sem valor", () => expect(errorOf({ ...ok, rewardType: "FIXED" })).toContain("Diga o valor do desconto, de R$ 1 a R$ 500."));
  it("FIXED acima de R$ 500", () => expect(errorOf({ ...ok, rewardType: "FIXED", rewardAmount: "600,00" })).toContain("Diga o valor do desconto, de R$ 1 a R$ 500."));
  it("PRODUCT sem produto", () => expect(errorOf({ ...ok, rewardType: "PRODUCT" })).toContain("Escolha o produto do prêmio."));
  it("PERCENT sem porcentagem", () => expect(errorOf({ ...ok, rewardPercent: "" })).toContain("Escolha de 5% a 100%."));
  it("PERCENT fora da faixa", () => expect(errorOf({ ...ok, rewardPercent: "120" })).not.toBeNull());
  it("cor inválida", () => expect(errorOf({ ...ok, cardColor: "red" })).toContain("Escolha uma cor válida."));
  it("nome com 31 caracteres", () => expect(errorOf({ ...ok, cardName: "x".repeat(31) })).toContain("Use no máximo 30 caracteres."));
  it("ícone desconhecido", () => expect(errorOf({ ...ok, stampIcon: "rocket" })).not.toBeNull());
  it("visual desconhecido", () => expect(errorOf({ ...ok, cardStyle: "neon" })).not.toBeNull());
  it("tipo desconhecido", () => expect(errorOf({ ...ok, rewardType: "GIFT" })).not.toBeNull());
  it("sem visual e ícone (formulário antigo) usa os padrões", () =>
    expect(loyaltySettingsSchema.parse({ goal: "10", rewardPercent: "40" })).toMatchObject({ rewardType: "PERCENT", cardStyle: null, stampIcon: null }));
});
